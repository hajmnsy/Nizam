export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import {
    extractAndValidateTransfers,
    extractSupplierDirectTransfers,
    getSudanDateStr,
    normalizeBankKey,
    normalizeBankRef
} from '@/lib/bankReceipt'
import { computeCustomerAccountSummary, getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const branchId = await resolveBranchId()
        const customers = await prisma.customer.findMany({
            where: { branchId },
            include: {
                priceList: {
                    select: {
                        id: true,
                        code: true,
                        name: true,
                        tierType: true,
                        discountPct: true,
                        minOrderQty: true,
                        isActive: true,
                        items: {
                            select: {
                                productId: true,
                                customPrice: true,
                                minQty: true
                            }
                        }
                    }
                },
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
                        bankTransfers: true,
                        destinationType: true,
                        supplierId: true,
                        supplierName: true,
                        supplierTransferAmount: true,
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
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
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

        const depositCurrency = String(body.depositCurrency ?? body.currency ?? 'SDG').trim().toUpperCase() || 'SDG'
        const rawRate = parseFloat(String(body.depositCurrencyRate ?? body.currencyRate ?? '1'))
        const depositCurrencyRate = depositCurrency === 'SDG' ? 1 : (Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 0)
        const depositPaymentMethod = String(body.depositPaymentMethod ?? body.paymentMethod ?? 'CASH').trim().toUpperCase() || 'CASH'
        const depositBankName = (body.depositBankName ?? body.bankName ?? '') as string
        const depositBankRef = (body.depositBankRef ?? body.bankRef ?? '') as string
        const depositBankTransfersRaw = body.depositBankTransfers ?? body.bankTransfers ?? null
        const depositChequeNumber = (body.depositChequeNumber ?? body.chequeNumber ?? '') as string
        const depositChequeBank = (body.depositChequeBank ?? body.chequeBank ?? '') as string
        const depositDateStr = (body.depositDate ?? body.date ?? '') as string
        const depositRecipientAccount = (body.depositRecipientAccount ?? body.recipientAccount ?? '') as string
        const depositSenderName = (body.depositSenderName ?? body.senderName ?? '') as string
        const depositDescription = (body.depositDescription ?? body.description ?? '') as string
        const fallbackDestType = body.depositDestinationType ?? body.destinationType ?? 'COMPANY'
        const fallbackSupId = body.depositSupplierId ?? body.supplierId ?? null
        const fallbackSupName = body.depositSupplierName ?? body.supplierName ?? null

        if (!name || name.trim() === '') {
            return NextResponse.json({ error: 'اسم العميل مطلوب' }, { status: 400 })
        }

        // Reconcile depositVal against explicit multi-receipt rows if BANK
        let parsedTransfersList: any[] = []
        if (depositBankTransfersRaw) {
            try {
                const p = typeof depositBankTransfersRaw === 'string'
                    ? JSON.parse(depositBankTransfersRaw)
                    : depositBankTransfersRaw
                if (Array.isArray(p)) parsedTransfersList = p
            } catch {}
        }

        let depositVal = parseFloat(String(initialDeposit || '0')) || 0
        if (depositPaymentMethod === 'BANK' && parsedTransfersList.length > 0) {
            const sumRows = parsedTransfersList.reduce((s, r) => s + Math.max(0, Number(r?.amount) || 0), 0)
            if (sumRows > 0 && (parsedTransfersList.length > 1 || depositVal <= 0)) {
                depositVal = Number(sumRows.toFixed(2))
            }
        }

        if (depositVal > 0 && depositCurrency !== 'SDG' && depositCurrencyRate <= 0) {
            return NextResponse.json(
                { error: 'يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني للرصيد الافتتاحي بالعملة الأجنبية' },
                { status: 400 }
            )
        }

        const defaultReceiptDate = getSudanDateStr(depositDateStr || null)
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

        // Validate ALL bank receipts (multi-receipt + intra-deposit duplicate + same-day DB duplicate)
        let validatedTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []
        let rawSupplierDirectTransfers: ReturnType<typeof extractSupplierDirectTransfers> = []

        if (depositVal > 0 && depositPaymentMethod === 'BANK') {
            const extraction = extractAndValidateTransfers({
                bankTransfersJson: parsedTransfersList.length > 0 ? parsedTransfersList : null,
                fallbackBankName: depositBankName,
                fallbackBankRef: depositBankRef,
                fallbackAmount: depositVal,
                fallbackSender: depositSenderName,
                fallbackRecipient: depositRecipientAccount,
                defaultReceiptDate
            })

            if (extraction.intraPayloadDuplicate) {
                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT_INTERNAL',
                        error: `رقم الإشعار (${extraction.intraPayloadDuplicate}) مكرر مرتين داخل نفس التوريدة!`
                    },
                    { status: 409 }
                )
            }

            validatedTransfers = extraction.transfers

            if (validatedTransfers.length > 0) {
                const existingMatches = await prisma.bankReceiptRegistry.findMany({
                    where: {
                        tenantId: auth!.tenantId,
                        OR: validatedTransfers.map(t => ({
                            receiptDate: t.receiptDate,
                            normalizedRef: t.normalizedRef
                        }))
                    },
                    include: { branch: { select: { name: true } } }
                })

                if (existingMatches.length > 0) {
                    const existingReceipt = existingMatches[0]
                    const attempted =
                        validatedTransfers.find(
                            t => t.normalizedRef === existingReceipt.normalizedRef && t.receiptDate === existingReceipt.receiptDate
                        ) || validatedTransfers[0]
                    const existingSDG = getReceiptAmountSDG(existingReceipt)
                    const attemptedSDG = getDepositAmountSDG({
                        amount: attempted.amount,
                        currency: depositCurrency,
                        currencyRate: depositCurrencyRate
                    })

                    await prisma.duplicateReceiptAttempt.create({
                        data: {
                            receiptDate: attempted.receiptDate,
                            attemptedRef: attempted.rawRef,
                            normalizedRef: attempted.normalizedRef,
                            attemptedBank: attempted.bankName,
                            attemptedAmount: attemptedSDG,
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
                            error: `آخر 5 أرقام (${attempted.normalizedRef}) مسجلة مسبقاً بتاريخ (${attempted.receiptDate}) باسم (${existingReceipt.customerName || 'عميل'}) بمبلغ ${existingSDG.toLocaleString()} ج.س!`,
                            duplicateDetails: existingReceipt
                        },
                        { status: 409 }
                    )
                }
            }

            rawSupplierDirectTransfers = extractSupplierDirectTransfers({
                bankTransfersJson: parsedTransfersList.length > 0 ? parsedTransfersList : null,
                fallbackAmount: depositVal,
                fallbackBankName: depositBankName,
                fallbackBankRef: depositBankRef,
                fallbackDestinationType: fallbackDestType,
                fallbackSupplierId: fallbackSupId,
                fallbackSupplierName: fallbackSupName,
                defaultReceiptDate
            })
        } else if (depositVal > 0 && depositBankRef?.trim()) {
            const rawRef = depositBankRef.trim()
            const normalizedRef = normalizeBankRef(rawRef)
            if (normalizedRef.length >= 3) {
                const existing = await prisma.bankReceiptRegistry.findFirst({
                    where: { tenantId: auth!.tenantId, receiptDate: defaultReceiptDate, normalizedRef }
                })
                if (existing) {
                    return NextResponse.json(
                        {
                            code: 'DUPLICATE_BANK_RECEIPT',
                            error: `آخر 5 أرقام (${normalizedRef}) مسجلة مسبقاً بتاريخ (${defaultReceiptDate})!`
                        },
                        { status: 409 }
                    )
                }
                validatedTransfers = [{
                    rawRef,
                    normalizedRef,
                    receiptDate: defaultReceiptDate,
                    bankName: depositBankName?.trim() || 'إشعار إيداع',
                    bankKey: normalizeBankKey(depositBankName?.trim() || 'إشعار إيداع'),
                    amount: depositVal,
                    senderName: depositSenderName?.trim() || null,
                    recipientName: depositRecipientAccount?.trim() || null,
                    destinationType: 'COMPANY',
                    supplierId: null,
                    supplierName: null
                }]
            }
        }

        // Resolve supplier names for any supplier-routed transfers
        const supplierIdsToFetch = Array.from(
            new Set([
                ...rawSupplierDirectTransfers.map(t => t.supplierId),
                ...validatedTransfers.map(t => t.supplierId).filter((id): id is number => Boolean(id))
            ])
        )
        const supplierLookupMap = new Map<number, string>()
        if (supplierIdsToFetch.length > 0) {
            const dbSuppliers = await prisma.supplier.findMany({
                where: { id: { in: supplierIdsToFetch } },
                select: { id: true, name: true }
            })
            for (const sp of dbSuppliers) supplierLookupMap.set(sp.id, sp.name)
            for (const reqId of supplierIdsToFetch) {
                if (!supplierLookupMap.has(reqId)) {
                    return NextResponse.json(
                        { error: `المورد المحدد (#${reqId}) غير موجود في النظام` },
                        { status: 400 }
                    )
                }
            }
        }

        const supplierDirectTransfers = rawSupplierDirectTransfers.map(t => ({
            ...t,
            supplierName: supplierLookupMap.get(t.supplierId) || t.supplierName
        }))
        const supplierTransferAmount = Number(
            supplierDirectTransfers.reduce((sum, t) => sum + t.amount, 0).toFixed(2)
        )
        const finalDestinationType: 'COMPANY' | 'SUPPLIER' | 'MIXED' =
            supplierTransferAmount <= 0
                ? 'COMPANY'
                : supplierTransferAmount >= depositVal - 0.01
                ? 'SUPPLIER'
                : 'MIXED'
        const distinctSupIds = Array.from(new Set(supplierDirectTransfers.map(t => t.supplierId)))
        const primarySupplierId = distinctSupIds.length === 1 ? distinctSupIds[0] : null
        const primarySupplierName =
            supplierDirectTransfers.length > 0
                ? Array.from(new Set(supplierDirectTransfers.map(t => t.supplierName))).join('، ')
                : null

        // Build clean summary strings & normalized JSON for CustomerDeposit
        const normalizedRowsForStorage =
            depositPaymentMethod === 'BANK' && parsedTransfersList.length > 0
                ? parsedTransfersList.map(r => {
                      const isSup = r.destinationType === 'SUPPLIER' && r.supplierId
                      const sId = isSup ? parseInt(String(r.supplierId), 10) || null : null
                      const sName = sId ? supplierLookupMap.get(sId) || r.supplierName || null : null
                      return {
                          bank: String(r.bank ?? r.bankName ?? depositBankName ?? 'تحويل بنكي').trim(),
                          ref: String(r.ref ?? r.bankRef ?? '').trim(),
                          amount: Number(r.amount) || (parsedTransfersList.length === 1 ? depositVal : 0),
                          date: getSudanDateStr(r.receiptDate || r.date || defaultReceiptDate),
                          sender: String(r.sender || depositSenderName || '').trim(),
                          recipient: sName || String(r.recipient || depositRecipientAccount || '').trim(),
                          destinationType: isSup ? 'SUPPLIER' : 'COMPANY',
                          supplierId: sId,
                          supplierName: sName
                      }
                  })
                : []

        const summaryBankName =
            normalizedRowsForStorage.length > 1
                ? `${Array.from(new Set(normalizedRowsForStorage.map(r => r.bank.replace(/\s*\(.*?\)/g, '')))).join(' + ')} (${normalizedRowsForStorage.length} إشعارات)`
                : normalizedRowsForStorage[0]?.bank || depositBankName?.trim() || null
        const summaryBankRef =
            normalizedRowsForStorage.length > 1
                ? normalizedRowsForStorage.map(r => r.ref || 'بدون إشعار').join(' | ')
                : normalizedRowsForStorage[0]?.ref || depositBankRef?.trim() || null
        const summaryRecipient =
            normalizedRowsForStorage.length > 0
                ? Array.from(new Set(normalizedRowsForStorage.map(r => r.recipient).filter(Boolean))).join(' | ') || depositRecipientAccount?.trim() || null
                : depositRecipientAccount?.trim() || null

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
                        bankName: summaryBankName,
                        bankRef: summaryBankRef,
                        bankTransfers: normalizedRowsForStorage.length > 0 ? JSON.stringify(normalizedRowsForStorage) : null,
                        destinationType: finalDestinationType,
                        supplierId: primarySupplierId,
                        supplierName: primarySupplierName,
                        supplierTransferAmount,
                        recipientAccount: summaryRecipient,
                        senderName: depositSenderName?.trim() || normalizedRowsForStorage.find(r => r.sender)?.sender || null,
                        receiptImage: null,
                        chequeNumber: depositChequeNumber?.trim() || null,
                        chequeBank: depositChequeBank?.trim() || null,
                        description: depositDescription?.trim() || 'إيداع رصيد افتتاحي عند التسجيل',
                        date: depositDateObj,
                        branchId
                    }
                })

                for (const tr of validatedTransfers) {
                    const resolvedSupName = tr.supplierId ? supplierLookupMap.get(tr.supplierId) || tr.supplierName || null : null
                    await tx.bankReceiptRegistry.create({
                        data: {
                            tenantId: auth!.tenantId,
                            receiptDate: tr.receiptDate,
                            normalizedRef: tr.normalizedRef,
                            rawRef: tr.rawRef,
                            bankName: tr.bankName,
                            bankKey: tr.bankKey,
                            amount: tr.amount > 0 ? tr.amount : depositVal,
                            currency: depositCurrency,
                            exchangeRate: depositCurrencyRate,
                            senderName: tr.senderName || createdCustomer.name,
                            recipientName: resolvedSupName || tr.recipientName || summaryRecipient,
                            sourceType: 'CUSTOMER_DEPOSIT',
                            destinationType: tr.destinationType,
                            supplierId: tr.supplierId ?? null,
                            supplierName: resolvedSupName,
                            customerDepositId: dep.id,
                            customerName: createdCustomer.name,
                            branchId,
                            createdById: auth?.userId ?? null
                        }
                    })
                }

                // Auto-credit Supplier account(s) for direct customer-to-supplier deposit transfers!
                for (const st of supplierDirectTransfers) {
                    await tx.supplierDeposit.create({
                        data: {
                            supplierId: st.supplierId,
                            amount: st.amount,
                            currency: depositCurrency,
                            currencyRate: depositCurrencyRate,
                            paymentMethod: 'BANK',
                            sourceType: 'CUSTOMER_DIRECT_TRANSFER',
                            customerDepositId: dep.id,
                            customerName: createdCustomer.name,
                            bankName: st.bankName,
                            bankRef: st.bankRef,
                            description: `تحويل مباشر من رصيد العميل (${createdCustomer.name})${st.bankRef ? ` — إشعار #${st.bankRef}` : ''}`,
                            date: depositDateObj,
                            branchId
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
                    ? `تسجيل عميل جديد (${customer.name}) برصيد افتتاحي ${depositVal.toLocaleString()} ${depositCurrency}${depositCurrency !== 'SDG' ? ` (بسعر ${depositCurrencyRate.toLocaleString()} = ${depositSDG.toLocaleString()} ج.س)` : ''}${primarySupplierName ? ` — تحويل مباشر للمورد: ${primarySupplierName}` : ''}`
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
