export type CreditPricingMode = 'FIXED' | 'FLOATING_USD' | 'FLOATING_AED' | 'FLOATING_ITEM_PRICE'

export interface LiveRatesInput {
    usdRate: number
    aedRate?: number
}

export interface ItemLiveValuation {
    saleItemId: number
    productId: number
    productName: string
    quantity: number
    unpaidQuantity: number
    saleDayPrice: number
    currentCatalogPrice: number
    effectiveTodayPrice: number
    dueAtSalePriceSDG: number
    dueTodaySDG: number
    diffSDG: number
}

export interface LiveCreditValuation {
    mode: CreditPricingMode
    isFloating: boolean
    floatingCurrency: 'USD' | 'AED' | null
    currentExchangeRate: number
    saleExchangeRate: number
    currentAedRate: number
    saleAedRate: number
    totalUSD: number
    paidUSD: number
    remainingUSD: number
    totalAED: number
    paidAED: number
    remainingAED: number
    remainingRatio: number
    storedRemainingSDG: number
    baselineRemainingAtSaleDaySDG: number
    liveRemainingSDG: number
    revaluationDiffSDG: number
    liveTotalSDG: number
    discountRatio: number
    itemsValuation: ItemLiveValuation[]
}

export function normalizeCreditPricingMode(mode?: string | null): CreditPricingMode {
    if (mode === 'FLOATING_USD') return 'FLOATING_USD'
    if (mode === 'FLOATING_AED') return 'FLOATING_AED'
    if (mode === 'FLOATING_ITEM_PRICE') return 'FLOATING_ITEM_PRICE'
    return 'FIXED'
}

