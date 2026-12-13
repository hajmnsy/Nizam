export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { computeLiveCreditValuation } from '@/lib/creditPricing'
import { getUnitWeightKg } from '@/lib/tonnage'

function getDateRange(range: string, startParam?: string | null, endParam?: string | null) {
    const nowSudan = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const todayStr = nowSudan.toISOString().slice(0, 10)

    if (startParam || endParam) {
        return {
            gte: startParam ? new Date(`${startParam}T00:00:00.000+02:00`) : undefined,
            lte: endParam ? new Date(`${endParam}T23:59:59.999+02:00`) : undefined
        }
    }
    if (range === 'today') {
        return {
            gte: new Date(`${todayStr}T00:00:00.000+02:00`),
            lte: new Date(`${todayStr}T23:59:59.999+02:00`)
        }
    }
    if (range === 'week') {
        const d = new Date(nowSudan)
        d.setDate(d.getDate() - 7)
        return { gte: new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000+02:00`) }
    }
    if (range === 'month') {
        const monthStart = `${todayStr.slice(0, 7)}-01`
        return { gte: new Date(`${monthStart}T00:00:00.000+02:00`) }
    }
    return null
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض اللوحة التنفيذية الموحدة' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const range = searchParams.get('range') || 'month'
        const dateFilter = getDateRange(range, searchParams.get('startDate'), searchParams.get('endDate'))

        const branchFilter = { in: auth.tenantBranchIds }

        const [
            branches,
            setting,
            sales,
            expenses,
            products,
            openCreditSales,
            pendingCheques,
            inTransitTransfers,
            pendingStocktakes
        ] = await Promise.all([
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.setting.findFirst({
                where: { branchId: branchFilter, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: branchFilter,
                    status: { in: ['PAID', 'CREDIT'] },
                    ...(dateFilter ? { createdAt: dateFilter } : {})
                },
                include: {
                    items: {
                        include: {
                            product: {
                                select: {
                                    weightPerUnit: true,
                                    length: true,
                                    width: true,
                                    thickness: true,
                                    purchasePriceUSD: true,
                                    transportCostUSD: true
                                }
                            }
                        }
                    }
                }
            }),
            prisma.expense.findMany({
                where: { branchId: branchFilter, ...(dateFilter ? { date: dateFilter } : {}) },
                select: { branchId: true, amount: true }
            }),
            prisma.product.findMany({
                where: { branchId: branchFilter },
                select: {
                    id: true,
                    branchId: true,
                    quantity: true,
                    minStock: true,
                    price: true,
                    purchasePriceUSD: true,
                    weightPerUnit: true,
                    length: true,
                    width: true,
                    thickness: true
                }
            }),
            prisma.sale.findMany({
                where: { branchId: branchFilter, status: 'CREDIT', remainingAmount: { gt: 0 } }
            }),
            prisma.cheque.findMany({
                where: { branchId: branchFilter, status: 'PENDING' },
                select: { branchId: true, direction: true, amount: true, currency: true, currencyRate: true }
            }),
            prisma.stockTransfer.count({ where: { fromBranchId: branchFilter, status: 'IN_TRANSIT' } }),
            prisma.stocktakeSession.count({ where: { branchId: branchFilter, status: 'PENDING_APPROVAL' } })
        ])

        const usdRate = setting?.exchangeRate || 0
        const aedRate = setting?.aedExchangeRate || 0

        const branchReports = branches.map(b => {
            const bSales = sales.filter(s => s.branchId === b.id)
            const bExpenses = expenses.filter(e => e.branchId === b.id)
            const bProducts = products.filter(p => p.branchId === b.id)
            const bCredits = openCreditSales.filter(s => s.branchId === b.id)
            const bCheques = pendingCheques.filter(c => c.branchId === b.id)

            let totalSalesSDG = 0
            let cashCollectedSDG = 0
            let bankCollectedSDG = 0
            let supplierDirectSDG = 0
            let tonnageSoldKg = 0
            let grossProfitRealizedSDG = 0
            let unrealizedMarginSDG = 0

            for (const s of bSales) {
                totalSalesSDG += Number(s.total || 0)
                supplierDirectSDG += Number(s.supplierTransferAmount || 0)

                if (s.paymentMethod === 'MULTIPLE') {
                    cashCollectedSDG += Number(s.cashAmount || 0)
                    bankCollectedSDG += Math.max(0, Number(s.bankAmount || 0) - Number(s.supplierTransferAmount || 0))
                } else if (s.paymentMethod === 'CASH') {
                    cashCollectedSDG += Number(s.cashAmount || s.paidAmount || 0)
                } else if (s.paymentMethod === 'BANK') {
                    bankCollectedSDG += Math.max(0, Number(s.bankAmount || s.paidAmount || 0) - Number(s.supplierTransferAmount || 0))
                }

                // Cost & Tonnage across items
                let saleCostSDG = 0
                for (const it of s.items) {
                    const unitKg = getUnitWeightKg(it.product)
                    if (unitKg > 0) tonnageSoldKg += unitKg * it.quantity

                    const unitCostUsd = Number(it.unitCostUSD || it.product?.purchasePriceUSD || 0)
                    const rateAtSale = Number(it.exchangeRateAtSale || s.saleExchangeRate || usdRate || 0)
                    if (unitCostUsd > 0 && rateAtSale > 0) {
                        saleCostSDG += unitCostUsd * rateAtSale * it.quantity
                    }
                }

                const saleGrossProfit = saleCostSDG > 0 ? Number(s.total || 0) - saleCostSDG : 0
                const paidFraction =
                    s.total > 0 ? Math.min(1, Math.max(0, Number(s.paidAmount || 0) / Number(s.total))) : 0
                grossProfitRealizedSDG += saleGrossProfit * paidFraction
                unrealizedMarginSDG += saleGrossProfit * (1 - paidFraction)
            }

            const totalExpensesSDG = bExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
            const netRealizedProfitSDG = Math.round(grossProfitRealizedSDG - totalExpensesSDG)

            let openCreditLiveSDG = 0
            let fxRevaluationGainSDG = 0
            for (const cs of bCredits) {
                const live = computeLiveCreditValuation(cs, { usdRate, aedRate })
                openCreditLiveSDG += live.liveRemainingSDG
                fxRevaluationGainSDG += live.revaluationDiffSDG
            }

            const unrealizedProfitSDG = Math.round(unrealizedMarginSDG + fxRevaluationGainSDG)

            let inventoryUnits = 0
            let inventoryKg = 0
            let inventoryRetailValueSDG = 0
            let inventoryCostUSD = 0
            let lowStockCount = 0

            for (const p of bProducts) {
                const q = Math.max(0, p.quantity || 0)
                inventoryUnits += q
                inventoryRetailValueSDG += q * Number(p.price || 0)
                inventoryCostUSD += q * Number(p.purchasePriceUSD || 0)
                const unitKg = getUnitWeightKg(p)
                if (unitKg > 0) inventoryKg += unitKg * q
                const threshold = p.minStock > 0 ? p.minStock : 5
                if (p.quantity <= threshold) lowStockCount += 1
            }

            const pendingIncomingChequesSDG = bCheques
                .filter(c => c.direction === 'INCOMING')
                .reduce(
                    (sum, c) =>
                        sum +
                        (c.currency !== 'SDG' ? Math.round(c.amount * (c.currencyRate || 1)) : Math.round(c.amount)),
                    0
                )

            return {
                branchId: b.id,
                branchName: b.name,
                branchCode: b.code,
                salesCount: bSales.length,
                totalSalesSDG: Math.round(totalSalesSDG),
                cashCollectedSDG: Math.round(cashCollectedSDG),
                bankCollectedSDG: Math.round(bankCollectedSDG),
                supplierDirectSDG: Math.round(supplierDirectSDG),
                totalExpensesSDG: Math.round(totalExpensesSDG),
                netRealizedProfitSDG,
                unrealizedProfitSDG,
                fxRevaluationGainSDG: Math.round(fxRevaluationGainSDG),
                openCreditLiveSDG: Math.round(openCreditLiveSDG),
                tonnageSoldTons: Number((tonnageSoldKg / 1000).toFixed(3)),
                inventoryUnits,
                inventoryTons: Number((inventoryKg / 1000).toFixed(3)),
                inventoryRetailValueSDG: Math.round(inventoryRetailValueSDG),
                inventoryCostUSD: Math.round(inventoryCostUSD),
                lowStockCount,
                pendingChequesCount: bCheques.length,
                pendingIncomingChequesSDG
            }
        })

        const grandTotals = {
            salesCount: branchReports.reduce((s, b) => s + b.salesCount, 0),
            totalSalesSDG: branchReports.reduce((s, b) => s + b.totalSalesSDG, 0),
            cashCollectedSDG: branchReports.reduce((s, b) => s + b.cashCollectedSDG, 0),
            bankCollectedSDG: branchReports.reduce((s, b) => s + b.bankCollectedSDG, 0),
            supplierDirectSDG: branchReports.reduce((s, b) => s + b.supplierDirectSDG, 0),
            totalExpensesSDG: branchReports.reduce((s, b) => s + b.totalExpensesSDG, 0),
            netRealizedProfitSDG: branchReports.reduce((s, b) => s + b.netRealizedProfitSDG, 0),
            unrealizedProfitSDG: branchReports.reduce((s, b) => s + b.unrealizedProfitSDG, 0),
            openCreditLiveSDG: branchReports.reduce((s, b) => s + b.openCreditLiveSDG, 0),
            tonnageSoldTons: Number(branchReports.reduce((s, b) => s + b.tonnageSoldTons, 0).toFixed(3)),
            inventoryUnits: branchReports.reduce((s, b) => s + b.inventoryUnits, 0),
            inventoryTons: Number(branchReports.reduce((s, b) => s + b.inventoryTons, 0).toFixed(3)),
            inventoryRetailValueSDG: branchReports.reduce((s, b) => s + b.inventoryRetailValueSDG, 0),
            inventoryCostUSD: branchReports.reduce((s, b) => s + b.inventoryCostUSD, 0),
            lowStockCount: branchReports.reduce((s, b) => s + b.lowStockCount, 0),
            pendingChequesCount: branchReports.reduce((s, b) => s + b.pendingChequesCount, 0),
            pendingIncomingChequesSDG: branchReports.reduce((s, b) => s + b.pendingIncomingChequesSDG, 0),
            inTransitTransfers,
            pendingStocktakes
        }

        return NextResponse.json({
            range,
            exchangeRates: { usd: usdRate, aed: aedRate },
            branches: branchReports,
            grandTotals
        })
    } catch (error) {
        console.error('Error building executive dashboard:', error)
        return NextResponse.json({ error: 'فشل تحميل اللوحة الموحدة للفروع' }, { status: 500 })
    }
}
