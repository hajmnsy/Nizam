export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { checkFiscalPeriodLocked, postFixedAssetDisposalJournal } from '@/lib/accounting'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.fixedAsset.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'الأصل الثابت غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'DISPOSE') {
            if (existing.status === 'DISPOSED') {
                return NextResponse.json({ error: 'تم استبعاد هذا الأصل مسبقاً' }, { status: 400 })
            }
            const disposedAt = body.disposedAt ? new Date(body.disposedAt) : new Date()
            const periodCheck = await checkFiscalPeriodLocked(auth.tenantId, disposedAt)
            if (periodCheck.locked) return NextResponse.json({ error: periodCheck.error }, { status: 409 })

            const disposalAmount = Math.max(0, parseFloat(String(body.disposalAmount || '0')) || 0)
            const updated = await prisma.fixedAsset.update({
                where: { id },
                data: {
                    status: 'DISPOSED',
                    disposedAt,
                    disposalAmount,
                    netBookValue: 0,
                    notes: body.notes ? String(body.notes).trim() : existing.notes
                }
            })

            const journal = await postFixedAssetDisposalJournal(updated.id, {
                upsert: true,
                paymentMethod: body.paymentMethod,
                bankName: body.bankName
            })

            return NextResponse.json({
                asset: updated,
                journalPosted: Boolean(journal),
                journalEntryNumber: journal?.entryNumber || null
            })
        }

        const updated = await prisma.fixedAsset.update({
            where: { id },
            data: {
                ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
                ...(body.location !== undefined ? { location: body.location ? String(body.location).trim() : null } : {}),
                ...(body.serialNumber !== undefined ? { serialNumber: body.serialNumber ? String(body.serialNumber).trim() : null } : {}),
                ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {})
            }
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('PUT /api/assets/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث الأصل الثابت' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin) return NextResponse.json({ error: 'صلاحية المدير مطلوبة' }, { status: 403 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.fixedAsset.findFirst({
            where: { id, tenantId: auth.tenantId },
            include: { _count: { select: { depreciations: true } } }
        })
        if (!existing) return NextResponse.json({ error: 'الأصل غير موجود' }, { status: 404 })
        if (existing._count.depreciations > 0 || existing.accumulatedDepreciation > 0) {
            return NextResponse.json(
                { error: 'لا يمكن حذف أصل تم إهلاكه محاسبياً — استخدم خيار الاستبعاد (Dispose) للحفاظ على توازن الدفاتر' },
                { status: 400 }
            )
        }

        await prisma.fixedAsset.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/assets/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر حذف الأصل' }, { status: 500 })
    }
}
