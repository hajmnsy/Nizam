export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { computeCustomerAccountSummary, getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const branchId = await resolveBranchId()
        const customers = await prisma.customer.findMany({
            where: { branchId },
            include: {
                sales: {
                    select: {
                        id: true,
                        total: true,
                        paidAmount: true,
                        remainingAmount: true,
                        balanceAmount: true,
                        cashAmount: true,
                        bankAmount: true,
                        chequeAmount: true,
                        surplusAmount: true,
                        createdAt: true,
                        invoiceNumber: true,
                        status: true,
                        paymentMethod: true
                    }
                },
                deposits: {
                    select: {
                        id: true,
                        amount: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        bankName: true,
                        bankRef: true,
                        recipientAccount: true,
                        senderName: true,
                        chequeNumber: true,
                        chequeBank: true,
                        description: true,
                        date: true
                    }
                }
            },
            orderBy: { createdAt: 'desc' }
        })

        const customersWithBalances = customers.map(c => {
            const summary = computeCustomerAccountSummary({
                deposits: c.deposits,
                sales: c.sales
            })

            return {
                ...c,
                ...summary,
                salesCount: c.sales.filter(s => s.status !== 'QUOTATION').length,
                depositsCount: c.deposits.length
            }
        })

        return NextResponse.json(customersWithBalances)
    } catch (error) {
        console.error('Error fetching customers:', error)
        return NextResponse.json({ error: 'Failed to fetch customers' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const body = await request.json()
        const {
            name,
            phone,
            company,
            address,
            notes,
            creditLimit = 0,
            initialDeposit
        } = body

        // Accept both prefixed (deposit*) and unprefixed field names seamlessly
        const depositCurrency = String(body.depositCurrency ?? body.currency ?? 'SDG').trim().toUpperCase() || 'SDG'
        const rawRate = parseFloat(String(body.depositCurrencyRate ?? body.currencyRate ?? '1'))
        const depositCurrencyRate = depositCurrency === 'SDG' ? 1 : (Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 0)
        const depositPaymentMethod = String(body.depositPaymentMethod ?? body.paymentMethod ?? 'CASH').trim().toUpperCase() || 'CASH'
        const depositBankName = (body.depositBankName ?? body.bankName ?? '') as string
        const depositBankRef = (body.depositBankRef ?? body.bankRef ?? '') as string
        const depositChequeNumber = (body.depositChequeNumber ?? body.chequeNumber ?? '') as string
        const depositChequeBank = (body.depositChequeBank ?? body.chequeBank ?? '') as string
        const depositDateStr = (body.depositDate ?? body.date ?? '') as string
        const depositRecipientAccount = (body.depositRecipientAccount ?? body.recipientAccount ?? '') as string
        const depositSenderName = (body.depositSenderName ?? body.senderName ?? '') as string
        const depositReceiptImage = (body.depositReceiptImage ?? body.receiptImage ?? '') as string
        const depositDescription = (body.depositDescription ?? body.description ?? '') as string

        if (!name || name.trim() === '') {
            return NextResponse.json({ error: 'اسم العميل مطلوب' }, { status: 400 })
        }

        const depositVal = parseFloat(String(initialDeposit || '0')) || 0
        if (depositVal > 0 && depositCurrency !== 'SDG' && depositCurrencyRate <= 0) {
            return NextResponse.json(
                { error: 'يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني للرصيد الافتتاحي بالعملة الأجنبية' },
                { status: 400 }
            )
        }

        const rawRef = depositBankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr(depositDateStr || null)
        const todaySudan = getSudanDateStr()
        const depositDateObj = depositDateStr && /^\d{4}-\d{2}-\d{2}$/.test(depositDateStr.trim())
            ? depositDateStr.trim() === todaySudan
                ? new Date()
                : new Date(`${depositDateStr.trim()}T12:00:00.000+02:00`)
            : new Date()

        const depositSDG = getDepositAmountSDG({
            amount: depositVal,
            currency: depositCurrency,
            currencyRate: depositCurrencyRate
        })

        if (depositVal > 0 && normalizedRef.length >= 3) {
            const existingReceipt = await prisma.bankReceiptRegistry.findFirst({
                where: { receiptDate, normalizedRef },
                include: { branch: { select: { name: true } } }
            })

            if (existingReceipt) {
                const existingSDG = getReceiptAmountSDG(existingReceipt)
                await prisma.duplicateReceiptAttempt.create({
                    data: {
                        receiptDate,
                        attemptedRef: rawRef,
                        normalizedRef,
                        attemptedBank: depositBankName?.trim() || 'تحويل بنكي',
                        attemptedAmount: depositSDG,
                        attemptedCustomer: name.trim(),
                        originalReceiptId: existingReceipt.id,
                        originalInvoiceNo: existingReceipt.invoiceNumber,
                        originalBranchName: existingReceipt.branch?.name || 'الفرع',
                        originalCustomer: existingReceipt.customerName,
                        originalAmount: existingSDG,
                        originalDate: existingReceipt.createdAt,
                        sourceContext: 'CUSTOMER_INITIAL_DEPOSIT_BLOCKED',
                        branchId,
                        userId: auth?.userId ?? null,
                        username: auth?.displayName ?? 'غير معروف'
                    }
                }).catch(console.error)

                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT',
                        error: `آخر 5 أرقام (${normalizedRef}) مسجلة مسبقاً بتاريخ (${receiptDate}) باسم (${existingReceipt.customerName || 'عميل'}) بمبلغ ${existingSDG.toLocaleString()} ج.س!`,
                        duplicateDetails: existingReceipt
                    },
                    { status: 409 }
                )
            }
        }

        const customer = await prisma.$transaction(async tx => {
            const createdCustomer = await tx.customer.create({
                data: {
                    name: name.trim(),
                    phone: phone?.trim() || null,
                    company: company?.trim() || null,
                    address: address?.trim() || null,
                    notes: notes?.trim() || null,
                    creditLimit: parseFloat(String(creditLimit)) || 0,
                    branchId
                }
            })

            if (depositVal > 0) {
                const dep = await tx.customerDeposit.create({
                    data: {
                        customerId: createdCustomer.id,
                        amount: depositVal,
                        currency: depositCurrency,
                        currencyRate: depositCurrencyRate,
                        paymentMethod: depositPaymentMethod,
                        bankName: depositBankName?.trim() || null,
                        bankRef: rawRef || null,
                        recipientAccount: depositRecipientAccount?.trim() || null,
                        senderName: depositSenderName?.trim() || null,
                        receiptImage: depositReceiptImage?.trim() || null,
                        chequeNumber: depositChequeNumber?.trim() || null,
                        chequeBank: depositChequeBank?.trim() || null,
                        description: depositDescription?.trim() || 'إيداع رصيد افتتاحي عند التسجيل',
                        date: depositDateObj,
                        branchId
                    }
                })

                if (normalizedRef.length >= 3) {
                    const bName = depositBankName?.trim() || (depositPaymentMethod === 'BANK' ? 'تحويل بنكي' : 'إشعار إيداع')
                    await tx.bankReceiptRegistry.create({
                        data: {
                            receiptDate,
                            normalizedRef,
                            rawRef,
                            bankName: bName,
                            bankKey: normalizeBankKey(bName),
                            amount: depositVal,
                            currency: depositCurrency,
                            exchangeRate: depositCurrencyRate,
                            senderName: depositSenderName?.trim() || createdCustomer.name,
                            recipientName: depositRecipientAccount?.trim() || null,
                            sourceType: 'CUSTOMER_DEPOSIT',
                            customerDepositId: dep.id,
                            customerName: createdCustomer.name,
                            branchId,
                            createdById: auth?.userId ?? null
                        }
                    })
                }
            }

            return createdCustomer
        })

        await recordAuditLog({
            action: 'CREATE_CUSTOMER',
            severity: 'INFO',
            entityType: 'CUSTOMER',
            entityId: customer.id,
            summary:
                depositVal > 0
                    ? `تسجيل عميل جديد (${customer.name}) برصيد افتتاحي ${depositVal.toLocaleString()} ${depositCurrency}${depositCurrency !== 'SDG' ? ` (بسعر ${depositCurrencyRate.toLocaleString()} = ${depositSDG.toLocaleString()} ج.س)` : ''}`
                    : `تسجيل عميل جديد (${customer.name})`,
            auth,
            branchId
        })

        return NextResponse.json(customer, { status: 201 })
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
        console.error('Error creating customer:', error)
        return NextResponse.json({ error: 'Failed to create customer' }, { status: 500 })
    }
}
