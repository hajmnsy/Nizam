export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function POST(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const json = await request.json()
        const amount = parseFloat(json.amount)
        const paymentMethod = json.paymentMethod || 'CASH'
        const bankName = json.bankName?.trim() || null
        const rawRef = json.bankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr(json.date)

        if (isNaN(amount) || amount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ سداد صحيح أكبر من صفر' }, { status: 400 })
        }

        const sale = await prisma.sale.findUnique({ where: { id } })
        if (!sale) return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 })

        if (sale.remainingAmount <= 0) {
            return NextResponse.json({ error: 'هذه الفاتورة مسددة بالكامل مسبقاً' }, { status: 400 })
        }

        if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
            const existing = await prisma.bankReceiptRegistry.findFirst({
                where: { receiptDate, normalizedRef },
                include: { branch: { select: { name: true } } }
            })
            if (existing) {
                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT',
                        error: `إشعار دفع بنكي مكرر اليوم (${receiptDate})! آخر 5 أرقام (${normalizedRef}) مستخدمة اليوم في فاتورة #${existing.invoiceNumber || existing.saleId || '-'} باسم (${existing.customerName}).`,
                        duplicateDetails: existing
                    },
                    { status: 409 }
                )
            }
        }

        const rawNewPaid = sale.paidAmount + amount
        const surplusAdded = rawNewPaid > sale.total ? Math.round(rawNewPaid - sale.total) : 0
        const newPaidAmount = Math.min(sale.total, rawNewPaid)
        const newRemainingAmount = Math.max(0, sale.total - newPaidAmount)
        const newStatus = newRemainingAmount === 0 ? 'PAID' : sale.status

        const updatedSale = await prisma.$transaction(async tx => {
            const payment = await tx.payment.create({
                data: {
                    saleId: id,
                    amount,
                    paymentMethod,
                    bankName,
                    bankRef: rawRef || null,
                    createdById: auth?.userId ?? null
                }
            })

            if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
                const bName = bankName || 'تحويل بنكي'
                await tx.bankReceiptRegistry.create({
                    data: {
                        receiptDate,
                        normalizedRef,
                        rawRef,
                        bankName: bName,
                        bankKey: normalizeBankKey(bName),
                        amount,
                        sourceType: 'INSTALLMENT',
                        saleId: id,
                        paymentId: payment.id,
                        invoiceNumber: sale.invoiceNumber,
                        customerName: sale.customer,
                        branchId: sale.branchId,
                        createdById: auth?.userId ?? null
                    }
                })
            }

            if (surplusAdded > 0 && sale.customerId) {
                await tx.customerDeposit.create({
                    data: {
                        customerId: sale.customerId,
                        amount: surplusAdded,
                        currency: 'SDG',
                        paymentMethod,
                        description: `فائض سداد مديونية فاتورة #${sale.invoiceNumber || sale.id}`,
                        branchId: sale.branchId
                    }
                })
            }

            return tx.sale.update({
                where: { id },
                data: {
                    paidAmount: newPaidAmount,
                    remainingAmount: newRemainingAmount,
                    surplusAmount: (sale.surplusAmount || 0) + surplusAdded,
                    status: newStatus,
                    updatedById: auth?.userId ?? null,
                    updatedByName: auth?.displayName ?? null,
                    ...(paymentMethod === 'CASH' && { cashAmount: (sale.cashAmount || 0) + amount }),
                    ...(paymentMethod === 'BANK' && { bankAmount: (sale.bankAmount || 0) + amount })
                }
            })
        })

        await recordAuditLog({
            action: 'DEBT_PAYMENT',
            severity: 'INFO',
            entityType: 'SALE',
            entityId: sale.id,
            summary: `تحصيل دفعة مديونية لفاتورة #${sale.invoiceNumber || sale.id} بمبلغ ${amount.toLocaleString()} ج.س بواسطة (${auth?.displayName || 'الكاشير'})`,
            auth,
            branchId: sale.branchId
        })

        return NextResponse.json(updatedSale)
    } catch (error: any) {
        console.error('Payment error:', error)
        return NextResponse.json({ error: 'Error recording payment', details: error.message }, { status: 500 })
    }
}
