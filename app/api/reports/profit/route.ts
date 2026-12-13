export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { computeProfitBreakdown } from '@/lib/profit'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const startDateParam = searchParams.get('startDate')
        const endDateParam = searchParams.get('endDate')
        const branchParam = searchParams.get('branchId')

        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const activeBranchId = auth.activeBranchId
        const scopeAllBranches = auth.isAdmin && branchParam === 'ALL'
        const parsedParam = branchParam ? parseInt(branchParam, 10) : NaN
        const branchFilter = scopeAllBranches
            ? { branchId: { in: auth.tenantBranchIds } }
            : {
                  branchId:
                      auth.isAdmin && !isNaN(parsedParam) && auth.tenantBranchIds.includes(parsedParam)
                          ? parsedParam
                          : activeBranchId
              }

        const now = new Date()
        const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })

        const startDateStr = startDateParam || todayStr
        const endDateStr = endDateParam || todayStr

        const start = new Date(`${startDateStr}T00:00:00.000+02:00`)
        const end = new Date(`${endDateStr}T23:59:59.999+02:00`)

        const [setting, fallbackSetting, sales, returns, expenses, rateExpenses] = await Promise.all([
            prisma.setting.findFirst({
                where: { branchId: activeBranchId },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.setting.findFirst({
                where: { branchId: { in: auth.tenantBranchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.sale.findMany({
                where: {
                    ...branchFilter,
                    createdAt: { gte: start, lte: end },
                    status: { not: 'QUOTATION' }
                },
                include: {
                    items: { include: { product: true } }
                }
            }),
            prisma.saleReturn.findMany({
                where: {
                    ...branchFilter,
                    createdAt: { gte: start, lte: end }
                },
                include: {
                    items: { include: { product: true } }
                }
            }),
            prisma.expense.findMany({
                where: {
                    ...branchFilter,
                    date: { gte: start, lte: end },
                    category: { not: 'سعر الصرف' }
                }
            }),
            prisma.expense.findMany({
                where: {
                    ...branchFilter,
                    category: 'سعر الصرف',
                    date: { gte: start, lte: end }
                },
                select: { date: true, amount: true }
            })
        ])

        const currentUsdRate = setting?.exchangeRate || fallbackSetting?.exchangeRate || 1
        const currentAedRate = setting?.aedExchangeRate || fallbackSetting?.aedExchangeRate || 0

        const rateMap = new Map<string, number>()
        for (const exp of rateExpenses) {
            const dateStr = new Date(exp.date).toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
            rateMap.set(dateStr, exp.amount)
        }

        const breakdown = computeProfitBreakdown({
            sales,
            returns,
            expenses,
            currentUsdRate,
            currentAedRate,
            rateMap
        })

        return NextResponse.json({
            startDate: startDateStr,
            endDate: endDateStr,
            salesCount: breakdown.salesCount,
            totalItemsQuantity: breakdown.totalItemsQuantity,

            // Backwards-compatible totals (now reflect live valuation!)
            totalSalesSDG: breakdown.totalRevenueSDG,
            totalSalesUSD: breakdown.totalRevenueUSD,
            totalCostSDG: breakdown.totalCostSDG,
            totalCostUSD: breakdown.totalCostUSD,
            profitSDG: breakdown.totalGrossProfitSDG,
            profitUSD: breakdown.totalGrossProfitUSD,
            expensesSDG: breakdown.totalExpensesSDG,
            expensesUSD: breakdown.totalExpensesUSD,
            netProfitAfterExpensesSDG: breakdown.totalNetProfitSDG,
            netProfitAfterExpensesUSD: breakdown.totalNetProfitUSD,
            averageExchangeRate: Math.round(currentUsdRate),

            // NEW: Crystal-clear Realized vs. Unrealized Profit Breakdown
            collectedRevenueSDG: breakdown.collectedRevenueSDG,
            uncollectedReceivablesSDG: breakdown.uncollectedReceivablesSDG,

            realizedGrossProfitSDG: breakdown.realizedGrossProfitSDG,
            realizedGrossProfitUSD: breakdown.realizedGrossProfitUSD,
            realizedTradingProfitSDG: breakdown.realizedTradingProfitSDG,
            realizedFxRevalSDG: breakdown.realizedFxRevalSDG,
            netRealizedProfitSDG: breakdown.netRealizedProfitSDG,
            netRealizedProfitUSD: breakdown.netRealizedProfitUSD,

            unrealizedGrossProfitSDG: breakdown.unrealizedGrossProfitSDG,
            unrealizedGrossProfitUSD: breakdown.unrealizedGrossProfitUSD,
            unrealizedCreditMarginSDG: breakdown.unrealizedCreditMarginSDG,
            unrealizedFxRevalSDG: breakdown.unrealizedFxRevalSDG,

            totalGrossProfitSDG: breakdown.totalGrossProfitSDG,
            totalGrossProfitUSD: breakdown.totalGrossProfitUSD,
            totalNetProfitSDG: breakdown.totalNetProfitSDG,
            totalNetProfitUSD: breakdown.totalNetProfitUSD,

            paidSalesCount: breakdown.paidSalesCount,
            openCreditCount: breakdown.openCreditCount,
            openFloatingUsdCount: breakdown.openFloatingUsdCount,
            openFloatingAedCount: breakdown.openFloatingAedCount,
            openFloatingItemCount: breakdown.openFloatingItemCount,
            openFixedCreditCount: breakdown.openFixedCreditCount,
            openRemainingUSD: breakdown.openRemainingUSD,
            openRemainingAED: breakdown.openRemainingAED,
            currentUsdRate,
            currentAedRate
        })
    } catch (error) {
        console.error('Error calculating profit:', error)
        return NextResponse.json({ error: 'Failed to calculate profit' }, { status: 500 })
    }
}
