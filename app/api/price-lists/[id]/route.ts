export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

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

        const existing = await prisma.priceList.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!existing) return NextResponse.json({ error: 'قائمة الأسعار غير موجودة' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || 'UPDATE_LIST').toUpperCase()

        if (action === 'UPSERT_ITEM') {
            const productId = parseInt(String(body.productId || ''), 10)
            const customPrice = parseFloat(String(body.customPrice || '0')) || 0
            const minQty = Math.max(1, parseInt(String(body.minQty || '1'), 10) || 1)
            if (isNaN(productId) || customPrice <= 0) {
                return NextResponse.json({ error: 'يرجى اختيار الصنف وإدخال سعر مخصص صحيح' }, { status: 400 })
            }
            const prod = await prisma.product.findFirst({
                where: { id: productId, branchId: { in: auth.tenantBranchIds } }
            })
            if (!prod) return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })

            const item = await prisma.priceListItem.upsert({
                where: { priceListId_productId: { priceListId: id, productId } },
                create: { priceListId: id, productId, customPrice: Math.round(customPrice), minQty },
                update: { customPrice: Math.round(customPrice), minQty },
                include: { product: { select: { id: true, sku: true, name: true, price: true } } }
            })

            return NextResponse.json({ item })
        }

        if (action === 'REMOVE_ITEM') {
            const itemId = parseInt(String(body.itemId || ''), 10)
            if (isNaN(itemId)) return NextResponse.json({ error: 'معرف البند غير صالح' }, { status: 400 })
            await prisma.priceListItem.deleteMany({ where: { id: itemId, priceListId: id } })
            return NextResponse.json({ success: true })
        }

        if (action === 'ASSIGN_CUSTOMER') {
            const customerId = parseInt(String(body.customerId || ''), 10)
            if (isNaN(customerId)) return NextResponse.json({ error: 'معرف العميل غير صالح' }, { status: 400 })
            const cust = await prisma.customer.findFirst({
                where: { id: customerId, branchId: { in: auth.tenantBranchIds } }
            })
            if (!cust) return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })

            await prisma.customer.update({
                where: { id: cust.id },
                data: { priceListId: id }
            })

            await prisma.auditLog.create({
                data: {
                    action: 'SD_PRICE_LIST_ASSIGNED',
                    severity: 'INFO',
                    entityType: 'Customer',
                    entityId: String(cust.id),
                    summary: `ربط العميل (${cust.name}) بقائمة الأسعار (${existing.code} — ${existing.name} بخصم ${existing.discountPct}%)`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: cust.branchId
                }
            })

            return NextResponse.json({ success: true })
        }

        if (action === 'UNASSIGN_CUSTOMER') {
            const customerId = parseInt(String(body.customerId || ''), 10)
            if (isNaN(customerId)) return NextResponse.json({ error: 'معرف العميل غير صالح' }, { status: 400 })
            await prisma.customer.updateMany({
                where: { id: customerId, branchId: { in: auth.tenantBranchIds }, priceListId: id },
                data: { priceListId: null }
            })
            return NextResponse.json({ success: true })
        }

        // Default: UPDATE_LIST
        const updated = await prisma.priceList.update({
            where: { id },
            data: {
                ...(body.name ? { name: String(body.name).trim() } : {}),
                ...(body.tierType ? { tierType: String(body.tierType).toUpperCase() } : {}),
                ...(body.discountPct !== undefined
                    ? { discountPct: Math.max(0, Math.min(50, parseFloat(String(body.discountPct)) || 0)) }
                    : {}),
                ...(body.minOrderQty !== undefined
                    ? { minOrderQty: Math.max(1, parseInt(String(body.minOrderQty), 10) || 1) }
                    : {}),
                ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
                ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {})
            }
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('PUT /api/price-lists/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث قائمة الأسعار' }, { status: 500 })
    }
}

export async function DELETE(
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

        const existing = await prisma.priceList.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!existing) return NextResponse.json({ error: 'قائمة الأسعار غير موجودة' }, { status: 404 })

        await prisma.priceList.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/price-lists/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر الحذف' }, { status: 500 })
    }
}
