export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'
import { computeLiveCreditValuation, normalizeCreditPricingMode } from '@/lib/creditPricing'
import { checkFiscalPeriodLocked, postSalePaymentJournal } from '@/lib/accounting'

async function getCurrentRates(branchId: number, tenantBranchIds: number[]): Promise<{ usdRate: number; aedRate: number }> {
    const branchSetting = await prisma.setting.findFirst({
        where: { branchId },
        select: { exchangeRate: true, aedExchangeRate: true }
    })
    let usdRate = branchSetting?.exchangeRate || 0
    let aedRate = branchSetting?.aedExchangeRate || 0

    if (!usdRate || !aedRate) {
        const anySetting = await prisma.setting.findFirst({
            where: { branchId: { in: tenantBranchIds }, exchangeRate: { gt: 0 } },
            select: { exchangeRate: true, aedExchangeRate: true }
        })
        if (!usdRate) usdRate = anySetting?.exchangeRate || 0
        if (!aedRate) aedRate = anySetting?.aedExchangeRate || 0
    }
    return { usdRate, aedRate }
}

/**
 * GET /api/sales/[id]/pay
 * Returns fresh payment-day valuation (live USD rate, live AED rate & live catalog item prices)
 * so the cashier sees exact due amount today before settling full or partial credit.
 */
export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const sale = await prisma.sale.findUnique({
            where: { id },
            include: {
                branch: { select: { id: true, name: true } },
                items: { include: { product: { select: { id: true, name: true, price: true, thickness: true } } } },
                payments: { orderBy: { createdAt: 'asc' } }
            }
        })

        if (!sale || !auth.tenantBranchIds.includes(sale.branchId)) {
            return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 })
        }

        const rates = await getCurrentRates(sale.branchId, auth.tenantBranchIds)
        const valuation = computeLiveCreditValuation(sale, rates)

        return NextResponse.json({
            sale,
            currentExchangeRate: rates.usdRate,
            currentAedRate: rates.aedRate,
            valuation
        })
    } catch (error) {
        console.error('Error loading payment-day valuation:', error)
        return NextResponse.json({ error: 'تعذر تحميل تقييم السداد بسعر اليوم' }, { status: 500 })
    }
}

/**
 * POST /api/sales/[id]/pay
 * Records a full or partial credit installment across all 4 pricing modes:
 *  - FIXED: fixed SDG remaining balance
 *  - FLOATING_USD: revalued at payment-day USD exchange rate (deducts settled USD)
 *  - FLOATING_AED: revalued at payment-day UAE Dirham exchange rate (deducts settled AED)
 *  - FLOATING_ITEM_PRICE: revalued at payment-day catalog/confirmed unit prices (deducts proportional unpaid quantities)
 */
