export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { findOrCreateProductInBranch } from '@/lib/branchProduct'
import { productMatchKey, recomputePurchaseReceiptStatus } from '@/lib/goodsReceipt'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials } from '@/lib/logistics'
import { getUnitWeightKg } from '@/lib/tonnage'
import {
    clampDamagePercent,
    resolveUnitPurchasePriceUSD,
    syncScrapWarehouseStock
} from '@/lib/scrapStock'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const activeBranchId = auth.activeBranchId
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')

        const receiptWhere: any = { warehouseBranchId: { in: auth.tenantBranchIds } }
        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) receiptWhere.warehouseBranchId = bId
        } else if (auth.role === 'WAREHOUSE' && !branchParam) {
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
                where: { branchId: { in: auth.tenantBranchIds } },
                include: {
                    branch: { select: { id: true, name: true } },
                    items: {
                        include: {
                            product: { select: { id: true, sku: true, name: true, thickness: true, type: true, branchId: true, weightPerUnit: true, price: true, purchasePriceUSD: true } }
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
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.truckTrip.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                include: {
                    destinationBranch: { select: { id: true, name: true } },
                    payments: true,
                    goodsReceipts: { select: { id: true, receiptNumber: true } }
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
                purchaseId: t.purchaseId,
                goodsReceiptsCount: t.goodsReceipts.length,
                existingReceiptNumber: t.goodsReceipts[0]?.receiptNumber ?? null,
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
                unitPurchasePriceUSD: number
                referenceSellingPriceSDG: number
                status: 'MATCHED' | 'SHORTAGE' | 'OVERAGE' | 'PENDING' | 'EXTRA'
            }> = []

            for (const pi of p.items) {
                const key = productMatchKey(pi.product)
                seenKeys.add(key)
                const rec = receivedByKey.get(key)?.qty || 0
                const scrap = receivedByKey.get(key)?.scrapQty || 0
                const ord = pi.quantity || 0
                const variance = rec - ord
                const unitPurchasePriceUSD = resolveUnitPurchasePriceUSD({
                    purchaseCurrency: p.currency,
                    purchaseCurrencyRate: p.currencyRate,
                    purchaseItemPriceSDG: pi.price,
                    purchaseItemPriceCurrency: pi.purchasePriceCurrency,
                    fallbackProductUSD: pi.product?.purchasePriceUSD,
                    branchUsdRate: p.currency === 'USD' ? p.currencyRate : 0
                })
                const referenceSellingPriceSDG =
                    (pi.sellingPrice && pi.sellingPrice > 0 ? pi.sellingPrice : pi.product?.price || 0)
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
                    unitPurchasePriceUSD,
                    referenceSellingPriceSDG,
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
                        unitPurchasePriceUSD: 0,
                        referenceSellingPriceSDG: 0,
                        status: 'EXTRA'
                    })
                }
            }

            const orderedTotalQty = comparisonItems.reduce((s, it) => s + it.orderedQuantity, 0)
            const receivedTotalQty = comparisonItems.reduce((s, it) => s + it.receivedQuantity, 0)
            const scrapTotalQty = comparisonItems.reduce((s, it) => s + it.scrapQuantity, 0)
            const remainingTotalQty = comparisonItems.reduce((s, it) => s + (it.remainingQuantity || 0), 0)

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
                remainingTotalQty,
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
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const body = await request.json()

        const parsedWh = body.warehouseBranchId ? parseInt(String(body.warehouseBranchId), 10) : activeBranchId
        const warehouseBranchId = auth!.tenantBranchIds.includes(parsedWh) ? parsedWh : activeBranchId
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
                    items: { include: { product: { select: { id: true, sku: true, name: true } } } },
                    goodsReceipts: {
                        include: {
                            items: { include: { product: { select: { id: true, sku: true, name: true } } } }
                        }
                    }
                }
            })
            if (!linkedPurchase || !auth!.tenantBranchIds.includes(linkedPurchase.branchId)) {
                return NextResponse.json({ error: 'فاتورة المشتريات المرتبطة غير موجودة' }, { status: 404 })
            }

            // Anti-duplication & over-receiving guard: compute already-received (good + scrap) per product key
            const orderedByKey = new Map<string, { qty: number; name: string }>()
            for (const pi of linkedPurchase.items) {
                const key = productMatchKey(pi.product)
                const cur = orderedByKey.get(key)
                orderedByKey.set(key, {
                    qty: (cur?.qty || 0) + (pi.quantity || 0),
                    name: pi.product?.name || `صنف #${pi.productId}`
                })
            }
            const accountedByKey = new Map<string, number>()
            for (const gr of linkedPurchase.goodsReceipts || []) {
                for (const gi of gr.items || []) {
                    const key = productMatchKey(gi.product, gi.productName)
                    accountedByKey.set(
                        key,
                        (accountedByKey.get(key) || 0) + (gi.receivedQuantity || 0) + (gi.scrapQuantity || 0)
                    )
                }
            }

            let totalRemainingOnPO = 0
            for (const [k, info] of Array.from(orderedByKey.entries())) {
                totalRemainingOnPO += Math.max(0, info.qty - (accountedByKey.get(k) || 0))
            }

            const existingReceiptNums = (linkedPurchase.goodsReceipts || [])
                .map((g: any) => `#${g.receiptNumber}`)
                .join('، ')
            if (linkedPurchase.receiptStatus === 'RECEIVED' || totalRemainingOnPO <= 0) {
                return NextResponse.json(
                    {
                        error: `فاتورة المشتريات #${linkedPurchase.invoiceNumber || linkedPurchase.id} تم استلامها بالكامل مسبقاً (${existingReceiptNums || 'مستلمة'}) ولا يمكن استلامها مرة أخرى لمنع تكرار المخزون!`,
                        code: 'PURCHASE_ALREADY_RECEIVED'
                    },
                    { status: 409 }
                )
            }

            // Check per-item over-receiving
            const reqProdIds = validItems.map(it => parseInt(String(it.productId), 10)).filter(n => !isNaN(n))
            const reqProds = await prisma.product.findMany({
                where: { id: { in: reqProdIds } },
                select: { id: true, sku: true, name: true }
            })
            const reqProdById = new Map(reqProds.map(p => [p.id, p]))
            const submittingByKey = new Map<string, { qty: number; name: string }>()
            for (const item of validItems) {
                const pid = parseInt(String(item.productId), 10)
                const pObj = reqProdById.get(pid)
                const key = productMatchKey(pObj)
                const qty =
                    Math.max(0, parseInt(String(item.receivedQuantity || '0'), 10) || 0) +
                    Math.max(0, parseInt(String(item.scrapQuantity || '0'), 10) || 0)
                const cur = submittingByKey.get(key)
                submittingByKey.set(key, {
                    qty: (cur?.qty || 0) + qty,
                    name: pObj?.name || `صنف #${pid}`
                })
            }

            for (const [key, sub] of Array.from(submittingByKey.entries())) {
                const ordInfo = orderedByKey.get(key)
                if (ordInfo && ordInfo.qty > 0) {
                    const prevAcc = accountedByKey.get(key) || 0
                    const allowedRem = Math.max(0, ordInfo.qty - prevAcc)
                    if (sub.qty > allowedRem) {
                        return NextResponse.json(
                            {
                                error: `الكمية المدخلة (${sub.qty}) للصنف (${sub.name}) تتجاوز المتبقي من فاتورة المشتريات #${linkedPurchase.invoiceNumber || linkedPurchase.id} — المتبقي المسموح استلامه هو (${allowedRem}) فقط (المطلوب: ${ordInfo.qty}، المستلم/الإسكراب سابقاً: ${prevAcc}).`,
                                code: 'PURCHASE_OVER_RECEIPT'
                            },
                            { status: 409 }
                        )
                    }
                }
            }
        }

        let linkedTruck: any = null
        if (truckTripId) {
            linkedTruck = await prisma.truckTrip.findUnique({
                where: { id: truckTripId },
                include: {
                    payments: true,
                    goodsReceipts: { select: { id: true, receiptNumber: true } }
                }
            })
            if (linkedTruck && !auth!.tenantBranchIds.includes(linkedTruck.branchId)) {
                return NextResponse.json({ error: 'رحلة العربة المحددة غير موجودة' }, { status: 404 })
            }
            if (linkedTruck && linkedTruck.goodsReceipts && linkedTruck.goodsReceipts.length > 0) {
                return NextResponse.json(
                    {
                        error: `رحلة العربة #${linkedTruck.tripNumber} (${linkedTruck.plateNumber}) تم اعتماد سند وارد مستلم لها مسبقاً (#${linkedTruck.goodsReceipts[0].receiptNumber}) ولا يمكن استلام نفس الرحلة مرتين!`,
                        code: 'TRUCK_TRIP_ALREADY_RECEIVED'
                    },
                    { status: 409 }
                )
            }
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
                where: { warehouseBranchId: { in: auth!.tenantBranchIds } },
                _max: { receiptNumber: true }
            })
            const receiptNumber = (maxNum._max.receiptNumber || 0) + 1

            const receiptItemsCreate: Array<{
                productId: number
                productName: string
                orderedQuantity: number
                receivedQuantity: number
                scrapQuantity: number
                damagePercent: number
                variance: number
                notes: string | null
            }> = []

            let hasAnyVariance = false
            let totalScrapCount = 0
            let calculatedWeightKg = 0
            const touchedTargetProductIds: number[] = []
            const touchedScrapProductIds: number[] = []

            const branchSetting = await tx.setting.findFirst({
                where: { branchId: { in: [warehouseBranchId, activeBranchId] } },
                select: { exchangeRate: true }
            })
            const usdRate = Number(branchSetting?.exchangeRate || 0)

            // Index linked purchase items by productMatchKey so scrap inherits exact Purchase Invoice cost!
            const purchaseItemByKey = new Map<string, any>()
            if (linkedPurchase?.items) {
                for (const pi of linkedPurchase.items) {
                    purchaseItemByKey.set(productMatchKey(pi.product), pi)
                }
            }

            for (const item of validItems) {
                const srcProductId = parseInt(String(item.productId), 10)
                const recQty = Math.max(0, parseInt(String(item.receivedQuantity || '0'), 10) || 0)
                const scrapQty = Math.max(0, parseInt(String(item.scrapQuantity || '0'), 10) || 0)
                const ordQty = Math.max(0, parseInt(String(item.orderedQuantity || '0'), 10) || 0)
                const itemDamagePct = scrapQty > 0 ? clampDamagePercent(item.damagePercent) : 0
                const customScrapSaleSDG = Math.max(0, parseFloat(String(item.scrapSellingPriceSDG || '0')) || 0)
                const srcProd = await tx.product.findUnique({ where: { id: srcProductId } })
                if (!srcProd || !auth!.tenantBranchIds.includes(srcProd.branchId)) {
                    throw new Error(`الصنف المحدد (#${srcProductId}) غير موجود`)
                }

                // 1. Resolve exact product row in the destination warehouse branch & INCREMENT sellable stock by good qty ONLY
                const targetProd = await findOrCreateProductInBranch(tx, srcProd, warehouseBranchId)
                if (recQty > 0) {
                    await tx.product.update({
                        where: { id: targetProd.id },
                        data: { quantity: { increment: recQty } }
                    })
                    touchedTargetProductIds.push(targetProd.id)
                }

                // 2. Sync received scrap pieces directly into «مخزن الإسكراب والتالف» inside this branch,
                //    inheriting exact Purchase Invoice unit cost & pricing by estimated damage degree!
                if (scrapQty > 0) {
                    const matchedPi = purchaseItemByKey.get(productMatchKey(targetProd)) || purchaseItemByKey.get(productMatchKey(srcProd))
                    const exactPurchaseUSD = resolveUnitPurchasePriceUSD({
                        purchaseCurrency: linkedPurchase?.currency,
                        purchaseCurrencyRate: linkedPurchase?.currencyRate,
                        purchaseItemPriceSDG: matchedPi?.price,
                        purchaseItemPriceCurrency: matchedPi?.purchasePriceCurrency,
                        fallbackProductUSD: targetProd.purchasePriceUSD || srcProd.purchasePriceUSD,
                        branchUsdRate: usdRate
                    })
                    const refBaseSellingSDG =
                        (matchedPi?.sellingPrice && matchedPi.sellingPrice > 0
                            ? matchedPi.sellingPrice
                            : targetProd.price || srcProd.price || (exactPurchaseUSD > 0 && usdRate > 0 ? Math.round(exactPurchaseUSD * usdRate) : 0))

                    const scrapProd = await syncScrapWarehouseStock(tx, targetProd, warehouseBranchId, scrapQty, {
                        purchasePriceUSD: exactPurchaseUSD,
                        transportCostUSD: targetProd.transportCostUSD ?? 0,
                        baseSellingPriceSDG: refBaseSellingSDG,
                        damagePercent: itemDamagePct,
                        customSellingPriceSDG: customScrapSaleSDG > 0 ? customScrapSaleSDG : undefined
                    })
                    if (scrapProd?.id) touchedScrapProductIds.push(scrapProd.id)
                }

                // Both good & scrap pieces physically rode on the truck and weighbridge
                const unitKg = getUnitWeightKg(targetProd) || getUnitWeightKg(srcProd)
                if (unitKg > 0) calculatedWeightKg += unitKg * (recQty + scrapQty)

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
                    damagePercent: itemDamagePct,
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

            // Dynamically update product transportCostUSD from actual landed logistics cost per ton (when available)
            const allLandedCostProductIds = [...touchedTargetProductIds, ...touchedScrapProductIds]
            if (landedCostPerTonSDG > 0 && allLandedCostProductIds.length > 0 && usdRate > 0) {
                const realTransportUSD = Math.round((landedCostPerTonSDG / usdRate) * 100) / 100
                await tx.product.updateMany({
                    where: { id: { in: allLandedCostProductIds } },
                    data: { transportCostUSD: realTransportUSD }
                })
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
                await tx.notification.create({
                    data: {
                        title: `⚠️ إضافة إسكراب / تالف إلى مخزن الإسكراب — سند #${receiptNumber}`,
                        message: `تم قيد (${totalScrapCount}) قطعة إسكراب / تالف ضمن سند الوارد #${receiptNumber} وإضافتها تلقائياً إلى «مخزن الإسكراب والتالف» بفرع (${warehouseBranch.name}) مفصولة عن المخزون السليم.`,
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
