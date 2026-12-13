export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'حذف سجل تقفيل الوردية متاح لمدير النظام فقط' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.shiftClose.findUnique({ where: { id } })
        if (!existing || !auth.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 })
        }

        await prisma.shiftClose.delete({ where: { id } })

        await recordAuditLog({
            action: 'SHIFT_CLOSE_DELETE',
            severity: 'WARNING',
            entityType: 'SHIFT_CLOSE',
            entityId: id,
            summary: `حذف سجل تقفيل الوردية #${id} بواسطة (${auth.displayName})`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting shift close:', error)
        return NextResponse.json({ error: 'فشل حذف سجل الوردية' }, { status: 500 })
    }
}