export function computeLiveCreditValuation(
    sale: any,
    currentRates: number | LiveRatesInput,
    options?: {
        overrideExchangeRate?: number
        overrideAedRate?: number
        overrideItemPrices?: Record<number, number>
    }
): LiveCreditValuation {
    const mode = normalizeCreditPricingMode(sale?.creditPricingMode)
    const inputUsdRate = typeof currentRates === 'number' ? currentRates : Number(currentRates?.usdRate || 0)
    const inputAedRate = typeof currentRates === 'number' ? 0 : Number(currentRates?.aedRate || 0)

    const saleRate = Number(sale?.saleExchangeRate || 0)
    const saleAedRate = Number(sale?.saleAedRate || 0)

    const effectiveUsdRate =
        mode === 'FLOATING_USD' && options?.overrideExchangeRate && options.overrideExchangeRate > 0
            ? Number(options.overrideExchangeRate)
            : inputUsdRate > 0
            ? inputUsdRate
            : saleRate > 0
            ? saleRate
            : 1

    const effectiveAedRate =
        options?.overrideAedRate && options.overrideAedRate > 0
            ? Number(options.overrideAedRate)
            : mode === 'FLOATING_AED' && options?.overrideExchangeRate && options.overrideExchangeRate > 0
            ? Number(options.overrideExchangeRate)
            : inputAedRate > 0
            ? inputAedRate
            : saleAedRate > 0
            ? saleAedRate
            : 1

    const storedRemaining = Math.max(0, Math.round(Number(sale?.remainingAmount || 0)))
    const paidAmount = Math.max(0, Math.round(Number(sale?.paidAmount || 0)))
    const saleTotal = Math.max(0, Math.round(Number(sale?.total || 0)))

    const items: any[] = Array.isArray(sale?.items) ? sale.items : []
    const originalSubtotal = items.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 0), 0)
    const discount = Math.max(0, Number(sale?.discount || 0))
    const discountRatio = originalSubtotal > 0 ? Math.min(1, discount / originalSubtotal) : 0

    // Already paid or quotation -> zero remaining
    if (sale?.status !== 'CREDIT') {
        return {
            mode,
            isFloating: mode !== 'FIXED',
            floatingCurrency: mode === 'FLOATING_USD' ? 'USD' : mode === 'FLOATING_AED' ? 'AED' : null,
            currentExchangeRate: effectiveUsdRate,
            saleExchangeRate: saleRate,
            currentAedRate: effectiveAedRate,
            saleAedRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: 0,
            totalAED: Number(sale?.totalAED || 0),
            paidAED: Number(sale?.paidAED || 0),
            remainingAED: 0,
            remainingRatio: 0,
            storedRemainingSDG: 0,
            baselineRemainingAtSaleDaySDG: 0,
            liveRemainingSDG: 0,
            revaluationDiffSDG: 0,
            liveTotalSDG: saleTotal,
            discountRatio,
            itemsValuation: []
        }
    }

    // Mode 1: Fixed SDG
    if (mode === 'FIXED') {
        return {
            mode: 'FIXED',
            isFloating: false,
            floatingCurrency: null,
            currentExchangeRate: effectiveUsdRate,
            saleExchangeRate: saleRate,
            currentAedRate: effectiveAedRate,
            saleAedRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: effectiveUsdRate > 0 ? Number((storedRemaining / effectiveUsdRate).toFixed(2)) : 0,
            totalAED: Number(sale?.totalAED || 0),
            paidAED: Number(sale?.paidAED || 0),
            remainingAED: effectiveAedRate > 0 ? Number((storedRemaining / effectiveAedRate).toFixed(2)) : 0,
            remainingRatio: saleTotal > 0 ? Number((storedRemaining / saleTotal).toFixed(6)) : 0,
            storedRemainingSDG: storedRemaining,
            baselineRemainingAtSaleDaySDG: storedRemaining,
            liveRemainingSDG: storedRemaining,
            revaluationDiffSDG: 0,
            liveTotalSDG: saleTotal,
            discountRatio,
            itemsValuation: []
        }
    }

    // Mode 2: Floating USD (revalued at payment-day USD exchange rate)
    if (mode === 'FLOATING_USD') {
        const storedRemUSD =
            Number(sale?.remainingUSD || 0) > 0
                ? Number(sale.remainingUSD)
                : saleRate > 0
                ? Number((storedRemaining / saleRate).toFixed(4))
                : effectiveUsdRate > 0
                ? Number((storedRemaining / effectiveUsdRate).toFixed(4))
                : 0

        const liveRemainingSDG = Math.max(0, Math.round(storedRemUSD * effectiveUsdRate))
        const baselineAtSaleRate = Math.round(storedRemUSD * (saleRate > 0 ? saleRate : effectiveUsdRate))
        const revaluationDiffSDG = liveRemainingSDG - baselineAtSaleRate

        return {
            mode: 'FLOATING_USD',
            isFloating: true,
            floatingCurrency: 'USD',
            currentExchangeRate: effectiveUsdRate,
            saleExchangeRate: saleRate > 0 ? saleRate : effectiveUsdRate,
            currentAedRate: effectiveAedRate,
            saleAedRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: Number(storedRemUSD.toFixed(4)),
            totalAED: Number(sale?.totalAED || 0),
            paidAED: Number(sale?.paidAED || 0),
            remainingAED: effectiveAedRate > 0 ? Number((liveRemainingSDG / effectiveAedRate).toFixed(2)) : 0,
            remainingRatio:
                Number(sale?.totalUSD || 0) > 0
                    ? Math.max(0, Math.min(1, Number((storedRemUSD / Number(sale.totalUSD)).toFixed(6))))
                    : 1,
            storedRemainingSDG: storedRemaining,
            baselineRemainingAtSaleDaySDG: baselineAtSaleRate,
            liveRemainingSDG,
            revaluationDiffSDG,
            liveTotalSDG: Math.round(paidAmount + liveRemainingSDG),
            discountRatio,
            itemsValuation: []
        }
    }

    // Mode 3: Floating AED (revalued at payment-day UAE Dirham exchange rate)
    if (mode === 'FLOATING_AED') {
        const storedRemAED =
            Number(sale?.remainingAED || 0) > 0
                ? Number(sale.remainingAED)
                : saleAedRate > 0
                ? Number((storedRemaining / saleAedRate).toFixed(4))
                : effectiveAedRate > 0
                ? Number((storedRemaining / effectiveAedRate).toFixed(4))
                : 0

        const liveRemainingSDG = Math.max(0, Math.round(storedRemAED * effectiveAedRate))
        const baselineAtSaleRate = Math.round(storedRemAED * (saleAedRate > 0 ? saleAedRate : effectiveAedRate))
        const revaluationDiffSDG = liveRemainingSDG - baselineAtSaleRate

        return {
            mode: 'FLOATING_AED',
            isFloating: true,
            floatingCurrency: 'AED',
            currentExchangeRate: effectiveUsdRate,
            saleExchangeRate: saleRate > 0 ? saleRate : effectiveUsdRate,
            currentAedRate: effectiveAedRate,
            saleAedRate: saleAedRate > 0 ? saleAedRate : effectiveAedRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: effectiveUsdRate > 0 ? Number((liveRemainingSDG / effectiveUsdRate).toFixed(2)) : 0,
            totalAED: Number(sale?.totalAED || 0),
            paidAED: Number(sale?.paidAED || 0),
            remainingAED: Number(storedRemAED.toFixed(4)),
            remainingRatio:
                Number(sale?.totalAED || 0) > 0
                    ? Math.max(0, Math.min(1, Number((storedRemAED / Number(sale.totalAED)).toFixed(6))))
                    : 1,
            storedRemainingSDG: storedRemaining,
            baselineRemainingAtSaleDaySDG: baselineAtSaleRate,
            liveRemainingSDG,
            revaluationDiffSDG,
            liveTotalSDG: Math.round(paidAmount + liveRemainingSDG),
            discountRatio,
            itemsValuation: []
        }
    }

    // Mode 4: Floating Item Price (revalued at payment-day catalog selling prices)
    if (items.length === 0) {
        return {
            mode: 'FLOATING_ITEM_PRICE',
            isFloating: true,
            floatingCurrency: null,
            currentExchangeRate: effectiveUsdRate,
            saleExchangeRate: saleRate,
            currentAedRate: effectiveAedRate,
            saleAedRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: effectiveUsdRate > 0 ? Number((storedRemaining / effectiveUsdRate).toFixed(2)) : 0,
            totalAED: Number(sale?.totalAED || 0),
            paidAED: Number(sale?.paidAED || 0),
            remainingAED: effectiveAedRate > 0 ? Number((storedRemaining / effectiveAedRate).toFixed(2)) : 0,
            remainingRatio: saleTotal > 0 ? Number((storedRemaining / saleTotal).toFixed(6)) : 1,
            storedRemainingSDG: storedRemaining,
            baselineRemainingAtSaleDaySDG: storedRemaining,
            liveRemainingSDG: storedRemaining,
            revaluationDiffSDG: 0,
            liveTotalSDG: Math.round(paidAmount + storedRemaining),
            discountRatio,
            itemsValuation: []
        }
    }

    const fallbackRatio =
        sale?.remainingRatio !== undefined && sale?.remainingRatio !== null
            ? Math.max(0, Math.min(1, Number(sale.remainingRatio)))
            : saleTotal > 0
            ? Math.max(0, Math.min(1, storedRemaining / saleTotal))
            : 1

    const saleCreatedMs = sale?.createdAt ? new Date(sale.createdAt).getTime() : 0

    let rawDueToday = 0
    let rawDueAtSalePrice = 0
    let anyPriceRevalued = false

    const itemsValuation: ItemLiveValuation[] = items.map(it => {
        const qty = Number(it.quantity || 0)
        const unpaidQty =
            it.unpaidQuantity !== null && it.unpaidQuantity !== undefined
                ? Math.max(0, Number(it.unpaidQuantity))
                : Number((qty * fallbackRatio).toFixed(4))

        const saleDayPrice = Number(it.price || 0)
        const catalogPrice =
            it.product?.price !== undefined && it.product?.price !== null && Number(it.product.price) > 0
                ? Number(it.product.price)
                : saleDayPrice
        const baselineCatalogPrice =
            it.catalogPriceAtSale !== undefined && it.catalogPriceAtSale !== null && Number(it.catalogPriceAtSale) > 0
                ? Number(it.catalogPriceAtSale)
                : null

        const overrideP = options?.overrideItemPrices?.[it.id]
        const hasExplicitOverride = overrideP !== undefined && !isNaN(Number(overrideP)) && Number(overrideP) >= 0

        let effectiveTodayPrice = saleDayPrice
        if (hasExplicitOverride) {
            effectiveTodayPrice = Number(overrideP)
        } else if (baselineCatalogPrice !== null) {
            // Exact delta from baseline catalog price at sale time (unaffected by later stock quantity updates!)
            const catalogDelta = catalogPrice - baselineCatalogPrice
            effectiveTodayPrice = Math.abs(catalogDelta) > 0.01 ? Math.max(0, saleDayPrice + catalogDelta) : saleDayPrice
        } else {
            // Legacy items created before catalogPriceAtSale existed: only revalue if updated strictly after sale day
            const prodUpdatedMs = it.product?.updatedAt ? new Date(it.product.updatedAt).getTime() : 0
            const catalogUpdatedAfterSale = saleCreatedMs > 0 && prodUpdatedMs > saleCreatedMs + 60_000
            effectiveTodayPrice = catalogUpdatedAfterSale ? catalogPrice : saleDayPrice
        }

        if (Math.abs(effectiveTodayPrice - saleDayPrice) > 0.01) {
            anyPriceRevalued = true
        }

        const dueAtSalePriceSDG = Math.round(unpaidQty * saleDayPrice * (1 - discountRatio))
        const dueTodaySDG = Math.round(unpaidQty * effectiveTodayPrice * (1 - discountRatio))

        rawDueAtSalePrice += unpaidQty * saleDayPrice
        rawDueToday += unpaidQty * effectiveTodayPrice

        return {
            saleItemId: it.id,
            productId: it.productId,
            productName: it.product?.name || `صنف #${it.productId}`,
            quantity: qty,
            unpaidQuantity: Number(unpaidQty.toFixed(4)),
            saleDayPrice,
            currentCatalogPrice: catalogPrice,
            effectiveTodayPrice,
            dueAtSalePriceSDG,
            dueTodaySDG,
            diffSDG: dueTodaySDG - dueAtSalePriceSDG
        }
    })

    const computedLiveRemaining = Math.max(0, Math.round(rawDueToday * (1 - discountRatio)))
    const baseAtSalePrices = Math.max(0, Math.round(rawDueAtSalePrice * (1 - discountRatio)))
    const liveRemainingSDG = anyPriceRevalued ? computedLiveRemaining : storedRemaining
    const revaluationDiffSDG = anyPriceRevalued ? liveRemainingSDG - baseAtSalePrices : 0

    return {
        mode: 'FLOATING_ITEM_PRICE',
        isFloating: true,
        floatingCurrency: null,
        currentExchangeRate: effectiveUsdRate,
        saleExchangeRate: saleRate,
        currentAedRate: effectiveAedRate,
        saleAedRate,
        totalUSD: Number(sale?.totalUSD || 0),
        paidUSD: Number(sale?.paidUSD || 0),
        remainingUSD: effectiveUsdRate > 0 ? Number((liveRemainingSDG / effectiveUsdRate).toFixed(2)) : 0,
        totalAED: Number(sale?.totalAED || 0),
        paidAED: Number(sale?.paidAED || 0),
        remainingAED: effectiveAedRate > 0 ? Number((liveRemainingSDG / effectiveAedRate).toFixed(2)) : 0,
        remainingRatio: fallbackRatio,
        storedRemainingSDG: storedRemaining,
        baselineRemainingAtSaleDaySDG: baseAtSalePrices,
        liveRemainingSDG,
        revaluationDiffSDG,
        liveTotalSDG: Math.round(paidAmount + liveRemainingSDG),
        discountRatio,
        itemsValuation
    }
}
