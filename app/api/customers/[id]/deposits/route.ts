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
import { getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postCustomerDepositJournal } from '@/lib/accounting'

export async function POST(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const customerId = parseInt(params.id)
        const branchId = auth!.activeBranchId
        const body = await request.json()
        const {
            amount,
            currency = 'SDG',
            currencyRate = 1,
            paymentMethod = 'CASH',
            bankName,
            bankRef,
            bankTransfers,
            destinationType: fallbackDestType,
            supplierId: fallbackSupId,
            supplierName: fallbackSupName,
            recipientAccount,
            senderName,
            chequeNumber,
            chequeBank,
            description,
            date
        } = body

        const normalizedCurrency = String(currency || 'SDG').trim().toUpperCase() || 'SDG'
        const parsedRate = normalizedCurrency === 'SDG' ? 1 : parseFloat(String(currencyRate || '0'))
        if (normalizedCurrency !== 'SDG' && (!Number.isFinite(parsedRate) || parsedRate <= 0)) {
            return NextResponse.json(
                { error: 'يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني' },
                { status: 400 }
            )
        }

        // Parse multi-receipt array if provided
        let parsedTransfersList: any[] = []
        if (bankTransfers) {
            try {
                const p = typeof bankTransfers === 'string' ? JSON.parse(bankTransfers) : bankTransfers
                if (Array.isArray(p)) parsedTransfersList = p
            } catch {}
        }

        let depositVal = parseFloat(String(amount || '0')) || 0
        if (paymentMethod === 'BANK' && parsedTransfersList.length > 0) {
            const explicitSum = parsedTransfersList.reduce((s, r) => s + Math.max(0, Number(r?.amount) || 0), 0)
            if (explicitSum > 0 && (parsedTransfersList.length > 1 || depositVal <= 0)) {
                depositVal = Number(explicitSum.toFixed(2))
            }
        }

        if (!depositVal || depositVal <= 0) {
            return NextResponse.json({ error: 'مبلغ الإيداع يجب أن يكون أكبر من صفر' }, { status: 400 })
        }

        const customer = await prisma.customer.findUnique({ where: { id: customerId } })
        if (!customer || !auth!.tenantBranchIds.includes(customer.branchId)) {
            return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
        }

        const defaultReceiptDate = getSudanDateStr(date)
        const todaySudan = getSudanDateStr()
        const depositDateObj = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())
            ? String(date).trim() === todaySudan
                ? new Date()
                : new Date(`${String(date).trim()}T12:00:00.000+02:00`)
            : new Date()

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, depositDateObj)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const depositSDG = getDepositAmountSDG({
            amount: depositVal,
            currency: normalizedCurrency,
            currencyRate: parsedRate
        })

        // Validate ALL bank receipts (multi-receipt + intra-deposit duplicate + same-day DB duplicate)
        let validatedTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []
        let rawSupplierDirectTransfers: ReturnType<typeof extractSupplierDirectTransfers> = []

        if (paymentMethod === 'BANK') {
            const extraction = extractAndValidateTransfers({
                bankTransfersJson: parsedTransfersList.length > 0 ? parsedTransfersList : null,
                fallbackBankName: bankName,
                fallbackBankRef: bankRef,
                fallbackAmount: depositVal,
                fallbackSender: senderName,
                fallbackRecipient: recipientAccount,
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
                    const existing = existingMatches[0]
                    const attempted =
                        validatedTransfers.find(
                            t => t.normalizedRef === existing.normalizedRef && t.receiptDate === existing.receiptDate
                        ) || validatedTransfers[0]
                    const existingSDG = getReceiptAmountSDG(existing)
                    const attemptedSDG = getDepositAmountSDG({
                        amount: attempted.amount,
                        currency: normalizedCurrency,
                        currencyRate: parsedRate
                    })

                    await prisma.duplicateReceiptAttempt.create({
                        data: {
                            receiptDate: attempted.receiptDate,
                            attemptedRef: attempted.rawRef,
                            normalizedRef: attempted.normalizedRef,
                            attemptedBank: attempted.bankName,
                            attemptedAmount: attemptedSDG,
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
                            error: `إشعار بنكي مكرر بتاريخ (${attempted.receiptDate})! آخر 5 أرقام (${attempted.normalizedRef}) مسجلة باسم (${existing.customerName || 'عميل'}) بمبلغ ${existingSDG.toLocaleString()} ج.س.`,
                            duplicateDetails: existing
                        },
                        { status: 409 }
                    )
                }
            }

            rawSupplierDirectTransfers = extractSupplierDirectTransfers({
                bankTransfersJson: parsedTransfersList.length > 0 ? parsedTransfersList : null,
                fallbackAmount: depositVal,
                fallbackBankName: bankName,
                fallbackBankRef: bankRef,
                fallbackDestinationType: fallbackDestType,
                fallbackSupplierId: fallbackSupId,
                fallbackSupplierName: fallbackSupName,
                defaultReceiptDate
            })
        } else if (bankRef?.trim()) {
            const rawRef = bankRef.trim()
            const normalizedRef = normalizeBankRef(rawRef)
            if (normalizedRef.length >= 3) {
                const existing = await prisma.bankReceiptRegistry.findFirst({
                    where: { tenantId: auth!.tenantId, receiptDate: defaultReceiptDate, normalizedRef }
                })
                if (existing) {
                    const existingSDG = getReceiptAmountSDG(existing)
                    return NextResponse.json(
                        {
                            code: 'DUPLICATE_BANK_RECEIPT',
                            error: `إشعار مكرر بتاريخ (${defaultReceiptDate})! آخر 5 أرقام (${normalizedRef}) مسجلة باسم (${existing.customerName || 'عميل'}) بمبلغ ${existingSDG.toLocaleString()} ج.س.`,
                            duplicateDetails: existing
                        },
                        { status: 409 }
                    )
                }
                validatedTransfers = [{
                    rawRef,
                    normalizedRef,
                    receiptDate: defaultReceiptDate,
                    bankName: bankName?.trim() || 'إشعار إيداع',
                    bankKey: normalizeBankKey(bankName?.trim() || 'إشعار إيداع'),
                    amount: depositVal,
                    senderName: senderName?.trim() || null,
                    recipientName: recipientAccount?.trim() || null,
                    destinationType: 'COMPANY',
                    supplierId: null,
                    supplierName: null
                }]
            }
        }

        // Verify all referenced suppliers exist in DB
        const supplierIdsToFetch = Array.from(
            new Set([
                ...rawSupplierDirectTransfers.map(t => t.supplierId),
                ...validatedTransfers.map(t => t.supplierId).filter((id): id is number => Boolean(id))
            ])
        )
        const supplierLookupMap = new Map<number, string>()
        if (supplierIdsToFetch.length > 0) {
            const dbSuppliers = await prisma.supplier.findMany({
                where: { id: { in: supplierIdsToFetch }, branchId: { in: auth!.tenantBranchIds } },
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

        const normalizedRowsForStorage =
            paymentMethod === 'BANK' && parsedTransfersList.length > 0
                ? parsedTransfersList.map(r => {
                      const isSup = r.destinationType === 'SUPPLIER' && r.supplierId
                      const sId = isSup ? parseInt(String(r.supplierId), 10) || null : null
                      const sName = sId ? supplierLookupMap.get(sId) || r.supplierName || null : null
                      return {
                          bank: String(r.bank ?? r.bankName ?? bankName ?? 'تحويل بنكي').trim(),
                          ref: String(r.ref ?? r.bankRef ?? '').trim(),
                          amount: Number(r.amount) || (parsedTransfersList.length === 1 ? depositVal : 0),
                          date: getSudanDateStr(r.receiptDate || r.date || defaultReceiptDate),
                          sender: String(r.sender || senderName || '').trim(),
                          recipient: sName || String(r.recipient || recipientAccount || '').trim(),
                          destinationType: isSup ? 'SUPPLIER' : 'COMPANY',
                          supplierId: sId,
                          supplierName: sName
                      }
                  })
                : []

        const summaryBankName =
            normalizedRowsForStorage.length > 1
                ? `${Array.from(new Set(normalizedRowsForStorage.map(r => r.bank.replace(/\s*\(.*?\)/g, '')))).join(' + ')} (${normalizedRowsForStorage.length} إشعارات)`
                : normalizedRowsForStorage[0]?.bank || bankName?.trim() || null
        const summaryBankRef =
            normalizedRowsForStorage.length > 1
                ? normalizedRowsForStorage.map(r => r.ref || 'بدون إشعار').join(' | ')
                : normalizedRowsForStorage[0]?.ref || bankRef?.trim() || null
        const cleanRecipient =
            normalizedRowsForStorage.length > 0
                ? Array.from(new Set(normalizedRowsForStorage.map(r => r.recipient).filter(Boolean))).join(' | ') || recipientAccount?.trim() || null
                : recipientAccount?.trim() || null
        const cleanSender =
            senderName?.trim() || normalizedRowsForStorage.find(r => r.sender)?.sender || null

        const deposit = await prisma.$transaction(async tx => {
            const dep = await tx.customerDeposit.create({
                data: {
                    customerId,
                    amount: depositVal,
                    currency: normalizedCurrency,
                    currencyRate: parsedRate,
                    paymentMethod: paymentMethod || 'CASH',
                    bankName: summaryBankName,
                    bankRef: summaryBankRef,
                    bankTransfers: normalizedRowsForStorage.length > 0 ? JSON.stringify(normalizedRowsForStorage) : null,
                    destinationType: finalDestinationType,
                    supplierId: primarySupplierId,
                    supplierName: primarySupplierName,
                    supplierTransferAmount,
                    recipientAccount: cleanRecipient,
                    senderName: cleanSender,
                    receiptImage: null,
                    chequeNumber: chequeNumber?.trim() || null,
                    chequeBank: chequeBank?.trim() || null,
                    description: description?.trim() || 'إيداع بالحساب',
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
                        currency: normalizedCurrency,
                        exchangeRate: parsedRate,
                        senderName: tr.senderName || customer.name,
                        recipientName: resolvedSupName || tr.recipientName || cleanRecipient,
                        sourceType: 'CUSTOMER_DEPOSIT',
                        destinationType: tr.destinationType,
                        supplierId: tr.supplierId ?? null,
                        supplierName: resolvedSupName,
                        customerDepositId: dep.id,
                        customerName: customer.name,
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
                        currency: normalizedCurrency,
                        currencyRate: parsedRate,
                        paymentMethod: 'BANK',
                        sourceType: 'CUSTOMER_DIRECT_TRANSFER',
                        customerDepositId: dep.id,
                        customerName: customer.name,
                        bankName: st.bankName,
                        bankRef: st.bankRef,
                        description: `تحويل مباشر من إيداع العميل (${customer.name})${st.bankRef ? ` — إشعار #${st.bankRef}` : ''}`,
                        date: depositDateObj,
                        branchId
                    }
                })
            }

            return dep
        })

        // SAP FI Automatic Journal Entry for Customer Deposit
        await postCustomerDepositJournal(deposit.id)

        await recordAuditLog({
            action: 'CUSTOMER_DEPOSIT',
            severity: 'INFO',
            entityType: 'CUSTOMER_DEPOSIT',
            entityId: deposit.id,
            summary: `إيداع بحساب العميل (${customer.name}) بمبلغ ${depositVal.toLocaleString()} ${normalizedCurrency}${normalizedCurrency !== 'SDG' ? ` (بسعر ${parsedRate.toLocaleString()} = ${depositSDG.toLocaleString()} ج.س)` : ''}${primarySupplierName ? ` — تحويل مباشر للمورد: ${primarySupplierName}` : cleanRecipient ? ` — المستلم: ${cleanRecipient}` : ''}${normalizedRowsForStorage.length > 1 ? ` (${normalizedRowsForStorage.length} إشعارات)` : ''}`,
            details: {
                customerId,
                amount: depositVal,
                currency: normalizedCurrency,
                currencyRate: parsedRate,
                amountSDG: depositSDG,
                paymentMethod,
                destinationType: finalDestinationType,
                supplierTransferAmount,
                suppliers: supplierDirectTransfers.map(s => s.supplierName),
                receiptsCount: normalizedRowsForStorage.length
            },
            auth,
            branchId
        })

        return NextResponse.json(
            {
                ...deposit,
                amountSDG: depositSDG,
                supplierDirectTransfersCount: supplierDirectTransfers.length,
                receiptsRegisteredCount: validatedTransfers.length
            },
            { status: 201 }
        )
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
