export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const auth = await getAuthContext()
        // Allow CASHIER, WAREHOUSE, and ADMIN to inspect stock across all branches so cashiers can sell items available in other branches!
        const allBranches =
            Boolean(auth) &&
            (searchParams.get('allBranches') === 'true' || searchParams.get('crossBranch') === 'true')
        const targetBranchParam = searchParams.get('branchId')
        const branchId =
            targetBranchParam && !isNaN(parseInt(targetBranchParam))
                ? parseInt(targetBranchParam)
                : auth
                ? auth.activeBranchId
                : await resolveBranchId()

        const whereCondition = allBranches ? {} : { branchId }

        const products = await prisma.product.findMany({
            where: whereCondition,
            include: {
                category: true,
                branch: {
                    select: {
                        id: true,
                        name: true,
                        code: true
                    }
                }
            },
            orderBy: { createdAt: 'desc' }
        })

        const undeliveredItems = await prisma.saleItem.findMany({
            where: {
                sale: {
                    deliveryStatus: { in: ['PENDING', 'PARTIAL'] },
                    status: { in: ['PAID', 'CREDIT'] }
                },
                ...(allBranches
                    ? {}
                    : {
                          OR: [
                              { dispatchBranchId: branchId },
                              { dispatchBranchId: null, sale: { branchId } }
                          ]
                      })
            },
            select: {
                productId: true,
                quantity: true,
                deliveredQuantity: true
            }
        })

        const pendingMap = new Map<number, number>()
        for (const item of undeliveredItems) {
            const delivered = item.deliveredQuantity || 0
            const remaining = Math.max(0, item.quantity - delivered)
            if (remaining > 0) {
                pendingMap.set(item.productId, (pendingMap.get(item.productId) || 0) + remaining)
            }
        }

        const enrichedProducts = products.map(p => {
            const pendingQuantity = pendingMap.get(p.id) || 0
            return {
                ...p,
                availableQuantity: p.quantity,
                pendingQuantity,
                physicalQuantity: p.quantity + pendingQuantity
            }
        })

        return NextResponse.json(enrichedProducts)
    } catch (error) {
        console.error('Error fetching products:', error)
        return NextResponse.json({ error: 'Error fetching products' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const branchId = auth.activeBranchId
        const json = await request.json()
        const product = await prisma.product.create({
            data: {
                sku: json.sku?.trim() || null,
                name: json.name,
                type: json.type,
                price: parseFloat(json.price),
                purchasePriceUSD: parseFloat(json.purchasePriceUSD) || 0,
                transportCostUSD: parseFloat(json.transportCostUSD) || 15,
                quantity: parseInt(json.quantity) || 0,
                minStock: Math.max(0, parseInt(json.minStock) || 0),
                weightPerUnit: json.weightPerUnit ? parseFloat(json.weightPerUnit) : null,
                length: json.length ? parseFloat(json.length) : null,
                thickness: json.thickness ? parseFloat(json.thickness) : null,
                width: json.width ? parseFloat(json.width) : null,
                categoryId: parseInt(json.categoryId) || 1,
                branchId
            }
        })

        await recordAuditLog({
            action: 'CREATE_PRODUCT',
            severity: 'INFO',
            entityType: 'PRODUCT',
            entityId: product.id,
            summary: `إضافة صنف للمخزن (${product.name}) بكمية ${product.quantity} بواسطة (${auth.displayName})`,
            auth,
            branchId
        })

        return NextResponse.json(product)
    } catch (error) {
        return NextResponse.json({ error: 'Error creating product' }, { status: 500 })
    }
}
