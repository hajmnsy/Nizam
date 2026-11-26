export const dynamic = 'force-dynamic'

import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'
import { resolveBranchId } from '@/lib/branch'

export async function GET() {
    try {
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1)
        const branchId = await resolveBranchId()

        const [
            todaySales,
            monthSales,
            monthExpenses,
            setting,
            rateHistory,
            lowStockItems,
            recentSales,
            bankReceiptsCount,
            blockedDuplicatesCount
        ] = await Promise.all([
            prisma.sale.findMany({
                where: { branchId, createdAt: { gte: today }, status: { not: 'QUOTATION' } }
            }),
            prisma.sale.findMany({
                where: {
                    branchId,
                    createdAt: { gte: firstDayOfMonth },
                    status: { not: 'QUOTATION' }
                },
                include: { items: { include: { product: true } } }
            }),
            prisma.expense.findMany({
                where: { branchId, date: { gte: firstDayOfMonth }, category: { not: 'سعر الصرف' } }
            }),
            prisma.setting.findFirst({ where: { branchId } }),
            prisma.exchangeRateHistory.findMany({
                where: { branchId, currency: 'USD', createdAt: { gte: firstDayOfMonth } }
            }),
            prisma.product.findMany({
                where: { branchId, quantity: { lt: 10 } },
                take: 5,
                orderBy: { quantity: 'asc' }
            }),
            prisma.sale.findMany({
                where: { branchId },
                take: 6,
                orderBy: { createdAt: 'desc' },
                include: { items: { include: { product: true } } }
            }),
            prisma.bankReceiptRegistry.count({ where: { branchId } }),
            prisma.duplicateReceiptAttempt.count({ where: { branchId } })
        ])

        const dailySalesTotal = todaySales.reduce((sum, sale) => sum + sale.total, 0)
        const monthlySalesTotal = monthSales.reduce((sum, sale) => sum + sale.total, 0)
        const monthlyExpensesTotal = monthExpenses.reduce((sum, exp) => sum + exp.amount, 0)

        const globalRate = setting?.exchangeRate || 1
        const rateMap = new Map<string, number>()
        rateHistory.forEach(r => {
            const dateStr = new Date(r.createdAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
            rateMap.set(dateStr, r.rate)
        })

        let monthlyGrossProfit = 0
        monthSales.forEach(sale => {
            const dateStr = new Date(sale.createdAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
            const saleRate = sale.items[0]?.exchangeRateAtSale || rateMap.get(dateStr) || globalRate

            let saleCostSDG = 0
            sale.items.forEach(item => {
                const productCostUSD = item.unitCostUSD > 0 ? item.unitCostUSD : item.product?.purchasePriceUSD || 0
                saleCostSDG += productCostUSD * saleRate * item.quantity
            })

            monthlyGrossProfit += sale.total - saleCostSDG
        })

        const netProfitAfterExpenses = Math.round(monthlyGrossProfit - monthlyExpensesTotal)

        return NextResponse.json({
            dailySales: dailySalesTotal,
            monthlySales: monthlySalesTotal,
            monthlyExpenses: monthlyExpensesTotal,
            netProfit: netProfitAfterExpenses,
            bankReceiptsCount,
            blockedDuplicatesCount,
            lowStockItems,
            recentSales
        })
    } catch (error) {
        console.error('Dashboard API Error:', error)
        return NextResponse.json({ error: 'Failed to fetch dashboard data' }, { status: 500 })
    }
}
