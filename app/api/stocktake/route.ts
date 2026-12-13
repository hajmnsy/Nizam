export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { productMatchKey } from '@/lib/goodsReceipt'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId') || 'ALL'

        const sessionWhere: any = { branchId: { in: auth.tenantBranchIds } }
        if (!auth.isAdmin) {
            sessionWhere.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) sessionWhere.branchId = bId
        }

        const [sessions, branches, allProducts] = await Promise.all([
            prisma.stocktakeSession.findMany({
                where: sessionWhere,
                include: {
                    branch: { select: { id: true, name: true } },
                    items: { orderBy: { productName: 'asc' } }
                },
                orderBy: { createdAt: 'desc' },
                take: 60
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.product.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                include: {
                    branch: { select: { id: true, name: true } },
                    category: { select: { id: true, name: true } }
                },
                orderBy: [{ branchId: 'asc' }, { quantity: 'asc' }]
            })
        ])

        // Index all products by SKU / Name key across branches for Smart Transfer Suggestions
        const byKey = new Map<string, typeof allProducts>()
        for (const p of allProducts) {
            const key = productMatchKey(p)
            const list = byKey.get(key) || []
            list.push(p)
            byKey.set(key, list)
        }

        const lowStockAlerts = allProducts
            .filter(p => {
                const threshold = p.minStock > 0 ? p.minStock : 5
                return p.quantity <= threshold
            })
            .filter(p => (auth.isAdmin ? true : p.branchId === auth.activeBranchId))
            .map(p => {
                const threshold = p.minStock > 0 ? p.minStock : 5
                const key = productMatchKey(p)
                const siblings = (byKey.get(key) || []).filter(
                    other => other.branchId !== p.branchId && other.quantity > Math.max(other.minStock || 5, 5)
                )
                const suggestedQty = Math.max(1, threshold * 2 - p.quantity)
                return {
                    productId: p.id,
                    name: p.name,
                    sku: p.sku,
                    categoryName: p.category?.name || '-',
                    branchId: p.branchId,
                    branchName: p.branch?.name || '-',
                    quantity: p.quantity,
                    minStock: p.minStock,
                    effectiveThreshold: threshold,
                    surplusBranches: siblings
                        .sort((a, b) => b.quantity - a.quantity)
                        .map(s => ({
                            branchId: s.branchId,
                            branchName: s.branch?.name || '-',
                            sourceProductId: s.id,
                            availableQuantity: s.quantity,
                            suggestedTransferQty: Math.min(suggestedQty, Math.max(1, s.quantity - (s.minStock || 5)))
                        }))
                }
            })

        return NextResponse.json({
            sessions,
            branches,
            lowStockAlerts,
            productsForMinStock: allProducts
                .filter(p => (auth.role === 'ADMIN' ? (branchParam !== 'ALL' ? String(p.branchId) === branchParam : true) : p.branchId === auth.activeBranchId))
                .map(p => ({
                    id: p.id,
                    name: p.name,
                    branchId: p.branchId,
                    branchName: p.branch?.name || '-',
                    quantity: p.quantity,
                    minStock: p.minStock
                }))
        })
    } catch (error) {
        console.error('Error loading stocktake data:', error)
        return NextResponse.json({ error: 'فشل تحميل بيانات الجرد المخزني' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json()
        const parsedB = body.branchId ? parseInt(String(body.branchId), 10) : NaN
        const targetBranchId =
            auth!.isAdmin && !isNaN(parsedB) && auth!.tenantBranchIds.includes(parsedB)
                ? parsedB
                : auth!.activeBranchId

        const branch = await prisma.branch.findUnique({ where: { id: targetBranchId } })
        if (!branch) return NextResponse.json({ error: 'الفرع المحدد غير موجود' }, { status: 400 })

        const branchProducts = await prisma.product.findMany({
            where: { branchId: targetBranchId },
            orderBy: { name: 'asc' }
        })
        if (branchProducts.length === 0) {
            return NextResponse.json({ error: 'لا توجد أصناف مسجلة في هذا الفرع لبدء الجرد' }, { status: 400 })
        }

        const created = await prisma.$transaction(async tx => {
            const maxNum = await tx.stocktakeSession.aggregate({
                where: { branchId: { in: auth!.tenantBranchIds } },
                _max: { sessionNumber: true }
            })
            const sessionNumber = (maxNum._max.sessionNumber || 0) + 1

            return tx.stocktakeSession.create({
                data: {
                    sessionNumber,
                    title: body.title?.trim() || `جرد مخزن ${branch.name} — ${new Date().toLocaleDateString('ar-EG')}`,
                    branchId: targetBranchId,
                    status: 'DRAFT',
                    totalItems: branchProducts.length,
                    notes: body.notes?.trim() || null,
                    createdById: auth!.userId,
                    createdByName: auth!.displayName,
                    items: {
                        create: branchProducts.map(p => ({
                            productId: p.id,
                            productName: p.name,
                            systemQuantity: p.quantity,
                            countedQuantity: p.quantity, // default prefilled to system qty so counter edits only differences
                            variance: 0,
                            unitPrice: p.price || 0,
                            varianceValue: 0
                        }))
                    }
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    items: { orderBy: { productName: 'asc' } }
                }
            })
        })

        await recordAuditLog({
            action: 'STOCKTAKE_START',
            severity: 'INFO',
            entityType: 'STOCKTAKE',
            entityId: created.id,
            summary: `بدء جلسة جرد مخزني #${created.sessionNumber} في (${branch.name}) لعدد ${branchProducts.length} صنف`,
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error) {
        console.error('Error creating stocktake session:', error)
        return NextResponse.json({ error: 'فشل إنشاء جلسة الجرد' }, { status: 500 })
    }
}
