export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { productMatchKey } from '@/lib/goodsReceipt'
import {
    buildScrapProductName,
    clampDamagePercent,
    computeScrapSellingPriceSDG,
    isScrapProductLike,
    resolveUnitPurchasePriceUSD,
    stripScrapPrefix,
    syncScrapWarehouseStock
} from '@/lib/scrapStock'
import { getUnitWeightKg } from '@/lib/tonnage'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const targetBranchIds =
            branchParam && branchParam !== 'ALL'
                ? (() => {
                      const bid = parseInt(branchParam, 10)
                      return !isNaN(bid) && auth.tenantBranchIds.includes(bid) ? [bid] : auth.tenantBranchIds
                  })()
                : auth.tenantBranchIds

        const [branchSettings, receiptScrapItems, allProductsInBranches] = await Promise.all([
            prisma.setting.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { branchId: true, exchangeRate: true }
            }),
            prisma.goodsReceiptItem.findMany({
                where: {
                    scrapQuantity: { gt: 0 },
                    receipt: { warehouseBranchId: { in: targetBranchIds } }
                },
                include: {
                    product: {
                        select: {
                            id: true,
                            sku: true,
                            name: true,
                            price: true,
                            purchasePriceUSD: true,
                            transportCostUSD: true,
                            weightPerUnit: true,
                            length: true,
                            thickness: true,
                            width: true
                        }
                    },
                    receipt: {
                        select: {
                            id: true,
                            receiptNumber: true,
                            receivedAt: true,
                            supplierName: true,
                            truckPlate: true,
                            warehouseBranchId: true,
                            warehouseBranch: { select: { id: true, name: true } },
                            purchase: {
                                select: {
                                    id: true,
                                    invoiceNumber: true,
                                    currency: true,
                                    currencyRate: true,
                                    items: {
                                        select: {
                                            productId: true,
                                            price: true,
                                            purchasePriceCurrency: true,
                                            sellingPrice: true,
                                            product: { select: { id: true, sku: true, name: true } }
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
                orderBy: { id: 'desc' },
                take: 250
            }),
            prisma.product.findMany({
                where: { branchId: { in: targetBranchIds } },
                include: {
                    category: { select: { id: true, name: true } },
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ quantity: 'desc' }, { name: 'asc' }]
            })
        ])

        const activeRateSetting =
            branchSettings.find(s => s.branchId === auth.activeBranchId && (s.exchangeRate || 0) > 0) ||
            branchSettings.find(s => (s.exchangeRate || 0) > 0)
        const usdRate = Number(activeRateSetting?.exchangeRate || 0)

        // Helper: resolve exact Purchase Invoice unit USD cost for a receipt scrap item
        const resolveReceiptScrapPurchaseUSD = (gi: any): number => {
            const purch = gi.receipt?.purchase
            const matchedPi = purch?.items?.find(
                (pi: any) =>
                    pi.productId === gi.productId ||
                    productMatchKey(pi.product) === productMatchKey(gi.product, gi.productName)
            )
            return resolveUnitPurchasePriceUSD({
                purchaseCurrency: purch?.currency,
                purchaseCurrencyRate: purch?.currencyRate,
                purchaseItemPriceSDG: matchedPi?.price,
                purchaseItemPriceCurrency: matchedPi?.purchasePriceCurrency,
                fallbackProductUSD: gi.product?.purchasePriceUSD,
                branchUsdRate: usdRate
            })
        }

        // Index latest receipt purchase price per (branchId + scrapName)
        const latestPurchaseUsdByScrapKey = new Map<string, number>()
        const latestBasePriceByScrapKey = new Map<string, number>()

        // 1. Retroactively backfill any historical receipt scrap that wasn't synced into Scrap Warehouse products yet
        if (receiptScrapItems.length > 0) {
            const groupedByBranchAndName = new Map<
                string,
                {
                    branchId: number
                    sourceProd: {
                        name: string
                        sku?: string | null
                        price?: number | null
                        purchasePriceUSD?: number | null
                        transportCostUSD?: number | null
                        weightPerUnit?: number | null
                        length?: number | null
                        thickness?: number | null
                        width?: number | null
                    }
                    totalScrap: number
                    exactPurchaseUSD: number
                    damagePercent: number
                }
            >()

            for (const gi of receiptScrapItems) {
                const bId = gi.receipt.warehouseBranchId
                const baseName = gi.product?.name || gi.productName
                const scrapName = buildScrapProductName(baseName)
                const key = `${bId}:${scrapName.toLowerCase()}`
                const exactUsd = resolveReceiptScrapPurchaseUSD(gi)
                if (exactUsd > 0 && !latestPurchaseUsdByScrapKey.has(key)) {
                    latestPurchaseUsdByScrapKey.set(key, exactUsd)
                }
                const basePrice = Number(gi.product?.price || 0)
                if (basePrice > 0 && !latestBasePriceByScrapKey.has(key)) {
                    latestBasePriceByScrapKey.set(key, basePrice)
                }

                const cur = groupedByBranchAndName.get(key)
                if (cur) {
                    cur.totalScrap += gi.scrapQuantity || 0
                } else {
                    groupedByBranchAndName.set(key, {
                        branchId: bId,
                        sourceProd: {
                            name: baseName,
                            sku: gi.product?.sku ?? null,
                            price: gi.product?.price ?? 0,
                            purchasePriceUSD: exactUsd || gi.product?.purchasePriceUSD || 0,
                            transportCostUSD: gi.product?.transportCostUSD ?? 0,
                            weightPerUnit: gi.product?.weightPerUnit ?? null,
                            length: gi.product?.length ?? null,
                            thickness: gi.product?.thickness ?? null,
                            width: gi.product?.width ?? null
                        },
                        totalScrap: gi.scrapQuantity || 0,
                        exactPurchaseUSD: exactUsd,
                        damagePercent: clampDamagePercent(gi.damagePercent)
                    })
                }
            }

            const existingKeySet = new Set(
                allProductsInBranches
                    .filter(p => isScrapProductLike(p))
                    .map(p => `${p.branchId}:${p.name.trim().toLowerCase()}`)
            )

            let createdAny = false
            for (const entry of Array.from(groupedByBranchAndName.values())) {
                const expectedName = buildScrapProductName(entry.sourceProd.name).toLowerCase()
                const key = `${entry.branchId}:${expectedName}`
                if (!existingKeySet.has(key) && entry.totalScrap > 0) {
                    await syncScrapWarehouseStock(prisma, entry.sourceProd, entry.branchId, entry.totalScrap, {
                        purchasePriceUSD: entry.exactPurchaseUSD,
                        transportCostUSD: entry.sourceProd.transportCostUSD ?? 0,
                        baseSellingPriceSDG: entry.sourceProd.price ?? 0,
                        damagePercent: entry.damagePercent
                    }).catch(() => {})
                    existingKeySet.add(key)
                    createdAny = true
                }
            }

            if (createdAny) {
                const reloaded = await prisma.product.findMany({
                    where: { branchId: { in: targetBranchIds } },
                    include: {
                        category: { select: { id: true, name: true } },
                        branch: { select: { id: true, name: true } }
                    },
                    orderBy: [{ quantity: 'desc' }, { name: 'asc' }]
                })
                allProductsInBranches.length = 0
                allProductsInBranches.push(...reloaded)
            }
        }

        // Index non-scrap parent products by (branchId:name) and (branchId:sku) so scrap can always look up parent normal selling price & purchase cost
        const nonScrapProducts = allProductsInBranches.filter(p => !isScrapProductLike(p))
        const parentByBranchName = new Map<string, (typeof nonScrapProducts)[number]>()
        const parentByNameGlobal = new Map<string, (typeof nonScrapProducts)[number]>()
        const parentByBranchSku = new Map<string, (typeof nonScrapProducts)[number]>()
        for (const p of nonScrapProducts) {
            const normName = p.name.trim().toLowerCase()
            parentByBranchName.set(`${p.branchId}:${normName}`, p)
            if (!parentByNameGlobal.has(normName)) parentByNameGlobal.set(normName, p)
            if (p.sku?.trim()) {
                parentByBranchSku.set(`${p.branchId}:${p.sku.trim().toUpperCase()}`, p)
            }
        }

        const rawScrapProducts = allProductsInBranches.filter(p => isScrapProductLike(p))
        const scrapProducts: any[] = []

        for (const p of rawScrapProducts) {
            const baseName = stripScrapPrefix(p.name).toLowerCase()
            const baseSku = p.sku?.trim().toUpperCase().replace(/^SCRAP-/, '') || ''
            const parentProd =
                (baseSku ? parentByBranchSku.get(`${p.branchId}:${baseSku}`) : null) ||
                parentByBranchName.get(`${p.branchId}:${baseName}`) ||
                parentByNameGlobal.get(baseName) ||
                null

            const scrapKey = `${p.branchId}:${p.name.trim().toLowerCase()}`
            const receiptPurchaseUSD = latestPurchaseUsdByScrapKey.get(scrapKey) || 0
            let effectivePurchaseUSD = Number(p.purchasePriceUSD || 0)

            // Retroactively sync purchasePriceUSD onto legacy scrap items that were stored as 0
            if (effectivePurchaseUSD <= 0) {
                const resolved = receiptPurchaseUSD || Number(parentProd?.purchasePriceUSD || 0)
                if (resolved > 0) {
                    effectivePurchaseUSD = resolved
                    await prisma.product
                        .update({
                            where: { id: p.id },
                            data: { purchasePriceUSD: resolved }
                        })
                        .catch(() => {})
                }
            }

            const purchaseCostSDG = effectivePurchaseUSD > 0 && usdRate > 0 ? Math.round(effectivePurchaseUSD * usdRate) : 0
            const parentPriceSDG =
                Number(parentProd?.price || 0) ||
                latestBasePriceByScrapKey.get(scrapKey) ||
                purchaseCostSDG
            const dmgPct = clampDamagePercent(p.damagePercent)
            const suggestedPriceSDG = dmgPct > 0 && parentPriceSDG > 0 ? computeScrapSellingPriceSDG(parentPriceSDG, dmgPct) : 0
            const unitKg = getUnitWeightKg(p)
            const weightTons = Number(((unitKg * (p.quantity || 0)) / 1000).toFixed(3))
            const unitProfitOrLossSDG =
                (p.price || 0) > 0 && purchaseCostSDG > 0 ? Math.round((p.price || 0) - purchaseCostSDG) : 0

            scrapProducts.push({
                ...p,
                purchasePriceUSD: effectivePurchaseUSD,
                damagePercent: dmgPct,
                weightTons,
                parentPriceSDG,
                parentPurchasePriceUSD: Number(parentProd?.purchasePriceUSD || receiptPurchaseUSD || effectivePurchaseUSD),
                purchaseCostSDG,
                suggestedPriceSDG,
                unitProfitOrLossSDG
            })
        }

        const totalUnits = scrapProducts.reduce((s, p) => s + (p.quantity || 0), 0)
        const totalTons = Number(scrapProducts.reduce((s, p) => s + (p.weightTons || 0), 0).toFixed(3))
        const totalValueSDG = Math.round(scrapProducts.reduce((s, p) => s + (p.quantity || 0) * (p.price || 0), 0))
        const totalCostUSD = Number(
            scrapProducts.reduce((s, p) => s + (p.quantity || 0) * (p.purchasePriceUSD || 0), 0).toFixed(2)
        )
        const totalCostSDG = Math.round(
            scrapProducts.reduce((s, p) => s + (p.quantity || 0) * (p.purchaseCostSDG || 0), 0)
        )
        const unappraisedCount = scrapProducts.filter(p => (p.quantity || 0) > 0 && ((p.price || 0) <= 0 || (p.damagePercent || 0) <= 0)).length

        return NextResponse.json({
            usdRate,
            scrapProducts,
            receiptScrapLog: receiptScrapItems.map(gi => ({
                id: gi.id,
                receiptId: gi.receipt.id,
                receiptNumber: gi.receipt.receiptNumber,
                receivedAt: gi.receipt.receivedAt,
                supplierName: gi.receipt.supplierName,
                truckPlate: gi.receipt.truckPlate,
                warehouseBranchId: gi.receipt.warehouseBranchId,
                warehouseBranchName: gi.receipt.warehouseBranch?.name || '',
                purchaseInvoice: gi.receipt.purchase?.invoiceNumber || (gi.receipt.purchase?.id ? `#${gi.receipt.purchase.id}` : null),
                productName: gi.product?.name || gi.productName,
                scrapQuantity: gi.scrapQuantity,
                damagePercent: clampDamagePercent(gi.damagePercent),
                unitPurchasePriceUSD: resolveReceiptScrapPurchaseUSD(gi),
                notes: gi.notes
            })),
            totals: {
                itemsCount: scrapProducts.length,
                totalUnits,
                totalTons,
                totalValueSDG,
                totalCostUSD,
                totalCostSDG,
                unappraisedCount
            }
        })
    } catch (error) {
        console.error('Error fetching warehouse scrap:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات مخزن الإسكراب والتالف' }, { status: 500 })
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json()
        const productId = parseInt(String(body.productId || ''), 10)
        if (isNaN(productId)) {
            return NextResponse.json({ error: 'معرف صنف الإسكراب غير صالح' }, { status: 400 })
        }

        const existing = await prisma.product.findUnique({
            where: { id: productId },
            include: { category: { select: { id: true, name: true } } }
        })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }
        if (!isScrapProductLike(existing)) {
            return NextResponse.json({ error: 'هذا الإجراء مخصص لأصناف مخزن الإسكراب والتالف فقط' }, { status: 400 })
        }

        const damagePercent = clampDamagePercent(body.damagePercent)
        const sellingPriceSDG = Math.max(0, Math.round(Number(body.sellingPriceSDG || 0)))
        const updateData: any = {
            damagePercent,
            price: sellingPriceSDG
        }
        if (body.purchasePriceUSD !== undefined && body.purchasePriceUSD !== '' && Number(body.purchasePriceUSD) >= 0) {
            updateData.purchasePriceUSD = Number(body.purchasePriceUSD)
        }

        const updated = await prisma.product.update({
            where: { id: productId },
            data: updateData
        })

        const reasonNote = body.notes?.trim() ? ` — ملاحظة: ${body.notes.trim()}` : ''
        await recordAuditLog({
            action: 'APPRAISE_SCRAP_PRICE',
            severity: 'INFO',
            entityType: 'PRODUCT',
            entityId: updated.id,
            summary: `تقييم ضرر وتسعير إسكراب (${updated.name}): درجة الضرر ${damagePercent}% | سعر الشراء $${updated.purchasePriceUSD} | سعر البيع ${updated.price.toLocaleString()} ج.س${reasonNote} بواسطة (${auth!.displayName})`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ product: updated })
    } catch (error) {
        console.error('Error appraising scrap price:', error)
        return NextResponse.json({ error: 'تعذر حفظ تقييم الضرر وسعر الإسكراب' }, { status: 500 })
    }
}
