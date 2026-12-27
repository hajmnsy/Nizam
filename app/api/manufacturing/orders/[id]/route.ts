export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked, postProductionOrderJournal } from '@/lib/accounting'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف أمر الإنتاج غير صالح' }, { status: 400 })

        const order = await prisma.productionOrder.findFirst({
            where: { id, tenantId: auth.tenantId },
            include: {
                outputProduct: true,
                materials: { include: { rawProduct: true } }
            }
        })
        if (!order) return NextResponse.json({ error: 'أمر الإنتاج غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'START') {
            if (order.status !== 'PLANNED') {
                return NextResponse.json({ error: 'لا يمكن بدء تشغيل إلا الأوامر المخططة فقط' }, { status: 400 })
            }
            const started = await prisma.productionOrder.update({
                where: { id },
                data: { status: 'IN_PROGRESS', startedAt: new Date() }
            })
            return NextResponse.json(started)
        }

        if (action === 'CANCEL') {
            if (order.status === 'COMPLETED') {
                return NextResponse.json({ error: 'لا يمكن إلغاء أمر إنتاج مكتمل ومرحّل للمخزن والمحاسبة' }, { status: 400 })
            }
            const cancelled = await prisma.productionOrder.update({
                where: { id },
                data: { status: 'CANCELLED', notes: body.notes ? String(body.notes) : order.notes }
            })
            return NextResponse.json(cancelled)
        }

        if (action === 'COMPLETE') {
            if (order.status === 'COMPLETED') {
                return NextResponse.json({ error: 'تم إغلاق وترحيل أمر الإنتاج هذا مسبقاً' }, { status: 400 })
            }
            if (order.status === 'CANCELLED') {
                return NextResponse.json({ error: 'لا يمكن إغلاق أمر إنتاج ملغى' }, { status: 400 })
            }

            const completedAt = body.completedAt ? new Date(body.completedAt) : new Date()
            const periodCheck = await checkFiscalPeriodLocked(auth.tenantId, completedAt)
            if (periodCheck.locked) {
                return NextResponse.json({ error: periodCheck.error }, { status: 409 })
            }

            const producedQuantity = Math.max(0, parseInt(String(body.producedQuantity ?? order.plannedQuantity), 10) || 0)
            const scrapQuantity = Math.max(0, parseInt(String(body.scrapQuantity ?? 0), 10) || 0)
            const scrapValue = Math.max(0, parseFloat(String(body.scrapValue ?? 0)) || 0)
            const laborCost = Math.max(0, parseFloat(String(body.laborCost ?? order.laborCost)) || 0)
            const overheadCost = Math.max(0, parseFloat(String(body.overheadCost ?? order.overheadCost)) || 0)
            const updateProductCost = body.updateProductCost === true
            const allowNegativeStock = body.allowNegativeStock === true

            if (producedQuantity <= 0) {
                return NextResponse.json({ error: 'يجب أن تكون الكمية المنتجة الصالحة أكبر من الصفر' }, { status: 400 })
            }

            const actualOverrides = new Map<number, { actualQuantity: number; unitCost?: number }>()
            if (Array.isArray(body.materials)) {
                for (const m of body.materials) {
                    const mId = parseInt(String(m.id || ''), 10)
                    if (!isNaN(mId)) {
                        actualOverrides.set(mId, {
                            actualQuantity: Math.max(0, parseFloat(String(m.actualQuantity ?? 0)) || 0),
                            unitCost: m.unitCost !== undefined ? Math.max(0, parseFloat(String(m.unitCost)) || 0) : undefined
                        })
                    }
                }
            }

            const setting = await prisma.setting.findFirst({
                where: { branchId: order.branchId },
                select: { exchangeRate: true }
            })
            const usdRate = setting?.exchangeRate || 0

            const completed = await prisma.$transaction(async tx => {
                let rawMaterialsCost = 0

                for (const mat of order.materials) {
                    const ov = actualOverrides.get(mat.id)
                    const actualQty = ov ? ov.actualQuantity : mat.actualQuantity || mat.plannedQuantity
                    const unitCost = ov?.unitCost !== undefined ? ov.unitCost : mat.unitCost
                    const matTotalCost = Math.round(actualQty * unitCost)
                    rawMaterialsCost += matTotalCost

                    const deductInt = actualQty > 0 ? Math.max(1, Math.round(actualQty)) : 0
                    if (deductInt > 0) {
                        const freshRaw = await tx.product.findUnique({ where: { id: mat.rawProductId } })
                        if (!freshRaw) throw new Error(`الخام (${mat.rawProductName}) غير موجود بالمخزن`)
                        if (!allowNegativeStock && freshRaw.quantity < deductInt) {
                            throw new Error(
                                `رصيد الخام (${mat.rawProductName}) غير كافٍ: المتوفر ${freshRaw.quantity} والمطلوب استهلاكه ${deductInt}`
                            )
                        }
                        await tx.product.update({
                            where: { id: mat.rawProductId },
                            data: { quantity: { decrement: deductInt } }
                        })
                    }

                    await tx.productionOrderMaterial.update({
                        where: { id: mat.id },
                        data: {
                            actualQuantity: actualQty,
                            unitCost,
                            totalCost: matTotalCost
                        }
                    })
                }

                const totalProductionCost = Math.round(rawMaterialsCost + laborCost + overheadCost)
                const netFinishedCost = Math.max(0, totalProductionCost - scrapValue)
                const unitCost = producedQuantity > 0 ? Math.round((netFinishedCost / producedQuantity) * 100) / 100 : 0

                const prodUpdateData: any = { quantity: { increment: producedQuantity } }
                if (updateProductCost && usdRate > 0 && unitCost > 0) {
                    prodUpdateData.purchasePriceUSD = Number((unitCost / usdRate).toFixed(4))
                }
                await tx.product.update({
                    where: { id: order.outputProductId },
                    data: prodUpdateData
                })

                const updatedOrder = await tx.productionOrder.update({
                    where: { id },
                    data: {
                        status: 'COMPLETED',
                        producedQuantity,
                        scrapQuantity,
                        scrapValue,
                        rawMaterialsCost,
                        laborCost,
                        overheadCost,
                        totalProductionCost,
                        unitCost,
                        completedAt,
                        startedAt: order.startedAt || completedAt,
                        notes: body.notes !== undefined ? String(body.notes).trim() || null : order.notes
                    },
                    include: {
                        branch: { select: { id: true, name: true } },
                        bom: { select: { id: true, code: true, name: true } },
                        outputProduct: { select: { id: true, name: true, quantity: true } },
                        materials: { include: { rawProduct: { select: { id: true, name: true, quantity: true } } } }
                    }
                })

                await tx.auditLog.create({
                    data: {
                        action: 'PRODUCTION_ORDER_COMPLETED',
                        severity: 'INFO',
                        entityType: 'ProductionOrder',
                        entityId: String(order.id),
                        summary: `إغلاق أمر إنتاج #MO-${String(order.orderNumber).padStart(4, '0')} — إنتاج ${producedQuantity} وحدة من (${order.outputProductName})${scrapQuantity > 0 ? ` وهالك ${scrapQuantity}` : ''} بتكلفة إجمالية ${totalProductionCost.toLocaleString()}`,
                        userId: auth.userId,
                        username: auth.username,
                        userRole: auth.role,
                        branchId: order.branchId
                    }
                })

                return updatedOrder
            })

            // Post balanced double-entry FI/CO Journal Entry automatically
            const journal = await postProductionOrderJournal(completed.id, { upsert: true })

            return NextResponse.json({
                order: completed,
                journalPosted: Boolean(journal),
                journalEntryNumber: journal?.entryNumber || null
            })
        }

        return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 })
    } catch (error: any) {
        console.error('PUT /api/manufacturing/orders/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث أمر الإنتاج' }, { status: 400 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.productionOrder.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'أمر الإنتاج غير موجود' }, { status: 404 })
        if (existing.status === 'COMPLETED') {
            return NextResponse.json({ error: 'لا يمكن حذف أمر إنتاج مكتمل ومُرحّل للمخزن ودفتر الأستاذ' }, { status: 400 })
        }

        await prisma.productionOrder.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/manufacturing/orders/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر حذف أمر الإنتاج' }, { status: 500 })
    }
}
