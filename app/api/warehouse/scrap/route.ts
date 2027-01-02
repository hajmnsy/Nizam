export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { buildScrapProductName, isScrapProductLike, syncScrapWarehouseStock } from '@/lib/scrapStock'
import { getUnitWeightKg } from '@/lib/tonnage'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const targetBranchIds =
            branchParam && branchParam !== 'ALL'
                ? (() => {
                      const bid = parseInt(branchParam, 10)
                      return !isNaN(bid) && auth.tenantBranchIds.includes(bid) ? [bid] : auth.tenantBranchIds
                  })()
                : auth.tenantBranchIds

        // 1. Load all GoodsReceiptItems with scrapQuantity > 0 across tenant branches
        const receiptScrapItems = await prisma.goodsReceiptItem.findMany({
            where: {
                scrapQuantity: { gt: 0 },
                receipt: { warehouseBranchId: { in: targetBranchIds } }
            },
            include: {
                product: {
                    select: {
                        id: true,
                        sku: true,
                        name: true,
                        weightPerUnit: true,
                        length: true,
                        thickness: true,
                        width: true
                    }
                },
                receipt: {
                    select: {
                        id: true,
                        receiptNumber: true,
                        receivedAt: true,
                        supplierName: true,
                        truckPlate: true,
                        warehouseBranchId: true,
                        warehouseBranch: { select: { id: true, name: true } },
                        purchase: { select: { id: true, invoiceNumber: true } }
                    }
                }
            },
            orderBy: { id: 'desc' },
            take: 250
        })

        // 2. Retroactively backfill any historical receipt scrap that wasn't synced into Scrap Warehouse products yet
        if (receiptScrapItems.length > 0) {
            const groupedByBranchAndName = new Map<
                string,
                {
                    branchId: number
                    sourceProd: {
                        name: string
                        sku?: string | null
                        weightPerUnit?: number | null
                        length?: number | null
                        thickness?: number | null
                        width?: number | null
                    }
                    totalScrap: number
                }
            >()

            for (const gi of receiptScrapItems) {
                const bId = gi.receipt.warehouseBranchId
                const baseName = gi.product?.name || gi.productName
                const scrapName = buildScrapProductName(baseName)
                const key = `${bId}:${scrapName.toLowerCase()}`
                const cur = groupedByBranchAndName.get(key)
                if (cur) {
                    cur.totalScrap += gi.scrapQuantity || 0
                } else {
                    groupedByBranchAndName.set(key, {
                        branchId: bId,
                        sourceProd: {
                            name: baseName,
                            sku: gi.product?.sku ?? null,
                            weightPerUnit: gi.product?.weightPerUnit ?? null,
                            length: gi.product?.length ?? null,
                            thickness: gi.product?.thickness ?? null,
                            width: gi.product?.width ?? null
                        },
                        totalScrap: gi.scrapQuantity || 0
                    })
                }
            }

            const existingScrapProducts = await prisma.product.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    OR: [
                        { name: { contains: 'إسكراب', mode: 'insensitive' } },
                        { name: { contains: 'اسكراب', mode: 'insensitive' } },
                        { name: { contains: 'سكراب', mode: 'insensitive' } },
                        { type: { contains: 'إسكراب', mode: 'insensitive' } }
                    ]
                },
                select: { id: true, name: true, sku: true, branchId: true }
            })
            const existingKeySet = new Set(
                existingScrapProducts.map(p => `${p.branchId}:${p.name.trim().toLowerCase()}`)
            )

            for (const entry of Array.from(groupedByBranchAndName.values())) {
                const expectedName = buildScrapProductName(entry.sourceProd.name).toLowerCase()
                const key = `${entry.branchId}:${expectedName}`
                if (!existingKeySet.has(key) && entry.totalScrap > 0) {
                    await syncScrapWarehouseStock(prisma, entry.sourceProd, entry.branchId, entry.totalScrap).catch(() => {})
                    existingKeySet.add(key)
                }
            }
        }

        // 3. Query all Scrap Warehouse Products now present in Inventory
        const allProductsInBranches = await prisma.product.findMany({
            where: { branchId: { in: targetBranchIds } },
            include: {
                category: { select: { id: true, name: true } },
                branch: { select: { id: true, name: true } }
            },
            orderBy: [{ quantity: 'desc' }, { name: 'asc' }]
        })

        const scrapProducts = allProductsInBranches
            .filter(p => isScrapProductLike(p))
            .map(p => {
                const unitKg = getUnitWeightKg(p)
                const weightTons = Number(((unitKg * (p.quantity || 0)) / 1000).toFixed(3))
                return {
                    ...p,
                    weightTons
                }
            })

        const totalUnits = scrapProducts.reduce((s, p) => s + (p.quantity || 0), 0)
        const totalTons = Number(scrapProducts.reduce((s, p) => s + (p.weightTons || 0), 0).toFixed(3))
        const totalValueSDG = Math.round(scrapProducts.reduce((s, p) => s + (p.quantity || 0) * (p.price || 0), 0))

        return NextResponse.json({
            scrapProducts,
            receiptScrapLog: receiptScrapItems.map(gi => ({
                id: gi.id,
                receiptId: gi.receipt.id,
                receiptNumber: gi.receipt.receiptNumber,
                receivedAt: gi.receipt.receivedAt,
                supplierName: gi.receipt.supplierName,
                truckPlate: gi.receipt.truckPlate,
                warehouseBranchId: gi.receipt.warehouseBranchId,
                warehouseBranchName: gi.receipt.warehouseBranch?.name || '',
                purchaseInvoice: gi.receipt.purchase?.invoiceNumber || (gi.receipt.purchase?.id ? `#${gi.receipt.purchase.id}` : null),
                productName: gi.product?.name || gi.productName,
                scrapQuantity: gi.scrapQuantity,
                notes: gi.notes
            })),
            totals: {
                itemsCount: scrapProducts.length,
                totalUnits,
                totalTons,
                totalValueSDG
            }
        })
    } catch (error) {
        console.error('Error fetching warehouse scrap:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات مخزن الإسكراب والتالف' }, { status: 500 })
    }
}
