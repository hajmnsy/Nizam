export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { computeProductLandedCost } from '@/lib/costing'

type AbcClass = 'A' | 'B' | 'C'

interface AbcAssignItem {
    revenue: number
    revenueSharePct?: number
    cumulativeSharePct?: number
    abcClass?: AbcClass
}

function assignAbcClassification<T extends AbcAssignItem>(items: T[]): Array<T & { revenueSharePct: number; cumulativeSharePct: number; abcClass: AbcClass }> {
    const sorted = [...items].sort((a, b) => b.revenue - a.revenue)
    const totalRev = sorted.reduce((s, i) => s + Math.max(0, i.revenue), 0)
    let cumulative = 0

    return sorted.map((item, idx) => {
        const prevCumPct = totalRev > 0 ? (cumulative / totalRev) * 100 : 0
        cumulative += Math.max(0, item.revenue)
        const sharePct = totalRev > 0 ? Number(((Math.max(0, item.revenue) / totalRev) * 100).toFixed(1)) : 0
        const cumPct = totalRev > 0 ? Number(((cumulative / totalRev) * 100).toFixed(1)) : 0

        let abcClass: AbcClass = 'C'
        if (idx === 0 || prevCumPct < 80) {
            abcClass = 'A'
        } else if (prevCumPct < 95) {
            abcClass = 'B'
        }
        return {
            ...item,
            revenueSharePct: sharePct,
            cumulativeSharePct: cumPct,
            abcClass
        }
    })
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive') && !hasPermission(auth, 'canViewCostsAndProfit')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض تحليل الربحية' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const period = String(searchParams.get('period') || 'ALL').toUpperCase()

        const parsedBranch =
            branchParam &&
            branchParam !== 'ALL' &&
            !isNaN(parseInt(branchParam, 10)) &&
            isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const targetBranchIds = parsedBranch ? [parsedBranch] : auth.tenantBranchIds

        const now = new Date()
        let startDate: Date | null = null
        if (period === '30D') startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        else if (period === '90D') startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
        else if (period === 'YTD') startDate = new Date(now.getFullYear(), 0, 1)

        const dateFilter = startDate ? { gte: startDate } : undefined

        const [branches, settings, sales, returns, expenses] = await Promise.all([
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.setting.findMany({
                where: { branchId: { in: targetBranchIds } },
                select: { branchId: true, exchangeRate: true, minProfitMargin: true, targetNetProfitMargin: true }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    status: { not: 'QUOTATION' },
                    ...(dateFilter ? { createdAt: dateFilter } : {})
                },
                select: {
                    id: true,
                    total: true,
                    discount: true,
                    saleExchangeRate: true,
                    customerId: true,
                    customer: true,
                    branchId: true,
                    createdAt: true,
                    branch: { select: { name: true } },
                    items: {
                        select: {
                            productId: true,
                            quantity: true,
                            price: true,
                            unitCostUSD: true,
                            transportCostUSD: true,
                            exchangeRateAtSale: true,
                            product: {
                                select: {
                                    id: true,
                                    sku: true,
                                    name: true,
                                    purchasePriceUSD: true,
                                    transportCostUSD: true,
                                    weightPerUnit: true,
                                    thickness: true,
                                    width: true,
                                    length: true,
                                    category: { select: { id: true, name: true } }
                                }
                            }
                        }
                    }
                }
            }),
            prisma.saleReturn.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    ...(dateFilter ? { createdAt: dateFilter } : {})
                },
                select: { totalRefund: true, branchId: true }
            }),
            prisma.expense.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    ...(dateFilter ? { date: dateFilter } : {})
                },
                select: { amount: true, branchId: true, supplierId: true, category: true }
            })
        ])

        const defaultUsdRate = settings.find(s => (s.exchangeRate || 0) > 0)?.exchangeRate || 1
        const minMarginThreshold = settings[0]?.minProfitMargin || 10

        const productAgg = new Map<
            number,
            {
                productId: number
                sku: string | null
                productName: string
                categoryName: string
                unitsSold: number
                revenue: number
                cogs: number
                invoicesCount: number
            }
        >()

        const customerAgg = new Map<
            string,
            {
                customerKey: string
                customerId: number | null
                customerName: string
                invoicesCount: number
                unitsSold: number
                revenue: number
                cogs: number
            }
        >()

        const categoryAgg = new Map<
            string,
            {
                categoryName: string
                skuCount: Set<number>
                unitsSold: number
                revenue: number
                cogs: number
            }
        >()

        const branchAgg = new Map<
            number,
            {
                branchId: number
                branchName: string
                invoicesCount: number
                revenue: number
                returns: number
                cogs: number
                opex: number
            }
        >()

        for (const b of branches) {
            if (!parsedBranch || b.id === parsedBranch) {
                branchAgg.set(b.id, {
                    branchId: b.id,
                    branchName: b.name,
                    invoicesCount: 0,
                    revenue: 0,
                    returns: 0,
                    cogs: 0,
                    opex: 0
                })
            }
        }

        let grossRevenueTotal = 0
        let totalCogsAll = 0

        for (const sale of sales) {
            const custName = (sale.customer || 'عميل نقدي').trim() || 'عميل نقدي'
            const custKey = sale.customerId ? `ID_${sale.customerId}` : `NAME_${custName}`
            const custEntry = customerAgg.get(custKey) || {
                customerKey: custKey,
                customerId: sale.customerId || null,
                customerName: custName,
                invoicesCount: 0,
                unitsSold: 0,
                revenue: 0,
                cogs: 0
            }
            custEntry.invoicesCount += 1

            const brEntry = branchAgg.get(sale.branchId)
            if (brEntry) brEntry.invoicesCount += 1

            // Allocate invoice discount proportionally across line items
            const rawLinesSum = sale.items.reduce((s, it) => s + (it.price || 0) * (it.quantity || 0), 0)
            const discountFactor =
                rawLinesSum > 0 && (sale.discount || 0) > 0
                    ? Math.max(0, (rawLinesSum - sale.discount) / rawLinesSum)
                    : 1

            const seenProductsInSale = new Set<number>()

            for (const it of sale.items) {
                const qty = it.quantity || 0
                if (qty <= 0) continue
                const lineRev = Math.round((it.price || 0) * qty * discountFactor)
                const rate = it.exchangeRateAtSale || sale.saleExchangeRate || defaultUsdRate
                const landed = computeProductLandedCost(
                    {
                        purchasePriceUSD: it.unitCostUSD || it.product?.purchasePriceUSD || 0,
                        transportCostUSD: it.transportCostUSD ?? it.product?.transportCostUSD ?? 0,
                        weightPerUnit: it.product?.weightPerUnit ?? null,
                        thickness: it.product?.thickness ?? null,
                        width: it.product?.width ?? null,
                        length: it.product?.length ?? null
                    },
                    rate
                )
                const lineCogs =
                    landed.hasValidCost && landed.landedUnitCostSDG > 0
                        ? Math.round(landed.landedUnitCostSDG * qty)
                        : Math.round(lineRev * 0.78)

                grossRevenueTotal += lineRev
                totalCogsAll += lineCogs

                const catName = it.product?.category?.name || 'غير مصنف'

                const pEntry = productAgg.get(it.productId) || {
                    productId: it.productId,
                    sku: it.product?.sku || null,
                    productName: it.product?.name || `صنف #${it.productId}`,
                    categoryName: catName,
                    unitsSold: 0,
                    revenue: 0,
                    cogs: 0,
                    invoicesCount: 0
                }
                pEntry.unitsSold += qty
                pEntry.revenue += lineRev
                pEntry.cogs += lineCogs
                if (!seenProductsInSale.has(it.productId)) {
                    pEntry.invoicesCount += 1
                    seenProductsInSale.add(it.productId)
                }
                productAgg.set(it.productId, pEntry)

                custEntry.unitsSold += qty
                custEntry.revenue += lineRev
                custEntry.cogs += lineCogs

                const cEntry = categoryAgg.get(catName) || {
                    categoryName: catName,
                    skuCount: new Set<number>(),
                    unitsSold: 0,
                    revenue: 0,
                    cogs: 0
                }
                cEntry.skuCount.add(it.productId)
                cEntry.unitsSold += qty
                cEntry.revenue += lineRev
                cEntry.cogs += lineCogs
                categoryAgg.set(catName, cEntry)

                if (brEntry) {
                    brEntry.revenue += lineRev
                    brEntry.cogs += lineCogs
                }
            }

            customerAgg.set(custKey, custEntry)
        }

        let totalReturns = 0
        for (const ret of returns) {
            const amt = Math.round(ret.totalRefund || 0)
            totalReturns += amt
            const br = branchAgg.get(ret.branchId)
            if (br) br.returns += amt
        }

        let totalOpex = 0
        for (const exp of expenses) {
            // Exclude direct supplier purchase settlements from operating overhead
            if (exp.supplierId || String(exp.category || '').includes('مشتريات')) continue
            const amt = Math.round(exp.amount || 0)
            totalOpex += amt
            const br = branchAgg.get(exp.branchId)
            if (br) br.opex += amt
        }

        const rawProducts = Array.from(productAgg.values()).map(p => {
            const grossProfit = Math.round(p.revenue - p.cogs)
            const marginPct = p.revenue > 0 ? Number(((grossProfit / p.revenue) * 100).toFixed(1)) : 0
            const avgUnitPrice = p.unitsSold > 0 ? Math.round(p.revenue / p.unitsSold) : 0
            const avgUnitCost = p.unitsSold > 0 ? Math.round(p.cogs / p.unitsSold) : 0
            return {
                ...p,
                grossProfit,
                marginPct,
                avgUnitPrice,
                avgUnitCost,
                isLowMargin: marginPct < minMarginThreshold
            }
        })
        const products = assignAbcClassification(rawProducts)

        const rawCustomers = Array.from(customerAgg.values()).map(c => {
            const grossProfit = Math.round(c.revenue - c.cogs)
            const marginPct = c.revenue > 0 ? Number(((grossProfit / c.revenue) * 100).toFixed(1)) : 0
            const avgOrderValue = c.invoicesCount > 0 ? Math.round(c.revenue / c.invoicesCount) : 0
            return {
                ...c,
                grossProfit,
                marginPct,
                avgOrderValue,
                isLowMargin: marginPct < minMarginThreshold
            }
        })
        const customers = assignAbcClassification(rawCustomers)

        const categories = Array.from(categoryAgg.values())
            .map(c => {
                const grossProfit = Math.round(c.revenue - c.cogs)
                const marginPct = c.revenue > 0 ? Number(((grossProfit / c.revenue) * 100).toFixed(1)) : 0
                const sharePct = grossRevenueTotal > 0 ? Number(((c.revenue / grossRevenueTotal) * 100).toFixed(1)) : 0
                return {
                    categoryName: c.categoryName,
                    skuCount: c.skuCount.size,
                    unitsSold: c.unitsSold,
                    revenue: c.revenue,
                    cogs: c.cogs,
                    grossProfit,
                    marginPct,
                    sharePct
                }
            })
            .sort((a, b) => b.grossProfit - a.grossProfit)

        const branchesProfitability = Array.from(branchAgg.values())
            .map(b => {
                const netRevenue = Math.max(0, b.revenue - b.returns)
                const grossProfit = Math.round(netRevenue - b.cogs)
                const grossMarginPct = netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0
                const netContribution = Math.round(grossProfit - b.opex)
                const netMarginPct = netRevenue > 0 ? Number(((netContribution / netRevenue) * 100).toFixed(1)) : 0
                return {
                    ...b,
                    netRevenue,
                    grossProfit,
                    grossMarginPct,
                    netContribution,
                    netMarginPct
                }
            })
            .sort((a, b) => b.netContribution - a.netContribution)

        const netRevenue = Math.max(0, Math.round(grossRevenueTotal - totalReturns))
        const grossProfit = Math.round(netRevenue - totalCogsAll)
        const grossMarginPct = netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0

        const calcAbcBucket = (cls: AbcClass) => {
            const matched = products.filter(p => p.abcClass === cls)
            const rev = matched.reduce((s, p) => s + p.revenue, 0)
            const prof = matched.reduce((s, p) => s + p.grossProfit, 0)
            return {
                count: matched.length,
                revenue: rev,
                grossProfit: prof,
                revenuePct: grossRevenueTotal > 0 ? Number(((rev / grossRevenueTotal) * 100).toFixed(1)) : 0
            }
        }

        const topStarProduct = [...products].sort((a, b) => b.grossProfit - a.grossProfit)[0] || null
        const topStarCustomer = [...customers].sort((a, b) => b.grossProfit - a.grossProfit)[0] || null

        return NextResponse.json({
            branches,
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            minMarginThreshold,
            summary: {
                grossRevenue: Math.round(grossRevenueTotal),
                totalReturns,
                netRevenue,
                totalCogs: Math.round(totalCogsAll),
                grossProfit,
                grossMarginPct,
                totalOpex,
                netOperatingContribution: Math.round(grossProfit - totalOpex),
                salesCount: sales.length,
                productsAnalyzed: products.length,
                customersAnalyzed: customers.length,
                lowMarginProductsCount: products.filter(p => p.isLowMargin).length,
                abc: {
                    A: calcAbcBucket('A'),
                    B: calcAbcBucket('B'),
                    C: calcAbcBucket('C')
                },
                topStarProduct: topStarProduct
                    ? { name: topStarProduct.productName, grossProfit: topStarProduct.grossProfit, marginPct: topStarProduct.marginPct }
                    : null,
                topStarCustomer: topStarCustomer
                    ? { name: topStarCustomer.customerName, grossProfit: topStarCustomer.grossProfit, marginPct: topStarCustomer.marginPct }
                    : null
            },
            products,
            customers,
            categories,
            branchesProfitability
        })
    } catch (error) {
        console.error('GET /api/profitability error:', error)
        return NextResponse.json({ error: 'تعذر احتساب تحليل الربحية وتصنيف ABC' }, { status: 500 })
    }
}
