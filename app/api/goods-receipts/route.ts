export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { findOrCreateProductInBranch } from '@/lib/branchProduct'
import { productMatchKey, recomputePurchaseReceiptStatus } from '@/lib/goodsReceipt'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials } from '@/lib/logistics'
import { getUnitWeightKg } from '@/lib/tonnage'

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

        const [receipts, purchases, branches, recentTrips] = await Promise.all([
            prisma.goodsReceipt.findMany({
                where: receiptWhere,
                include: {
                    warehouseBranch: { select: { id: true, name: true, code: true } },
                    branch: { select: { id: true, name: true } },
                    supplierRel: { select: { id: true, name: true } },
                    purchase: { select: { id: true, invoiceNumber: true, supplier: true, total: true, createdAt: true } },
                    truckTrip: { select: { id: true, tripNumber: true, plateNumber: true, driverName: true, weightTons: true, agreedFreightCost: true } },
                    items: {
                        include: {
                            product: { select: { id: true, sku: true, name: true, quantity: true, thickness: true, type: true, weightPerUnit: true } }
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
                            product: { select: { id: true, sku: true, name: true, thickness: true, type: true, branchId: true, weightPerUnit: true } }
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
            prisma.branch.findMany({ orderBy: { id: 'asc' } }),
            prisma.truckTrip.findMany({
                include: {
                    destinationBranch: { select: { id: true, name: true } },
                    payments: true
                },
                orderBy: { departedAt: 'desc' },
                take: 100
            })
        ])

        const truckTrips = recentTrips.map(t => {
            const fin = computeTripFinancials(t)
            return {
                id: t.id,
                tripNumber: t.tripNumber,
                plateNumber: t.plateNumber,
                driverName: t.driverName,
                weightTons: t.weightTons,
                status: t.status,
                destinationBranchId: t.destinationBranchId,
                destinationBranch: t.destinationBranch,
                totalTripCostSDG: fin.totalTripCostSDG,
                totalPaidToDriverSDG: fin.totalPaidToDriverSDG
            }
        })

        // Build side-by-side reconciliation per purchase invoice
        const purchasesReconciliation = purchases.map(p => {
            const receivedByKey = new Map<string, { qty: number; scrapQty: number; productName: string; productId: number }>()
            for (const gr of p.goodsReceipts) {
                for (const gi of gr.items) {
                    const key = productMatchKey(gi.product, gi.productName)
                    const ex = receivedByKey.get(key)
                    if (ex) {
                        ex.qty += gi.receivedQuantity || 0
                        ex.scrapQty += gi.scrapQuantity || 0
                    } else {
                        receivedByKey.set(key, {
                            qty: gi.receivedQuantity || 0,
                            scrapQty: gi.scrapQuantity || 0,
                            productName: gi.productName,
                            productId: gi.productId
                        })
                    }
                }
            }

            const seenKeys = new Set<string>()
            const comparisonItems: Array<{
                productId: number
                sku: string | null
                productName: string
                orderedQuantity: number
                receivedQuantity: number
                scrapQuantity: number
                remainingQuantity: number
                variance: number
                status: 'MATCHED' | 'SHORTAGE' | 'OVERAGE' | 'PENDING' | 'EXTRA'
            }> = []

            for (const pi of p.items) {
                const key = productMatchKey(pi.product)
                seenKeys.add(key)
                const rec = receivedByKey.get(key)?.qty || 0
                const scrap = receivedByKey.get(key)?.scrapQty || 0
                const ord = pi.quantity || 0
                const variance = rec - ord
                const status =
                    rec === 0 && scrap === 0
                        ? 'PENDING'
                        : variance === 0 && scrap === 0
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
                    scrapQuantity: scrap,
                    remainingQuantity: Math.max(0, ord - (rec + scrap)),
                    variance,
                    status
                })
            }

            // Extra items received on truck that were NOT on the purchase invoice
            for (const [key, recObj] of Array.from(receivedByKey.entries())) {
                if (!seenKeys.has(key) && (recObj.qty > 0 || recObj.scrapQty > 0)) {
                    comparisonItems.push({
                        productId: recObj.productId,
                        sku: null,
                        productName: recObj.productName,
                        orderedQuantity: 0,
                        receivedQuantity: recObj.qty,
                        scrapQuantity: recObj.scrapQty,
                        remainingQuantity: 0,
                        variance: recObj.qty,
                        status: 'EXTRA'
                    })
                }
            }

            const orderedTotalQty = comparisonItems.reduce((s, it) => s + it.orderedQuantity, 0)
            const receivedTotalQty = comparisonItems.reduce((s, it) => s + it.receivedQuantity, 0)
            const scrapTotalQty = comparisonItems.reduce((s, it) => s + it.scrapQuantity, 0)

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
                scrapTotalQty,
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
            totalScrapUnits: receipts.reduce(
                (sum, r) => sum + r.items.reduce((s, it) => s + (it.scrapQuantity || 0), 0),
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
            truckTrips,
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
        const truckTripId = body.truckTripId ? parseInt(String(body.truckTripId), 10) : null
        const weighbridgeTons = Math.max(0, parseFloat(String(body.weighbridgeTons || '0')) || 0)
        let logisticsCostSDG = Math.max(0, parseFloat(String(body.logisticsCostSDG || '0')) || 0)
        const rawItems: any[] = Array.isArray(body.items) ? body.items : []
        const validItems = rawItems.filter(it => {
            if (!it || !it.productId) return false
            const rec = Math.max(0, parseInt(String(it.receivedQuantity || '0'), 10) || 0)
            const scr = Math.max(0, parseInt(String(it.scrapQuantity || '0'), 10) || 0)
            return rec > 0 || scr > 0
        })

        if (validItems.length === 0) {
            return NextResponse.json(
                { error: 'يرجى إدخال كمية مستلمة (سليمة أو إسكراب) أكبر من صفر لصنف واحد على الأقل' },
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

        let linkedTruck: any = null
        if (truckTripId) {
            linkedTruck = await prisma.truckTrip.findUnique({
                where: { id: truckTripId },
                include: { payments: true }
            })
            if (linkedTruck && logisticsCostSDG <= 0) {
                const fin = computeTripFinancials(linkedTruck)
                logisticsCostSDG = fin.totalTripCostSDG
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
                scrapQuantity: number
                variance: number
                notes: string | null
            }> = []

            let hasAnyVariance = false
            let totalScrapCount = 0
            let calculatedWeightKg = 0
            const wacCandidates: Array<{
                productId: number
                productName: string
                oldQty: number
                oldCostUSD: number
                oldTransportUSD: number
                recQty: number
                unitKg: number
                incomingCostUSD: number
            }> = []

            const liveRateRow = await tx.setting.findFirst({
                where: { exchangeRate: { gt: 0 } },
                select: { exchangeRate: true }
            })
            const liveUsdRate = liveRateRow?.exchangeRate || 1

            for (const item of validItems) {
                const srcProductId = parseInt(String(item.productId), 10)
                const recQty = Math.max(0, parseInt(String(item.receivedQuantity || '0'), 10) || 0)
                const scrapQty = Math.max(0, parseInt(String(item.scrapQuantity || '0'), 10) || 0)
                const ordQty = Math.max(0, parseInt(String(item.orderedQuantity || '0'), 10) || 0)
                const srcProd = await tx.product.findUnique({ where: { id: srcProductId } })
                if (!srcProd) {
                    throw new Error(`الصنف المحدد (#${srcProductId}) غير موجود`)
                }

                // Resolve exact product row in the destination warehouse branch & INCREMENT sellable stock by good qty ONLY!
                const targetProd = await findOrCreateProductInBranch(tx, srcProd, warehouseBranchId)
                const oldQty = Math.max(0, targetProd.quantity || 0)
                if (recQty > 0) {
                    await tx.product.update({
                        where: { id: targetProd.id },
                        data: { quantity: { increment: recQty } }
                    })
                }

                // Both good & scrap pieces physically rode on the truck and weighbridge
                const unitKg = getUnitWeightKg(targetProd) || getUnitWeightKg(srcProd)
                if (unitKg > 0) calculatedWeightKg += unitKg * (recQty + scrapQty)

                // Match purchase unit cost in USD (if linked to a purchase) for Weighted Average Cost (WAC)
                let incomingCostUSD = targetProd.purchasePriceUSD || 0
                if (linkedPurchase && Array.isArray(linkedPurchase.items)) {
                    const matchedPI = linkedPurchase.items.find(
                        (pi: any) =>
                            pi.productId === srcProductId ||
                            (pi.product?.name && pi.product.name === targetProd.name)
                    )
                    if (matchedPI) {
                        if (linkedPurchase.currency === 'USD' && matchedPI.purchasePriceCurrency > 0) {
                            incomingCostUSD = Number(matchedPI.purchasePriceCurrency)
                        } else if (matchedPI.price > 0 && liveUsdRate > 0) {
                            incomingCostUSD = Number((matchedPI.price / liveUsdRate).toFixed(4))
                        }
                    }
                }
                if (recQty > 0) {
                    wacCandidates.push({
                        productId: targetProd.id,
                        productName: targetProd.name,
                        oldQty,
                        oldCostUSD: targetProd.purchasePriceUSD || 0,
                        oldTransportUSD: targetProd.transportCostUSD || 0,
                        recQty,
                        unitKg,
                        incomingCostUSD
                    })
                }

                if (scrapQty > 0) {
                    totalScrapCount += scrapQty
                    hasAnyVariance = true
                }

                const variance = purchaseId ? recQty - ordQty : 0
                if (purchaseId && variance !== 0) hasAnyVariance = true

                receiptItemsCreate.push({
                    productId: targetProd.id,
                    productName: targetProd.name,
                    orderedQuantity: ordQty,
                    receivedQuantity: recQty,
                    scrapQuantity: scrapQty,
                    variance,
                    notes: item.notes?.trim() || null
                })
            }

            const calculatedWeightTons = Number((calculatedWeightKg / 1000).toFixed(4))
            const effectiveTons = weighbridgeTons > 0 ? weighbridgeTons : calculatedWeightTons
            const landedCostPerTonSDG =
                effectiveTons > 0 && logisticsCostSDG > 0
                    ? Math.round(logisticsCostSDG / effectiveTons)
                    : 0

            // Apply Weighted Average Landed Cost (WAC) update automatically to received products
            // Note: Product.purchasePriceUSD is per PIECE ($/unit), while Product.transportCostUSD is per TON ($/ton).
            const wacUpdates: Array<{
                productName: string
                oldCostUSD: number
                newCostUSD: number
                oldTransportPerTonUSD: number
                newTransportPerTonUSD: number
            }> = []
            const incomingTransportPerTonUSD =
                landedCostPerTonSDG > 0 && liveUsdRate > 0
                    ? Number((landedCostPerTonSDG / liveUsdRate).toFixed(2))
                    : 0

            for (const c of wacCandidates) {
                const denom = c.oldQty + c.recQty
                if (denom <= 0) continue

                const nextCostUSD =
                    c.incomingCostUSD > 0
                        ? Number((((c.oldQty * c.oldCostUSD) + (c.recQty * c.incomingCostUSD)) / denom).toFixed(4))
                        : c.oldCostUSD
                const nextTransportPerTonUSD =
                    incomingTransportPerTonUSD > 0
                        ? Number(
                              (((c.oldQty * c.oldTransportUSD) + (c.recQty * incomingTransportPerTonUSD)) / denom).toFixed(2)
                          )
                        : c.oldTransportUSD

                if (nextCostUSD !== c.oldCostUSD || nextTransportPerTonUSD !== c.oldTransportUSD) {
                    await tx.product.update({
                        where: { id: c.productId },
                        data: {
                            purchasePriceUSD: nextCostUSD,
                            transportCostUSD: nextTransportPerTonUSD
                        }
                    })
                    wacUpdates.push({
                        productName: c.productName,
                        oldCostUSD: Number(c.oldCostUSD.toFixed(2)),
                        newCostUSD: Number(nextCostUSD.toFixed(2)),
                        oldTransportPerTonUSD: Number(c.oldTransportUSD.toFixed(2)),
                        newTransportPerTonUSD: Number(nextTransportPerTonUSD.toFixed(2))
                    })
                }
            }

            const receipt = await tx.goodsReceipt.create({
                data: {
                    receiptNumber,
                    purchaseId,
                    truckTripId,
                    supplierId,
                    supplierName,
                    warehouseBranchId,
                    branchId: activeBranchId,
                    truckPlate: body.truckPlate?.trim() || linkedTruck?.plateNumber || null,
                    driverName: body.driverName?.trim() || linkedTruck?.driverName || null,
                    receivedBy: body.receivedBy?.trim() || auth?.displayName || null,
                    receivedAt: receivedAtDate,
                    calculatedWeightTons,
                    weighbridgeTons,
                    logisticsCostSDG,
                    landedCostPerTonSDG,
                    notes: body.notes?.trim() || null,
                    status: 'CONFIRMED',
                    createdById: auth?.userId ?? null,
                    createdByName: auth?.displayName ?? null,
                    items: { create: receiptItemsCreate }
                },
                include: {
                    warehouseBranch: { select: { id: true, name: true } },
                    purchase: { select: { id: true, invoiceNumber: true, supplier: true } },
                    truckTrip: { select: { id: true, tripNumber: true, plateNumber: true } },
                    items: { include: { product: { select: { id: true, name: true, quantity: true, weightPerUnit: true } } } }
                }
            })

            if (weighbridgeTons > 0 && calculatedWeightTons > 0 && Math.abs(weighbridgeTons - calculatedWeightTons) >= 0.05) {
                const diffTons = Number((weighbridgeTons - calculatedWeightTons).toFixed(3))
                await tx.notification.create({
                    data: {
                        title: `⚖️ تنبيه فرق ميزان — وارد مستلم #${receiptNumber}`,
                        message: `الوزن الحسابي للأصناف (${calculatedWeightTons.toFixed(3)} طن) مقابل وزن الميزان الفعلي (${weighbridgeTons.toFixed(3)} طن) — الفرق: ${diffTons > 0 ? '+' : ''}${diffTons} طن.`,
                        type: 'WARNING',
                        branchId: warehouseBranchId
                    }
                })
            }

            if (totalScrapCount > 0) {
                // Auto-post every scrap item into Scrap Inventory Ledger (ScrapMovement)
                const maxScrapNum = await tx.scrapMovement.aggregate({ _max: { movementNumber: true } })
                let nextScrapNum = (maxScrapNum._max.movementNumber || 0) + 1
                for (const rItem of receipt.items) {
                    if ((rItem.scrapQuantity || 0) > 0) {
                        const unitKg = getUnitWeightKg(rItem.product)
                        const scrapTons = unitKg > 0 ? Number(((unitKg * rItem.scrapQuantity) / 1000).toFixed(4)) : 0
                        await tx.scrapMovement.create({
                            data: {
                                movementNumber: nextScrapNum++,
                                type: 'RECEIPT_IN',
                                productId: rItem.productId,
                                productName: rItem.productName,
                                quantity: rItem.scrapQuantity,
                                weightTons: scrapTons,
                                supplierId,
                                supplierName,
                                goodsReceiptId: receipt.id,
                                notes: `إسكراب وارد من فاتورة استلام #${receiptNumber}`,
                                branchId: warehouseBranchId,
                                createdById: auth?.userId ?? null,
                                createdByName: auth?.displayName ?? null,
                                date: receivedAtDate
                            }
                        })
                    }
                }

                await tx.notification.create({
                    data: {
                        title: `تنبيه إسكراب / تالف — فاتورة استلام #${receiptNumber}`,
                        message: `تم تسجيل عدد (${totalScrapCount}) قطعة إسكراب في مخزن الإسكراب ضمن فاتورة الاستلام #${receiptNumber} في (${warehouseBranch.name}).`,
                        type: 'WARNING',
                        branchId: warehouseBranchId
                    }
                })
            }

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

            return { receipt, nextPurchaseStatus, wacUpdates }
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
                nextPurchaseStatus: created.nextPurchaseStatus,
                wacUpdates: created.wacUpdates || []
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
