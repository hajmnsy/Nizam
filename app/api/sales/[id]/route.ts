export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { extractAndValidateTransfers, extractSupplierDirectTransfers, getSudanDateStr } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'
import { computeLiveCreditValuation, normalizeCreditPricingMode } from '@/lib/creditPricing'
import { hasPermission } from '@/lib/permissions'
import { checkFiscalPeriodLocked, postSaleJournal, reverseJournalEntry } from '@/lib/accounting'

export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const id = parseInt(params.id)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        }

        const branchId = await resolveBranchId()

        const includeRelations = {
            branch: { select: { id: true, name: true, code: true, phone: true, address: true } },
            dispatchBranch: { select: { id: true, name: true, code: true, phone: true, address: true } },
            createdBy: { select: { id: true, username: true, fullName: true, role: true } },
            customerRel: {
                select: {
                    id: true,
                    name: true,
                    phone: true,
                    sales: {
                        select: {
                            id: true,
                            total: true,
                            paidAmount: true,
                            remainingAmount: true,
                            balanceAmount: true,
                            paymentMethod: true,
                            status: true
                        }
                    },
                    deposits: {
                        select: { id: true, amount: true, currency: true, currencyRate: true }
                    }
                }
            },
            items: {
                include: {
                    product: true,
                    dispatchBranch: { select: { id: true, name: true, code: true, phone: true, address: true } }
                }
            },
            payments: true,
            supplierDeposits: {
                include: {
                    supplier: { select: { id: true, name: true } }
                }
            },
            dispatches: {
                include: {
                    items: true,
                    branch: { select: { id: true, name: true } }
                },
                orderBy: { dispatchedAt: 'desc' as const }
            }
        }

        // Lookup by primary key id first (canonical for /sales/[id]), then fallback to invoiceNumber in current branch
        let sale = await prisma.sale.findUnique({
            where: { id },
            include: includeRelations
        })

        if (!sale) {
            sale = await prisma.sale.findFirst({
                where: { branchId, invoiceNumber: id },
                include: includeRelations
            })
        }

        if (!sale) {
            return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
        }

        // Attach edit history (Cashier & Warehouse edits) + live payment-day valuation for floating credit sales
        const [editHistory, branchSetting] = await Promise.all([
            prisma.auditLog.findMany({
                where: {
                    entityType: 'SALE',
                    entityId: String(sale.id)
                },
                orderBy: { createdAt: 'desc' },
                take: 25
            }),
            prisma.setting.findFirst({
                where: { branchId: sale.branchId },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
        ])

        const fallbackSetting =
            !branchSetting?.exchangeRate || !branchSetting?.aedExchangeRate
                ? await prisma.setting.findFirst({
                      where: { exchangeRate: { gt: 0 } },
                      select: { exchangeRate: true, aedExchangeRate: true }
                  })
                : null

        const liveExchangeRate = branchSetting?.exchangeRate || fallbackSetting?.exchangeRate || 0
        const liveAedRate = branchSetting?.aedExchangeRate || fallbackSetting?.aedExchangeRate || 0

        const liveValuation = computeLiveCreditValuation(sale, {
            usdRate: liveExchangeRate,
            aedRate: liveAedRate
        })

        return NextResponse.json({ ...sale, editHistory, liveValuation })
    } catch (error) {
        console.error('Error fetching sale:', error)
        return NextResponse.json({ error: 'Error fetching sale' }, { status: 500 })
    }
}

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !hasPermission(auth, 'canDeleteSales')) {
            return NextResponse.json({ error: 'ليس لديك صلاحية حذف الفواتير' }, { status: 403 })
        }
        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const json = await request.json()
        const { status, items, discount, customer, createdAt } = json

        let parsedCreatedAt: Date | undefined = undefined
        if (createdAt) {
            const todayLocalStr = getSudanDateStr()
            if (createdAt === todayLocalStr) {
                parsedCreatedAt = new Date()
            } else {
                parsedCreatedAt = new Date(`${createdAt}T00:00:00.000+02:00`)
            }
        }

        // Scenario 0: Delivery status update
        if (json.deliveryStatus !== undefined || status === 'DELIVERED') {
            const targetDeliveryStatus = json.deliveryStatus || (status === 'DELIVERED' ? 'DELIVERED' : 'PENDING')
            const updatedSale = await prisma.sale.update({
                where: { id },
                data: {
                    deliveryStatus: targetDeliveryStatus,
                    deliveredAt:
                        targetDeliveryStatus === 'DELIVERED'
                            ? json.deliveredAt
                                ? new Date(json.deliveredAt)
                                : new Date()
                            : null,
                    updatedById: auth?.userId ?? null,
                    updatedByName: auth?.displayName ?? null,
                    ...(json.deliveredBy !== undefined && { deliveredBy: json.deliveredBy?.trim() || null }),
                    ...(json.deliveryNotes !== undefined && { deliveryNotes: json.deliveryNotes?.trim() || null })
                }
            })

            await recordAuditLog({
                action: 'WAREHOUSE_DELIVERY_EDIT',
                severity: 'INFO',
                entityType: 'SALE',
                entityId: id,
                summary: `قام (${auth?.displayName || 'موظف المخزن'}) بتعديل حالة تسليم الفاتورة #${updatedSale.invoiceNumber || id} إلى (${targetDeliveryStatus})`,
                auth,
                branchId: updatedSale.branchId
            })

            return NextResponse.json(updatedSale)
        }

        // Scenario 1: Converting QUOTATION to PAID
        if (status === 'PAID' && !items) {
            const sale = await prisma.sale.findUnique({
                where: { id },
                include: { items: true }
            })

            if (!sale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
            if (sale.status === 'PAID') return NextResponse.json({ error: 'Sale already paid' }, { status: 400 })

            const updatedSale = await prisma.$transaction(async tx => {
                for (const item of sale.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { quantity: { decrement: item.quantity } }
                    })
                }

                const branchId = sale.branchId
                let newInvoiceNumber = sale.invoiceNumber
                if (!newInvoiceNumber) {
                    const maxInvoice = await tx.sale.aggregate({
                        where: { branchId },
                        _max: { invoiceNumber: true }
                    })
                    newInvoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
                }

                return tx.sale.update({
                    where: { id },
                    data: {
                        status: 'PAID',
                        paidAmount: sale.total - sale.discount,
                        remainingAmount: 0,
                        invoiceNumber: newInvoiceNumber,
                        updatedById: auth?.userId ?? null,
                        updatedByName: auth?.displayName ?? null,
                        ...(parsedCreatedAt && { createdAt: parsedCreatedAt }),
                        payments:
                            sale.total - sale.discount > 0
                                ? {
                                      create: {
                                          amount: sale.total - sale.discount,
                                          createdById: auth?.userId ?? null
                                      }
                                  }
                                : undefined
                    }
                })
            })

            await recordAuditLog({
                action: 'CASHIER_EDIT_SALE',
                severity: 'INFO',
                entityType: 'SALE',
                entityId: id,
                summary: `قام (${auth?.displayName || 'الكاشير'}) بتحويل عرض السعر إلى فاتورة بيع معتمدة #${updatedSale.invoiceNumber || id}`,
                auth,
                branchId: updatedSale.branchId
            })

            return NextResponse.json(updatedSale)
        }

        // Scenario 2: Full Invoice Editing by Cashier / Admin
        if (items && Array.isArray(items)) {
            const originalSale = await prisma.sale.findUnique({
                where: { id },
                include: { items: true }
            })

            if (!originalSale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })

            // SAP FI Fiscal Period Lock Check (blocks editing any invoice inside a closed month)
            const origPeriodLock = await checkFiscalPeriodLocked(originalSale.createdAt)
            if (origPeriodLock.locked) {
                return NextResponse.json({ error: origPeriodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
            }
            if (parsedCreatedAt) {
                const targetPeriodLock = await checkFiscalPeriodLocked(parsedCreatedAt)
                if (targetPeriodLock.locked) {
                    return NextResponse.json({ error: targetPeriodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
                }
            }

            // Same-Day Editing Rule for non-admins (Admins may edit anytime)
            if (auth?.role !== 'ADMIN') {
                const saleDay = getSudanDateStr(originalSale.createdAt)
                const todayDay = getSudanDateStr()
                if (saleDay !== todayDay) {
                    return NextResponse.json(
                        {
                            error: 'عذراً، تم إغلاق يومية هذه الفاتورة في تاريخ سابق ولا يمكن تعديلها إلا بصلاحية المدير العام، أو عبر صفحة "راجع البضاعة".'
                        },
                        { status: 400 }
                    )
                }
            }

            const newSubtotal = items.reduce((sum: number, item: any) => sum + Math.round(parseFloat(item.price) * parseInt(item.quantity)), 0)
            const newDiscount = parseFloat(discount || '0') || 0
            const newTotal = Math.max(0, Math.round(newSubtotal - newDiscount))

            const targetStatus = status || originalSale.status
            let effectivePaymentMethod: string = json.paymentMethod || originalSale.paymentMethod || 'CASH'
            let nextCashAmount = Math.max(0, parseFloat(json.cashAmount ?? String(originalSale.cashAmount || 0)) || 0)
            let nextBankAmount = Math.max(0, parseFloat(json.bankAmount ?? String(originalSale.bankAmount || 0)) || 0)
            let nextChequeAmount = Math.max(0, parseFloat(json.chequeAmount ?? String(originalSale.chequeAmount || 0)) || 0)
            let nextBalanceAmount = Math.max(0, parseFloat(json.balanceAmount ?? String((originalSale as any).balanceAmount || 0)) || 0)

            let rawPaidAmount = newTotal
            if (targetStatus === 'QUOTATION') {
                rawPaidAmount = 0
                nextCashAmount = 0
                nextBankAmount = 0
                nextChequeAmount = 0
                nextBalanceAmount = 0
            } else {
                if (json.paidAmount !== undefined && json.paidAmount !== null) {
                    rawPaidAmount = Math.max(0, Math.round(parseFloat(json.paidAmount) || 0))
                } else if (targetStatus === 'CREDIT') {
                    rawPaidAmount = Math.min(originalSale.paidAmount || 0, newTotal)
                }

                if (effectivePaymentMethod === 'CASH') {
                    nextCashAmount = rawPaidAmount
                    nextBankAmount = 0
                    nextChequeAmount = 0
                    nextBalanceAmount = 0
                } else if (effectivePaymentMethod === 'BANK') {
                    nextBankAmount = rawPaidAmount
                    nextCashAmount = 0
                    nextChequeAmount = 0
                    nextBalanceAmount = 0
                } else if (effectivePaymentMethod === 'CHEQUE') {
                    nextChequeAmount = rawPaidAmount
                    nextCashAmount = 0
                    nextBankAmount = 0
                    nextBalanceAmount = 0
                } else if (effectivePaymentMethod === 'CUSTOMER_BALANCE') {
                    const reqBal = nextBalanceAmount > 0 ? Math.round(nextBalanceAmount) : rawPaidAmount
                    nextBalanceAmount = Math.min(newTotal, Math.max(0, reqBal))
                    rawPaidAmount = nextBalanceAmount
                    nextCashAmount = 0
                    nextBankAmount = 0
                    nextChequeAmount = 0
                } else if (effectivePaymentMethod === 'CREDIT') {
                    nextCashAmount = rawPaidAmount
                    nextBankAmount = 0
                    nextChequeAmount = 0
                    nextBalanceAmount = 0
                }

                // Reconcile bankAmount from explicit bankTransfers entries so partial receipts NEVER mark an invoice as PAID
                const rawTransfersSource = json.bankTransfers !== undefined ? json.bankTransfers : originalSale.bankTransfers
                if ((effectivePaymentMethod === 'BANK' || effectivePaymentMethod === 'MULTIPLE') && rawTransfersSource) {
                    try {
                        const parsed = typeof rawTransfersSource === 'string' ? JSON.parse(rawTransfersSource) : rawTransfersSource
                        if (Array.isArray(parsed) && parsed.length > 0) {
                            const explicit = parsed.filter(
                                (t: any) => t && t.amount !== '' && t.amount !== undefined && t.amount !== null && !isNaN(Number(t.amount))
                            )
                            const sumExplicit = explicit.reduce((acc: number, t: any) => acc + Math.max(0, Number(t.amount) || 0), 0)
                            if (explicit.length > 0 && (sumExplicit > 0 || parsed.length > 1)) {
                                nextBankAmount = Math.round(sumExplicit)
                            }
                        }
                    } catch {}
                }

                if (effectivePaymentMethod === 'BANK') {
                    rawPaidAmount = Math.round(nextBankAmount)
                } else if (effectivePaymentMethod === 'CUSTOMER_BALANCE') {
                    rawPaidAmount = Math.round(nextBalanceAmount)
                } else if (effectivePaymentMethod === 'MULTIPLE') {
                    rawPaidAmount = Math.round(nextCashAmount + nextBankAmount + nextChequeAmount + nextBalanceAmount)
                    const activeChannels =
                        (nextCashAmount > 0 ? 1 : 0) +
                        (nextBankAmount > 0 ? 1 : 0) +
                        (nextChequeAmount > 0 ? 1 : 0) +
                        (nextBalanceAmount > 0 ? 1 : 0)
                    if (activeChannels === 1) {
                        effectivePaymentMethod =
                            nextBalanceAmount > 0
                                ? 'CUSTOMER_BALANCE'
                                : nextBankAmount > 0
                                ? 'BANK'
                                : nextCashAmount > 0
                                ? 'CASH'
                                : 'CHEQUE'
                    } else if (activeChannels === 0) {
                        effectivePaymentMethod = 'CREDIT'
                    }
                }
            }

            const newSurplusAmount = targetStatus !== 'QUOTATION' && rawPaidAmount > newTotal ? Math.round(rawPaidAmount - newTotal) : 0
            const newPaidAmount = targetStatus === 'QUOTATION' ? 0 : Math.round(Math.min(rawPaidAmount, newTotal))
            const newRemainingAmount = targetStatus === 'QUOTATION' ? 0 : Math.max(0, newTotal - newPaidAmount)
            const finalStatus =
                targetStatus === 'QUOTATION'
                    ? 'QUOTATION'
                    : newRemainingAmount > 0
                    ? 'CREDIT'
                    : 'PAID'

            // Validate bank receipts on edit (excluding current saleId!)
            const effectiveReceiptDate = getSudanDateStr(createdAt || originalSale.createdAt)
            let validatedEditTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []

            if (
                finalStatus !== 'QUOTATION' &&
                (effectivePaymentMethod === 'BANK' || (effectivePaymentMethod === 'MULTIPLE' && nextBankAmount > 0)) &&
                (json.bankTransfers !== undefined || json.bankRef !== undefined)
            ) {
                const extraction = extractAndValidateTransfers({
                    bankTransfersJson: json.bankTransfers,
                    fallbackBankName: json.bankName ?? originalSale.bankName,
                    fallbackBankRef: json.bankRef ?? originalSale.bankRef,
                    fallbackAmount: nextBankAmount,
                    defaultReceiptDate: effectiveReceiptDate
                })

                if (extraction.intraPayloadDuplicate) {
                    return NextResponse.json(
                        { error: `رقم الإشعار (${extraction.intraPayloadDuplicate}) مكرر داخل نفس الفاتورة!` },
                        { status: 409 }
                    )
                }

                validatedEditTransfers = extraction.transfers
                if (validatedEditTransfers.length > 0) {
                    const dupMatch = await prisma.bankReceiptRegistry.findFirst({
                        where: {
                            NOT: { saleId: id },
                            OR: validatedEditTransfers.map(t => ({
                                receiptDate: t.receiptDate,
                                normalizedRef: t.normalizedRef
                            }))
                        },
                        include: { branch: { select: { name: true } } }
                    })

                    if (dupMatch) {
                        return NextResponse.json(
                            {
                                code: 'DUPLICATE_BANK_RECEIPT',
                                error: `إشعار مكرر بنفس اليوم (${dupMatch.receiptDate})! آخر 5 أرقام (${dupMatch.normalizedRef}) مسجلة في فاتورة #${dupMatch.invoiceNumber || dupMatch.saleId} باسم (${dupMatch.customerName}).`
                            },
                            { status: 409 }
                        )
                    }
                }
            }

            const updatedSale = await prisma.$transaction(async tx => {
                if (originalSale.status === 'PAID' || originalSale.status === 'CREDIT') {
                    for (const oldItem of originalSale.items) {
                        await tx.product.update({
                            where: { id: oldItem.productId },
                            data: { quantity: { increment: oldItem.quantity } }
                        })
                    }
                }

                await tx.saleItem.deleteMany({ where: { saleId: id } })

                const newItemsData = []
                for (const item of items) {
                    const itemDispatchId = item.dispatchBranchId
                        ? parseInt(item.dispatchBranchId)
                        : originalSale.dispatchBranchId || originalSale.branchId
                    let targetProductId = parseInt(item.productId)
                    const origProd = await tx.product.findUnique({ where: { id: targetProductId } })

                    if (origProd && origProd.branchId !== itemDispatchId) {
                        const targetBranchProd = await tx.product.findFirst({
                            where: origProd.sku
                                ? { branchId: itemDispatchId, sku: origProd.sku }
                                : { branchId: itemDispatchId, name: origProd.name }
                        })
                        if (targetBranchProd) targetProductId = targetBranchProd.id
                    }

                    newItemsData.push({
                        productId: targetProductId,
                        quantity: parseInt(item.quantity),
                        deliveredQuantity: parseInt(item.deliveredQuantity) || 0,
                        price: parseFloat(item.price),
                        unitCostUSD: origProd?.purchasePriceUSD || 0,
                        transportCostUSD: origProd?.transportCostUSD ?? 15,
                        dispatchBranchId: itemDispatchId
                    })

                    if (finalStatus === 'PAID' || finalStatus === 'CREDIT') {
                        await tx.product.update({
                            where: { id: targetProductId },
                            data: { quantity: { decrement: parseInt(item.quantity) } }
                        })
                    }
                }

                let newInvoiceNumber = originalSale.invoiceNumber
                if (!newInvoiceNumber && finalStatus !== 'QUOTATION') {
                    const maxInvoice = await tx.sale.aggregate({
                        where: { branchId: originalSale.branchId },
                        _max: { invoiceNumber: true }
                    })
                    newInvoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
                }

                const existingPayments = await tx.payment.findMany({
                    where: { saleId: id },
                    orderBy: { id: 'asc' }
                })

                const effectiveCustomerId =
                    json.customerId !== undefined
                        ? json.customerId
                            ? parseInt(String(json.customerId), 10) || null
                            : null
                        : originalSale.customerId

                const effectiveCurrency = String(json.currency || originalSale.currency || 'SDG').trim().toUpperCase()
                const activeSetting = await tx.setting.findFirst({
                    where: { branchId: originalSale.branchId },
                    select: { exchangeRate: true, aedExchangeRate: true }
                })
                const fallbackSetting =
                    !activeSetting?.exchangeRate || !activeSetting?.aedExchangeRate
                        ? await tx.setting.findFirst({
                              where: { exchangeRate: { gt: 0 } },
                              select: { exchangeRate: true, aedExchangeRate: true }
                          })
                        : null
                const parsedCurrencyRate =
                    json.currencyRate !== undefined
                        ? parseFloat(String(json.currencyRate)) || 0
                        : Number(originalSale.currencyRate || 0)
                const effectiveUsdRate =
                    (effectiveCurrency === 'USD' && parsedCurrencyRate > 0 ? parsedCurrencyRate : 0) ||
                    originalSale.saleExchangeRate ||
                    activeSetting?.exchangeRate ||
                    fallbackSetting?.exchangeRate ||
                    1
                const effectiveAedRate =
                    (effectiveCurrency === 'AED' && parsedCurrencyRate > 0 ? parsedCurrencyRate : 0) ||
                    originalSale.saleAedRate ||
                    activeSetting?.aedExchangeRate ||
                    fallbackSetting?.aedExchangeRate ||
                    0
                const effectiveCurrencyRate =
                    effectiveCurrency === 'USD'
                        ? parsedCurrencyRate > 0
                            ? parsedCurrencyRate
                            : effectiveUsdRate
                        : effectiveCurrency === 'AED'
                        ? parsedCurrencyRate > 0
                            ? parsedCurrencyRate
                            : effectiveAedRate || 1
                        : 1
                const nextCreditPricingMode =
                    finalStatus === 'CREDIT'
                        ? normalizeCreditPricingMode(json.creditPricingMode ?? originalSale.creditPricingMode)
                        : 'FIXED'
                const nextTotalUSD = effectiveUsdRate > 0 ? Number((newTotal / effectiveUsdRate).toFixed(4)) : 0
                const nextPaidUSD = effectiveUsdRate > 0 ? Number((newPaidAmount / effectiveUsdRate).toFixed(4)) : 0
                const nextRemainingUSD =
                    finalStatus === 'CREDIT' && effectiveUsdRate > 0
                        ? Math.max(0, Number((nextTotalUSD - nextPaidUSD).toFixed(4)))
                        : 0
                const nextTotalAED = effectiveAedRate > 0 ? Number((newTotal / effectiveAedRate).toFixed(4)) : 0
                const nextPaidAED = effectiveAedRate > 0 ? Number((newPaidAmount / effectiveAedRate).toFixed(4)) : 0
                const nextRemainingAED =
                    finalStatus === 'CREDIT' && effectiveAedRate > 0
                        ? Math.max(0, Number((nextTotalAED - nextPaidAED).toFixed(4)))
                        : 0
                const nextRemainingRatio =
                    finalStatus === 'CREDIT' && newTotal > 0
                        ? Math.max(0, Math.min(1, Number((newRemainingAmount / newTotal).toFixed(6))))
                        : 0

                const newSale = await tx.sale.update({
                    where: { id },
                    data: {
                        customer,
                        ...(json.customerId !== undefined && { customerId: effectiveCustomerId }),
                        total: newTotal,
                        discount: newDiscount,
                        paidAmount: newPaidAmount,
                        remainingAmount: newRemainingAmount,
                        surplusAmount: newSurplusAmount,
                        creditPricingMode: nextCreditPricingMode,
                        saleExchangeRate: effectiveUsdRate,
                        totalUSD: nextTotalUSD,
                        paidUSD: nextPaidUSD,
                        remainingUSD: nextRemainingUSD,
                        saleAedRate: effectiveAedRate,
                        totalAED: nextTotalAED,
                        paidAED: nextPaidAED,
                        remainingAED: nextRemainingAED,
                        remainingRatio: nextRemainingRatio,
                        status: finalStatus,
                        invoiceNumber: newInvoiceNumber,
                        updatedById: auth?.userId ?? null,
                        updatedByName: auth?.displayName ?? null,
                        ...(parsedCreatedAt && { createdAt: parsedCreatedAt }),
                        ...(json.bankName !== undefined && { bankName: json.bankName?.trim() || null }),
                        ...(json.bankRef !== undefined && { bankRef: json.bankRef?.trim() || null }),
                        ...(json.bankTransfers !== undefined && {
                            bankTransfers: json.bankTransfers
                                ? typeof json.bankTransfers === 'string'
                                    ? json.bankTransfers
                                    : JSON.stringify(json.bankTransfers)
                                : null
                        }),
                        paymentMethod: effectivePaymentMethod,
                        cashAmount: nextCashAmount,
                        bankAmount: nextBankAmount,
                        chequeAmount: nextChequeAmount,
                        balanceAmount: nextBalanceAmount,
                        ...(json.bankSender !== undefined && { bankSender: json.bankSender?.trim() || null }),
                        ...(json.bankRecipient !== undefined && { bankRecipient: json.bankRecipient?.trim() || null }),
                        ...(json.chequeNumber !== undefined && { chequeNumber: json.chequeNumber?.trim() || null }),
                        ...(json.chequeBank !== undefined && { chequeBank: json.chequeBank?.trim() || null }),
                        ...(json.deliveryNotes !== undefined && { deliveryNotes: json.deliveryNotes?.trim() || null }),
                        ...(json.currency && { currency: effectiveCurrency }),
                        ...(json.currencyRate !== undefined && { currencyRate: effectiveCurrencyRate }),
                        items: { create: newItemsData }
                    },
                    include: { items: true, payments: true }
                })

                // Reconcile auto-surplus CustomerDeposit for this invoice (in invoice currency at agreed/today's rate)
                await tx.customerDeposit.deleteMany({
                    where: {
                        OR: [
                            { paymentMethod: 'SALE_SURPLUS', description: { contains: `[SALE_ID:${id}]` } },
                            ...(originalSale.customerId && originalSale.surplusAmount > 0
                                ? [
                                      {
                                          customerId: originalSale.customerId,
                                          description: {
                                              startsWith: `فائض سداد دائن تلقائي من فاتورة رقم #${originalSale.invoiceNumber || id}`
                                          }
                                      }
                                  ]
                                : [])
                        ]
                    }
                })
                if (newSurplusAmount > 0 && effectiveCustomerId && finalStatus !== 'QUOTATION') {
                    const depCurr = effectiveCurrency === 'USD' || effectiveCurrency === 'AED' ? effectiveCurrency : 'SDG'
                    const depRate = depCurr === 'SDG' ? 1 : effectiveCurrencyRate > 0 ? effectiveCurrencyRate : 1
                    const depAmt =
                        depCurr === 'SDG'
                            ? Math.round(newSurplusAmount)
                            : Number((newSurplusAmount / depRate).toFixed(4))
                    const fxNote =
                        depCurr !== 'SDG'
                            ? ` (${depAmt.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${depCurr} بسعر صرف ${depRate.toLocaleString('en-US')} = ${Math.round(newSurplusAmount).toLocaleString()} ج.س)`
                            : ''
                    await tx.customerDeposit.create({
                        data: {
                            customerId: effectiveCustomerId,
                            amount: depAmt,
                            currency: depCurr,
                            currencyRate: depRate,
                            paymentMethod: 'SALE_SURPLUS',
                            description: `فائض سداد دائن تلقائي من فاتورة رقم #${newSale.invoiceNumber || id}${fxNote} [SALE_ID:${id}]`,
                            date: newSale.createdAt,
                            branchId: originalSale.branchId
                        }
                    })
                }

                // Keep Payment table synchronized with edited paidAmount & method
                const existingPaidTotal = existingPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
                if (newPaidAmount === 0 && existingPayments.length > 0) {
                    await tx.payment.deleteMany({ where: { saleId: id } })
                } else if (existingPayments.length === 1 && newPaidAmount > 0) {
                    await tx.payment.update({
                        where: { id: existingPayments[0].id },
                        data: {
                            amount: newPaidAmount,
                            paymentMethod: effectivePaymentMethod,
                            bankName: json.bankName?.trim() ?? existingPayments[0].bankName,
                            bankRef: json.bankRef?.trim() ?? existingPayments[0].bankRef
                        }
                    })
                } else if (newPaidAmount > existingPaidTotal) {
                    await tx.payment.create({
                        data: {
                            saleId: id,
                            amount: newPaidAmount - existingPaidTotal,
                            paymentMethod: effectivePaymentMethod,
                            bankName: json.bankName?.trim() || null,
                            bankRef: json.bankRef?.trim() || null,
                            createdById: auth?.userId ?? null
                        }
                    })
                } else if (newPaidAmount < existingPaidTotal && existingPayments.length > 1) {
                    await tx.payment.deleteMany({ where: { saleId: id } })
                    if (newPaidAmount > 0) {
                        await tx.payment.create({
                            data: {
                                saleId: id,
                                amount: newPaidAmount,
                                paymentMethod: effectivePaymentMethod,
                                bankName: json.bankName?.trim() || null,
                                bankRef: json.bankRef?.trim() || null,
                                createdById: auth?.userId ?? null
                            }
                        })
                    }
                }

                if (json.bankTransfers !== undefined || json.bankRef !== undefined) {
                    await tx.bankReceiptRegistry.deleteMany({ where: { saleId: id, sourceType: 'SALE' } })
                    for (const tr of validatedEditTransfers) {
                        await tx.bankReceiptRegistry.create({
                            data: {
                                receiptDate: tr.receiptDate,
                                normalizedRef: tr.normalizedRef,
                                rawRef: tr.rawRef,
                                bankName: tr.bankName,
                                bankKey: tr.bankKey,
                                amount: tr.amount,
                                recipientName: tr.supplierName || tr.recipientName || null,
                                sourceType: 'SALE',
                                destinationType: tr.destinationType,
                                supplierId: tr.supplierId ?? null,
                                supplierName: tr.supplierName ?? null,
                                saleId: id,
                                invoiceNumber: newSale.invoiceNumber,
                                customerName: newSale.customer,
                                branchId: originalSale.branchId,
                                createdById: auth?.userId ?? null
                            }
                        })
                    }

                    // Sync initial-sale direct-to-supplier deposits when bankTransfers are edited
                    await tx.supplierDeposit.deleteMany({
                        where: { saleId: id, sourceType: 'CUSTOMER_DIRECT_TRANSFER', paymentId: null }
                    })
                    const editedSupplierTransfers =
                        finalStatus !== 'QUOTATION' &&
                        (effectivePaymentMethod === 'BANK' || (effectivePaymentMethod === 'MULTIPLE' && nextBankAmount > 0))
                            ? extractSupplierDirectTransfers({
                                  bankTransfersJson: json.bankTransfers,
                                  fallbackAmount: nextBankAmount,
                                  fallbackBankName: json.bankName ?? originalSale.bankName,
                                  fallbackBankRef: json.bankRef ?? originalSale.bankRef,
                                  defaultReceiptDate: effectiveReceiptDate
                              })
                            : []

                    let newInitialSupplierAmt = 0
                    for (const st of editedSupplierTransfers) {
                        newInitialSupplierAmt += st.amount
                        await tx.supplierDeposit.create({
                            data: {
                                supplierId: st.supplierId,
                                amount: st.amount,
                                currency: 'SDG',
                                currencyRate: originalSale.saleExchangeRate || 1,
                                paymentMethod: 'BANK',
                                sourceType: 'CUSTOMER_DIRECT_TRANSFER',
                                saleId: id,
                                paymentId: null,
                                customerName: newSale.customer,
                                bankName: st.bankName,
                                bankRef: st.bankRef,
                                description: `تحويل مباشر من العميل (${newSale.customer}) — فاتورة #${newSale.invoiceNumber || id}${st.bankRef ? ` — إشعار #${st.bankRef}` : ''}`,
                                date: newSale.createdAt,
                                branchId: originalSale.branchId
                            }
                        })
                    }
                    const installmentSupplierSum = await tx.supplierDeposit.aggregate({
                        where: { saleId: id, sourceType: 'CUSTOMER_DIRECT_TRANSFER', paymentId: { not: null } },
                        _sum: { amount: true }
                    })
                    await tx.sale.update({
                        where: { id },
                        data: {
                            supplierTransferAmount: Math.round(newInitialSupplierAmt + (installmentSupplierSum._sum.amount || 0))
                        }
                    })
                }

                return newSale
            })

            await recordAuditLog({
                action: 'CASHIER_EDIT_SALE',
                severity: 'WARNING',
                entityType: 'SALE',
                entityId: id,
                summary: `تعديل بيانات الفاتورة #${updatedSale.invoiceNumber || id} بواسطة (${auth?.displayName || 'الموظف'}) — الإجمالي من ${originalSale.total.toLocaleString()} إلى ${updatedSale.total.toLocaleString()} ج.س`,
                details: {
                    previousTotal: originalSale.total,
                    newTotal: updatedSale.total,
                    previousCustomer: originalSale.customer,
                    newCustomer: updatedSale.customer,
                    previousItemsCount: originalSale.items.length,
                    newItemsCount: updatedSale.items.length
                },
                auth,
                branchId: originalSale.branchId
            })

            if (updatedSale.status !== 'QUOTATION') {
                await postSaleJournal(id, { upsert: true })
            }

            return NextResponse.json(updatedSale)
        }

        return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 })
    } catch (error) {
        console.error('Error updating sale:', error)
        return NextResponse.json({ error: 'Update failed' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !hasPermission(auth, 'canDeleteSales')) {
            return NextResponse.json({ error: 'ليس لديك صلاحية حذف الفواتير' }, { status: 403 })
        }
        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const sale = await prisma.sale.findUnique({
            where: { id },
            include: { items: true }
        })

        if (!sale) {
            return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
        }

        const deletePeriodLock = await checkFiscalPeriodLocked(sale.createdAt)
        if (deletePeriodLock.locked) {
            return NextResponse.json({ error: deletePeriodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
        }

        // Reverse posted GL journal entry before deleting operational record (SAP Immutability)
        try {
            const linkedJournal = await prisma.journalEntry.findUnique({
                where: { sourceType_sourceId: { sourceType: 'SALE', sourceId: id } }
            })
            if (linkedJournal && linkedJournal.status === 'POSTED') {
                await reverseJournalEntry({
                    entryId: linkedJournal.id,
                    reason: `حذف فاتورة مبيعات #${sale.invoiceNumber || id}`,
                    userId: auth.userId,
                    userName: auth.fullName || auth.username
                })
            }
        } catch (err) {
            console.error('[SAP-FI] Reversal on sale delete skipped:', err)
        }

        await prisma.$transaction(async tx => {
            if (sale.status === 'PAID' || sale.status === 'CREDIT') {
                for (const item of sale.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { quantity: { increment: item.quantity } }
                    })
                }
            }

            await tx.customerDeposit.deleteMany({
                where: {
                    OR: [
                        { paymentMethod: 'SALE_SURPLUS', description: { contains: `[SALE_ID:${id}]` } },
                        ...(sale.customerId && sale.surplusAmount > 0
                            ? [
                                  {
                                      customerId: sale.customerId,
                                      description: {
                                          startsWith: `فائض سداد دائن تلقائي من فاتورة رقم #${sale.invoiceNumber || id}`
                                      }
                                  }
                              ]
                            : [])
                    ]
                }
            })
            await tx.supplierDeposit.deleteMany({ where: { saleId: id, sourceType: 'CUSTOMER_DIRECT_TRANSFER' } })
            await tx.bankReceiptRegistry.deleteMany({ where: { saleId: id } })
            await tx.payment.deleteMany({ where: { saleId: id } })
            await tx.saleItem.deleteMany({ where: { saleId: id } })
            await tx.sale.delete({ where: { id } })
        })

        await recordAuditLog({
            action: 'DELETE_SALE',
            severity: 'CRITICAL',
            entityType: 'SALE',
            entityId: id,
            summary: `حذف الفاتورة #${sale.invoiceNumber || id} للعميل (${sale.customer}) بمبلغ ${sale.total.toLocaleString()} ج.س بواسطة (${auth?.displayName || 'الموظف'})`,
            auth,
            branchId: sale.branchId
        })

        return NextResponse.json({ success: true, message: 'Sale deleted successfully' })
    } catch (error) {
        console.error('Error deleting sale:', error)
        return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
    }
}
