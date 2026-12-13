export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { computeProfitBreakdown } from '@/lib/profit'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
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
        const startOfToday = new Date(`${todayStr}T00:00:00.000+02:00`)
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
        const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)

        const [
            monthSales,
            monthReturns,
            monthExpenses,
            allOpenCredits,
            lowStockItems,
            recentSales,
            setting,
            fallbackSetting,
            rateExpenses
        ] = await Promise.all([
            prisma.sale.findMany({
                where: {
                    ...branchFilter,
                    createdAt: { gte: startOfMonth, lte: endOfMonth },
                    status: { not: 'QUOTATION' }
                },
                include: {
                    items: { include: { product: true } }
                }
            }),
            prisma.saleReturn.findMany({
                where: {
                    ...branchFilter,
                    createdAt: { gte: startOfMonth, lte: endOfMonth }
                },
                include: {
                    items: { include: { product: true } }
                }
            }),
            prisma.expense.findMany({
                where: {
                    ...branchFilter,
                    date: { gte: startOfMonth, lte: endOfMonth },
                    category: { not: 'سعر الصرف' }
                }
            }),
            prisma.sale.findMany({
                where: {
                    ...branchFilter,
                    status: 'CREDIT'
                },
                include: {
                    items: { include: { product: true } }
                }
            }),
            prisma.product.findMany({
                where: {
                    ...branchFilter,
                    quantity: { lt: 10 }
                },
                orderBy: { quantity: 'asc' },
                take: 8,
                select: {
                    id: true,
                    name: true,
                    quantity: true,
                    branch: { select: { name: true } }
                }
            }),
            prisma.sale.findMany({
                where: { ...branchFilter },
                take: 6,
                orderBy: { createdAt: 'desc' },
                include: {
                    items: { include: { product: true } },
                    branch: { select: { id: true, name: true } }
                }
            }),
            prisma.setting.findFirst({
                where: { branchId: activeBranchId },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.setting.findFirst({
                where: { branchId: { in: auth.tenantBranchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.expense.findMany({
                where: {
                    ...branchFilter,
                    category: 'سعر الصرف',
                    date: { gte: startOfMonth, lte: endOfMonth }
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

        const monthBreakdown = computeProfitBreakdown({
            sales: monthSales,
            returns: monthReturns,
            expenses: monthExpenses,
            currentUsdRate,
            currentAedRate,
            rateMap
        })

        const openPortfolio = computeProfitBreakdown({
            sales: allOpenCredits,
            currentUsdRate,
            currentAedRate
        })

        let dailySales = 0
        let totalCash = 0
        let totalBank = 0
        for (const sale of monthSales) {
            if (new Date(sale.createdAt) >= startOfToday) {
                dailySales += Number(sale.total || 0)
            }
            totalCash += Number(sale.cashAmount || 0)
            totalBank += Math.max(0, Number(sale.bankAmount || 0) - Number(sale.supplierTransferAmount || 0))
        }

        const totalExpenses = monthBreakdown.totalExpensesSDG
        const netCash = totalCash + totalBank - totalExpenses

        return NextResponse.json({
            // Primary Dashboard KPI fields
            dailySales: Math.round(dailySales),
            monthlySales: monthBreakdown.totalRevenueSDG,
            monthlyExpenses: totalExpenses,
            netProfit: monthBreakdown.totalNetProfitSDG,
            lowStockItems,
            lowStockCount: lowStockItems.length,
            recentSales,

            // Treasury & compatibility fields
            totalSales: monthBreakdown.totalRevenueSDG,
            totalCash: Math.round(totalCash),
            totalBank: Math.round(totalBank),
            totalCredit: openPortfolio.uncollectedReceivablesSDG,
            totalExpenses,
            netCash: Math.round(netCash),
            profit: monthBreakdown.netRealizedProfitSDG,

            // Complete Realized vs Unrealized Profit Analytics
            profitBreakdown: {
                month: monthBreakdown,
                openCredits: {
                    openCreditCount: openPortfolio.openCreditCount,
                    openFloatingUsdCount: openPortfolio.openFloatingUsdCount,
                    openFloatingAedCount: openPortfolio.openFloatingAedCount,
                    openFloatingItemCount: openPortfolio.openFloatingItemCount,
                    openFixedCreditCount: openPortfolio.openFixedCreditCount,
                    liveReceivablesSDG: openPortfolio.uncollectedReceivablesSDG,
                    openRemainingUSD: openPortfolio.openRemainingUSD,
                    openRemainingAED: openPortfolio.openRemainingAED,
                    unrealizedGrossProfitSDG: openPortfolio.unrealizedGrossProfitSDG,
                    unrealizedGrossProfitUSD: openPortfolio.unrealizedGrossProfitUSD,
                    unrealizedCreditMarginSDG: openPortfolio.unrealizedCreditMarginSDG,
                    unrealizedFxRevalSDG: openPortfolio.unrealizedFxRevalSDG
                },
                rates: {
                    usdRate: currentUsdRate,
                    aedRate: currentAedRate
                }
            }
        })
    } catch (error) {
        console.error('Error fetching dashboard stats:', error)
        return NextResponse.json({ error: 'Error fetching dashboard stats' }, { status: 500 })
    }
}
