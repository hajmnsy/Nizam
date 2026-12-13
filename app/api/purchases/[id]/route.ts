export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const purchase = await prisma.purchase.findUnique({
            where: { id: parseInt(params.id, 10) },
            include: {
                branch: { select: { id: true, name: true } },
                items: {
                    include: {
                        product: true
                    }
                },
                goodsReceipts: {
                    include: {
                        warehouseBranch: { select: { id: true, name: true } },
                        items: { include: { product: true } }
                    },
                    orderBy: { receivedAt: 'desc' }
                }
            }
        })

        if (!purchase || !auth.tenantBranchIds.includes(purchase.branchId)) {
            return NextResponse.json({ error: 'فاتورة المشتريات غير موجودة' }, { status: 404 })
        }

        return NextResponse.json(purchase)
    } catch (error) {
        return NextResponse.json({ error: 'Error fetching purchase' }, { status: 500 })
    }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)

        const purchase = await prisma.purchase.findUnique({
            where: { id },
            include: {
                items: true,
                goodsReceipts: { select: { id: true, receiptNumber: true } }
            }
        })

        if (!purchase || !auth!.tenantBranchIds.includes(purchase.branchId)) {
            return NextResponse.json({ error: 'فاتورة المشتريات غير موجودة' }, { status: 404 })
        }

        if (purchase.goodsReceipts.length > 0) {
            return NextResponse.json(
                {
                    error: `لا يمكن حذف فاتورة المشتريات لوجود (${purchase.goodsReceipts.length}) سند وارد مستلم مرتبط بها. يرجى حذف سندات الوارد المستلم أولاً لضمان دقة المخزون.`
                },
                { status: 400 }
            )
        }

        await prisma.$transaction(async tx => {
            // Only revert stock if this legacy purchase had directly incremented inventory
            if (purchase.stockApplied) {
                for (const item of purchase.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: {
                            quantity: {
                                decrement: item.quantity
                            }
                        }
                    })
                }
            }

            if (purchase.expenseId) {
                await tx.expense.deleteMany({ where: { id: purchase.expenseId } })
            }
            await tx.cheque.deleteMany({ where: { purchaseId: id } })
            await tx.purchase.delete({ where: { id } })
        })

        await recordAuditLog({
            action: 'DELETE_PURCHASE',
            severity: 'WARNING',
            entityType: 'PURCHASE',
            entityId: id,
            summary: `حذف فاتورة مشتريات #${purchase.invoiceNumber || id} (${purchase.supplier})`,
            auth,
            branchId: purchase.branchId
        })

        return NextResponse.json({ success: true })
    } catch (error: any) {
        return NextResponse.json({ error: error.message || 'Error deleting purchase' }, { status: 500 })
    }
}
