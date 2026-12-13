export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.cheque.findUnique({ where: { id } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الشيك غير موجود' }, { status: 404 })
        }

        const body = await request.json()
        const nextStatus = String(body.status || existing.status).toUpperCase()
        if (!['PENDING', 'COLLECTED', 'BOUNCED', 'CANCELLED'].includes(nextStatus)) {
            return NextResponse.json({ error: 'حالة شيك غير صالحة' }, { status: 400 })
        }

        const updated = await prisma.cheque.update({
            where: { id },
            data: {
                status: nextStatus,
                collectedAt: nextStatus === 'COLLECTED' ? new Date() : null,
                notes: body.notes !== undefined ? (body.notes?.trim() || null) : existing.notes,
                dueDate: body.dueDate ? new Date(`${String(body.dueDate).slice(0, 10)}T12:00:00.000+02:00`) : existing.dueDate
            },
            include: {
                branch: { select: { id: true, name: true } }
            }
        })

        if (nextStatus === 'BOUNCED') {
            await prisma.notification.create({
                data: {
                    title: `🚫 تنبيه شيك مرتد #${existing.chequeNumber}`,
                    message: `تم تسجيل ارتداد الشيك #${existing.chequeNumber} (${existing.bankName}) من/إلى (${existing.partyName}) بمبلغ ${existing.amount.toLocaleString()} ${existing.currency}. يرجى المتابعة فوراً.`,
                    type: 'WARNING',
                    branchId: existing.branchId
                }
            })
        }

        await recordAuditLog({
            action: 'CHEQUE_STATUS_CHANGE',
            severity: nextStatus === 'BOUNCED' ? 'CRITICAL' : 'INFO',
            entityType: 'CHEQUE',
            entityId: id,
            summary: `تغيير حالة الشيك #${existing.chequeNumber} (${existing.partyName}) من ${existing.status} إلى ${nextStatus}`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json(updated)
    } catch (error) {
        console.error('Error updating cheque:', error)
        return NextResponse.json({ error: 'فشل تحديث حالة الشيك' }, { status: 500 })
    }
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'حذف الشيك متاح لمدير النظام فقط' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.cheque.findUnique({ where: { id } })
        if (!existing || !auth.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الشيك غير موجود' }, { status: 404 })
        }

        await prisma.cheque.delete({ where: { id } })

        await recordAuditLog({
            action: 'CHEQUE_DELETE',
            severity: 'WARNING',
            entityType: 'CHEQUE',
            entityId: id,
            summary: `حذف سجل الشيك #${existing.chequeNumber} (${existing.partyName})`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting cheque:', error)
        return NextResponse.json({ error: 'فشل حذف الشيك' }, { status: 500 })
    }
}
