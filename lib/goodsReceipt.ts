export function productMatchKey(
    prod?: { sku?: string | null; name?: string | null } | null,
    fallbackName?: string | null
): string {
    if (prod?.sku && prod.sku.trim()) return `SKU:${prod.sku.trim().toUpperCase()}`
    const n = (prod?.name || fallbackName || '').trim().toLowerCase()
    return `NAME:${n}`
}

export async function recomputePurchaseReceiptStatus(tx: any, purchaseId: number) {
    const purchase = await tx.purchase.findUnique({
        where: { id: purchaseId },
        include: {
            items: { include: { product: { select: { id: true, sku: true, name: true } } } },
            goodsReceipts: {
                include: {
                    items: { include: { product: { select: { id: true, sku: true, name: true } } } }
                }
            }
        }
    })
    if (!purchase) return null

    const orderedMap = new Map<string, number>()
    for (const pi of purchase.items) {
        const key = productMatchKey(pi.product)
        orderedMap.set(key, (orderedMap.get(key) || 0) + (pi.quantity || 0))
    }

    const receivedMap = new Map<string, number>()
    let grandReceived = 0
    let grandScrap = 0
    for (const gr of purchase.goodsReceipts) {
        for (const gi of gr.items) {
            const key = productMatchKey(gi.product, gi.productName)
            receivedMap.set(key, (receivedMap.get(key) || 0) + (gi.receivedQuantity || 0))
            grandReceived += gi.receivedQuantity || 0
            grandScrap += gi.scrapQuantity || 0
        }
    }

    let nextStatus = 'PENDING'
    if (grandReceived <= 0 && grandScrap <= 0) {
        nextStatus = 'PENDING'
    } else {
        let hasOverageOrExtra = grandScrap > 0
        let hasShortage = false

        for (const [key, ordQty] of Array.from(orderedMap.entries())) {
            const recQty = receivedMap.get(key) || 0
            if (recQty > ordQty) hasOverageOrExtra = true
            else if (recQty < ordQty) hasShortage = true
        }
        for (const [key, recQty] of Array.from(receivedMap.entries())) {
            if (!orderedMap.has(key) && recQty > 0) {
                hasOverageOrExtra = true
            }
        }

        if (hasOverageOrExtra) {
            nextStatus = 'VARIANCE'
        } else if (!hasShortage) {
            nextStatus = 'RECEIVED'
        } else {
            nextStatus = 'PARTIAL'
        }
    }

    await tx.purchase.update({
        where: { id: purchaseId },
        data: { receiptStatus: nextStatus }
    })
    return nextStatus
}
