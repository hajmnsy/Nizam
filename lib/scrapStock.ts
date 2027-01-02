import { Prisma } from '@prisma/client'

export const SCRAP_CATEGORY_NAME = 'مخزن الإسكراب والتالف'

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

/**
 * Atomically increments or decrements the matching Scrap stock product inside `warehouseBranchId`.
 * Keeps main sellable stock 100% pure while making every received scrap piece a real,
 * trackable, auditable warehouse item inside «مخزن الإسكراب والتالف».
 */
export async function syncScrapWarehouseStock(
    tx: Prisma.TransactionClient | any,
    sourceProd: {
        name: string
        sku?: string | null
        weightPerUnit?: number | null
        length?: number | null
        thickness?: number | null
        width?: number | null
    },
    warehouseBranchId: number,
    deltaQty: number
) {
    if (!deltaQty || deltaQty === 0) return null

    const scrapName = buildScrapProductName(sourceProd.name)
    const scrapSku = sourceProd.sku?.trim() ? `SCRAP-${sourceProd.sku.trim().toUpperCase()}` : null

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
        return tx.product.update({
            where: { id: existing.id },
            data: { quantity: nextQty }
        })
    }

    if (deltaQty < 0) return null

    const scrapCategory = await ensureScrapCategory(tx, warehouseBranchId)
    return tx.product.create({
        data: {
            sku: scrapSku,
            name: scrapName,
            type: 'إسكراب / تالف',
            price: 0,
            purchasePriceUSD: 0,
            transportCostUSD: 0,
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
