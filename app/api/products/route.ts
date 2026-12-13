export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const allBranches =
            searchParams.get('allBranches') === 'true' || searchParams.get('crossBranch') === 'true'
        const targetBranchParam = searchParams.get('branchId')
        const parsedTarget = targetBranchParam ? parseInt(targetBranchParam, 10) : NaN
        const branchId =
            !isNaN(parsedTarget) && auth.tenantBranchIds.includes(parsedTarget)
                ? parsedTarget
                : auth.activeBranchId

        const whereCondition = allBranches ? { branchId: { in: auth.tenantBranchIds } } : { branchId }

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
                    branchId: { in: auth.tenantBranchIds },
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
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const json = await request.json()
        let categoryId = parseInt(json.categoryId, 10)
        if (isNaN(categoryId)) {
            const firstCat = await prisma.category.findFirst({ where: { branchId }, select: { id: true } })
            if (firstCat) {
                categoryId = firstCat.id
            } else {
                const createdCat = await prisma.category.create({ data: { name: 'عام', branchId } })
                categoryId = createdCat.id
            }
        }
        const product = await prisma.product.create({
            data: {
                sku: json.sku?.trim() || null,
                name: json.name,
                type: json.type,
                price: parseFloat(json.price),
                purchasePriceUSD: parseFloat(json.purchasePriceUSD) || 0,
                transportCostUSD: parseFloat(json.transportCostUSD) || 0,
                quantity: parseInt(json.quantity) || 0,
                minStock: Math.max(0, parseInt(json.minStock) || 0),
                weightPerUnit: json.weightPerUnit ? parseFloat(json.weightPerUnit) : null,
                length: json.length ? parseFloat(json.length) : null,
                thickness: json.thickness ? parseFloat(json.thickness) : null,
                width: json.width ? parseFloat(json.width) : null,
                categoryId,
                branchId
            }
        })

        await recordAuditLog({
            action: 'CREATE_PRODUCT',
            severity: 'INFO',
            entityType: 'PRODUCT',
            entityId: product.id,
            summary: `إضافة صنف للمخزن (${product.name}) بكمية ${product.quantity} بواسطة (${auth!.displayName})`,
            auth,
            branchId
        })

        return NextResponse.json(product)
    } catch (error) {
        return NextResponse.json({ error: 'Error creating product' }, { status: 500 })
    }
}
