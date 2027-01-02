import { Prisma } from '@prisma/client'

export const SCRAP_CATEGORY_NAME = 'مخزن الإسكراب والتالف'

export interface ScrapDamageTier {
    id: string
    label: string
    shortLabel: string
    damagePercent: number
    description: string
    badgeClass: string
}

export const SCRAP_DAMAGE_TIERS: ScrapDamageTier[] = [
    {
        id: 'LIGHT',
        label: 'ضرر خفيف (15%)',
        shortLabel: 'خفيف',
        damagePercent: 15,
        description: 'خدوش أو انبعاج بسيط — صالح للاستخدام المباشر',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-300'
    },
    {
        id: 'MEDIUM',
        label: 'ضرر متوسط (35%)',
        shortLabel: 'متوسط',
        damagePercent: 35,
        description: 'تلف متوسط — يحتاج قص أو تعديل جزئي',
        badgeClass: 'bg-orange-100 text-orange-900 border-orange-300'
    },
    {
        id: 'SEVERE',
        label: 'ضرر جسيم (60%)',
        shortLabel: 'جسيم',
        damagePercent: 60,
        description: 'تلف كبير — استخدام محدود بخصم عالٍ',
        badgeClass: 'bg-rose-100 text-rose-900 border-rose-300'
    },
    {
        id: 'WEIGHT_SCRAP',
        label: 'خردة وزن (80%)',
        shortLabel: 'خردة وزن',
        damagePercent: 80,
        description: 'غير صالح للاستخدام — يُباع كخردة وزن / صهر',
        badgeClass: 'bg-slate-800 text-white border-slate-900'
    }
]

export function clampDamagePercent(val: any): number {
    const n = Number(val)
    if (!Number.isFinite(n) || n <= 0) return 0
    return Math.min(99, Math.round(n * 10) / 10)
}

export function getDamageSeverityMeta(damagePercent?: number | null): {
    label: string
    badgeClass: string
    isAppraised: boolean
} {
    const pct = clampDamagePercent(damagePercent)
    if (pct <= 0) {
        return {
            label: 'بانتظار التقييم',
            badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
            isAppraised: false
        }
    }
    if (pct <= 20) {
        return {
            label: `ضرر خفيف (${pct}%)`,
            badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
            isAppraised: true
        }
    }
    if (pct <= 45) {
        return {
            label: `ضرر متوسط (${pct}%)`,
            badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
            isAppraised: true
        }
    }
    if (pct <= 70) {
        return {
            label: `ضرر جسيم (${pct}%)`,
            badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
            isAppraised: true
        }
    }
    return {
        label: `خردة وزن (${pct}%)`,
        badgeClass: 'bg-slate-800 text-white border-slate-900',
        isAppraised: true
    }
}

/**
 * Computes suggested scrap selling price (in SDG) from the reference normal selling price
 * (or landed purchase cost in SDG) and the estimated damage percentage (0–99%).
 */
export function computeScrapSellingPriceSDG(
    referencePriceSDG: number,
    damagePercent: number
): number {
    const base = Math.max(0, Number(referencePriceSDG || 0))
    if (base <= 0) return 0
    const pct = clampDamagePercent(damagePercent)
    const raw = base * (1 - pct / 100)
    if (raw <= 0) return 0
    if (raw >= 5000) return Math.round(raw / 500) * 500
    return Math.round(raw)
}

/**
 * Extracts exact unit purchase cost in USD from a linked Purchase + PurchaseItem,
 * falling back to the parent product's purchasePriceUSD when no purchase invoice is linked.
 */
export function resolveUnitPurchasePriceUSD(params: {
    purchaseCurrency?: string | null
    purchaseCurrencyRate?: number | null
    purchaseItemPriceSDG?: number | null
    purchaseItemPriceCurrency?: number | null
    fallbackProductUSD?: number | null
    branchUsdRate?: number | null
}): number {
    const cur = String(params.purchaseCurrency || 'SDG').toUpperCase()
    const itemCurPrice = Number(params.purchaseItemPriceCurrency || 0)
    const itemSdgPrice = Number(params.purchaseItemPriceSDG || 0)
    const usdRate = Number(params.branchUsdRate || 0) || (cur === 'USD' ? Number(params.purchaseCurrencyRate || 0) : 0)

    if (cur === 'USD' && itemCurPrice > 0) {
        return Math.round(itemCurPrice * 10000) / 10000
    }
    if (itemSdgPrice > 0 && usdRate > 0) {
        return Math.round((itemSdgPrice / usdRate) * 10000) / 10000
    }
    if (cur === 'AED' && itemCurPrice > 0) {
        // Fallback USD/AED peg when branchUsdRate is not yet configured
        return Math.round((itemCurPrice / 3.6725) * 10000) / 10000
    }
    return Math.max(0, Number(params.fallbackProductUSD || 0))
}

export function isScrapProductLike(p?: { name?: string | null; type?: string | null; category?: { name?: string | null } | null } | null): boolean {
    if (!p) return false
    const combined = `${p.name || ''} ${p.type || ''} ${p.category?.name || ''}`.toLowerCase()
    return (
        combined.includes('إسكراب') ||
        combined.includes('اسكراب') ||
        combined.includes('سكراب') ||
        combined.includes('تالف') ||
        combined.includes('scrap')
    )
}

