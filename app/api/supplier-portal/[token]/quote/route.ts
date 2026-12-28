export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(
    request: Request,
    { params }: { params: { token: string } }
) {
    try {
        const token = String(params.token || '').trim()
        if (!/^[a-f0-9]{16,64}$/i.test(token)) {
            return NextResponse.json({ error: 'رابط بوابة المورد غير صالح' }, { status: 404 })
        }

        const supplier = await prisma.supplier.findUnique({
            where: { portalToken: token },
            include: {
                branch: {
                    select: { id: true, tenantId: true }
                }
            }
        })

        if (!supplier || !supplier.branch) {
            return NextResponse.json({ error: 'رابط البوابة غير موجود أو تم إلغاؤه' }, { status: 404 })
        }

        const body = await request.json()
        const rfqId = parseInt(String(body.rfqId || ''), 10)
        if (isNaN(rfqId)) {
            return NextResponse.json({ error: 'معرف طلب عرض السعر غير صالح' }, { status: 400 })
        }

        const rfq = await prisma.supplierRfq.findFirst({
            where: { id: rfqId, tenantId: supplier.branch.tenantId }
        })
        if (!rfq) {
            return NextResponse.json({ error: 'طلب عرض السعر غير موجود' }, { status: 404 })
        }
        if (rfq.status !== 'OPEN') {
            return NextResponse.json({ error: 'تم إغلاق أو ترسية طلب عرض السعر هذا ولا يمكن تعديل التسعير' }, { status: 400 })
        }

        const unitPrice = parseFloat(String(body.unitPrice || '0')) || 0
        if (unitPrice <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال سعر وحدة صحيح أكبر من الصفر' }, { status: 400 })
        }

        const currency = ['SDG', 'USD', 'AED'].includes(String(body.currency || '').toUpperCase())
            ? String(body.currency).toUpperCase()
            : 'SDG'

        let exchangeRate = 1
        if (currency !== 'SDG') {
            const parsedRate = parseFloat(String(body.exchangeRate || '0')) || 0
            if (parsedRate > 0) {
                exchangeRate = parsedRate
            } else {
                const setting = await prisma.setting.findFirst({
                    where: { branchId: supplier.branchId },
                    select: { exchangeRate: true, aedExchangeRate: true }
                })
                exchangeRate = currency === 'USD' ? (setting?.exchangeRate || 1) : (setting?.aedExchangeRate || 1)
            }
        }

        const deliveryDays = Math.max(0, Math.min(365, parseInt(String(body.deliveryDays || '3'), 10) || 0))
        const paymentTerms = body.paymentTerms
            ? String(body.paymentTerms).trim().slice(0, 120)
            : 'تحويل بنكي عند التسليم'
        const rawNotes = body.notes ? String(body.notes).trim().slice(0, 300) : ''
        const finalNotes = rawNotes ? `[بوابة المورد الذاتية] ${rawNotes}` : '[مقدّم إلكترونياً عبر بوابة المورد الذاتية]'

        const totalPrice = Math.round(unitPrice * rfq.quantity * 100) / 100
        const totalLocal = Math.round(totalPrice * exchangeRate)

        const existingQuote = await prisma.supplierRfqQuote.findFirst({
            where: { rfqId: rfq.id, supplierId: supplier.id }
        })

        let quote
        let updated = false

        if (existingQuote) {
            quote = await prisma.supplierRfqQuote.update({
                where: { id: existingQuote.id },
                data: {
                    supplierName: supplier.name,
                    unitPrice,
                    totalPrice,
                    currency,
                    exchangeRate,
                    totalLocal,
                    deliveryDays,
                    paymentTerms,
                    notes: finalNotes
                }
            })
            updated = true
        } else {
            quote = await prisma.supplierRfqQuote.create({
                data: {
                    rfqId: rfq.id,
                    supplierId: supplier.id,
                    supplierName: supplier.name,
                    unitPrice,
                    totalPrice,
                    currency,
                    exchangeRate,
                    totalLocal,
                    deliveryDays,
                    paymentTerms,
                    notes: finalNotes
                }
            })
        }

        await prisma.auditLog.create({
            data: {
                action: 'SUPPLIER_PORTAL_RFQ_QUOTE',
                severity: 'INFO',
                entityType: 'SupplierRfq',
                entityId: String(rfq.id),
                summary: `${updated ? 'تحديث' : 'تقديم'} عرض سعر إلكتروني عبر بوابة المورد (${supplier.name}) على #RFQ-${String(rfq.rfqNumber).padStart(4, '0')} بسعر ${unitPrice.toLocaleString()} ${currency} (الإجمالي ${totalLocal.toLocaleString()})`,
                username: 'supplier_portal',
                userRole: 'SUPPLIER',
                branchId: rfq.branchId
            }
        })

        return NextResponse.json({ quote, updated }, { status: updated ? 200 : 201 })
    } catch (error: any) {
        console.error('POST /api/supplier-portal/[token]/quote error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إرسال عرض السعر' }, { status: 500 })
    }
}
