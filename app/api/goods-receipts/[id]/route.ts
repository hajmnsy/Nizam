export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { recomputePurchaseReceiptStatus } from '@/lib/goodsReceipt'
import { syncScrapWarehouseStock } from '@/lib/scrapStock'

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.goodsReceipt.findUnique({
            where: { id },
            include: {
                warehouseBranch: { select: { id: true, name: true } },
                items: {
                    include: {
                        product: { select: { id: true, name: true, sku: true, weightPerUnit: true } }
                    }
                }
            }
        })

        if (!existing || !auth!.tenantBranchIds.includes(existing.warehouseBranchId)) {
            return NextResponse.json({ error: 'سند الوارد المستلم غير موجود' }, { status: 404 })
        }

        const nextPurchaseStatus = await prisma.$transaction(async tx => {
            // Reverse exact sellable stock AND scrap warehouse stock increments atomically
            for (const item of existing.items) {
                if (item.receivedQuantity > 0) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { quantity: { decrement: item.receivedQuantity } }
                    })
                }
                if ((item.scrapQuantity || 0) > 0) {
                    await syncScrapWarehouseStock(
                        tx,
                        item.product || { name: item.productName },
                        existing.warehouseBranchId,
                        -(item.scrapQuantity || 0)
                    )
                }
            }

            await tx.goodsReceipt.delete({ where: { id } })

            if (existing.purchaseId) {
                return recomputePurchaseReceiptStatus(tx, existing.purchaseId)
            }
            return null
        })

        await recordAuditLog({
            action: 'GOODS_RECEIPT_DELETE',
            severity: 'WARNING',
            entityType: 'GOODS_RECEIPT',
            entityId: id,
            summary: `حذف سند الوارد المستلم #${existing.receiptNumber} وخصم كمياته من مخزن (${existing.warehouseBranch?.name || existing.warehouseBranchId})`,
            auth,
            branchId: existing.warehouseBranchId
        })

        return NextResponse.json({ success: true, nextPurchaseStatus })
    } catch (error: any) {
        console.error('Error deleting goods receipt:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف سند الوارد المستلم' }, { status: 500 })
    }
}
