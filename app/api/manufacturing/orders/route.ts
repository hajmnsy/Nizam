export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { computeProductLandedCost } from '@/lib/costing'

function estimateRawUnitCostLocal(product: any, usdRate: number): number {
    const landed = computeProductLandedCost(product, usdRate)
    if (landed.hasValidCost && landed.landedUnitCostSDG > 0) {
        return landed.landedUnitCostSDG
    }
    return Math.round((Number(product?.price || 0) * 0.8) * 100) / 100
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const statusFilter = searchParams.get('status')
        const branchParam = searchParams.get('branchId')
        const targetBranchId =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const where: any = {
            tenantId: auth.tenantId,
            ...(targetBranchId ? { branchId: targetBranchId } : {}),
            ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter } : {})
        }

        const orders = await prisma.productionOrder.findMany({
            where,
            include: {
                branch: { select: { id: true, name: true } },
                bom: { select: { id: true, code: true, name: true, expectedScrapPct: true } },
                outputProduct: { select: { id: true, sku: true, name: true, quantity: true, price: true } },
                materials: {
                    include: {
                        rawProduct: { select: { id: true, sku: true, name: true, quantity: true, price: true } }
                    },
                    orderBy: { id: 'asc' }
                }
            },
            orderBy: { createdAt: 'desc' },
            take: 150
        })

        const completedOrders = orders.filter(o => o.status === 'COMPLETED')
        const totalProducedUnits = completedOrders.reduce((s, o) => s + (o.producedQuantity || 0), 0)
        const totalScrapUnits = completedOrders.reduce((s, o) => s + (o.scrapQuantity || 0), 0)
        const totalAttempted = totalProducedUnits + totalScrapUnits
        const avgYieldPct = totalAttempted > 0 ? Number(((totalProducedUnits / totalAttempted) * 100).toFixed(1)) : 100
        const totalProductionCost = Math.round(completedOrders.reduce((s, o) => s + (o.totalProductionCost || 0), 0))

        const summary = {
            totalOrders: orders.length,
            plannedCount: orders.filter(o => o.status === 'PLANNED').length,
            inProgressCount: orders.filter(o => o.status === 'IN_PROGRESS').length,
            completedCount: completedOrders.length,
            totalProducedUnits,
            totalScrapUnits,
            avgYieldPct,
            totalProductionCost
        }

        return NextResponse.json({ orders, summary })
    } catch (error) {
        console.error('GET /api/manufacturing/orders error:', error)
        return NextResponse.json({ error: 'تعذر تحميل أوامر الإنتاج' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const bomId = body.bomId ? parseInt(String(body.bomId), 10) : null
        const plannedQuantity = Math.max(1, parseInt(String(body.plannedQuantity || '1'), 10) || 1)
        const startImmediately = body.startImmediately === true

        let outputProduct: any = null
        let branchId = auth.activeBranchId
        let laborCost = Math.max(0, parseFloat(String(body.laborCost || '0')) || 0)
        let overheadCost = Math.max(0, parseFloat(String(body.overheadCost || '0')) || 0)
        let explodedMaterials: Array<{
            rawProductId: number
            rawProductName: string
            plannedQuantity: number
            unitCost: number
            totalCost: number
        }> = []

        const setting = await prisma.setting.findFirst({
            where: { branchId: auth.activeBranchId },
            select: { exchangeRate: true }
        })
        const usdRate = setting?.exchangeRate || 1

        if (bomId && !isNaN(bomId)) {
            const bom = await prisma.billOfMaterials.findFirst({
                where: { id: bomId, tenantId: auth.tenantId },
                include: {
                    outputProduct: true,
                    items: { include: { rawProduct: true } }
                }
            })
            if (!bom) return NextResponse.json({ error: 'قائمة المواد (BOM) غير موجودة' }, { status: 404 })
            outputProduct = bom.outputProduct
            branchId = bom.branchId
            const batchFactor = bom.outputQuantity > 0 ? plannedQuantity / bom.outputQuantity : plannedQuantity

            if (body.laborCost === undefined || body.laborCost === '') {
                laborCost = Math.round(bom.laborCostPerBatch * batchFactor)
            }
            if (body.overheadCost === undefined || body.overheadCost === '') {
                overheadCost = Math.round(bom.overheadCostPerBatch * batchFactor)
            }

            explodedMaterials = bom.items.map(it => {
                const plannedQty = Math.round(it.quantityPerBatch * batchFactor * 100) / 100
                const unitCost = estimateRawUnitCostLocal(it.rawProduct, usdRate)
                return {
                    rawProductId: it.rawProductId,
                    rawProductName: it.rawProduct.name,
                    plannedQuantity: plannedQty,
                    unitCost,
                    totalCost: Math.round(plannedQty * unitCost)
                }
            })
        } else {
            const outProdId = parseInt(String(body.outputProductId || ''), 10)
            if (isNaN(outProdId)) {
                return NextResponse.json({ error: 'يرجى اختيار قائمة مواد (BOM) أو منتج نهائي' }, { status: 400 })
            }
            outputProduct = await prisma.product.findFirst({
                where: { id: outProdId, branchId: { in: auth.tenantBranchIds } }
            })
            if (!outputProduct) return NextResponse.json({ error: 'المنتج النهائي غير موجود' }, { status: 404 })
            branchId = outputProduct.branchId

            const rawInput = Array.isArray(body.materials) ? body.materials : []
            for (const m of rawInput) {
                const rawId = parseInt(String(m.rawProductId || ''), 10)
                const qty = parseFloat(String(m.plannedQuantity || '0'))
                if (isNaN(rawId) || qty <= 0) continue
                const rp = await prisma.product.findFirst({
                    where: { id: rawId, branchId: { in: auth.tenantBranchIds } }
                })
                if (!rp) continue
                const uc = m.unitCost !== undefined ? parseFloat(String(m.unitCost)) : estimateRawUnitCostLocal(rp, usdRate)
                explodedMaterials.push({
                    rawProductId: rp.id,
                    rawProductName: rp.name,
                    plannedQuantity: qty,
                    unitCost: uc,
                    totalCost: Math.round(qty * uc)
                })
            }
        }

        if (explodedMaterials.length === 0) {
            return NextResponse.json({ error: 'لا توجد خامات مضافة لأمر الإنتاج' }, { status: 400 })
        }

        const rawMaterialsCost = Math.round(explodedMaterials.reduce((s, m) => s + m.totalCost, 0))
        const totalProductionCost = Math.round(rawMaterialsCost + laborCost + overheadCost)
        const unitCost = plannedQuantity > 0 ? Math.round((totalProductionCost / plannedQuantity) * 100) / 100 : 0

        const maxNum = await prisma.productionOrder.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { orderNumber: true }
        })
        const nextOrderNumber = (maxNum._max.orderNumber || 0) + 1

        const created = await prisma.productionOrder.create({
            data: {
                tenantId: auth.tenantId,
                branchId,
                orderNumber: nextOrderNumber,
                bomId: bomId || null,
                outputProductId: outputProduct.id,
                outputProductName: outputProduct.name,
                plannedQuantity,
                rawMaterialsCost,
                laborCost,
                overheadCost,
                totalProductionCost,
                unitCost,
                status: startImmediately ? 'IN_PROGRESS' : 'PLANNED',
                startedAt: startImmediately ? new Date() : null,
                workCenter: body.workCenter ? String(body.workCenter).trim() : 'خط الإنتاج الرئيسي',
                supervisorName: body.supervisorName ? String(body.supervisorName).trim() : auth.displayName,
                plannedDate: body.plannedDate ? new Date(body.plannedDate) : new Date(),
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.displayName,
                materials: {
                    create: explodedMaterials.map(m => ({
                        rawProductId: m.rawProductId,
                        rawProductName: m.rawProductName,
                        plannedQuantity: m.plannedQuantity,
                        actualQuantity: m.plannedQuantity,
                        unitCost: m.unitCost,
                        totalCost: m.totalCost
                    }))
                }
            },
            include: {
                branch: { select: { id: true, name: true } },
                bom: { select: { id: true, code: true, name: true } },
                outputProduct: { select: { id: true, name: true, quantity: true } },
                materials: { include: { rawProduct: { select: { id: true, name: true, quantity: true } } } }
            }
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/manufacturing/orders error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء أمر الإنتاج' }, { status: 500 })
    }
}
