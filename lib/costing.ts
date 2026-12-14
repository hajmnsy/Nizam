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
              name?: string | null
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
