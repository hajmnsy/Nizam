export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { findOrCreateProductInBranch } from '@/lib/branchProduct'
import { productMatchKey, recomputePurchaseReceiptStatus } from '@/lib/goodsReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')

        const receiptWhere: any = {}
        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId)) receiptWhere.warehouseBranchId = bId
        } else if (auth?.role === 'WAREHOUSE' && !branchParam) {
            receiptWhere.warehouseBranchId = activeBranchId
        }

        const [receipts, purchases, branches] = await Promise.all([
            prisma.goodsReceipt.findMany({
                where: receiptWhere,
                include: {
                    warehouseBranch: { select: { id: true, name: true, code: true } },
                    branch: { select: { id: true, name: true } },
                    supplierRel: { select: { id: true, name: true } },
                    purchase: { select: { id: true, invoiceNumber: true, supplier: true, total: true, createdAt: true } },
                    items: {
                        include: {
                            product: { select: { id: true, sku: true, name: true, quantity: true, thickness: true, type: true } }
                        }
                    }
                },
                orderBy: { receivedAt: 'desc' },
                take: 200
            }),
            prisma.purchase.findMany({
                include: {
                    branch: { select: { id: true, name: true } },
                    items: {
                        include: {
                            product: { select: { id: true, sku: true, name: true, thickness: true, type: true, branchId: true } }
                        }
                    },
                    goodsReceipts: {
                        include: {
                            warehouseBranch: { select: { id: true, name: true } },
                            items: {
                                include: {
                                    product: { select: { id: true, sku: true, name: true } }
                                }
                            }
                        },
                        orderBy: { receivedAt: 'desc' }
                    }
                },
                orderBy: { createdAt: 'desc' },
                take: 150
            }),
            prisma.branch.findMany({ orderBy: { id: 'asc' } })
        ])

        // Build side-by-side reconciliation per purchase invoice
        const purchasesReconciliation = purchases.map(p => {
            const receivedByKey = new Map<string, { qty: number; productName: string; productId: number }>()
            for (const gr of p.goodsReceipts) {
                for (const gi of gr.items) {
                    const key = productMatchKey(gi.product, gi.productName)
                    const ex = receivedByKey.get(key)
                    if (ex) ex.qty += gi.receivedQuantity || 0
                    else receivedByKey.set(key, { qty: gi.receivedQuantity || 0, productName: gi.productName, productId: gi.productId })
                }
            }

            const seenKeys = new Set<string>()
            const comparisonItems: Array<{
                productId: number
                sku: string | null
                productName: string
                orderedQuantity: number
                receivedQuantity: number
                remainingQuantity: number
                variance: number
                status: 'MATCHED' | 'SHORTAGE' | 'OVERAGE' | 'PENDING' | 'EXTRA'
            }> = []

            for (const pi of p.items) {
                const key = productMatchKey(pi.product)
                seenKeys.add(key)
                const rec = receivedByKey.get(key)?.qty || 0
                const ord = pi.quantity || 0
                const variance = rec - ord
                const status =
                    rec === 0
                        ? 'PENDING'
                        : variance === 0
                        ? 'MATCHED'
                        : variance > 0
                        ? 'OVERAGE'
                        : 'SHORTAGE'
                comparisonItems.push({
                    productId: pi.productId,
                    sku: pi.product?.sku || null,
                    productName: pi.product?.name || `صنف #${pi.productId}`,
                    orderedQuantity: ord,
                    receivedQuantity: rec,
                    remainingQuantity: Math.max(0, ord - rec),
                    variance,
                    status
                })
            }

            // Extra items received on truck that were NOT on the purchase invoice
            for (const [key, recObj] of Array.from(receivedByKey.entries())) {
                if (!seenKeys.has(key) && recObj.qty > 0) {
                    comparisonItems.push({
                        productId: recObj.productId,
                        sku: null,
                        productName: recObj.productName,
                        orderedQuantity: 0,
                        receivedQuantity: recObj.qty,
                        remainingQuantity: 0,
                        variance: recObj.qty,
                        status: 'EXTRA'
                    })
                }
            }

            const orderedTotalQty = comparisonItems.reduce((s, it) => s + it.orderedQuantity, 0)
            const receivedTotalQty = comparisonItems.reduce((s, it) => s + it.receivedQuantity, 0)

            return {
                id: p.id,
                invoiceNumber: p.invoiceNumber,
                supplier: p.supplier,
                supplierId: p.supplierId,
                total: p.total,
                currency: p.currency,
                receiptStatus: p.receiptStatus,
                createdAt: p.createdAt,
                branch: p.branch,
                orderedTotalQty,
                receivedTotalQty,
                varianceTotalQty: receivedTotalQty - orderedTotalQty,
                receiptsCount: p.goodsReceipts.length,
                comparisonItems,
                goodsReceipts: p.goodsReceipts.map(gr => ({
                    id: gr.id,
                    receiptNumber: gr.receiptNumber,
                    receivedAt: gr.receivedAt,
                    warehouseBranch: gr.warehouseBranch,
                    truckPlate: gr.truckPlate,
                    receivedBy: gr.receivedBy
                }))
            }
        })

        const summary = {
            totalReceipts: receipts.length,
            totalReceivedUnits: receipts.reduce(
                (sum, r) => sum + r.items.reduce((s, it) => s + (it.receivedQuantity || 0), 0),
                0
            ),
            pendingPurchasesCount: purchasesReconciliation.filter(p => p.receiptStatus === 'PENDING').length,
            partialPurchasesCount: purchasesReconciliation.filter(p => p.receiptStatus === 'PARTIAL').length,
            matchedPurchasesCount: purchasesReconciliation.filter(p => p.receiptStatus === 'RECEIVED').length,
            variancePurchasesCount: purchasesReconciliation.filter(p => p.receiptStatus === 'VARIANCE').length
        }

        return NextResponse.json({
            receipts,
            purchasesReconciliation,
            branches,
            summary
        })
    } catch (error) {
        console.error('Error fetching goods receipts:', error)
        return NextResponse.json({ error: 'فشل تحميل بيانات الوارد المستلم' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const body = await request.json()

        const warehouseBranchId = parseInt(String(body.warehouseBranchId || activeBranchId), 10)
        const purchaseId = body.purchaseId ? parseInt(String(body.purchaseId), 10) : null
        const rawItems: any[] = Array.isArray(body.items) ? body.items : []
        const validItems = rawItems.filter(it => it && it.productId && parseInt(String(it.receivedQuantity), 10) > 0)

        if (validItems.length === 0) {
            return NextResponse.json(
                { error: 'يرجى إدخال كمية مستلمة أكبر من صفر لصنف واحد على الأقل' },
                { status: 400 }
            )
        }

        const warehouseBranch = await prisma.branch.findUnique({ where: { id: warehouseBranchId } })
        if (!warehouseBranch) {
            return NextResponse.json({ error: 'المخزن المستلم غير موجود' }, { status: 400 })
        }

        let linkedPurchase: any = null
        if (purchaseId) {
            linkedPurchase = await prisma.purchase.findUnique({
                where: { id: purchaseId },
                include: {
                    items: { include: { product: { select: { id: true, sku: true, name: true } } } }
                }
            })
            if (!linkedPurchase) {
                return NextResponse.json({ error: 'فاتورة المشتريات المرتبطة غير موجودة' }, { status: 404 })
            }
        }

        const supplierId = body.supplierId
            ? parseInt(String(body.supplierId), 10)
            : linkedPurchase?.supplierId ?? null
        const supplierName =
            body.supplierName?.trim() ||
            linkedPurchase?.supplier ||
            null

        const receivedAtDate = body.receivedAt
            ? String(body.receivedAt).includes('T')
                ? new Date(body.receivedAt)
                : new Date(`${body.receivedAt}T12:00:00.000+02:00`)
            : new Date()

        const created = await prisma.$transaction(async tx => {
            const maxNum = await tx.goodsReceipt.aggregate({
                _max: { receiptNumber: true }
            })
            const receiptNumber = (maxNum._max.receiptNumber || 0) + 1

            const receiptItemsCreate: Array<{
                productId: number
                productName: string
                orderedQuantity: number
                receivedQuantity: number
                variance: number
                notes: string | null
            }> = []

            let hasAnyVariance = false

            for (const item of validItems) {
                const srcProductId = parseInt(String(item.productId), 10)
                const recQty = parseInt(String(item.receivedQuantity), 10)
                const ordQty = Math.max(0, parseInt(String(item.orderedQuantity || '0'), 10) || 0)
                const srcProd = await tx.product.findUnique({ where: { id: srcProductId } })
                if (!srcProd) {
                    throw new Error(`الصنف المحدد (#${srcProductId}) غير موجود`)
                }

                // Resolve exact product row in the destination warehouse branch & INCREMENT its stock!
                const targetProd = await findOrCreateProductInBranch(tx, srcProd, warehouseBranchId)
                await tx.product.update({
                    where: { id: targetProd.id },
                    data: { quantity: { increment: recQty } }
                })

                const variance = purchaseId ? recQty - ordQty : 0
                if (purchaseId && variance !== 0) hasAnyVariance = true

                receiptItemsCreate.push({
                    productId: targetProd.id,
                    productName: targetProd.name,
                    orderedQuantity: ordQty,
                    receivedQuantity: recQty,
                    variance,
                    notes: item.notes?.trim() || null
                })
            }

            const receipt = await tx.goodsReceipt.create({
                data: {
                    receiptNumber,
                    purchaseId,
                    supplierId,
                    supplierName,
                    warehouseBranchId,
                    branchId: activeBranchId,
                    truckPlate: body.truckPlate?.trim() || null,
                    driverName: body.driverName?.trim() || null,
                    receivedBy: body.receivedBy?.trim() || auth?.displayName || null,
                    receivedAt: receivedAtDate,
                    notes: body.notes?.trim() || null,
                    status: 'CONFIRMED',
                    createdById: auth?.userId ?? null,
                    createdByName: auth?.displayName ?? null,
                    items: { create: receiptItemsCreate }
                },
                include: {
                    warehouseBranch: { select: { id: true, name: true } },
                    purchase: { select: { id: true, invoiceNumber: true, supplier: true } },
                    items: { include: { product: { select: { id: true, name: true, quantity: true } } } }
                }
            })

            let nextPurchaseStatus: string | null = null
            if (purchaseId) {
                nextPurchaseStatus = await recomputePurchaseReceiptStatus(tx, purchaseId)
                if (hasAnyVariance || nextPurchaseStatus === 'VARIANCE') {
                    await tx.notification.create({
                        data: {
                            title: `تنبيه فرق وارد مستلم — فاتورة مشتريات #${linkedPurchase?.invoiceNumber || purchaseId}`,
                            message: `تم اعتماد سند الوارد المستلم #${receiptNumber} في (${warehouseBranch.name}) مع وجود فرق بين الكمية المشتراة والمستلمة فعلياً.`,
                            type: 'WARNING',
                            branchId: activeBranchId
                        }
                    })
                }
            }

            return { receipt, nextPurchaseStatus }
        })

        const totalUnits = created.receipt.items.reduce((s, it) => s + it.receivedQuantity, 0)
        await recordAuditLog({
            action: 'GOODS_RECEIPT_CREATE',
            severity: 'INFO',
            entityType: 'GOODS_RECEIPT',
            entityId: created.receipt.id,
            summary: `اعتماد سند وارد مستلم #${created.receipt.receiptNumber} في (${warehouseBranch.name}) بعدد ${totalUnits} قطعة${purchaseId ? ` — مرتبط بفاتورة مشتريات #${linkedPurchase?.invoiceNumber || purchaseId}` : ' (وارد مباشر)'}`,
            details: {
                receiptNumber: created.receipt.receiptNumber,
                warehouseBranchId,
                purchaseId,
                nextPurchaseStatus: created.nextPurchaseStatus,
                itemsCount: created.receipt.items.length,
                totalUnits
            },
            auth,
            branchId: warehouseBranchId
        })

        return NextResponse.json(
            {
                ...created.receipt,
                nextPurchaseStatus: created.nextPurchaseStatus
            },
            { status: 201 }
        )
    } catch (error: any) {
        console.error('Error creating goods receipt:', error)
        return NextResponse.json(
            { error: error?.message || 'فشل اعتماد فاتورة الوارد المستلم' },
            { status: 500 }
        )
    }
}
