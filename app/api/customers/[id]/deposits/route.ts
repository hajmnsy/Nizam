export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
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
            recipientAccount,
            senderName,
            receiptImage,
            chequeNumber,
            chequeBank,
            description,
            date
        } = body

        const depositVal = parseFloat(String(amount || '0'))
        if (!depositVal || depositVal <= 0) {
            return NextResponse.json({ error: 'مبلغ الإيداع يجب أن يكون أكبر من صفر' }, { status: 400 })
        }

        const normalizedCurrency = String(currency || 'SDG').trim().toUpperCase() || 'SDG'
        const parsedRate = normalizedCurrency === 'SDG' ? 1 : parseFloat(String(currencyRate || '0'))
        if (normalizedCurrency !== 'SDG' && (!Number.isFinite(parsedRate) || parsedRate <= 0)) {
            return NextResponse.json(
                { error: 'يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني' },
                { status: 400 }
            )
        }

        const customer = await prisma.customer.findUnique({ where: { id: customerId } })
        if (!customer) {
            return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
        }

        const rawRef = bankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr(date)
        const todaySudan = getSudanDateStr()
        const depositDateObj = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())
            ? String(date).trim() === todaySudan
                ? new Date()
                : new Date(`${String(date).trim()}T12:00:00.000+02:00`)
            : new Date()

        const depositSDG = getDepositAmountSDG({
            amount: depositVal,
            currency: normalizedCurrency,
            currencyRate: parsedRate
        })

        // Validate same-day last-5-digits duplicate whenever a receipt number is entered
        if (normalizedRef.length >= 3) {
            const existing = await prisma.bankReceiptRegistry.findFirst({
                where: { receiptDate, normalizedRef },
                include: { branch: { select: { name: true } } }
            })

            if (existing) {
                const existingSDG = getReceiptAmountSDG(existing)
                await prisma.duplicateReceiptAttempt.create({
                    data: {
                        receiptDate,
                        attemptedRef: rawRef,
                        normalizedRef,
                        attemptedBank: bankName?.trim() || 'تحويل بنكي',
                        attemptedAmount: depositSDG,
                        attemptedCustomer: customer.name,
                        originalReceiptId: existing.id,
                        originalInvoiceNo: existing.invoiceNumber,
                        originalBranchName: existing.branch?.name || 'الفرع',
                        originalCustomer: existing.customerName,
                        originalAmount: existingSDG,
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
                        error: `إشعار بنكي مكرر بتاريخ (${receiptDate})! آخر 5 أرقام (${normalizedRef}) مسجلة باسم (${existing.customerName || 'عميل'}) بمبلغ ${existingSDG.toLocaleString()} ج.س.`,
                        duplicateDetails: existing
                    },
                    { status: 409 }
                )
            }
        }

        const cleanRecipient = recipientAccount?.trim() || null
        const cleanSender = senderName?.trim() || null
        const cleanReceiptImage = receiptImage?.trim() || null

        const deposit = await prisma.$transaction(async tx => {
            const dep = await tx.customerDeposit.create({
                data: {
                    customerId,
                    amount: depositVal,
                    currency: normalizedCurrency,
                    currencyRate: parsedRate,
                    paymentMethod: paymentMethod || 'CASH',
                    bankName: bankName?.trim() || null,
                    bankRef: rawRef || null,
                    recipientAccount: cleanRecipient,
                    senderName: cleanSender,
                    receiptImage: cleanReceiptImage,
                    chequeNumber: chequeNumber?.trim() || null,
                    chequeBank: chequeBank?.trim() || null,
                    description: description?.trim() || 'إيداع بالحساب',
                    date: depositDateObj,
                    branchId
                }
            })

            if (normalizedRef.length >= 3) {
                const bName = bankName?.trim() || (paymentMethod === 'BANK' ? 'تحويل بنكي' : 'إشعار إيداع')
                await tx.bankReceiptRegistry.create({
                    data: {
                        receiptDate,
                        normalizedRef,
                        rawRef,
                        bankName: bName,
                        bankKey: normalizeBankKey(bName),
                        amount: depositVal,
                        currency: normalizedCurrency,
                        exchangeRate: parsedRate,
                        senderName: cleanSender || customer.name,
                        recipientName: cleanRecipient,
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
            summary: `إيداع بحساب العميل (${customer.name}) بمبلغ ${depositVal.toLocaleString()} ${normalizedCurrency}${normalizedCurrency !== 'SDG' ? ` (بسعر ${parsedRate.toLocaleString()} = ${depositSDG.toLocaleString()} ج.س)` : ''}${cleanRecipient ? ` — الحساب المستلم: ${cleanRecipient}` : ''}${rawRef ? ` — إشعار #${rawRef}` : ''}`,
            details: {
                customerId,
                amount: depositVal,
                currency: normalizedCurrency,
                currencyRate: parsedRate,
                amountSDG: depositSDG,
                paymentMethod,
                receiptDate,
                recipientAccount: cleanRecipient,
                bankName: bankName?.trim() || null,
                bankRef: rawRef || null
            },
            auth,
            branchId
        })

        return NextResponse.json({ ...deposit, amountSDG: depositSDG }, { status: 201 })
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json(
                {
                    code: 'DUPLICATE_BANK_RECEIPT',
                    error: 'رقم الإشعار البنكي مسجل مسبقاً في نفس التاريخ!'
                },
                { status: 409 }
            )
        }
        console.error('Error recording customer deposit:', error)
        return NextResponse.json({ error: 'فشل تسجيل الإيداع' }, { status: 500 })
    }
}
