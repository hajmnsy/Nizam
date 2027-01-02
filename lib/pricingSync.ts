import { PrismaClient } from '@prisma/client'
import { computeDynamicPricing } from '@/lib/costing'
import { isScrapProductLike } from '@/lib/scrapStock'

export interface RepriceResult {
    updatedCount: number
    skippedScrapCount: number
    usdRate: number
    targetMarginPct: number
}

/**
 * Recomputes `Product.price` across a tenant's branches from:
 *   (purchasePriceUSD + (unitWeightKg / 1000) * transportCostUSD) * usdRate * (1 + targetMarginPct / 100)
 * Strictly skips Scrap/Damaged products so damage-degree appraisals are never overwritten.
 */
export async function repriceTenantProductsFromFxAndMargin(
    prisma: PrismaClient | any,
    tenantBranchIds: number[],
    usdRateOverride?: number,
    targetMarginOverride?: number
): Promise<RepriceResult> {
    if (!tenantBranchIds.length) {
        return { updatedCount: 0, skippedScrapCount: 0, usdRate: 0, targetMarginPct: 15 }
    }

    const settings = await prisma.setting.findMany({
        where: { branchId: { in: tenantBranchIds } },
        select: {
            branchId: true,
            exchangeRate: true,
            targetNetProfitMargin: true,
            minProfitMargin: true
        }
    })

    const settingByBranch = new Map<number, any>(settings.map((s: any) => [s.branchId, s]))
    const fallbackRate =
        Number(usdRateOverride || 0) ||
        Number(settings.find((s: any) => (s.exchangeRate || 0) > 0)?.exchangeRate || 0)

    const fallbackTargetMargin =
        targetMarginOverride !== undefined && Number.isFinite(targetMarginOverride)
            ? Math.max(0, targetMarginOverride)
            : Number(settings.find((s: any) => s.targetNetProfitMargin !== undefined)?.targetNetProfitMargin ?? 15)

    if (fallbackRate <= 0) {
        return { updatedCount: 0, skippedScrapCount: 0, usdRate: 0, targetMarginPct: fallbackTargetMargin }
    }

    const products = await prisma.product.findMany({
        where: { branchId: { in: tenantBranchIds } },
        include: { category: { select: { name: true } } }
    })

    let updatedCount = 0
    let skippedScrapCount = 0

    for (const p of products) {
        if (isScrapProductLike(p)) {
            skippedScrapCount++
            continue
        }
        if (!p.purchasePriceUSD || p.purchasePriceUSD <= 0) continue

        const bSet = settingByBranch.get(p.branchId)
        const rate = Number(usdRateOverride || 0) || Number(bSet?.exchangeRate || 0) || fallbackRate
        const marginPct =
            targetMarginOverride !== undefined && Number.isFinite(targetMarginOverride)
                ? Math.max(0, targetMarginOverride)
                : Number(bSet?.targetNetProfitMargin ?? fallbackTargetMargin)
        const minMarginPct = Number(bSet?.minProfitMargin ?? 10)

        const info = computeDynamicPricing(p, rate, marginPct, minMarginPct)
        if (info.isDynamicPrice && info.suggestedSellingPriceSDG > 0 && info.suggestedSellingPriceSDG !== p.price) {
            await prisma.product.update({
                where: { id: p.id },
                data: { price: info.suggestedSellingPriceSDG }
            })
            updatedCount++
        }
    }

    return {
        updatedCount,
        skippedScrapCount,
        usdRate: fallbackRate,
        targetMarginPct: fallbackTargetMargin
    }
}
