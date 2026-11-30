import { computeLiveCreditValuation, normalizeCreditPricingMode } from './creditPricing'

export interface ProfitBreakdownResult {
    // Core Totals (Live valuation)
    totalRevenueSDG: number
    totalRevenueUSD: number
    collectedRevenueSDG: number
    uncollectedReceivablesSDG: number
    totalCostSDG: number
    totalCostUSD: number
    totalExpensesSDG: number
    totalExpensesUSD: number

    // Realized Profit (الربح المحقق فعلياً)
    realizedGrossProfitSDG: number
    realizedGrossProfitUSD: number
    realizedTradingProfitSDG: number
    realizedFxRevalSDG: number
    netRealizedProfitSDG: number
    netRealizedProfitUSD: number

    // Unrealized Profit (الربح غير المحقق - آجل وفروقات إعادة التقييم)
    unrealizedGrossProfitSDG: number
    unrealizedGrossProfitUSD: number
    unrealizedCreditMarginSDG: number
    unrealizedFxRevalSDG: number

    // Combined Total Profit (إجمالي الربح الكلي = المحقق + غير المحقق)
    totalGrossProfitSDG: number
    totalGrossProfitUSD: number
    totalNetProfitSDG: number
    totalNetProfitUSD: number

    // Floating & Credit Portfolio Breakdown
    salesCount: number
    paidSalesCount: number
    openCreditCount: number
    openFloatingUsdCount: number
    openFloatingAedCount: number
    openFloatingItemCount: number
    openFixedCreditCount: number
    openRemainingUSD: number
    openRemainingAED: number
    totalItemsQuantity: number
    currentUsdRate: number
    currentAedRate: number
}

