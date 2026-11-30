export type CreditPricingMode = 'FIXED' | 'FLOATING_USD' | 'FLOATING_ITEM_PRICE'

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
    currentExchangeRate: number
    saleExchangeRate: number
    totalUSD: number
    paidUSD: number
    remainingUSD: number
    remainingRatio: number
    storedRemainingSDG: number
    liveRemainingSDG: number
    revaluationDiffSDG: number
    liveTotalSDG: number
    discountRatio: number
    itemsValuation: ItemLiveValuation[]
}

export function normalizeCreditPricingMode(mode?: string | null): CreditPricingMode {
    if (mode === 'FLOATING_USD') return 'FLOATING_USD'
    if (mode === 'FLOATING_ITEM_PRICE') return 'FLOATING_ITEM_PRICE'
    return 'FIXED'
}

export function computeLiveCreditValuation(
    sale: any,
    currentExchangeRate: number,
    options?: {
        overrideExchangeRate?: number
        overrideItemPrices?: Record<number, number>
    }
): LiveCreditValuation {
    const mode = normalizeCreditPricingMode(sale?.creditPricingMode)
    const saleRate = Number(sale?.saleExchangeRate || 0)
    const effectiveRate =
        options?.overrideExchangeRate && options.overrideExchangeRate > 0
            ? Number(options.overrideExchangeRate)
            : currentExchangeRate > 0
            ? Number(currentExchangeRate)
            : saleRate > 0
            ? saleRate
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
            currentExchangeRate: effectiveRate,
            saleExchangeRate: saleRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: 0,
            remainingRatio: 0,
            storedRemainingSDG: 0,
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
            currentExchangeRate: effectiveRate,
            saleExchangeRate: saleRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: effectiveRate > 0 ? Number((storedRemaining / effectiveRate).toFixed(2)) : 0,
            remainingRatio: saleTotal > 0 ? Number((storedRemaining / saleTotal).toFixed(6)) : 0,
            storedRemainingSDG: storedRemaining,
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
                : effectiveRate > 0
                ? Number((storedRemaining / effectiveRate).toFixed(4))
                : 0

        const liveRemainingSDG = Math.max(0, Math.round(storedRemUSD * effectiveRate))
        const baselineAtSaleRate = Math.round(storedRemUSD * (saleRate > 0 ? saleRate : effectiveRate))
        const revaluationDiffSDG = liveRemainingSDG - baselineAtSaleRate

        return {
            mode: 'FLOATING_USD',
            isFloating: true,
            currentExchangeRate: effectiveRate,
            saleExchangeRate: saleRate > 0 ? saleRate : effectiveRate,
            totalUSD: Number(sale?.totalUSD || 0),
            paidUSD: Number(sale?.paidUSD || 0),
            remainingUSD: Number(storedRemUSD.toFixed(4)),
            remainingRatio:
                Number(sale?.totalUSD || 0) > 0
                    ? Number((storedRemUSD / Number(sale.totalUSD)).toFixed(6))
                    : 1,
            storedRemainingSDG: storedRemaining,
            liveRemainingSDG,
            revaluationDiffSDG,
            liveTotalSDG: Math.round(paidAmount + liveRemainingSDG),
            discountRatio,
            itemsValuation: []
        }
    }

    // Mode 3: Floating Item Price (revalued at payment-day catalog selling prices)
    const fallbackRatio =
        sale?.remainingRatio !== undefined && sale?.remainingRatio !== null
            ? Math.max(0, Math.min(1, Number(sale.remainingRatio)))
            : saleTotal > 0
            ? Math.max(0, Math.min(1, storedRemaining / saleTotal))
            : 1

    let rawDueToday = 0
    let rawDueAtSalePrice = 0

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

        const overrideP = options?.overrideItemPrices?.[it.id]
        const effectiveTodayPrice =
            overrideP !== undefined && !isNaN(Number(overrideP)) && Number(overrideP) >= 0
                ? Number(overrideP)
                : catalogPrice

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

    const liveRemainingSDG = Math.max(0, Math.round(rawDueToday * (1 - discountRatio)))
    const baseAtSalePrices = Math.max(0, Math.round(rawDueAtSalePrice * (1 - discountRatio)))
    const revaluationDiffSDG = liveRemainingSDG - baseAtSalePrices

    return {
        mode: 'FLOATING_ITEM_PRICE',
        isFloating: true,
        currentExchangeRate: effectiveRate,
        saleExchangeRate: saleRate,
        totalUSD: Number(sale?.totalUSD || 0),
        paidUSD: Number(sale?.paidUSD || 0),
        remainingUSD: effectiveRate > 0 ? Number((liveRemainingSDG / effectiveRate).toFixed(2)) : 0,
        remainingRatio: fallbackRatio,
        storedRemainingSDG: storedRemaining,
        liveRemainingSDG,
        revaluationDiffSDG,
        liveTotalSDG: Math.round(paidAmount + liveRemainingSDG),
        discountRatio,
        itemsValuation
    }
}
