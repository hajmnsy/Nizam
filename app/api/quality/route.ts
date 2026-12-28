export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

const DEFAULT_QC_CHECKLIST = [
    { name: 'السماكة والأبعاد القياسية', standard: 'مطابق للمواصفة ±0.05 مم', measured: 'مطابق', ok: true },
    { name: 'الوزن النوعي والميزان', standard: 'ضمن التفاوت القياسي ±2%', measured: 'مطابق', ok: true },
    { name: 'الاستقامة والتشطيب السطحي', standard: 'خالي من الاعوجاج والشقوق', measured: 'مطابق', ok: true },
    { name: 'التغليف والخلو من الصدأ', standard: 'تغليف محكم وسطح نظيف', measured: 'مطابق', ok: true }
]

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const tenantId = auth.tenantId
        const branchIds = auth.tenantBranchIds

        const [inspections, products, productionOrders, goodsReceipts] = await Promise.all([
            prisma.qualityInspection.findMany({
                where: { tenantId },
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ inspectionNumber: 'desc' }]
            }),
            prisma.product.findMany({
                where: { branchId: { in: branchIds } },
                select: { id: true, name: true, branchId: true, quantity: true },
                orderBy: { name: 'asc' },
                take: 150
            }),
            prisma.productionOrder.findMany({
                where: { tenantId },
                select: { id: true, orderNumber: true, outputProductId: true, outputProductName: true, plannedQuantity: true, producedQuantity: true, status: true },
                orderBy: { orderNumber: 'desc' },
                take: 40
            }),
            prisma.goodsReceipt.findMany({
                where: { branchId: { in: branchIds } },
                select: { id: true, receiptNumber: true, supplierName: true, receivedAt: true, items: { select: { productId: true, productName: true, receivedQuantity: true }, take: 1 } },
                orderBy: { receivedAt: 'desc' },
                take: 30
            })
        ])

        const finalized = inspections.filter(i => i.decision !== 'PENDING')
        const passedOrCond = finalized.filter(i => i.decision === 'PASSED' || i.decision === 'CONDITIONAL')
        const avgPassRate = finalized.length > 0
            ? Math.round((passedOrCond.length / finalized.length) * 1000) / 10
            : 100
        const avgScorePct = finalized.length > 0
            ? Math.round((finalized.reduce((s, i) => s + (i.scorePct || 0), 0) / finalized.length) * 10) / 10
            : 100

        return NextResponse.json({
            inspections,
            summary: {
                total: inspections.length,
                pending: inspections.filter(i => i.decision === 'PENDING').length,
                passed: inspections.filter(i => i.decision === 'PASSED').length,
                conditional: inspections.filter(i => i.decision === 'CONDITIONAL').length,
                rejected: inspections.filter(i => i.decision === 'REJECTED').length,
                totalRejectedQty: inspections.reduce((s, i) => s + (i.rejectedQty || 0), 0),
                avgPassRate,
                avgScorePct
            },
            refs: {
                products,
                productionOrders,
                goodsReceipts
            }
        })
    } catch (error) {
        console.error('GET /api/quality error:', error)
        return NextResponse.json({ error: 'تعذر تحميل فحوصات الجودة' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const sourceType = ['PRODUCTION', 'GOODS_RECEIPT', 'INVENTORY'].includes(String(body.sourceType))
            ? String(body.sourceType)
            : 'PRODUCTION'
        const productName = String(body.productName || '').trim()
        if (!productName) {
            return NextResponse.json({ error: 'يرجى تحديد الصنف الخاضع للفحص' }, { status: 400 })
        }

        const inspectedQty = Math.max(1, parseInt(String(body.inspectedQty || '1'), 10) || 1)
        const decision = ['PENDING', 'PASSED', 'CONDITIONAL', 'REJECTED'].includes(String(body.decision))
            ? String(body.decision)
            : 'PENDING'
        const passedQty = decision === 'PENDING'
            ? 0
            : Math.min(inspectedQty, Math.max(0, parseInt(String(body.passedQty ?? inspectedQty), 10) || 0))
        const rejectedQty = decision === 'PENDING'
            ? 0
            : Math.min(inspectedQty - passedQty, Math.max(0, parseInt(String(body.rejectedQty ?? (inspectedQty - passedQty)), 10) || 0))

        const checklist = Array.isArray(body.checklist) && body.checklist.length > 0
            ? body.checklist
            : DEFAULT_QC_CHECKLIST

        const checklistScore = checklist.length > 0
            ? Math.round((checklist.filter((c: any) => c.ok).length / checklist.length) * 100)
            : 100
        const qtyScore = inspectedQty > 0 && decision !== 'PENDING'
            ? Math.round((passedQty / inspectedQty) * 100)
            : checklistScore
        const scorePct = decision === 'PENDING' ? 0 : Math.round((checklistScore * 0.4 + qtyScore * 0.6) * 10) / 10

        const maxNum = await prisma.qualityInspection.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { inspectionNumber: true }
        })
        const nextNum = (maxNum._max.inspectionNumber || 0) + 1

        const created = await prisma.qualityInspection.create({
            data: {
                tenantId: auth.tenantId,
                branchId: Number(body.branchId) || auth.activeBranchId,
                inspectionNumber: nextNum,
                sourceType,
                sourceRef: body.sourceRef ? String(body.sourceRef).trim() : null,
                productionOrderId: body.productionOrderId ? Number(body.productionOrderId) : null,
                goodsReceiptId: body.goodsReceiptId ? Number(body.goodsReceiptId) : null,
                productId: body.productId ? Number(body.productId) : null,
                productName,
                batchCode: body.batchCode ? String(body.batchCode).trim() : `LOT-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(nextNum).padStart(2, '0')}`,
                inspectedQty,
                passedQty,
                rejectedQty,
                scorePct,
                decision,
                checklistJson: JSON.stringify(checklist),
                inspectorName: body.inspectorName ? String(body.inspectorName).trim() : (auth.fullName || auth.username),
                inspectedAt: decision === 'PENDING' ? null : new Date(),
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        return NextResponse.json({ success: true, inspection: created }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/quality error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تسجيل أمر الفحص' }, { status: 500 })
    }
}
