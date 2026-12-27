export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

export async function DELETE(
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

        const existing = await prisma.budgetItem.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'بند الموازنة غير موجود' }, { status: 404 })

        await prisma.budgetItem.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/budgets/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر حذف بند الموازنة' }, { status: 500 })
    }
}
