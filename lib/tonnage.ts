/**
 * Tonnage & Weight Calculation Utility (Nizam v2 - المصنع السوداني الماليزي)
 * `Product.weightPerUnit` is stored in Kilograms (kg).
 * 1 Metric Ton = 1,000 kg.
 */

export interface WeightableProduct {
    weightPerUnit?: number | null
    length?: number | null
    width?: number | null
    thickness?: number | null
}

/**
 * Returns unit weight in kilograms (kg).
 * Uses `weightPerUnit` when > 0, otherwise falls back to steel density (7850 kg/m^3) if dimensions exist.
 */
export function getUnitWeightKg(prod?: WeightableProduct | null): number {
    if (!prod) return 0
    const explicit = Number(prod.weightPerUnit || 0)
    if (Number.isFinite(explicit) && explicit > 0) return explicit

    const l = Number(prod.length || 0)
    const w = Number(prod.width || 0)
    const t = Number(prod.thickness || 0)
    if (l > 0 && w > 0 && t > 0) {
        return Number((l * (w / 1000) * (t / 1000) * 7850).toFixed(2))
    }
    return 0
}

export function computeItemsWeightKg(
    items: Array<{
        quantity?: number | null
        receivedQuantity?: number | null
        weightPerUnit?: number | null
        product?: WeightableProduct | null
    }>
): number {
    let totalKg = 0
    for (const item of items || []) {
        const qty = Number(item.receivedQuantity ?? item.quantity ?? 0)
        if (!Number.isFinite(qty) || qty <= 0) continue
        const unitKg =
            Number(item.weightPerUnit || 0) > 0
                ? Number(item.weightPerUnit)
                : getUnitWeightKg(item.product)
        if (unitKg > 0) {
            totalKg += unitKg * qty
        }
    }
    return Number(totalKg.toFixed(2))
}

export function computeItemsWeightTons(
    items: Array<{
        quantity?: number | null
        receivedQuantity?: number | null
        weightPerUnit?: number | null
        product?: WeightableProduct | null
    }>
): number {
    const kg = computeItemsWeightKg(items)
    return Number((kg / 1000).toFixed(4))
}

export function formatTons(tons: number): string {
    if (!Number.isFinite(tons) || tons === 0) return '0.000 طن'
    return `${tons.toFixed(3)} طن`
}