export function buildScrapProductName(sourceName: string): string {
    const clean = String(sourceName || '').trim()
    if (!clean) return 'إسكراب / تالف'
    if (clean.startsWith('إسكراب —') || clean.startsWith('اسكراب —') || clean.startsWith('إسكراب -')) {
        return clean
    }
    return `إسكراب — ${clean}`
}

export function stripScrapPrefix(scrapName: string): string {
    return String(scrapName || '')
        .replace(/^إسكراب\s*[—\-]\s*/i, '')
        .replace(/^اسكراب\s*[—\-]\s*/i, '')
        .trim()
}

export async function ensureScrapCategory(
    tx: Prisma.TransactionClient | any,
    branchId: number
) {
    const existing = await tx.category.findFirst({
        where: {
            branchId,
            OR: [
                { name: SCRAP_CATEGORY_NAME },
                { name: { contains: 'سكراب', mode: 'insensitive' } },
                { name: { contains: 'إسكراب', mode: 'insensitive' } }
            ]
        }
    })
    if (existing) return existing

    return tx.category.create({
        data: {
            name: SCRAP_CATEGORY_NAME,
            sellingPricePerTonUSD: 0,
            branchId
        }
    })
}

export interface SyncScrapOptions {
    purchasePriceUSD?: number
    transportCostUSD?: number
    baseSellingPriceSDG?: number
    damagePercent?: number
    customSellingPriceSDG?: number
}

/**
 * Atomically increments or decrements the matching Scrap stock product inside `warehouseBranchId`.
 * Keeps main sellable stock 100% pure while making every received scrap piece a real,
 * trackable, auditable warehouse item inside «مخزن الإسكراب والتالف» — inheriting the exact
 * purchase price from the Purchase Invoice and pricing sale value from estimated damage degree.
 */
export async function syncScrapWarehouseStock(
    tx: Prisma.TransactionClient | any,
    sourceProd: {
        name: string
        sku?: string | null
        price?: number | null
        purchasePriceUSD?: number | null
        transportCostUSD?: number | null
        weightPerUnit?: number | null
        length?: number | null
        thickness?: number | null
        width?: number | null
    },
    warehouseBranchId: number,
    deltaQty: number,
    options?: SyncScrapOptions
) {
    if (!deltaQty || deltaQty === 0) return null

    const scrapName = buildScrapProductName(sourceProd.name)
    const scrapSku = sourceProd.sku?.trim() ? `SCRAP-${sourceProd.sku.trim().toUpperCase()}` : null

    const resolvedPurchaseUSD = Math.max(
        0,
        options?.purchasePriceUSD !== undefined && options.purchasePriceUSD > 0
            ? Number(options.purchasePriceUSD)
            : Number(sourceProd.purchasePriceUSD || 0)
    )
    const resolvedTransportUSD = Math.max(
        0,
        options?.transportCostUSD !== undefined && options.transportCostUSD >= 0
            ? Number(options.transportCostUSD)
            : Number(sourceProd.transportCostUSD || 0)
    )
    const dmgPct = clampDamagePercent(options?.damagePercent)
    const refBaseSDG = Math.max(
        0,
        options?.baseSellingPriceSDG !== undefined && options.baseSellingPriceSDG > 0
            ? Number(options.baseSellingPriceSDG)
            : Number(sourceProd.price || 0)
    )
    const computedSaleSDG =
        options?.customSellingPriceSDG !== undefined && options.customSellingPriceSDG > 0
            ? Math.round(options.customSellingPriceSDG)
            : dmgPct > 0 && refBaseSDG > 0
            ? computeScrapSellingPriceSDG(refBaseSDG, dmgPct)
            : 0

    const existing = await tx.product.findFirst({
        where: {
            branchId: warehouseBranchId,
            OR: [
                ...(scrapSku ? [{ sku: scrapSku }] : []),
                { name: { equals: scrapName, mode: 'insensitive' } }
            ]
        }
    })

    if (existing) {
        const nextQty = Math.max(0, (existing.quantity || 0) + deltaQty)
        const updateData: any = { quantity: nextQty }
        if (deltaQty > 0) {
            if (resolvedPurchaseUSD > 0) updateData.purchasePriceUSD = resolvedPurchaseUSD
            if (options?.transportCostUSD !== undefined && options.transportCostUSD > 0) {
                updateData.transportCostUSD = resolvedTransportUSD
            }
            if (dmgPct > 0) {
                updateData.damagePercent = dmgPct
                if (computedSaleSDG > 0) updateData.price = computedSaleSDG
            } else if (computedSaleSDG > 0 && (existing.price || 0) === 0) {
                updateData.price = computedSaleSDG
            }
        }
        return tx.product.update({
            where: { id: existing.id },
            data: updateData
        })
    }

    if (deltaQty < 0) return null

    const scrapCategory = await ensureScrapCategory(tx, warehouseBranchId)
    return tx.product.create({
        data: {
            sku: scrapSku,
            name: scrapName,
            type: 'إسكراب / تالف',
            price: computedSaleSDG,
            purchasePriceUSD: resolvedPurchaseUSD,
            transportCostUSD: resolvedTransportUSD,
            damagePercent: dmgPct,
            quantity: deltaQty,
            minStock: 0,
            weightPerUnit: sourceProd.weightPerUnit ?? null,
            length: sourceProd.length ?? null,
            thickness: sourceProd.thickness ?? null,
            width: sourceProd.width ?? null,
            categoryId: scrapCategory.id,
            branchId: warehouseBranchId
        }
    })
}
