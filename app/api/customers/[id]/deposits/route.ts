export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function POST(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const customerId = parseInt(params.id)
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const body = await request.json()
        const {
            amount,
            currency = 'SDG',
            currencyRate = 1,
            paymentMethod = 'CASH',
            bankName,
            bankRef,
            chequeNumber,
            chequeBank,
            description,
            date
        } = body

        const depositVal = parseFloat(amount)
        if (!depositVal || depositVal <= 0) {
            return NextResponse.json({ error: 'مبلغ الإيداع يجب أن يكون أكبر من صفر' }, { status: 400 })
        }

        const customer = await prisma.customer.findUnique({ where: { id: customerId } })
        if (!customer) {
            return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
        }

        const rawRef = bankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr(date)

        if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
            const existing = await prisma.bankReceiptRegistry.findFirst({
                where: { receiptDate, normalizedRef },
                include: { branch: { select: { name: true } } }
            })

            if (existing) {
                await prisma.duplicateReceiptAttempt.create({
                    data: {
                        receiptDate,
                        attemptedRef: rawRef,
                        normalizedRef,
                        attemptedBank: bankName?.trim() || 'تحويل بنكي',
                        attemptedAmount: depositVal,
                        attemptedCustomer: customer.name,
                        originalReceiptId: existing.id,
                        originalInvoiceNo: existing.invoiceNumber,
                        originalBranchName: existing.branch?.name || 'الفرع',
                        originalCustomer: existing.customerName,
                        originalAmount: existing.amount,
                        originalDate: existing.createdAt,
                        sourceContext: 'CUSTOMER_DEPOSIT_BLOCKED',
                        branchId,
                        userId: auth?.userId ?? null,
                        username: auth?.displayName ?? 'غير معروف'
                    }
                }).catch(console.error)

                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT',
                        error: `إشعار بنكي مكرر بنفس اليوم (${receiptDate})! آخر 5 أرقام (${normalizedRef}) مسجلة اليوم باسم (${existing.customerName || 'عميل'}) بمبلغ ${existing.amount.toLocaleString()} ج.س.`,
                        duplicateDetails: existing
                    },
                    { status: 409 }
                )
            }
        }

        const deposit = await prisma.$transaction(async tx => {
            const dep = await tx.customerDeposit.create({
                data: {
                    customerId,
                    amount: depositVal,
                    currency: currency || 'SDG',
                    currencyRate: parseFloat(currencyRate) || 1,
                    paymentMethod: paymentMethod || 'CASH',
                    bankName: bankName?.trim() || null,
                    bankRef: rawRef || null,
                    chequeNumber: chequeNumber?.trim() || null,
                    chequeBank: chequeBank?.trim() || null,
                    description: description?.trim() || 'إيداع بالحساب',
                    date: date ? new Date(`${date}T00:00:00.000+02:00`) : new Date(),
                    branchId
                }
            })

            if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
                const bName = bankName?.trim() || 'تحويل بنكي'
                await tx.bankReceiptRegistry.create({
                    data: {
                        receiptDate,
                        normalizedRef,
                        rawRef,
                        bankName: bName,
                        bankKey: normalizeBankKey(bName),
                        amount: depositVal,
                        currency: currency || 'SDG',
                        exchangeRate: parseFloat(currencyRate) || 1,
                        sourceType: 'CUSTOMER_DEPOSIT',
                        customerDepositId: dep.id,
                        customerName: customer.name,
                        branchId,
                        createdById: auth?.userId ?? null
                    }
                })
            }

            return dep
        })

        await recordAuditLog({
            action: 'CUSTOMER_DEPOSIT',
            severity: 'INFO',
            entityType: 'CUSTOMER_DEPOSIT',
            entityId: deposit.id,
            summary: `إيداع بحساب العميل (${customer.name}) بمبلغ ${depositVal.toLocaleString()} ${currency}`,
            auth,
            branchId
        })

        return NextResponse.json(deposit, { status: 201 })
    } catch (error) {
        console.error('Error recording customer deposit:', error)
        return NextResponse.json({ error: 'فشل تسجيل الإيداع' }, { status: 500 })
    }
}
