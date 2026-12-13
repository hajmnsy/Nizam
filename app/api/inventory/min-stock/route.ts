export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !hasPermission(auth, 'canManageInventory')) {
            return NextResponse.json({ error: 'ليس لديك صلاحية تعديل الحد الأدنى للمخزون' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json()
        const productId = parseInt(String(body.productId), 10)
        const minStock = Math.max(0, parseInt(String(body.minStock || '0'), 10) || 0)

        if (isNaN(productId)) {
            return NextResponse.json({ error: 'معرف الصنف غير صالح' }, { status: 400 })
        }

        const existing = await prisma.product.findUnique({ where: { id: productId }, select: { branchId: true } })
        if (!existing || !auth.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }

        const updated = await prisma.product.update({
            where: { id: productId },
            data: { minStock },
            select: { id: true, name: true, minStock: true, quantity: true, branchId: true }
        })

        return NextResponse.json(updated)
    } catch (error) {
        console.error('Error updating minStock:', error)
        return NextResponse.json({ error: 'فشل حفظ الحد الأدنى للمخزون' }, { status: 500 })
    }
}