export async function POST(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const json = await request.json()
        const rawInputAmount = parseFloat(json.amount)
        const inputCurrency: 'USD' | 'AED' | 'SDG' =
            json.inputCurrency === 'USD' ? 'USD' : json.inputCurrency === 'AED' ? 'AED' : 'SDG'
        const paymentMethod = json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const destinationType: 'COMPANY' | 'SUPPLIER' =
            paymentMethod === 'BANK' && json.destinationType === 'SUPPLIER' && json.supplierId
                ? 'SUPPLIER'
                : 'COMPANY'
        const targetSupplierId =
            destinationType === 'SUPPLIER' ? parseInt(String(json.supplierId), 10) || null : null
        let targetSupplierName: string | null = null
        if (destinationType === 'SUPPLIER' && targetSupplierId) {
            const sup = await prisma.supplier.findUnique({
                where: { id: targetSupplierId },
                select: { id: true, name: true, branchId: true }
            })
            if (!sup || !auth!.tenantBranchIds.includes(sup.branchId)) {
                return NextResponse.json({ error: 'المورد المحدد غير موجود في النظام' }, { status: 400 })
            }
            targetSupplierName = sup.name
        }
        const bankName = json.bankName?.trim() || null
        const rawRef = json.bankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr(json.date)
        const userNotes = json.notes ? String(json.notes).trim() : ''

        if (isNaN(rawInputAmount) || rawInputAmount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ سداد صحيح أكبر من صفر' }, { status: 400 })
        }

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, json.date || new Date())
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const sale = await prisma.sale.findUnique({
            where: { id },
            include: {
                items: { include: { product: { select: { id: true, name: true, price: true } } } }
            }
        })
        if (!sale || !auth || !auth.tenantBranchIds.includes(sale.branchId)) {
            return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 })
        }

        if (sale.status !== 'CREDIT') {
            return NextResponse.json({ error: 'هذه الفاتورة مسددة بالكامل مسبقاً أو عرض سعر' }, { status: 400 })
        }

        // Same-day last-5-digits bank receipt duplicate check strictly within this Tenant
        if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
            const existing = await prisma.bankReceiptRegistry.findFirst({
                where: { tenantId: auth.tenantId, receiptDate, normalizedRef },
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

        const mode = normalizeCreditPricingMode(sale.creditPricingMode)
        const currentRates = await getCurrentRates(sale.branchId, auth.tenantBranchIds)
        const overrideRate =
            json.paymentExchangeRate && parseFloat(json.paymentExchangeRate) > 0
                ? parseFloat(json.paymentExchangeRate)
                : undefined
        const overrideAedRate =
            json.paymentAedRate && parseFloat(json.paymentAedRate) > 0
                ? parseFloat(json.paymentAedRate)
                : mode === 'FLOATING_AED'
                ? overrideRate
                : undefined

        // Parse optional per-item price overrides for FLOATING_ITEM_PRICE
        const overrideItemPrices: Record<number, number> = {}
        if (json.itemPrices && typeof json.itemPrices === 'object') {
            for (const [k, v] of Object.entries(json.itemPrices)) {
                const itemId = parseInt(k, 10)
                const priceNum = Number(v)
                if (!isNaN(itemId) && !isNaN(priceNum) && priceNum >= 0) {
                    overrideItemPrices[itemId] = priceNum
                }
            }
        }

        const valuation = computeLiveCreditValuation(sale, currentRates, {
            overrideExchangeRate: mode === 'FLOATING_USD' ? overrideRate : undefined,
            overrideAedRate,
            overrideItemPrices
        })

        const liveDueTodaySDG = valuation.liveRemainingSDG
        if (liveDueTodaySDG <= 0) {
            return NextResponse.json({ error: 'هذه الفاتورة مسددة بالكامل مسبقاً' }, { status: 400 })
        }

        const appliedUsdRate = valuation.currentExchangeRate > 0 ? valuation.currentExchangeRate : 1
        const appliedAedRate = valuation.currentAedRate > 0 ? valuation.currentAedRate : 1
        const appliedRate = mode === 'FLOATING_AED' ? appliedAedRate : appliedUsdRate

        const amountSDG =
            inputCurrency === 'USD'
                ? Math.round(rawInputAmount * appliedUsdRate)
                : inputCurrency === 'AED'
                ? Math.round(rawInputAmount * appliedAedRate)
                : Math.round(rawInputAmount)

        const isFullSettlement = amountSDG >= liveDueTodaySDG - 1
        const surplusAdded = isFullSettlement ? Math.max(0, Math.round(amountSDG - liveDueTodaySDG)) : 0
        const effectiveAppliedSDG = isFullSettlement ? liveDueTodaySDG : amountSDG

        let nextPaidAmount = Math.round((sale.paidAmount || 0) + effectiveAppliedSDG)
        let nextRemainingSDG = 0
        let nextTotalSDG = Math.round(sale.total)
        let nextStatus = sale.status
        let nextPaidUSD = Number(sale.paidUSD || 0)
        let nextRemainingUSD = Number(sale.remainingUSD || 0)
        let nextPaidAED = Number(sale.paidAED || 0)
        let nextRemainingAED = Number(sale.remainingAED || 0)
        let nextRemainingRatio = Number(sale.remainingRatio ?? 1)
        let paymentAmountUSD: number | null =
            appliedUsdRate > 0 ? Number((effectiveAppliedSDG / appliedUsdRate).toFixed(4)) : null
        let paymentAmountAED: number | null =
            appliedAedRate > 0 ? Number((effectiveAppliedSDG / appliedAedRate).toFixed(4)) : null
        let settledFraction: number | null = null
        let pricingSnapshotObj: any = null
        const itemUnpaidUpdates: Array<{ id: number; unpaidQuantity: number }> = []

        if (mode === 'FIXED') {
            nextRemainingSDG = isFullSettlement ? 0 : Math.max(0, liveDueTodaySDG - effectiveAppliedSDG)
            nextStatus = nextRemainingSDG <= 0 ? 'PAID' : 'CREDIT'
            nextTotalSDG = Math.round(sale.total)
            nextRemainingRatio = nextTotalSDG > 0 ? Number((nextRemainingSDG / nextTotalSDG).toFixed(6)) : 0
        } else if (mode === 'FLOATING_USD') {
            const settledUSD =
                inputCurrency === 'USD'
                    ? Number(rawInputAmount.toFixed(4))
                    : Number((effectiveAppliedSDG / appliedUsdRate).toFixed(4))

            if (isFullSettlement) {
                paymentAmountUSD = Number(valuation.remainingUSD.toFixed(4))
                nextRemainingUSD = 0
                nextRemainingSDG = 0
                nextPaidUSD = Number((sale.totalUSD || nextPaidUSD + valuation.remainingUSD).toFixed(4))
                nextRemainingRatio = 0
                nextStatus = 'PAID'
            } else {
                paymentAmountUSD = settledUSD
                nextRemainingUSD = Math.max(0, Number((valuation.remainingUSD - settledUSD).toFixed(4)))
                nextRemainingSDG = Math.round(nextRemainingUSD * appliedUsdRate)
                nextPaidUSD = Number((nextPaidUSD + settledUSD).toFixed(4))
                nextRemainingRatio =
                    Number(sale.totalUSD || 0) > 0
                        ? Math.max(0, Math.min(1, Number((nextRemainingUSD / Number(sale.totalUSD)).toFixed(6))))
                        : 0
                nextStatus = nextRemainingUSD <= 0.01 ? 'PAID' : 'CREDIT'
                if (nextStatus === 'PAID') {
                    nextRemainingUSD = 0
                    nextRemainingSDG = 0
                    nextRemainingRatio = 0
                }
            }
            nextTotalSDG = Math.round(nextPaidAmount + nextRemainingSDG)
            pricingSnapshotObj = {
                mode: 'FLOATING_USD',
                paymentDate: receiptDate,
                saleExchangeRate: valuation.saleExchangeRate,
                paymentExchangeRate: appliedUsdRate,
                dueTodayBeforeSDG: liveDueTodaySDG,
                remainingUSDBefore: valuation.remainingUSD,
                settledUSD: paymentAmountUSD,
                remainingUSDAfter: nextRemainingUSD
            }
        } else if (mode === 'FLOATING_AED') {
            const settledAED =
                inputCurrency === 'AED'
                    ? Number(rawInputAmount.toFixed(4))
                    : Number((effectiveAppliedSDG / appliedAedRate).toFixed(4))

            if (isFullSettlement) {
                paymentAmountAED = Number(valuation.remainingAED.toFixed(4))
                nextRemainingAED = 0
                nextRemainingSDG = 0
                nextPaidAED = Number((sale.totalAED || nextPaidAED + valuation.remainingAED).toFixed(4))
                nextRemainingUSD = 0
                nextPaidUSD = Number((nextPaidUSD + (paymentAmountUSD || 0)).toFixed(4))
                nextRemainingRatio = 0
                nextStatus = 'PAID'
            } else {
                paymentAmountAED = settledAED
                nextRemainingAED = Math.max(0, Number((valuation.remainingAED - settledAED).toFixed(4)))
                nextRemainingSDG = Math.round(nextRemainingAED * appliedAedRate)
                nextPaidAED = Number((nextPaidAED + settledAED).toFixed(4))
                nextPaidUSD = Number((nextPaidUSD + (paymentAmountUSD || 0)).toFixed(4))
                nextRemainingUSD = appliedUsdRate > 0 ? Number((nextRemainingSDG / appliedUsdRate).toFixed(4)) : 0
                nextRemainingRatio =
                    Number(sale.totalAED || 0) > 0
                        ? Math.max(0, Math.min(1, Number((nextRemainingAED / Number(sale.totalAED)).toFixed(6))))
                        : 0
                nextStatus = nextRemainingAED <= 0.01 ? 'PAID' : 'CREDIT'
                if (nextStatus === 'PAID') {
                    nextRemainingAED = 0
                    nextRemainingUSD = 0
                    nextRemainingSDG = 0
                    nextRemainingRatio = 0
                }
            }
            nextTotalSDG = Math.round(nextPaidAmount + nextRemainingSDG)
            pricingSnapshotObj = {
                mode: 'FLOATING_AED',
                paymentDate: receiptDate,
                saleAedRate: valuation.saleAedRate,
                paymentAedRate: appliedAedRate,
                dueTodayBeforeSDG: liveDueTodaySDG,
                remainingAEDBefore: valuation.remainingAED,
                settledAED: paymentAmountAED,
                remainingAEDAfter: nextRemainingAED
            }
        } else if (mode === 'FLOATING_ITEM_PRICE') {
            if (isFullSettlement) {
                settledFraction = 1
                nextRemainingSDG = 0
                nextRemainingRatio = 0
                nextStatus = 'PAID'
                for (const iv of valuation.itemsValuation) {
                    itemUnpaidUpdates.push({ id: iv.saleItemId, unpaidQuantity: 0 })
                }
            } else {
                settledFraction = Math.min(1, Number((effectiveAppliedSDG / liveDueTodaySDG).toFixed(6)))
                const keepFactor = Math.max(0, 1 - settledFraction)
                nextRemainingSDG = Math.max(0, Math.round(liveDueTodaySDG - effectiveAppliedSDG))
                nextRemainingRatio = Number((valuation.remainingRatio * keepFactor).toFixed(6))
                nextStatus = nextRemainingSDG <= 0 ? 'PAID' : 'CREDIT'
                for (const iv of valuation.itemsValuation) {
                    const nextQty = Number((iv.unpaidQuantity * keepFactor).toFixed(4))
                    itemUnpaidUpdates.push({ id: iv.saleItemId, unpaidQuantity: nextStatus === 'PAID' ? 0 : nextQty })
                }
            }
            nextTotalSDG = Math.round(nextPaidAmount + nextRemainingSDG)
            pricingSnapshotObj = {
                mode: 'FLOATING_ITEM_PRICE',
                paymentDate: receiptDate,
                dueTodayBeforeSDG: liveDueTodaySDG,
                settledFractionOfRemaining: settledFraction,
                remainingRatioAfter: nextRemainingRatio,
                items: valuation.itemsValuation.map(iv => ({
                    saleItemId: iv.saleItemId,
                    name: iv.productName,
                    unpaidBefore: iv.unpaidQuantity,
                    saleDayPrice: iv.saleDayPrice,
                    todayPrice: iv.effectiveTodayPrice
                }))
            }
        }

        const autoNote =
            mode === 'FLOATING_USD'
                ? `سداد بسعر صرف الدولار اليوم (${appliedUsdRate.toLocaleString()} ج.س/دولار — يعادل $${paymentAmountUSD?.toLocaleString(undefined, { maximumFractionDigits: 2 })})`
                : mode === 'FLOATING_AED'
                ? `سداد بسعر صرف الدرهم اليوم (${appliedAedRate.toLocaleString()} ج.س/درهم — يعادل ${paymentAmountAED?.toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ)`
                : mode === 'FLOATING_ITEM_PRICE'
                ? `سداد بسعر الصنف يوم السداد (تغطية ${Math.round((settledFraction || 0) * 100)}% من المتبقي)`
                : ''
        const supplierDirectNote =
            destinationType === 'SUPPLIER' && targetSupplierName
                ? `تحويل مباشر لحساب المورد: ${targetSupplierName}`
                : ''
        const finalNote = [userNotes, supplierDirectNote, autoNote].filter(Boolean).join(' — ') || null

        let createdPaymentId: number | null = null
        const updatedSale = await prisma.$transaction(async tx => {
            const payment = await tx.payment.create({
                data: {
                    saleId: id,
                    amount: amountSDG,
                    amountUSD: paymentAmountUSD,
                    amountAED: paymentAmountAED,
                    exchangeRateUsed: appliedRate,
                    settledFraction,
                    pricingSnapshot: pricingSnapshotObj ? JSON.stringify(pricingSnapshotObj) : null,
                    paymentMethod,
                    destinationType,
                    supplierId: targetSupplierId,
                    supplierName: targetSupplierName,
                    bankName,
                    bankRef: rawRef || null,
                    notes: finalNote,
                    createdById: auth?.userId ?? null
                }
            })
            createdPaymentId = payment.id

            // Update unpaidQuantity per item for FLOATING_ITEM_PRICE
            for (const u of itemUnpaidUpdates) {
                await tx.saleItem.update({
                    where: { id: u.id },
                    data: { unpaidQuantity: u.unpaidQuantity }
                })
            }

            if (paymentMethod === 'BANK' && normalizedRef.length >= 3) {
                const bName = bankName || 'تحويل بنكي'
                await tx.bankReceiptRegistry.create({
                    data: {
                        tenantId: auth.tenantId,
                        receiptDate,
                        normalizedRef,
                        rawRef,
                        bankName: bName,
                        bankKey: normalizeBankKey(bName),
                        amount: amountSDG,
                        recipientName: targetSupplierName || null,
                        sourceType: 'INSTALLMENT',
                        destinationType,
                        supplierId: targetSupplierId,
                        supplierName: targetSupplierName,
                        saleId: id,
                        paymentId: payment.id,
                        invoiceNumber: sale.invoiceNumber,
                        customerName: sale.customer,
                        branchId: sale.branchId,
                        createdById: auth?.userId ?? null
                    }
                })
            }

            // Auto-credit Supplier account when credit installment is transferred directly to a supplier!
            if (destinationType === 'SUPPLIER' && targetSupplierId) {
                await tx.supplierDeposit.create({
                    data: {
                        supplierId: targetSupplierId,
                        amount: amountSDG,
                        currency: 'SDG',
                        currencyRate: appliedUsdRate || 1,
                        paymentMethod: 'BANK',
                        sourceType: 'CUSTOMER_DIRECT_TRANSFER',
                        saleId: id,
                        paymentId: payment.id,
                        customerName: sale.customer,
                        bankName: bankName || 'تحويل بنكي',
                        bankRef: rawRef || null,
                        description: `سداد قسط بتحويل مباشر من العميل (${sale.customer}) — فاتورة #${sale.invoiceNumber || sale.id}${rawRef ? ` — إشعار #${rawRef}` : ''}`,
                        date: new Date(),
                        branchId: sale.branchId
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

            const nextCash = (sale.cashAmount || 0) + (paymentMethod === 'CASH' ? amountSDG : 0)
            const nextBank = (sale.bankAmount || 0) + (paymentMethod === 'BANK' ? amountSDG : 0)
            const nextCheque = sale.chequeAmount || 0
            const activeChannels =
                (nextCash > 0 ? 1 : 0) +
                (nextBank > 0 ? 1 : 0) +
                (nextCheque > 0 ? 1 : 0)
            const nextPaymentMethod =
                activeChannels >= 2
                    ? 'MULTIPLE'
                    : nextBank > 0
                    ? 'BANK'
                    : nextCheque > 0
                    ? 'CHEQUE'
                    : nextCash > 0
                    ? 'CASH'
                    : sale.paymentMethod

            let updatedBankTransfersJson: string | undefined = undefined
            if (paymentMethod === 'BANK') {
                let existingTransfers: any[] = []
                if (sale.bankTransfers) {
                    try {
                        const parsed = JSON.parse(sale.bankTransfers)
                        if (Array.isArray(parsed)) existingTransfers = parsed
                    } catch {}
                }
                existingTransfers.push({
                    bank: bankName || 'تحويل بنكي',
                    ref: rawRef || '',
                    amount: amountSDG,
                    sender: '',
                    recipient: targetSupplierName || '',
                    destinationType,
                    supplierId: targetSupplierId,
                    supplierName: targetSupplierName
                })
                updatedBankTransfersJson = JSON.stringify(existingTransfers)
            }

            const nextSupplierTransferAmount =
                (sale.supplierTransferAmount || 0) + (destinationType === 'SUPPLIER' ? amountSDG : 0)

            return tx.sale.update({
                where: { id },
                data: {
                    total: nextTotalSDG,
                    originalTotal: sale.originalTotal ?? sale.total,
                    paidAmount: nextPaidAmount,
                    remainingAmount: nextRemainingSDG,
                    surplusAmount: (sale.surplusAmount || 0) + surplusAdded,
                    paidUSD: nextPaidUSD,
                    remainingUSD: nextRemainingUSD,
                    paidAED: nextPaidAED,
                    remainingAED: nextRemainingAED,
                    remainingRatio: nextRemainingRatio,
                    status: nextStatus,
                    paymentMethod: nextPaymentMethod,
                    cashAmount: nextCash,
                    bankAmount: nextBank,
                    supplierTransferAmount: nextSupplierTransferAmount,
                    chequeAmount: nextCheque,
                    ...(updatedBankTransfersJson !== undefined && { bankTransfers: updatedBankTransfersJson }),
                    updatedById: auth?.userId ?? null,
                    updatedByName: auth?.displayName ?? null
                },
                include: {
                    items: { include: { product: true, dispatchBranch: true } },
                    payments: { orderBy: { createdAt: 'asc' } },
                    branch: true,
                    dispatchBranch: true
                }
            })
        })

        // SAP FI Automatic Journal Entry for credit installment
        if (createdPaymentId) {
            await postSalePaymentJournal(createdPaymentId)
        }

        const modeLabel =
            mode === 'FLOATING_USD'
                ? 'سعر متحرك دولار'
                : mode === 'FLOATING_AED'
                ? 'سعر متحرك درهم إماراتي'
                : mode === 'FLOATING_ITEM_PRICE'
                ? 'سعر متحرك أصناف'
                : 'سعر ثابت'

        await recordAuditLog({
            action: 'DEBT_PAYMENT',
            severity: 'INFO',
            entityType: 'SALE',
            entityId: sale.id,
            summary: `تحصيل دفعة (${modeLabel}) لفاتورة #${sale.invoiceNumber || sale.id} بمبلغ ${amountSDG.toLocaleString()} ج.س${finalNote ? ` (${finalNote})` : ''} بواسطة (${auth?.displayName || 'الكاشير'})`,
            details: {
                mode,
                amountSDG,
                appliedRate,
                paymentAmountUSD,
                paymentAmountAED,
                settledFraction,
                nextRemainingSDG,
                nextRemainingAED,
                nextStatus
            },
            auth,
            branchId: sale.branchId
        })

        const refreshedValuation = computeLiveCreditValuation(updatedSale, currentRates)

        return NextResponse.json({
            ...updatedSale,
            liveValuation: refreshedValuation
        })
    } catch (error: any) {
        console.error('Payment error:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل الدفعة', details: error.message }, { status: 500 })
    }
}
