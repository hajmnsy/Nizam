export const dynamic = 'force-dynamic'

import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const data = await request.json()
        const { id, quantity, price, purchasePriceUSD, transportCostUSD, reason } = data

        if (!id) {
            return NextResponse.json({ error: 'معرف الصنف مطلوب' }, { status: 400 })
        }

        const existing = await prisma.product.findUnique({
            where: { id: Number(id) }
        })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }

        // Non-admins (CASHIER & WAREHOUSE) can ONLY edit products belonging to their assigned branch
        if (!auth!.isAdmin && existing.branchId !== auth!.activeBranchId) {
            return NextResponse.json(
                { error: 'غير مسموح بتعديل مخزون أو أسعار فرع آخر (للاطلاع فقط)' },
                { status: 403 }
            )
        }

        const updateData: any = {}
        const changes: string[] = []

        if (quantity !== undefined && Number(quantity) !== existing.quantity) {
            updateData.quantity = Number(quantity)
            changes.push(`الكمية من ${existing.quantity} إلى ${Number(quantity)}`)
        }
        // Warehouse role focuses on stock adjustments; price edits are for ADMIN/CASHIER
        if (auth.role !== 'WAREHOUSE') {
            if (price !== undefined && Number(price) !== existing.price) {
                updateData.price = Number(price)
                changes.push(`السعر من ${existing.price.toLocaleString()} إلى ${Number(price).toLocaleString()}`)
            }
            if (purchasePriceUSD !== undefined) updateData.purchasePriceUSD = Math.max(0, Number(purchasePriceUSD) || 0)
            if (transportCostUSD !== undefined) updateData.transportCostUSD = Math.max(0, Number(transportCostUSD) || 0)
        }

        const product = await prisma.product.update({
            where: { id: Number(id) },
            data: updateData
        })

        if (changes.length > 0) {
            await recordAuditLog({
                action: auth.role === 'WAREHOUSE' ? 'WAREHOUSE_STOCK_EDIT' : 'PRODUCT_EDIT',
                severity: 'WARNING',
                entityType: 'PRODUCT',
                entityId: product.id,
                summary: `قام (${auth.displayName}) بتعديل الصنف (${existing.name}): ${changes.join(' ، ')}${reason ? ` — السبب: ${reason}` : ''}`,
                details: {
                    productId: product.id,
                    productName: existing.name,
                    previousQuantity: existing.quantity,
                    newQuantity: product.quantity,
                    previousPrice: existing.price,
                    newPrice: product.price,
                    reason: reason || null
                },
                auth,
                branchId: existing.branchId
            })
        }

        return NextResponse.json(product)
    } catch (error) {
        return NextResponse.json({ error: 'Update failed' }, { status: 500 })
    }
}
