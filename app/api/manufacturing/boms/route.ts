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
        const branchParam = searchParams.get('branchId')
        const targetBranchId =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const setting = await prisma.setting.findFirst({
            where: { branchId: targetBranchId || auth.activeBranchId },
            select: { exchangeRate: true }
        })
        const usdRate = setting?.exchangeRate || 1

        const [boms, products] = await Promise.all([
            prisma.billOfMaterials.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(targetBranchId ? { branchId: targetBranchId } : {})
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    outputProduct: {
                        select: { id: true, sku: true, name: true, quantity: true, price: true, purchasePriceUSD: true, transportCostUSD: true, weightPerUnit: true }
                    },
                    items: {
                        include: {
                            rawProduct: {
                                select: { id: true, sku: true, name: true, quantity: true, price: true, purchasePriceUSD: true, transportCostUSD: true, weightPerUnit: true }
                            }
                        },
                        orderBy: { id: 'asc' }
                    },
                    _count: { select: { orders: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.product.findMany({
                where: {
                    branchId: targetBranchId ? targetBranchId : { in: auth.tenantBranchIds }
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    category: { select: { id: true, name: true } }
                },
                orderBy: [{ branchId: 'asc' }, { name: 'asc' }]
            })
        ])

        const enrichedBoms = boms.map(bom => {
            const rawBatchCost = bom.items.reduce((sum, it) => {
                const uc = estimateRawUnitCostLocal(it.rawProduct, usdRate)
                return sum + uc * it.quantityPerBatch
            }, 0)
            const totalBatchCost = rawBatchCost + (bom.laborCostPerBatch || 0) + (bom.overheadCostPerBatch || 0)
            const estimatedUnitCost = bom.outputQuantity > 0 ? Math.round((totalBatchCost / bom.outputQuantity) * 100) / 100 : 0
            return {
                ...bom,
                estimatedRawBatchCost: Math.round(rawBatchCost),
                estimatedTotalBatchCost: Math.round(totalBatchCost),
                estimatedUnitCost,
                items: bom.items.map(it => ({
                    ...it,
                    estimatedUnitCost: estimateRawUnitCostLocal(it.rawProduct, usdRate)
                }))
            }
        })

        return NextResponse.json({
            boms: enrichedBoms,
            products: products.map(p => ({
                ...p,
                estimatedUnitCost: estimateRawUnitCostLocal(p, usdRate)
            })),
            exchangeRate: usdRate
        })
    } catch (error) {
        console.error('GET /api/manufacturing/boms error:', error)
        return NextResponse.json({ error: 'تعذر تحميل قوائم المواد (BOM)' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const name = String(body.name || '').trim()
        const outputProductId = parseInt(String(body.outputProductId || ''), 10)
        const outputQuantity = Math.max(0.01, parseFloat(String(body.outputQuantity || '1')) || 1)
        const expectedScrapPct = Math.max(0, Math.min(50, parseFloat(String(body.expectedScrapPct || '2')) || 0))
        const laborCostPerBatch = Math.max(0, parseFloat(String(body.laborCostPerBatch || '0')) || 0)
        const overheadCostPerBatch = Math.max(0, parseFloat(String(body.overheadCostPerBatch || '0')) || 0)
        const rawItems = Array.isArray(body.items) ? body.items : []

        if (!name) return NextResponse.json({ error: 'يرجى إدخال اسم قائمة المواد (الوصفة الإنتاجية)' }, { status: 400 })
        if (isNaN(outputProductId)) return NextResponse.json({ error: 'يرجى اختيار المنتج النهائي' }, { status: 400 })
        if (rawItems.length === 0) return NextResponse.json({ error: 'يرجى إضافة خام واحد على الأقل داخل قائمة المواد' }, { status: 400 })

        const outputProduct = await prisma.product.findFirst({
            where: { id: outputProductId, branchId: { in: auth.tenantBranchIds } }
        })
        if (!outputProduct) return NextResponse.json({ error: 'المنتج النهائي غير موجود ضمن فروع المنشأة' }, { status: 404 })

        const cleanItems: Array<{ rawProductId: number; quantityPerBatch: number; notes: string | null }> = []
        for (const it of rawItems) {
            const rawId = parseInt(String(it.rawProductId || ''), 10)
            const qty = parseFloat(String(it.quantityPerBatch || '0'))
            if (isNaN(rawId) || qty <= 0) continue
            if (rawId === outputProductId) {
                return NextResponse.json({ error: 'لا يمكن أن يكون المنتج النهائي جزءاً من خاماته بنفسه' }, { status: 400 })
            }
            cleanItems.push({
                rawProductId: rawId,
                quantityPerBatch: qty,
                notes: it.notes ? String(it.notes).trim() : null
            })
        }

        if (cleanItems.length === 0) {
            return NextResponse.json({ error: 'يرجى تحديد كمية صالحة أكبر من الصفر لكل خام' }, { status: 400 })
        }

        const rawIds = Array.from(new Set(cleanItems.map(i => i.rawProductId)))
        const foundRawCount = await prisma.product.count({
            where: { id: { in: rawIds }, branchId: { in: auth.tenantBranchIds } }
        })
        if (foundRawCount !== rawIds.length) {
            return NextResponse.json({ error: 'أحد الخامات المختارة لا ينتمي لفروع هذه المنشأة' }, { status: 400 })
        }

        const existingCount = await prisma.billOfMaterials.count({ where: { tenantId: auth.tenantId } })
        const code = String(body.code || '').trim() || `BOM-${String(existingCount + 1).padStart(3, '0')}`

        const created = await prisma.billOfMaterials.create({
            data: {
                tenantId: auth.tenantId,
                branchId: outputProduct.branchId,
                code,
                name,
                outputProductId,
                outputQuantity,
                expectedScrapPct,
                laborCostPerBatch,
                overheadCostPerBatch,
                notes: body.notes ? String(body.notes).trim() : null,
                items: {
                    create: cleanItems
                }
            },
            include: {
                outputProduct: { select: { id: true, name: true, sku: true } },
                items: { include: { rawProduct: { select: { id: true, name: true, sku: true } } } }
            }
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json({ error: 'رمز قائمة المواد (BOM Code) مستخدم مسبقاً' }, { status: 409 })
        }
        console.error('POST /api/manufacturing/boms error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حفظ قائمة المواد' }, { status: 500 })
    }
}
