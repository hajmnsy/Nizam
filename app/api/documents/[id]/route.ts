export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.companyDocument.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'المستند غير موجود' }, { status: 404 })

        const body = await request.json()
        const updated = await prisma.companyDocument.update({
            where: { id: existing.id },
            data: {
                title: body.title ? String(body.title).trim() : existing.title,
                referenceNo: body.referenceNo !== undefined ? (String(body.referenceNo).trim() || null) : existing.referenceNo,
                issuer: body.issuer !== undefined ? (String(body.issuer).trim() || null) : existing.issuer,
                expiryDate: body.expiryDate ? new Date(body.expiryDate) : existing.expiryDate,
                fileUrl: body.fileUrl !== undefined ? (String(body.fileUrl).trim() || null) : existing.fileUrl,
                notes: body.notes !== undefined ? (String(body.notes).trim() || null) : existing.notes,
                status: ['ACTIVE', 'ARCHIVED'].includes(String(body.status)) ? String(body.status) : existing.status
            }
        })

        await recordAuditLog({
            action: 'DMS_DOCUMENT_UPDATED',
            severity: 'INFO',
            entityType: 'COMPANY_DOCUMENT',
            entityId: updated.id,
            summary: `تحديث/تجديد مستند #DOC-${String(updated.docNumber).padStart(4, '0')} (${updated.title})`,
            before: { status: existing.status, expiryDate: existing.expiryDate?.toISOString().slice(0, 10) || null },
            after: { status: updated.status, expiryDate: updated.expiryDate?.toISOString().slice(0, 10) || null },
            auth
        })

        return NextResponse.json({ success: true, document: updated })
    } catch (error: any) {
        console.error('PUT /api/documents/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث المستند' }, { status: 500 })
    }
}

export async function DELETE(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.companyDocument.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!existing) return NextResponse.json({ error: 'المستند غير موجود' }, { status: 404 })

        await prisma.companyDocument.delete({ where: { id: existing.id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/documents/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل الحذف' }, { status: 500 })
    }
}