export function computeProfitBreakdown(params: {
    sales: any[]
    returns?: any[]
    expenses?: any[]
    currentUsdRate: number
    currentAedRate: number
    rateMap?: Map<string, number>
}): ProfitBreakdownResult {
    const { sales, returns = [], expenses = [], rateMap } = params
    const currentUsdRate = params.currentUsdRate > 0 ? params.currentUsdRate : 1
    const currentAedRate = params.currentAedRate > 0 ? params.currentAedRate : 0

    let totalRevenueSDG = 0
    let collectedRevenueSDG = 0
    let uncollectedReceivablesSDG = 0
    let totalCostSDG = 0
    let totalCostUSD = 0

    let realizedGrossProfitSDG = 0
    let realizedTradingProfitSDG = 0
    let realizedFxRevalSDG = 0

    let unrealizedGrossProfitSDG = 0
    let unrealizedCreditMarginSDG = 0
    let unrealizedFxRevalSDG = 0

    let paidSalesCount = 0
    let openCreditCount = 0
    let openFloatingUsdCount = 0
    let openFloatingAedCount = 0
    let openFloatingItemCount = 0
    let openFixedCreditCount = 0
    let openRemainingUSD = 0
    let openRemainingAED = 0
    let totalItemsQuantity = 0

    for (const sale of sales) {
        if (sale.status === 'QUOTATION') continue

        const dateStr = new Date(sale.createdAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
        const saleUsdRate =
            (Number(sale.saleExchangeRate || 0) > 0 ? Number(sale.saleExchangeRate) : 0) ||
            (rateMap?.get(dateStr) || 0) ||
            currentUsdRate

        let saleCostUSD = 0
        for (const item of sale.items || []) {
            const qty = Number(item.quantity || 0)
            totalItemsQuantity += qty
            const unitCostUSD = Number(item.unitCostUSD || item.product?.purchasePriceUSD || 0)
            saleCostUSD += unitCostUSD * qty
        }
        const saleCostSDG = saleCostUSD * saleUsdRate

        totalCostUSD += saleCostUSD
        totalCostSDG += saleCostSDG

        const liveVal = computeLiveCreditValuation(sale, {
            usdRate: currentUsdRate,
            aedRate: currentAedRate
        })

        const origTotalSDG = Math.max(0, Math.round(Number(sale.originalTotal ?? sale.total ?? 0)))
        const paidSDG = Math.max(0, Math.round(Number(sale.paidAmount || 0)))

        if (sale.status === 'CREDIT') {
            openCreditCount += 1
            const mode = normalizeCreditPricingMode(sale.creditPricingMode)
            if (mode === 'FLOATING_USD') {
                openFloatingUsdCount += 1
                openRemainingUSD += liveVal.remainingUSD
            } else if (mode === 'FLOATING_AED') {
                openFloatingAedCount += 1
                openRemainingAED += liveVal.remainingAED
            } else if (mode === 'FLOATING_ITEM_PRICE') {
                openFloatingItemCount += 1
            } else {
                openFixedCreditCount += 1
            }

            const remainingRatio = Math.max(0, Math.min(1, liveVal.remainingRatio))
            const settledRatio = Math.max(0, Math.min(1, 1 - remainingRatio))

            const liveRemainingSDG = liveVal.liveRemainingSDG
            const baselineRemainingSDG = liveVal.baselineRemainingAtSaleDaySDG
            const liveTotalSDG = paidSDG + liveRemainingSDG

            totalRevenueSDG += liveTotalSDG
            collectedRevenueSDG += paidSDG
            uncollectedReceivablesSDG += liveRemainingSDG

            // Realized portion from payments already collected
            const collectedCostSDG = saleCostSDG * settledRatio
            const origSettledPortionSDG = origTotalSDG * settledRatio
            const saleRealizedGross = paidSDG - collectedCostSDG
            const saleRealizedTrading = origSettledPortionSDG - collectedCostSDG
            const saleRealizedFx = paidSDG - origSettledPortionSDG

            realizedGrossProfitSDG += saleRealizedGross
            realizedTradingProfitSDG += saleRealizedTrading
            realizedFxRevalSDG += saleRealizedFx

            // Unrealized portion sitting in open credit + live floating revaluation
            const uncollectedCostSDG = saleCostSDG * remainingRatio
            const saleUnrealizedMargin = baselineRemainingSDG - uncollectedCostSDG
            const saleUnrealizedReval = liveVal.revaluationDiffSDG
            const saleUnrealizedGross = liveRemainingSDG - uncollectedCostSDG

            unrealizedCreditMarginSDG += saleUnrealizedMargin
            unrealizedFxRevalSDG += saleUnrealizedReval
            unrealizedGrossProfitSDG += saleUnrealizedGross
        } else {
            paidSalesCount += 1
            const settledTotalSDG = Math.max(0, Math.round(Number(sale.total || 0)))

            totalRevenueSDG += settledTotalSDG
            collectedRevenueSDG += settledTotalSDG

            const saleRealizedGross = settledTotalSDG - saleCostSDG
            const saleRealizedTrading = origTotalSDG - saleCostSDG
            const saleRealizedFx = settledTotalSDG - origTotalSDG

            realizedGrossProfitSDG += saleRealizedGross
            realizedTradingProfitSDG += saleRealizedTrading
            realizedFxRevalSDG += saleRealizedFx
        }
    }

    // Adjust for Sale Returns (deducted from realized trading profit & revenue)
    for (const ret of returns) {
        const retDateStr = new Date(ret.createdAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
        const retRate = (rateMap?.get(retDateStr) || 0) || currentUsdRate

        let retCostUSD = 0
        for (const item of ret.items || []) {
            const qty = Number(item.quantity || 0)
            totalItemsQuantity -= qty
            retCostUSD += Number(item.product?.purchasePriceUSD || 0) * qty
        }
        const retRevenueSDG = Number(ret.totalRefund || 0)
        const retCostSDG = retCostUSD * retRate
        const retProfitImpact = retRevenueSDG - retCostSDG

        totalRevenueSDG -= retRevenueSDG
        collectedRevenueSDG -= retRevenueSDG
        totalCostUSD -= retCostUSD
        totalCostSDG -= retCostSDG
        realizedGrossProfitSDG -= retProfitImpact
        realizedTradingProfitSDG -= retProfitImpact
    }

    // Operating Expenses
    let totalExpensesSDG = 0
    let totalExpensesUSD = 0
    for (const exp of expenses) {
        const amt = Number(exp.amount || 0)
        totalExpensesSDG += amt
        if (exp.amountUSD && Number(exp.amountUSD) > 0) {
            totalExpensesUSD += Number(exp.amountUSD)
        } else {
            const expDateStr = new Date(exp.date || exp.createdAt || new Date()).toLocaleDateString('en-CA', {
                timeZone: 'Africa/Khartoum'
            })
            const expRate = (rateMap?.get(expDateStr) || 0) || currentUsdRate
            totalExpensesUSD += amt / (expRate > 0 ? expRate : 1)
        }
    }

    const netRealizedProfitSDG = realizedGrossProfitSDG - totalExpensesSDG
    const totalGrossProfitSDG = realizedGrossProfitSDG + unrealizedGrossProfitSDG
    const totalNetProfitSDG = netRealizedProfitSDG + unrealizedGrossProfitSDG

    const toUSD = (sdg: number) => Number((sdg / currentUsdRate).toFixed(2))

    return {
        totalRevenueSDG: Math.round(totalRevenueSDG),
        totalRevenueUSD: toUSD(totalRevenueSDG),
        collectedRevenueSDG: Math.round(collectedRevenueSDG),
        uncollectedReceivablesSDG: Math.round(uncollectedReceivablesSDG),
        totalCostSDG: Math.round(totalCostSDG),
        totalCostUSD: Number(totalCostUSD.toFixed(2)),
        totalExpensesSDG: Math.round(totalExpensesSDG),
        totalExpensesUSD: Number(totalExpensesUSD.toFixed(2)),

        realizedGrossProfitSDG: Math.round(realizedGrossProfitSDG),
        realizedGrossProfitUSD: toUSD(realizedGrossProfitSDG),
        realizedTradingProfitSDG: Math.round(realizedTradingProfitSDG),
        realizedFxRevalSDG: Math.round(realizedFxRevalSDG),
        netRealizedProfitSDG: Math.round(netRealizedProfitSDG),
        netRealizedProfitUSD: toUSD(netRealizedProfitSDG),

        unrealizedGrossProfitSDG: Math.round(unrealizedGrossProfitSDG),
        unrealizedGrossProfitUSD: toUSD(unrealizedGrossProfitSDG),
        unrealizedCreditMarginSDG: Math.round(unrealizedCreditMarginSDG),
        unrealizedFxRevalSDG: Math.round(unrealizedFxRevalSDG),

        totalGrossProfitSDG: Math.round(totalGrossProfitSDG),
        totalGrossProfitUSD: toUSD(totalGrossProfitSDG),
        totalNetProfitSDG: Math.round(totalNetProfitSDG),
        totalNetProfitUSD: toUSD(totalNetProfitSDG),

        salesCount: paidSalesCount + openCreditCount,
        paidSalesCount,
        openCreditCount,
        openFloatingUsdCount,
        openFloatingAedCount,
        openFloatingItemCount,
        openFixedCreditCount,
        openRemainingUSD: Number(openRemainingUSD.toFixed(2)),
        openRemainingAED: Number(openRemainingAED.toFixed(2)),
        totalItemsQuantity,
        currentUsdRate,
        currentAedRate
    }
}
