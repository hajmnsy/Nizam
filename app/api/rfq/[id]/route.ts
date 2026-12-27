export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

// Add a competing Supplier Quote to an RFQ
export async function POST(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const rfqId = parseInt(params.id, 10)
        if (isNaN(rfqId)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const rfq = await prisma.supplierRfq.findFirst({
            where: { id: rfqId, tenantId: auth.tenantId }
        })
        if (!rfq) return NextResponse.json({ error: 'طلب عرض السعر غير موجود' }, { status: 404 })
        if (rfq.status !== 'OPEN') {
            return NextResponse.json({ error: 'لا يمكن إضافة عروض لطلب مغلق أو تمت ترسيته' }, { status: 400 })
        }

        const body = await request.json()
        const supplierId = body.supplierId ? parseInt(String(body.supplierId), 10) || null : null
        let supplierName = String(body.supplierName || '').trim()

        if (supplierId) {
            const sup = await prisma.supplier.findFirst({
                where: { id: supplierId, branchId: { in: auth.tenantBranchIds } }
            })
            if (sup && !supplierName) supplierName = sup.name
        }

        const unitPrice = parseFloat(String(body.unitPrice || '0')) || 0
        const currency = String(body.currency || 'SDG').toUpperCase()
        const exchangeRate = currency === 'SDG' ? 1 : Math.max(0.01, parseFloat(String(body.exchangeRate || '1')) || 1)
        const deliveryDays = Math.max(0, parseInt(String(body.deliveryDays || '3'), 10) || 0)

        if (!supplierName) return NextResponse.json({ error: 'يرجى اختيار المورد أو كتابة اسمه' }, { status: 400 })
        if (unitPrice <= 0) return NextResponse.json({ error: 'يرجى إدخال سعر وحدة صحيح أكبر من الصفر' }, { status: 400 })

        const totalPrice = Math.round(unitPrice * rfq.quantity * 100) / 100
        const totalLocal = Math.round(totalPrice * exchangeRate)

        const quote = await prisma.supplierRfqQuote.create({
            data: {
                rfqId: rfq.id,
                supplierId,
                supplierName,
                unitPrice,
                totalPrice,
                currency,
                exchangeRate,
                totalLocal,
                deliveryDays,
                paymentTerms: body.paymentTerms ? String(body.paymentTerms).trim() : 'نقدي / تحويل عند الاستلام',
                notes: body.notes ? String(body.notes).trim() : null
            }
        })

        return NextResponse.json(quote, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/rfq/[id] quote error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إضافة عرض المورد' }, { status: 500 })
    }
}

// Award winning Supplier Quote & optionally auto-create real Purchase Order (SAP ME49 -> ME21N)
export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const rfqId = parseInt(params.id, 10)
        if (isNaN(rfqId)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const rfq = await prisma.supplierRfq.findFirst({
            where: { id: rfqId, tenantId: auth.tenantId },
            include: { quotes: true }
        })
        if (!rfq) return NextResponse.json({ error: 'طلب عرض السعر غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'CANCEL') {
            const updated = await prisma.supplierRfq.update({
                where: { id: rfqId },
                data: { status: 'CANCELLED' }
            })
            return NextResponse.json(updated)
        }

        if (action === 'AWARD') {
            if (rfq.status !== 'OPEN') {
                return NextResponse.json({ error: 'تمت ترسية أو إلغاء هذا الطلب مسبقاً' }, { status: 400 })
            }
            const quoteId = parseInt(String(body.quoteId || ''), 10)
            const winner = rfq.quotes.find(q => q.id === quoteId)
            if (!winner) return NextResponse.json({ error: 'عرض المورد المحدد غير موجود' }, { status: 404 })

            const createPurchaseOrder = body.createPurchaseOrder !== false

            const result = await prisma.$transaction(async tx => {
                await tx.supplierRfqQuote.updateMany({
                    where: { rfqId },
                    data: { isWinner: false }
                })
                await tx.supplierRfqQuote.update({
                    where: { id: winner.id },
                    data: { isWinner: true }
                })

                let convertedPurchaseId: number | null = null
                if (createPurchaseOrder && rfq.productId) {
                    const prod = await tx.product.findFirst({
                        where: { id: rfq.productId, branchId: { in: auth.tenantBranchIds } }
                    })
                    if (prod) {
                        const unitLocal = Math.round(winner.unitPrice * winner.exchangeRate * 100) / 100
                        const po = await tx.purchase.create({
                            data: {
                                invoiceNumber: `PO-RFQ-${String(rfq.rfqNumber).padStart(4, '0')}`,
                                supplier: winner.supplierName,
                                supplierId: winner.supplierId || null,
                                total: winner.totalLocal,
                                currency: winner.currency,
                                currencyRate: winner.exchangeRate,
                                paymentMethod: 'CREDIT',
                                status: 'COMPLETED',
                                receiptStatus: 'PENDING',
                                stockApplied: false,
                                branchId: prod.branchId,
                                items: {
                                    create: [
                                        {
                                            productId: prod.id,
                                            quantity: rfq.quantity,
                                            price: unitLocal,
                                            purchasePriceCurrency: winner.unitPrice
                                        }
                                    ]
                                }
                            }
                        })
                        convertedPurchaseId = po.id
                    }
                }

                const updatedRfq = await tx.supplierRfq.update({
                    where: { id: rfqId },
                    data: {
                        status: 'AWARDED',
                        awardedQuoteId: winner.id,
                        convertedPurchaseId
                    },
                    include: {
                        branch: { select: { id: true, name: true } },
                        quotes: { orderBy: { totalLocal: 'asc' } }
                    }
                })

                await tx.auditLog.create({
                    data: {
                        action: 'RFQ_AWARDED_TO_PO',
                        severity: 'INFO',
                        entityType: 'SupplierRfq',
                        entityId: String(rfq.id),
                        summary: `ترسية طلب عرض السعر #RFQ-${String(rfq.rfqNumber).padStart(4, '0')} لصالح (${winner.supplierName}) بمبلغ ${winner.totalLocal.toLocaleString()}${convertedPurchaseId ? ` وإصدار أمر شراء #${convertedPurchaseId}` : ''}`,
                        userId: auth.userId,
                        username: auth.username,
                        userRole: auth.role,
                        branchId: rfq.branchId
                    }
                })

                return { rfq: updatedRfq, convertedPurchaseId }
            })

            return NextResponse.json(result)
        }

        return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 })
    } catch (error: any) {
        console.error('PUT /api/rfq/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث طلب عرض السعر' }, { status: 500 })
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

        const existing = await prisma.supplierRfq.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!existing) return NextResponse.json({ error: 'الطلب غير موجود' }, { status: 404 })
        if (existing.status === 'AWARDED') {
            return NextResponse.json({ error: 'لا يمكن حذف طلب عرض سعر تمت ترسيته' }, { status: 400 })
        }

        await prisma.supplierRfq.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/rfq/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر الحذف' }, { status: 500 })
    }
}
