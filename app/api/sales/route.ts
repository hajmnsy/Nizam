export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { extractAndValidateTransfers, extractSupplierDirectTransfers, getSudanDateStr } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'
import { computeLiveCreditValuation, normalizeCreditPricingMode } from '@/lib/creditPricing'
import { generateDeliveryCode } from '@/lib/barcode'
import { computeCustomerAccountSummary } from '@/lib/customerBalance'
import { computeDynamicPricing } from '@/lib/costing'
import { hasPermission } from '@/lib/permissions'
import { checkFiscalPeriodLocked, postSaleJournal } from '@/lib/accounting'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const json = await request.json()
        const requestedTargetBranch =
            auth?.role === 'ADMIN' && json.targetBranchId && !isNaN(parseInt(String(json.targetBranchId), 10))
                ? parseInt(String(json.targetBranchId), 10)
                : null
        const branchId = requestedTargetBranch || (auth ? auth.activeBranchId : await resolveBranchId())

        // 1. Offline Sync Idempotency Check
        const clientLocalId = json.clientLocalId ? String(json.clientLocalId).trim() : null
        if (clientLocalId) {
            const existingByLocalId = await prisma.sale.findUnique({
                where: { clientLocalId },
                include: {
                    items: { include: { product: true, dispatchBranch: true } },
                    payments: true,
                    branch: true,
                    dispatchBranch: true
                }
            })
            if (existingByLocalId) {
                return NextResponse.json({ ...existingByLocalId, idempotentReplay: true })
            }
        }

        const status = json.status || 'PAID'
        const discount = parseFloat(json.discount || '0')

        let finalCreatedAt: Date | undefined = undefined
        const saleReceiptDateStr = getSudanDateStr(json.createdAt)
        if (json.createdAt) {
            const todayLocalStr = getSudanDateStr()
            if (json.createdAt === todayLocalStr) {
                finalCreatedAt = new Date()
            } else if (String(json.createdAt).includes('T')) {
                finalCreatedAt = new Date(json.createdAt)
            } else {
                finalCreatedAt = new Date(`${json.createdAt}T00:00:00.000+02:00`)
            }
        }

        // SAP FI Fiscal Period Lock Check (blocks posting into a closed month)
        if (status !== 'QUOTATION') {
            const periodLock = await checkFiscalPeriodLocked(finalCreatedAt || new Date())
            if (periodLock.locked) {
                return NextResponse.json({ error: periodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
            }
        }

        const subtotal = (json.items || []).reduce(
            (sum: number, item: any) => sum + Math.round(parseFloat(item.price) * parseInt(item.quantity)),
            0
        )
        const total = Math.max(0, Math.round(subtotal - discount))

        // 2. Payment, Authoritative Bank Receipt Reconciliation & Auto-Classification
        let paymentMethod: string = json.paymentMethod || 'CASH'
        let cashAmount = Math.max(0, parseFloat(json.cashAmount || '0') || 0)
        let bankAmount = Math.max(0, parseFloat(json.bankAmount || '0') || 0)
        let chequeAmount = Math.max(0, parseFloat(json.chequeAmount || '0') || 0)
        let balanceAmount = Math.max(0, parseFloat(json.balanceAmount || '0') || 0)

        let rawPaidAmount = total
        if (status === 'QUOTATION') {
            rawPaidAmount = 0
            cashAmount = 0
            bankAmount = 0
            chequeAmount = 0
            balanceAmount = 0
        } else {
            if (json.paidAmount !== undefined && json.paidAmount !== null) {
                rawPaidAmount = Math.max(0, Math.round(parseFloat(json.paidAmount) || 0))
            }

            if (paymentMethod === 'CASH') {
                cashAmount = rawPaidAmount
                bankAmount = 0
                chequeAmount = 0
                balanceAmount = 0
            } else if (paymentMethod === 'BANK') {
                bankAmount = rawPaidAmount
                cashAmount = 0
                chequeAmount = 0
                balanceAmount = 0
            } else if (paymentMethod === 'CHEQUE') {
                chequeAmount = rawPaidAmount
                cashAmount = 0
                bankAmount = 0
                balanceAmount = 0
            } else if (paymentMethod === 'CUSTOMER_BALANCE') {
                const requestedBal = balanceAmount > 0 ? Math.round(balanceAmount) : rawPaidAmount
                balanceAmount = Math.min(total, Math.max(0, requestedBal))
                rawPaidAmount = balanceAmount
                cashAmount = 0
                bankAmount = 0
                chequeAmount = 0
            } else if (paymentMethod === 'CREDIT') {
                cashAmount = rawPaidAmount
                bankAmount = 0
                chequeAmount = 0
                balanceAmount = 0
            } else if (paymentMethod === 'MULTIPLE') {
                const sumSplit = cashAmount + bankAmount + chequeAmount + balanceAmount
                if (sumSplit === 0 && rawPaidAmount > 0) {
                    cashAmount = rawPaidAmount
                }
            }

            // Reconcile bankAmount against actual entered bankTransfers receipts so underpaid receipts NEVER mark an invoice as PAID!
            if (paymentMethod === 'BANK' || paymentMethod === 'MULTIPLE') {
                let parsedTransfers: any[] = []
                if (json.bankTransfers) {
                    try {
                        const rawParsed =
                            typeof json.bankTransfers === 'string'
                                ? JSON.parse(json.bankTransfers)
                                : json.bankTransfers
                        if (Array.isArray(rawParsed)) parsedTransfers = rawParsed
                    } catch {}
                }

                if (parsedTransfers.length > 0) {
                    const explicitAmountEntries = parsedTransfers.filter(
                        t => t && t.amount !== '' && t.amount !== undefined && t.amount !== null && !isNaN(Number(t.amount))
                    )
                    const sumExplicit = explicitAmountEntries.reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0)
                    // If receipts carry explicit amounts (either > 0 or multiple receipt rows), receipts total is authoritative
                    if (explicitAmountEntries.length > 0 && (sumExplicit > 0 || parsedTransfers.length > 1)) {
                        bankAmount = Math.round(sumExplicit)
                    }
                }
            }

            // Recompute rawPaidAmount authoritatively from the reconciled breakdown
            if (paymentMethod === 'BANK') {
                rawPaidAmount = Math.round(bankAmount)
            } else if (paymentMethod === 'CUSTOMER_BALANCE') {
                rawPaidAmount = Math.round(balanceAmount)
            } else if (paymentMethod === 'MULTIPLE') {
                rawPaidAmount = Math.round(cashAmount + bankAmount + chequeAmount + balanceAmount)

                // Auto-normalize MULTIPLE if only 1 (or 0) payment channel actually has a positive amount
                const activeChannels =
                    (cashAmount > 0 ? 1 : 0) +
                    (bankAmount > 0 ? 1 : 0) +
                    (chequeAmount > 0 ? 1 : 0) +
                    (balanceAmount > 0 ? 1 : 0)
                if (activeChannels === 1) {
                    paymentMethod =
                        balanceAmount > 0
                            ? 'CUSTOMER_BALANCE'
                            : bankAmount > 0
                            ? 'BANK'
                            : cashAmount > 0
                            ? 'CASH'
                            : 'CHEQUE'
                } else if (activeChannels === 0) {
                    paymentMethod = 'CREDIT'
                }
            }
        }

        const surplusAmount = status !== 'QUOTATION' && rawPaidAmount > total ? Math.round(rawPaidAmount - total) : 0
        const adjustedPaidAmount = status === 'QUOTATION' ? 0 : Math.round(Math.min(rawPaidAmount, total))
        const actualRemainingAmount = status === 'QUOTATION' ? 0 : Math.max(0, total - adjustedPaidAmount)
        const finalStatus =
            status === 'QUOTATION'
                ? 'QUOTATION'
                : actualRemainingAmount > 0
                ? 'CREDIT'
                : 'PAID'

        // 2b. Customer Credit Limit Enforcement (when selling on CREDIT to a registered customer with creditLimit > 0)
        const requestedCustomerId = json.customerId ? parseInt(String(json.customerId), 10) : null
        if (finalStatus === 'CREDIT' && requestedCustomerId && !isNaN(requestedCustomerId) && actualRemainingAmount > 0) {
            const custCheck = await prisma.customer.findUnique({
                where: { id: requestedCustomerId },
                include: {
                    sales: {
                        where: { status: 'CREDIT', remainingAmount: { gt: 0 } },
                        select: { remainingAmount: true }
                    }
                }
            })
            if (custCheck && (custCheck.creditLimit || 0) > 0) {
                const existingDebt = custCheck.sales.reduce((s, sl) => s + Number(sl.remainingAmount || 0), 0)
                const projectedDebt = Math.round(existingDebt + actualRemainingAmount)
                const isAdminOverride = auth?.role === 'ADMIN' && Boolean(json.overrideCreditLimit)
                if (projectedDebt > custCheck.creditLimit && !isAdminOverride) {
                    return NextResponse.json(
                        {
                            code: 'CREDIT_LIMIT_EXCEEDED',
                            error: `تجاوز السقف الائتماني للعميل (${custCheck.name})! السقف المعتمد: ${custCheck.creditLimit.toLocaleString()} ج.س — الدين الحالي: ${Math.round(existingDebt).toLocaleString()} ج.س — سيصل الإجمالي مع هذه الفاتورة إلى: ${projectedDebt.toLocaleString()} ج.س.`,
                            creditLimit: custCheck.creditLimit,
                            existingDebt: Math.round(existingDebt),
                            projectedDebt
                        },
                        { status: 400 }
                    )
                }
            }
        }

        // 3. Same-Day Last-5-Digits Duplicate Bank Receipt Detection
        let validatedTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []
        if (
            finalStatus !== 'QUOTATION' &&
            (paymentMethod === 'BANK' || (paymentMethod === 'MULTIPLE' && bankAmount > 0))
        ) {
            const extraction = extractAndValidateTransfers({
                bankTransfersJson: json.bankTransfers,
                fallbackBankName: json.bankName,
                fallbackBankRef: json.bankRef,
                fallbackAmount: bankAmount,
                fallbackSender: json.bankSender,
                fallbackRecipient: json.bankRecipient,
                defaultReceiptDate: saleReceiptDateStr
            })

            if (extraction.intraPayloadDuplicate) {
                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT_INTERNAL',
                        error: `رقم الإشعار البنكي (${extraction.intraPayloadDuplicate}) مكرر مرتين داخل نفس الفاتورة!`,
                        details: `تم إدخال نفس آخر 5 أرقام (${extraction.intraPayloadDuplicate}) أكثر من مرة في نفس الفاتورة.`
                    },
                    { status: 409 }
                )
            }

            validatedTransfers = extraction.transfers

            if (validatedTransfers.length > 0) {
                // Only block if SAME receiptDate + SAME normalizedRef (last 5 digits)
                const orConditions = validatedTransfers.map(t => ({
                    receiptDate: t.receiptDate,
                    normalizedRef: t.normalizedRef
                }))

                const existingMatches = await prisma.bankReceiptRegistry.findMany({
                    where: { OR: orConditions },
                    include: {
                        branch: { select: { name: true } },
                        createdBy: { select: { username: true, fullName: true } }
                    }
                })

                if (existingMatches.length > 0) {
                    const dup = existingMatches[0]
                    const attempted =
                        validatedTransfers.find(
                            t => t.normalizedRef === dup.normalizedRef && t.receiptDate === dup.receiptDate
                        ) || validatedTransfers[0]

                    await Promise.all([
                        prisma.duplicateReceiptAttempt.create({
                            data: {
                                receiptDate: attempted.receiptDate,
                                attemptedRef: attempted.rawRef,
                                normalizedRef: attempted.normalizedRef,
                                attemptedBank: attempted.bankName,
                                attemptedAmount: attempted.amount,
                                attemptedCustomer: json.customer || 'عميل نقدي',
                                originalReceiptId: dup.id,
                                originalInvoiceNo: dup.invoiceNumber,
                                originalBranchName: dup.branch?.name || 'الفرع',
                                originalCustomer: dup.customerName,
                                originalAmount: dup.amount,
                                originalDate: dup.createdAt,
                                sourceContext: 'SALE_SUBMIT_BLOCKED',
                                branchId,
                                userId: auth?.userId ?? null,
                                username: auth?.displayName ?? 'غير معروف'
                            }
                        }),
                        prisma.notification.create({
                            data: {
                                title: 'تنبيه أمني: محاولة استخدام إشعار بنكي مكرر بنفس اليوم',
                                message: `تم إيقاف استخدام رقم الإشعار (${attempted.rawRef} / آخر 5 أرقام: ${attempted.normalizedRef}) بتاريخ (${attempted.receiptDate}) لأنه مسجل مسبقاً اليوم في فاتورة #${dup.invoiceNumber || dup.saleId || '-'} بفرع (${dup.branch?.name || 'الشركة'}) بمبلغ ${dup.amount.toLocaleString()} ج.س.`,
                                type: 'WARNING',
                                branchId
                            }
                        }),
                        recordAuditLog({
                            action: 'DUPLICATE_RECEIPT_BLOCKED',
                            severity: 'CRITICAL',
                            entityType: 'BANK_RECEIPT',
                            entityId: `${attempted.receiptDate}:${attempted.normalizedRef}`,
                            summary: `حظر إشعار مكرر بنفس اليوم (${attempted.receiptDate}) — آخر 5 أرقام (${attempted.normalizedRef}) مسجلة في فاتورة #${dup.invoiceNumber || dup.saleId || '-'}`,
                            details: { attempted, original: dup },
                            auth,
                            branchId
                        })
                    ]).catch(console.error)

                    return NextResponse.json(
                        {
                            code: 'DUPLICATE_BANK_RECEIPT',
                            error: `إشعار دفع بنكي مكرر في نفس اليوم (${dup.receiptDate})!`,
                            details: `آخر 5 أرقام (${dup.normalizedRef}) مسجلة مسبقاً اليوم باسم (${dup.customerName || 'عميل نقدي'}) في فاتورة رقم #${dup.invoiceNumber || dup.saleId || '-'} بمبلغ ${dup.amount.toLocaleString()} ج.س (${dup.branch?.name || 'فرع الشركة'}).`,
                            duplicateDetails: {
                                rawRef: dup.rawRef,
                                normalizedRef: dup.normalizedRef,
                                receiptDate: dup.receiptDate,
                                bankName: dup.bankName,
                                amount: dup.amount,
                                invoiceNumber: dup.invoiceNumber,
                                saleId: dup.saleId,
                                customerName: dup.customerName,
                                branchName: dup.branch?.name || 'فرع الشركة',
                                cashierName: dup.createdBy?.fullName || dup.createdBy?.username || 'النظام',
                                createdAt: dup.createdAt
                            }
                        },
                        { status: 409 }
                    )
                }
            }
        }

        // Extract direct customer-to-supplier bank transfers (credited automatically to SupplierDeposit!)
        const rawSupplierDirectTransfers =
            finalStatus !== 'QUOTATION' && (paymentMethod === 'BANK' || (paymentMethod === 'MULTIPLE' && bankAmount > 0))
                ? extractSupplierDirectTransfers({
                      bankTransfersJson: json.bankTransfers,
                      fallbackAmount: bankAmount,
                      fallbackBankName: json.bankName,
                      fallbackBankRef: json.bankRef,
                      fallbackDestinationType: json.destinationType,
                      fallbackSupplierId: json.supplierId,
                      fallbackSupplierName: json.supplierName,
                      defaultReceiptDate: saleReceiptDateStr
                  })
                : []

        // Verify referenced suppliers exist & resolve authoritative names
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
        const supplierTransferAmount = Math.min(
            Math.round(bankAmount),
            supplierDirectTransfers.reduce((sum, t) => sum + t.amount, 0)
        )
        const primarySupplierTransfer = supplierDirectTransfers.length === 1 && supplierTransferAmount === Math.round(adjustedPaidAmount)
            ? supplierDirectTransfers[0]
            : null

        const defaultDispatchBranchId = json.dispatchBranchId ? parseInt(json.dispatchBranchId) : branchId
        const customerId = json.customerId ? parseInt(json.customerId) : null

        // Verify sufficient customer balance whenever deducting from customer's deposited account
        if (finalStatus !== 'QUOTATION' && (paymentMethod === 'CUSTOMER_BALANCE' || balanceAmount > 0)) {
            if (!customerId) {
                return NextResponse.json(
                    { error: 'يجب اختيار عميل مسجل لاستخدام خاصية الخصم من رصيد العميل' },
                    { status: 400 }
                )
            }
            const custRecord = await prisma.customer.findUnique({
                where: { id: customerId },
                include: {
                    deposits: { select: { amount: true, currency: true, currencyRate: true } },
                    sales: {
                        select: {
                            status: true,
                            paymentMethod: true,
                            total: true,
                            paidAmount: true,
                            remainingAmount: true,
                            balanceAmount: true
                        }
                    }
                }
            })
            if (!custRecord) {
                return NextResponse.json({ error: 'العميل المحدد غير موجود في النظام' }, { status: 404 })
            }
            const custSummary = computeCustomerAccountSummary({
                deposits: custRecord.deposits,
                sales: custRecord.sales
            })
            if (balanceAmount > Math.max(0, custSummary.remainingBalance) + 1) {
                return NextResponse.json(
                    {
                        error: `رصيد العميل المتاح (${Math.max(0, custSummary.remainingBalance).toLocaleString()} ج.س) غير كافٍ لخصم ${balanceAmount.toLocaleString()} ج.س`
                    },
                    { status: 400 }
                )
            }
        }

        const [setting, productRecords] = await Promise.all([
            prisma.setting.findFirst({
                where: { branchId },
                select: {
                    exchangeRate: true,
                    aedExchangeRate: true,
                    targetNetProfitMargin: true,
                    minProfitMargin: true
                }
            }),
            prisma.product.findMany({
                where: {
                    id: { in: (json.items || []).map((i: any) => parseInt(i.productId)) }
                }
            })
        ])
        const fallbackSetting =
            !setting?.exchangeRate || !setting?.aedExchangeRate
                ? await prisma.setting.findFirst({
                      where: { exchangeRate: { gt: 0 } },
                      select: {
                          exchangeRate: true,
                          aedExchangeRate: true,
                          targetNetProfitMargin: true,
                          minProfitMargin: true
                      }
                  })
                : null
        const activeRate =
            (parseFloat(json.saleExchangeRate) > 0 ? parseFloat(json.saleExchangeRate) : 0) ||
            setting?.exchangeRate ||
            fallbackSetting?.exchangeRate ||
            parseFloat(json.currencyRate) ||
            1
        const activeAedRate =
            (parseFloat(json.saleAedRate) > 0 ? parseFloat(json.saleAedRate) : 0) ||
            setting?.aedExchangeRate ||
            fallbackSetting?.aedExchangeRate ||
            0
        const targetProfitMargin =
            setting?.targetNetProfitMargin && setting.targetNetProfitMargin > 0
                ? setting.targetNetProfitMargin
                : fallbackSetting?.targetNetProfitMargin && fallbackSetting.targetNetProfitMargin > 0
                ? fallbackSetting.targetNetProfitMargin
                : 15
        const minProfitMargin =
            setting?.minProfitMargin !== undefined && setting?.minProfitMargin !== null
                ? setting.minProfitMargin
                : fallbackSetting?.minProfitMargin ?? 10
        const productMap = new Map(productRecords.map(p => [p.id, p]))

        // 3b. Hidden Profit-Floor / Below-Minimum-Price Guard (compares net unit price after discount vs landed cost + minProfitMargin%)
        const belowCostViolations: Array<{
            productId: number
            productName: string
            enteredPrice: number
            netUnitPrice: number
            landedUnitCostSDG: number
            minAllowedPriceSDG: number
            suggestedSellingPriceSDG: number
            lossPerUnitSDG: number
            totalLossSDG: number
        }> = []

        if (finalStatus !== 'QUOTATION' && activeRate > 0) {
            const discountRatio = subtotal > 0 && discount > 0 ? Math.min(1, discount / subtotal) : 0
            for (const rawItem of json.items || []) {
                const pId = parseInt(rawItem.productId)
                const prod = productMap.get(pId)
                if (!prod) continue
                const pricingInfo = computeDynamicPricing(prod, activeRate, targetProfitMargin, minProfitMargin)
                if (!pricingInfo.hasValidCost || pricingInfo.minAllowedPriceSDG <= 0) continue

                const enteredPrice = Math.round(parseFloat(rawItem.price) || 0)
                const netUnitPrice = Math.round(enteredPrice * (1 - discountRatio))
                const qty = Math.max(1, parseInt(rawItem.quantity) || 1)
                if (netUnitPrice < pricingInfo.minAllowedPriceSDG - 1) {
                    const diffPerUnit = pricingInfo.minAllowedPriceSDG - netUnitPrice
                    belowCostViolations.push({
                        productId: pId,
                        productName: prod.name,
                        enteredPrice,
                        netUnitPrice,
                        landedUnitCostSDG: pricingInfo.landedUnitCostSDG,
                        minAllowedPriceSDG: pricingInfo.minAllowedPriceSDG,
                        suggestedSellingPriceSDG: pricingInfo.suggestedSellingPriceSDG,
                        lossPerUnitSDG: diffPerUnit,
                        totalLossSDG: diffPerUnit * qty
                    })
                }
            }

            if (belowCostViolations.length > 0) {
                const canSellBelow = hasPermission(auth, 'canSellBelowCost')
                const canSeeCosts = hasPermission(auth, 'canViewCostsAndProfit')

                const summaryLines = belowCostViolations
                    .slice(0, 3)
                    .map(v =>
                        canSeeCosts
                            ? `• ${v.productName}: السعر الصافي (${v.netUnitPrice.toLocaleString()} ج.س) أقل من الحد الأدنى المسموح (${v.minAllowedPriceSDG.toLocaleString()} ج.س)`
                            : `• ${v.productName}: السعر المدخل أقل من الحد الأدنى المطلوب`
                    )
                    .join('\n')

                if (!canSellBelow) {
                    await recordAuditLog({
                        action: 'SALE_BELOW_MIN_MARGIN_BLOCKED',
                        severity: 'WARNING',
                        entityType: 'SALE',
                        summary: `منع بيع بسعر أقل من الحد المطلوب (${belowCostViolations.length} صنف) بواسطة ${auth?.displayName || 'مستخدم'}`,
                        details: { belowCostViolations, customer: json.customer, total },
                        auth,
                        branchId
                    })
                    return NextResponse.json(
                        {
                            code: 'BELOW_COST_FORBIDDEN',
                            error: 'تنبيه: السعر المدخل أقل من الحد المطلوب!',
                            details: `${summaryLines}\nيرجى تعديل السعر أو مراجعة المدير للاعتماد.`
                        },
                        { status: 403 }
                    )
                }

                if (!json.confirmBelowCost) {
                    return NextResponse.json(
                        {
                            code: 'BELOW_COST_CONFIRM_REQUIRED',
                            error: 'تنبيه: السعر المدخل أقل من الحد الأدنى المطلوب!',
                            details: `${summaryLines}\nيرجى تأكيد الموافقة كمدير للمتابعة.`,
                            violations: belowCostViolations
                        },
                        { status: 409 }
                    )
                }
            }
        }

        // Floating Credit Pricing Fields (FIXED | FLOATING_USD | FLOATING_AED | FLOATING_ITEM_PRICE)
        const creditPricingMode =
            finalStatus === 'CREDIT' ? normalizeCreditPricingMode(json.creditPricingMode) : 'FIXED'
        const saleExchangeRate = activeRate > 0 ? activeRate : 1
        const saleAedRate = activeAedRate > 0 ? activeAedRate : 0
        const totalUSD = saleExchangeRate > 0 ? Number((total / saleExchangeRate).toFixed(4)) : 0
        const paidUSD = saleExchangeRate > 0 ? Number((adjustedPaidAmount / saleExchangeRate).toFixed(4)) : 0
        const remainingUSD =
            finalStatus === 'CREDIT' && saleExchangeRate > 0
                ? Math.max(0, Number((totalUSD - paidUSD).toFixed(4)))
                : 0
        const totalAED = saleAedRate > 0 ? Number((total / saleAedRate).toFixed(4)) : 0
        const paidAED = saleAedRate > 0 ? Number((adjustedPaidAmount / saleAedRate).toFixed(4)) : 0
        const remainingAED =
            finalStatus === 'CREDIT' && saleAedRate > 0
                ? Math.max(0, Number((totalAED - paidAED).toFixed(4)))
                : 0
        const remainingRatio =
            finalStatus === 'CREDIT' && total > 0
                ? Math.max(0, Math.min(1, Number((actualRemainingAmount / total).toFixed(6))))
                : 0

        const initialDeliveryStatus = json.deliveryStatus || 'PENDING'

        // Resolve each item's exact dispatchBranchId (supporting mixed multi-branch items in one invoice!)
        const resolvedItemPlan = (json.items || []).map((item: any) => {
            const pId = parseInt(item.productId)
            const prod = productMap.get(pId)
            const itemDispatchBranchId = item.dispatchBranchId
                ? parseInt(item.dispatchBranchId)
                : defaultDispatchBranchId
            return {
                rawItem: item,
                originalProduct: prod,
                itemDispatchBranchId,
                quantity: parseInt(item.quantity),
                deliveredQuantity:
                    initialDeliveryStatus === 'DELIVERED'
                        ? parseInt(item.quantity)
                        : parseInt(item.deliveredQuantity) || 0,
                price: Math.round(parseFloat(item.price)),
                catalogPriceAtSale: prod?.price && prod.price > 0 ? Math.round(prod.price) : Math.round(parseFloat(item.price)),
                unitCostUSD: prod?.purchasePriceUSD || 0,
                transportCostUSD: prod?.transportCostUSD ?? 15,
                exchangeRateAtSale: activeRate
            }
        })

        // Determine header-level dispatchBranchId: if all items share one branch use that, otherwise first external branch or default
        const distinctDispatchBranches: number[] = Array.from(
            new Set<number>(resolvedItemPlan.map((x: any) => Number(x.itemDispatchBranchId)))
        )
        const headerDispatchBranchId: number =
            distinctDispatchBranches.length === 1
                ? distinctDispatchBranches[0]
                : distinctDispatchBranches.find(b => b !== branchId) || defaultDispatchBranchId

        const result = await prisma.$transaction(async tx => {
            let invoiceNumber: number | null = null
            if (finalStatus !== 'QUOTATION') {
                const maxInvoice = await tx.sale.aggregate({
                    where: { branchId },
                    _max: { invoiceNumber: true }
                })
                invoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
            }

            // Map each item to the actual Product row in its target dispatchBranchId so stock & pending reservations align 100%!
            const finalItemsCreate = []
            for (const plan of resolvedItemPlan) {
                let targetProductId = parseInt(plan.rawItem.productId)
                const origProd = plan.originalProduct

                if (origProd && origProd.branchId !== plan.itemDispatchBranchId) {
                    const targetBranchProd = await tx.product.findFirst({
                        where: origProd.sku
                            ? { branchId: plan.itemDispatchBranchId, sku: origProd.sku }
                            : { branchId: plan.itemDispatchBranchId, name: origProd.name }
                    })
                    if (targetBranchProd) {
                        targetProductId = targetBranchProd.id
                    }
                }

                finalItemsCreate.push({
                    productId: targetProductId,
                    quantity: plan.quantity,
                    unpaidQuantity:
                        finalStatus === 'CREDIT'
                            ? Number((plan.quantity * remainingRatio).toFixed(4))
                            : 0,
                    deliveredQuantity: plan.deliveredQuantity,
                    price: plan.price,
                    catalogPriceAtSale: plan.catalogPriceAtSale,
                    unitCostUSD: plan.unitCostUSD,
                    transportCostUSD: plan.transportCostUSD,
                    exchangeRateAtSale: plan.exchangeRateAtSale,
                    dispatchBranchId: plan.itemDispatchBranchId
                })

                if (finalStatus !== 'QUOTATION') {
                    const updatedProduct = await tx.product.update({
                        where: { id: targetProductId },
                        data: {
                            quantity: { decrement: plan.quantity }
                        }
                    })

                    if (updatedProduct.quantity <= 5) {
                        await tx.notification.create({
                            data: {
                                title: 'تنبيه مخزون منخفض',
                                message: `انخفض مخزون ${updatedProduct.name} إلى ${updatedProduct.quantity} قطعة. يرجى المراجعة.`,
                                type: 'WARNING',
                                branchId: plan.itemDispatchBranchId
                            }
                        })
                    }
                }
            }

            const deliveryCode = generateDeliveryCode(branchId, invoiceNumber || Math.floor(Date.now() % 100000))

            const sale = await tx.sale.create({
                data: {
                    clientLocalId,
                    deliveryCode,
                    invoiceNumber,
                    customer: json.customer || 'عميل نقدي',
                    customerId,
                    total,
                    originalTotal: total,
                    discount,
                    paidAmount: adjustedPaidAmount,
                    remainingAmount: actualRemainingAmount,
                    surplusAmount,
                    creditPricingMode,
                    saleExchangeRate,
                    totalUSD,
                    paidUSD,
                    remainingUSD,
                    saleAedRate,
                    totalAED,
                    paidAED,
                    remainingAED,
                    remainingRatio,
                    status: finalStatus,
                    paymentMethod,
                    currency: json.currency || 'SDG',
                    currencyRate: parseFloat(json.currencyRate) || activeRate || 1,
                    cashAmount,
                    bankAmount,
                    supplierTransferAmount,
                    chequeAmount,
                    balanceAmount,
                    bankName: json.bankName?.trim() || null,
                    bankRef: json.bankRef?.trim() || null,
                    bankTransfers: json.bankTransfers
                        ? typeof json.bankTransfers === 'string'
                            ? json.bankTransfers
                            : JSON.stringify(json.bankTransfers)
                        : null,
                    bankSender: json.bankSender?.trim() || null,
                    bankRecipient: json.bankRecipient?.trim() || null,
                    chequeNumber: json.chequeNumber?.trim() || null,
                    chequeBank: json.chequeBank?.trim() || null,
                    chequeSender: json.chequeSender?.trim() || null,
                    chequeRecipient: json.chequeRecipient?.trim() || null,
                    deliveryStatus: initialDeliveryStatus,
                    deliveredAt:
                        initialDeliveryStatus === 'DELIVERED'
                            ? json.deliveredAt
                                ? new Date(json.deliveredAt)
                                : new Date()
                            : null,
                    deliveredBy: json.deliveredBy?.trim() || null,
                    deliveryNotes: json.deliveryNotes?.trim() || null,
                    vehicleNumber: json.vehicleNumber?.trim() || null,
                    driverName: json.driverName?.trim() || null,
                    createdById: auth?.userId ?? null,
                    createdAt: finalCreatedAt,
                    branchId,
                    dispatchBranchId: headerDispatchBranchId || branchId,
                    items: {
                        create: finalItemsCreate
                    },
                    payments:
                        adjustedPaidAmount > 0
                            ? {
                                  create: {
                                      amount: adjustedPaidAmount,
                                      amountUSD: paidUSD,
                                      amountAED: saleAedRate > 0 ? paidAED : null,
                                      exchangeRateUsed:
                                          creditPricingMode === 'FLOATING_AED' && saleAedRate > 0
                                              ? saleAedRate
                                              : saleExchangeRate,
                                      paymentMethod,
                                      destinationType: primarySupplierTransfer ? 'SUPPLIER' : 'COMPANY',
                                      supplierId: primarySupplierTransfer?.supplierId ?? null,
                                      supplierName: primarySupplierTransfer?.supplierName ?? null,
                                      bankName: json.bankName?.trim() || null,
                                      bankRef: json.bankRef?.trim() || null,
                                      notes:
                                          [
                                              paymentMethod === 'CUSTOMER_BALANCE'
                                                  ? `خصم من رصيد العميل المودع (${balanceAmount.toLocaleString()} ج.س)`
                                                  : paymentMethod === 'MULTIPLE' && balanceAmount > 0
                                                  ? `يشمل خصم من رصيد العميل: ${balanceAmount.toLocaleString()} ج.س`
                                                  : '',
                                              finalStatus === 'CREDIT' && creditPricingMode !== 'FIXED'
                                                  ? `دفعة مقدمة عند البيع (${creditPricingMode === 'FLOATING_USD' ? 'آجل متحرك بالدولار' : creditPricingMode === 'FLOATING_AED' ? 'آجل متحرك بالدرهم الإماراتي' : 'آجل متحرك بسعر الصنف'})`
                                                  : '',
                                              supplierDirectTransfers.length > 0
                                                  ? `تحويل مباشر لحساب المورد: ${Array.from(new Set(supplierDirectTransfers.map(s => s.supplierName))).join('، ')}`
                                                  : ''
                                          ]
                                              .filter(Boolean)
                                              .join(' — ') || null,
                                      createdById: auth?.userId ?? null
                                  }
                              }
                            : undefined
                },
                include: {
                    items: { include: { product: true, dispatchBranch: true } },
                    payments: true,
                    branch: true,
                    dispatchBranch: true
                }
            })

            if (validatedTransfers.length > 0 && finalStatus !== 'QUOTATION') {
                for (const tr of validatedTransfers) {
                    const resolvedSupplierName = tr.supplierId
                        ? supplierLookupMap.get(tr.supplierId) || tr.supplierName || null
                        : null
                    await tx.bankReceiptRegistry.create({
                        data: {
                            receiptDate: tr.receiptDate,
                            normalizedRef: tr.normalizedRef,
                            rawRef: tr.rawRef,
                            bankName: tr.bankName,
                            bankKey: tr.bankKey,
                            amount: tr.amount,
                            currency: json.currency || 'SDG',
                            exchangeRate: parseFloat(json.currencyRate) || activeRate || 1,
                            senderName: tr.senderName,
                            recipientName: resolvedSupplierName || tr.recipientName,
                            sourceType: 'SALE',
                            destinationType: tr.destinationType,
                            supplierId: tr.supplierId ?? null,
                            supplierName: resolvedSupplierName,
                            saleId: sale.id,
                            invoiceNumber: sale.invoiceNumber,
                            customerName: sale.customer,
                            branchId,
                            createdById: auth?.userId ?? null
                        }
                    })
                }
            }

            // Auto-register incoming Cheque in Cheque tracker when sale is paid via CHEQUE
            const effectiveChequeAmt =
                paymentMethod === 'CHEQUE'
                    ? adjustedPaidAmount
                    : paymentMethod === 'MULTIPLE'
                    ? chequeAmount
                    : 0
            if (finalStatus !== 'QUOTATION' && effectiveChequeAmt > 0 && json.chequeNumber?.trim()) {
                const defaultDue = new Date()
                defaultDue.setDate(defaultDue.getDate() + 7)
                const parsedDue = json.chequeDueDate ? new Date(`${json.chequeDueDate}T12:00:00.000+02:00`) : defaultDue
                await tx.cheque.create({
                    data: {
                        chequeNumber: json.chequeNumber.trim(),
                        bankName: json.chequeBank?.trim() || 'بنك الشيك',
                        direction: 'INCOMING',
                        partyName: sale.customer || 'عميل',
                        amount: effectiveChequeAmt,
                        currency: 'SDG',
                        currencyRate: 1,
                        issueDate: finalCreatedAt,
                        dueDate: isNaN(parsedDue.getTime()) ? defaultDue : parsedDue,
                        status: 'PENDING',
                        notes: `شيك وارد مرتبط بفاتورة مبيعات #${sale.invoiceNumber || sale.id}`,
                        saleId: sale.id,
                        customerId,
                        branchId,
                        createdById: auth?.userId ?? null,
                        createdByName: auth?.displayName ?? null
                    }
                })
            }

            // Auto-credit Supplier account(s) for direct customer-to-supplier bank transfers!
            if (supplierDirectTransfers.length > 0 && finalStatus !== 'QUOTATION') {
                for (const st of supplierDirectTransfers) {
                    await tx.supplierDeposit.create({
                        data: {
                            supplierId: st.supplierId,
                            amount: st.amount,
                            currency: 'SDG',
                            currencyRate: saleExchangeRate || 1,
                            paymentMethod: 'BANK',
                            sourceType: 'CUSTOMER_DIRECT_TRANSFER',
                            saleId: sale.id,
                            paymentId: null,
                            customerName: sale.customer,
                            bankName: st.bankName,
                            bankRef: st.bankRef,
                            description: `تحويل مباشر من العميل (${sale.customer}) — فاتورة #${sale.invoiceNumber || sale.id}${st.bankRef ? ` — إشعار #${st.bankRef}` : ''}`,
                            date: sale.createdAt,
                            branchId
                        }
                    })
                }
            }

            // Notify external warehouse branches immediately when an item is sold for pickup there!
            const externalBranches = distinctDispatchBranches.filter(bId => bId && bId !== branchId)
            if (externalBranches.length > 0 && finalStatus !== 'QUOTATION') {
                for (const extBranchId of externalBranches) {
                    await tx.notification.create({
                        data: {
                            title: `أمر تسليم وارد من (${sale.branch?.name || 'فرع آخر'})`,
                            message: `فاتورة رقم #${sale.invoiceNumber || sale.id} للعميل (${sale.customer}) تم سدادها في (${sale.branch?.name}) وبانتظار استلام الأصناف المخصصة من مخزنكم.`,
                            type: 'INFO',
                            branchId: extBranchId
                        }
                    })
                }
            }

            if (surplusAmount > 0 && customerId && finalStatus !== 'QUOTATION') {
                const invoiceCurr = String(json.currency || 'SDG').trim().toUpperCase()
                const explicitCurrRate = parseFloat(json.currencyRate) || 0
                const surplusDepositCurrency = invoiceCurr === 'USD' || invoiceCurr === 'AED' ? invoiceCurr : 'SDG'
                const surplusDepositRate =
                    surplusDepositCurrency === 'USD'
                        ? explicitCurrRate > 0
                            ? explicitCurrRate
                            : activeRate > 0
                            ? activeRate
                            : 1
                        : surplusDepositCurrency === 'AED'
                        ? explicitCurrRate > 0
                            ? explicitCurrRate
                            : activeAedRate > 0
                            ? activeAedRate
                            : 1
                        : 1
                const surplusDepositAmount =
                    surplusDepositCurrency === 'SDG'
                        ? Math.round(surplusAmount)
                        : Number((surplusAmount / surplusDepositRate).toFixed(4))
                const fxNote =
                    surplusDepositCurrency !== 'SDG'
                        ? ` (${surplusDepositAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${surplusDepositCurrency} بسعر صرف ${surplusDepositRate.toLocaleString('en-US')} = ${Math.round(surplusAmount).toLocaleString()} ج.س)`
                        : ''

                await tx.customerDeposit.create({
                    data: {
                        customerId,
                        amount: surplusDepositAmount,
                        currency: surplusDepositCurrency,
                        currencyRate: surplusDepositRate,
                        // Use SALE_SURPLUS so physical Cash Drawer does NOT double-count cash already recorded in sale.cashAmount!
                        paymentMethod: 'SALE_SURPLUS',
                        description: `فائض سداد دائن تلقائي من فاتورة رقم #${sale.invoiceNumber || sale.id}${fxNote} [SALE_ID:${sale.id}]`,
                        date: sale.createdAt,
                        branchId
                    }
                })
            }

            return sale
        })

        await recordAuditLog({
            action: finalStatus === 'QUOTATION' ? 'CREATE_QUOTATION' : 'CREATE_SALE',
            severity: belowCostViolations.length > 0 ? 'WARNING' : 'INFO',
            entityType: 'SALE',
            entityId: result.id,
            summary:
                belowCostViolations.length > 0
                    ? `إصدار فاتورة #${result.invoiceNumber} بموافقة بيع بأقل من التكلفة (${belowCostViolations.length} صنف — خسارة متوقعة ${belowCostViolations.reduce((s, v) => s + v.totalLossSDG, 0).toLocaleString()} ج.س) للعميل (${result.customer})`
                    : `إصدار ${finalStatus === 'QUOTATION' ? 'عرض سعر' : `فاتورة #${result.invoiceNumber}`} للعميل (${result.customer}) بمبلغ ${result.total.toLocaleString()} ج.س`,
            details: {
                invoiceNumber: result.invoiceNumber,
                total: result.total,
                paymentMethod: result.paymentMethod,
                dispatchBranches: distinctDispatchBranches,
                belowCostViolations: belowCostViolations.length > 0 ? belowCostViolations : undefined
            },
            auth,
            branchId
        })

        if (finalStatus !== 'QUOTATION') {
            await postSaleJournal(result.id)
        }

        return NextResponse.json(result)
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json(
                {
                    code: 'DUPLICATE_BANK_RECEIPT',
                    error: 'إشعار دفع بنكي مكرر في نفس اليوم!',
                    details: 'تم رفض الحفظ لأن آخر 5 أرقام من الإشعار مسجلة مسبقاً في تاريخ اليوم.'
                },
                { status: 409 }
            )
        }
        console.error('Error creating sale:', error)
        return NextResponse.json(
            {
                error: 'حدث خطأ أثناء إنشاء الفاتورة',
                details: error instanceof Error ? error.message : String(error)
            },
            { status: 500 }
        )
    }
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const deliveryStatus = searchParams.get('deliveryStatus')
    const dateParam = searchParams.get('date')
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const limitParam = searchParams.get('limit')
    const forWarehouse = searchParams.get('forWarehouse') === 'true'

    try {
        const auth = await getAuthContext()
        const branchParam = searchParams.get('branchId')
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const whereClause: any = {}

        if (forWarehouse || auth?.role === 'WAREHOUSE') {
            // Warehouse sees all invoices dispatched from its branch (even when paid at another branch!)
            whereClause.OR = [
                { dispatchBranchId: activeBranchId },
                { items: { some: { dispatchBranchId: activeBranchId } } },
                { branchId: activeBranchId, dispatchBranchId: null }
            ]
        } else if (auth && auth.role !== 'ADMIN') {
            whereClause.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            whereClause.branchId = parseInt(branchParam)
        } else if (!branchParam) {
            whereClause.branchId = activeBranchId
        }

        const customer = searchParams.get('customer')
        if (customer) {
            whereClause.customer = { contains: customer, mode: 'insensitive' }
        }

        if (status && status !== 'ALL') {
            whereClause.status = status
        }

        if (deliveryStatus && deliveryStatus !== 'ALL') {
            whereClause.deliveryStatus = deliveryStatus
        }

        if (startDateParam && endDateParam) {
            whereClause.createdAt = {
                gte: new Date(`${startDateParam}T00:00:00.000+02:00`),
                lte: new Date(`${endDateParam}T23:59:59.999+02:00`)
            }
        } else if (startDateParam) {
            whereClause.createdAt = {
                gte: new Date(`${startDateParam}T00:00:00.000+02:00`)
            }
        } else if (endDateParam) {
            whereClause.createdAt = {
                lte: new Date(`${endDateParam}T23:59:59.999+02:00`)
            }
        } else if (dateParam) {
            whereClause.createdAt = {
                gte: new Date(`${dateParam}T00:00:00.000+02:00`),
                lte: new Date(`${dateParam}T23:59:59.999+02:00`)
            }
        }

        const take = limitParam ? Math.min(1000, Math.max(1, parseInt(limitParam))) : 500

        const [sales, settingRate] = await Promise.all([
            prisma.sale.findMany({
                where: whereClause,
                include: {
                    items: {
                        include: {
                            product: true,
                            dispatchBranch: { select: { id: true, name: true, code: true } }
                        }
                    },
                    branch: true,
                    dispatchBranch: true,
                    createdBy: { select: { id: true, username: true, fullName: true, role: true } }
                },
                orderBy: { createdAt: 'desc' },
                take
            }),
            prisma.setting.findFirst({
                where: { exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
        ])

        const liveExchangeRate = settingRate?.exchangeRate || 0
        const liveAedRate = settingRate?.aedExchangeRate || 0
        const enrichedSales = sales.map(s => ({
            ...s,
            liveValuation: computeLiveCreditValuation(s, { usdRate: liveExchangeRate, aedRate: liveAedRate })
        }))

        return NextResponse.json(enrichedSales)
    } catch (error) {
        return NextResponse.json({ error: 'Error fetching sales' }, { status: 500 })
    }
}
