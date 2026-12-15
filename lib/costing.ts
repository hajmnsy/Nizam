import { getUnitWeightKg } from './tonnage'

export interface LandedCostInfo {
    purchaseCostUSD: number
    transportPerTonUSD: number
    unitWeightKg: number
    transportPerUnitUSD: number
    landedUnitCostUSD: number
    landedUnitCostSDG: number
    hasValidCost: boolean
}

export interface DynamicPricingInfo extends LandedCostInfo {
    targetMarginPct: number
    minMarginPct: number
    suggestedSellingPriceSDG: number
    minAllowedPriceSDG: number
    isDynamicPrice: boolean
}

export function roundToNearest500(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 0
    return Math.round(value / 500) * 500
}

/**
 * Computes the true landed unit cost for a product in both USD and SDG:
 *   landedUnitCostUSD = purchasePriceUSD (per piece) + (unitWeightKg / 1000) * transportCostUSD (per ton)
 *   landedUnitCostSDG = Math.round(landedUnitCostUSD * usdRate)
 *
 * Returns hasValidCost = false when purchasePriceUSD <= 0 or usdRate <= 0
 * so legacy items without recorded purchase cost never trigger false positives.
 */
export function computeProductLandedCost(
    product:
        | {
              purchasePriceUSD?: number | null
              transportCostUSD?: number | null
              weightPerUnit?: number | null
              weight?: number | null
              thickness?: number | null
              width?: number | null
              length?: number | null
          }
        | null
        | undefined,
    usdRate: number
): LandedCostInfo {
    const purchaseCostUSD = Math.max(0, Number(product?.purchasePriceUSD || 0))
    const transportPerTonUSD = Math.max(0, Number(product?.transportCostUSD ?? 0))
    const unitWeightKg = product
        ? getUnitWeightKg({
              weightPerUnit: product.weightPerUnit ?? product.weight ?? null,
              thickness: product.thickness ?? null,
              width: product.width ?? null,
              length: product.length ?? null
          })
        : 0

    const transportPerUnitUSD = unitWeightKg > 0 ? (unitWeightKg / 1000) * transportPerTonUSD : 0
    const landedUnitCostUSD = purchaseCostUSD > 0 ? purchaseCostUSD + transportPerUnitUSD : 0
    const safeRate = usdRate > 0 ? usdRate : 0
    const landedUnitCostSDG =
        landedUnitCostUSD > 0 && safeRate > 0 ? Math.round(landedUnitCostUSD * safeRate) : 0

    return {
        purchaseCostUSD: Number(purchaseCostUSD.toFixed(4)),
        transportPerTonUSD: Number(transportPerTonUSD.toFixed(2)),
        unitWeightKg: Number(unitWeightKg.toFixed(3)),
        transportPerUnitUSD: Number(transportPerUnitUSD.toFixed(4)),
        landedUnitCostUSD: Number(landedUnitCostUSD.toFixed(4)),
        landedUnitCostSDG,
        hasValidCost: purchaseCostUSD > 0 && safeRate > 0
    }
}

/**
 * Dynamic Auto-Pricing & Hidden Profit-Floor Guard:
 * - suggestedSellingPriceSDG = roundToNearest500(landedUnitCostSDG * (1 + targetMarginPct / 100))
 * - minAllowedPriceSDG       = Math.round(landedUnitCostSDG * (1 + minMarginPct / 100))
 *
 * Example: targetMarginPct = 15%, minMarginPct = 10%
 *   -> Auto-fills price at +15% margin (rounded to nearest 500 SDG)
 *   -> Allows silent cashier negotiation down to +10% margin (5% hidden flexibility)
 *   -> Triggers below-minimum alert only if net unit price drops under +10% margin!
 */
export function computeDynamicPricing(
    product:
        | {
              price?: number | null
              purchasePriceUSD?: number | null
              transportCostUSD?: number | null
              weightPerUnit?: number | null
              weight?: number | null
              thickness?: number | null
              width?: number | null
              length?: number | null
          }
        | null
        | undefined,
    usdRate: number,
    targetMarginPct?: number | null,
    minMarginPct?: number | null
): DynamicPricingInfo {
    const base = computeProductLandedCost(product, usdRate)
    const safeTarget = Math.max(
        0,
        targetMarginPct !== undefined && targetMarginPct !== null && Number.isFinite(Number(targetMarginPct))
            ? Number(targetMarginPct)
            : 15
    )
    const rawMin =
        minMarginPct !== undefined && minMarginPct !== null && Number.isFinite(Number(minMarginPct))
            ? Number(minMarginPct)
            : 10
    const safeMin = Math.max(0, Math.min(safeTarget, rawMin))
    const fallbackCatalogPrice = Math.max(0, Math.round(Number(product?.price || 0)))

    if (!base.hasValidCost || base.landedUnitCostSDG <= 0) {
        return {
            ...base,
            targetMarginPct: safeTarget,
            minMarginPct: safeMin,
            suggestedSellingPriceSDG: fallbackCatalogPrice,
            minAllowedPriceSDG: 0,
            isDynamicPrice: false
        }
    }

    const rawSuggested = base.landedUnitCostSDG * (1 + safeTarget / 100)
    const suggestedSellingPriceSDG = Math.max(500, roundToNearest500(rawSuggested))
    const minAllowedPriceSDG = Math.round(base.landedUnitCostSDG * (1 + safeMin / 100))

    return {
        ...base,
        targetMarginPct: safeTarget,
        minMarginPct: safeMin,
        suggestedSellingPriceSDG,
        minAllowedPriceSDG,
        isDynamicPrice: true
    }
}
