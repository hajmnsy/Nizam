/**
 * Shared Cross-Branch Product Resolver (Nizam v2)
 * Finds or clones a matching Product record in `targetBranchId` so Goods Receipts,
 * Inter-Warehouse Transfers, and Warehouse Redirection ALWAYS update the exact branch inventory row.
 */
export async function findOrCreateProductInBranch(
    tx: any,
    sourceProduct: any,
    targetBranchId: number
) {
    if (!sourceProduct) {
        throw new Error('Source product not found')
    }
    if (sourceProduct.branchId === targetBranchId) {
        return sourceProduct
    }

    let targetProd = null
    if (sourceProduct.sku) {
        targetProd = await tx.product.findFirst({
            where: { branchId: targetBranchId, sku: sourceProduct.sku }
        })
    }
    if (!targetProd) {
        targetProd = await tx.product.findFirst({
            where: { branchId: targetBranchId, name: sourceProduct.name }
        })
    }
    if (targetProd) return targetProd

    // Match or create category in target branch
    let targetCategoryId = sourceProduct.categoryId
    const srcCat = await tx.category.findUnique({ where: { id: sourceProduct.categoryId } })
    if (srcCat) {
        let destCat = await tx.category.findFirst({
            where: { branchId: targetBranchId, name: srcCat.name }
        })
        if (!destCat) {
            destCat = await tx.category.create({
                data: {
                    name: srcCat.name,
                    sellingPricePerTonUSD: srcCat.sellingPricePerTonUSD || 0,
                    branchId: targetBranchId
                }
            })
        }
        targetCategoryId = destCat.id
    }

    return tx.product.create({
        data: {
            sku: sourceProduct.sku || null,
            name: sourceProduct.name,
            type: sourceProduct.type ?? null,
            thickness: sourceProduct.thickness ?? null,
            width: sourceProduct.width ?? null,
            length: sourceProduct.length ?? null,
            weightPerUnit: sourceProduct.weightPerUnit ?? null,
            price: sourceProduct.price,
            purchasePriceUSD: sourceProduct.purchasePriceUSD || 0,
            transportCostUSD: sourceProduct.transportCostUSD ?? 15,
            quantity: 0,
            minStock: sourceProduct.minStock || 0,
            categoryId: targetCategoryId,
            branchId: targetBranchId
        }
    })
}
