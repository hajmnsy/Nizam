'use client'

import { useState, useEffect, useMemo } from 'react'
import Button from '@/components/ui/Button'
import {
    CreditCard, X, Loader2, DollarSign, TrendingUp, Lock,
    Check, AlertTriangle, RefreshCw, Banknote, Building2, Coins
} from 'lucide-react'
import type { LiveCreditValuation } from '@/lib/creditPricing'
import { COMPANY_BANKS, COMMERCIAL_BANKS } from '@/lib/companyBanks'
import { useTenant } from '@/components/TenantProvider'

interface CreditPaymentModalProps {
    isOpen: boolean
    saleId: number | null
    onClose: () => void
    onSuccess: (updatedSale: any) => void
}

export default function CreditPaymentModal({ isOpen, saleId, onClose, onSuccess }: CreditPaymentModalProps) {
    const { companyBanks } = useTenant()
    const [loading, setLoading] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [sale, setSale] = useState<any>(null)
    const [valuation, setValuation] = useState<LiveCreditValuation | null>(null)

    // Interactive payment inputs
    const [amountInput, setAmountInput] = useState('')
    const [inputCurrency, setInputCurrency] = useState<'SDG' | 'USD' | 'AED'>('SDG')
    const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK'>('CASH')
    const [destinationType, setDestinationType] = useState<'COMPANY' | 'SUPPLIER'>('COMPANY')
    const [supplierId, setSupplierId] = useState<string>('')
    const [suppliers, setSuppliers] = useState<Array<{ id: number; name: string; company?: string | null }>>([])
    const [companyAccount, setCompanyAccount] = useState(COMPANY_BANKS[0].name)
    const [bankName, setBankName] = useState(COMMERCIAL_BANKS[0])
    const [bankRef, setBankRef] = useState('')
    const [notes, setNotes] = useState('')

    // Editable payment-day rate (FLOATING_USD / FLOATING_AED) or per-item prices (FLOATING_ITEM_PRICE)
    const [todayRateInput, setTodayRateInput] = useState('')
    const [itemPriceInputs, setItemPriceInputs] = useState<Record<number, string>>({})

    // Live same-day last-5-digit duplicate check for BANK installments
    const [receiptCheck, setReceiptCheck] = useState<{
        checking?: boolean
        validFormat?: boolean
        isDuplicate?: boolean
        normalizedRef?: string
        existingReceipt?: any
    } | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)

    useEffect(() => {
        if (!isOpen || !saleId) return
        setLoading(true)
        setErrorMessage(null)
        setAmountInput('')
        setInputCurrency('SDG')
        setPaymentMethod('CASH')
        setDestinationType('COMPANY')
        setSupplierId('')
        setCompanyAccount(companyBanks[0]?.name || COMPANY_BANKS[0].name)
        setBankName(COMMERCIAL_BANKS[0])
        setBankRef('')
        setNotes('')
        setReceiptCheck(null)

        fetch('/api/suppliers', { cache: 'no-store' })
            .then(r => r.json())
            .then(list => {
                if (Array.isArray(list)) setSuppliers(list)
            })
            .catch(() => {})

        fetch(`/api/sales/${saleId}/pay`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data.error) {
                    setErrorMessage(data.error)
                    return
                }
                setSale(data.sale)
                setValuation(data.valuation)
                if (data.valuation?.mode === 'FLOATING_AED') {
                    setTodayRateInput(
                        data.valuation?.currentAedRate > 0 ? String(data.valuation.currentAedRate) : ''
                    )
                } else {
                    setTodayRateInput(
                        data.valuation?.currentExchangeRate > 0 ? String(data.valuation.currentExchangeRate) : ''
                    )
                }
                const initialPrices: Record<number, string> = {}
                for (const iv of data.valuation?.itemsValuation || []) {
                    initialPrices[iv.saleItemId] = String(iv.effectiveTodayPrice)
                }
                setItemPriceInputs(initialPrices)
            })
            .catch(() => setErrorMessage('تعذر تحميل بيانات الفاتورة بسعر اليوم'))
            .finally(() => setLoading(false))
    }, [isOpen, saleId])

    // Live debounced bank receipt check when BANK is selected
    useEffect(() => {
        if (!isOpen || paymentMethod !== 'BANK') {
            setReceiptCheck(null)
            return
        }
        const cleaned = bankRef.trim()
        if (cleaned.length < 3) {
            setReceiptCheck(null)
            return
        }
        setReceiptCheck({ checking: true })
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(
                    `/api/bank-receipts/check?ref=${encodeURIComponent(cleaned)}&bank=${encodeURIComponent(bankName)}`,
                    { cache: 'no-store' }
                )
                const data = await res.json()
                if (res.ok) {
                    setReceiptCheck({
                        checking: false,
                        validFormat: data.validFormat,
                        isDuplicate: data.isDuplicate,
                        normalizedRef: data.normalizedRef,
                        existingReceipt: data.existingReceipt
                    })
                }
            } catch {
                setReceiptCheck(null)
            }
        }, 250)
        return () => clearTimeout(timer)
    }, [isOpen, paymentMethod, bankRef, bankName])

    // Live recalculated due today based on edited rate / edited item prices
    const liveCalc = useMemo(() => {
        if (!valuation) {
            return {
                mode: 'FIXED' as const,
                effectiveRate: 1,
                dueTodaySDG: 0,
                revaluationDiffSDG: 0,
                itemsPreview: [] as Array<{
                    saleItemId: number
                    productName: string
                    quantity: number
                    unpaidQuantity: number
                    saleDayPrice: number
                    todayPrice: number
                    dueTodaySDG: number
                }>
            }
        }

        const mode = valuation.mode

        if (mode === 'FIXED') {
            return {
                mode,
                effectiveRate: valuation.currentExchangeRate || 1,
                dueTodaySDG: valuation.liveRemainingSDG,
                revaluationDiffSDG: 0,
                itemsPreview: []
            }
        }

        if (mode === 'FLOATING_USD') {
            const effectiveRate =
                parseFloat(todayRateInput) > 0 ? parseFloat(todayRateInput) : valuation.currentExchangeRate || 1
            const dueTodaySDG = Math.max(0, Math.round(valuation.remainingUSD * effectiveRate))
            const baselineSDG = Math.round(valuation.remainingUSD * (valuation.saleExchangeRate || effectiveRate))
            return {
                mode,
                effectiveRate,
                dueTodaySDG,
                revaluationDiffSDG: dueTodaySDG - baselineSDG,
                itemsPreview: []
            }
        }

        if (mode === 'FLOATING_AED') {
            const effectiveRate =
                parseFloat(todayRateInput) > 0 ? parseFloat(todayRateInput) : valuation.currentAedRate || 1
            const dueTodaySDG = Math.max(0, Math.round(valuation.remainingAED * effectiveRate))
            const baselineSDG = Math.round(valuation.remainingAED * (valuation.saleAedRate || effectiveRate))
            return {
                mode,
                effectiveRate,
                dueTodaySDG,
                revaluationDiffSDG: dueTodaySDG - baselineSDG,
                itemsPreview: []
            }
        }

        // FLOATING_ITEM_PRICE
        let rawToday = 0
        let rawSale = 0
        const itemsPreview = valuation.itemsValuation.map(iv => {
            const parsed = parseFloat(itemPriceInputs[iv.saleItemId])
            const todayPrice = !isNaN(parsed) && parsed >= 0 ? parsed : iv.effectiveTodayPrice
            const itemDue = Math.round(iv.unpaidQuantity * todayPrice * (1 - valuation.discountRatio))
            rawToday += iv.unpaidQuantity * todayPrice
            rawSale += iv.unpaidQuantity * iv.saleDayPrice
            return {
                saleItemId: iv.saleItemId,
                productName: iv.productName,
                quantity: iv.quantity,
                unpaidQuantity: iv.unpaidQuantity,
                saleDayPrice: iv.saleDayPrice,
                todayPrice,
                dueTodaySDG: itemDue
            }
        })
        const dueTodaySDG = Math.max(0, Math.round(rawToday * (1 - valuation.discountRatio)))
        const baseSaleSDG = Math.max(0, Math.round(rawSale * (1 - valuation.discountRatio)))

        return {
            mode,
            effectiveRate: valuation.currentExchangeRate || 1,
            dueTodaySDG,
            revaluationDiffSDG: dueTodaySDG - baseSaleSDG,
            itemsPreview
        }
    }, [valuation, todayRateInput, itemPriceInputs])

    // Live installment impact preview
    const paymentPreview = useMemo(() => {
        const raw = parseFloat(amountInput) || 0
        if (raw <= 0 || !valuation) return null

        const amountSDG =
            inputCurrency === 'USD' || inputCurrency === 'AED'
                ? Math.round(raw * liveCalc.effectiveRate)
                : Math.round(raw)
        const isFull = amountSDG >= liveCalc.dueTodaySDG - 1
        const surplusSDG = isFull ? Math.max(0, amountSDG - liveCalc.dueTodaySDG) : 0

        if (liveCalc.mode === 'FLOATING_USD') {
            const settledUSD =
                inputCurrency === 'USD'
                    ? Number(raw.toFixed(2))
                    : Number((Math.min(amountSDG, liveCalc.dueTodaySDG) / liveCalc.effectiveRate).toFixed(2))
            const nextRemUSD = isFull ? 0 : Math.max(0, Number((valuation.remainingUSD - settledUSD).toFixed(2)))
            const nextRemSDG = isFull ? 0 : Math.round(nextRemUSD * liveCalc.effectiveRate)
            return {
                amountSDG,
                isFull,
                surplusSDG,
                settledFX: settledUSD,
                nextRemFX: nextRemUSD,
                nextRemSDG,
                settledPct: isFull ? 100 : Math.round((amountSDG / Math.max(1, liveCalc.dueTodaySDG)) * 100)
            }
        }

        if (liveCalc.mode === 'FLOATING_AED') {
            const settledAED =
                inputCurrency === 'AED'
                    ? Number(raw.toFixed(2))
                    : Number((Math.min(amountSDG, liveCalc.dueTodaySDG) / liveCalc.effectiveRate).toFixed(2))
            const nextRemAED = isFull ? 0 : Math.max(0, Number((valuation.remainingAED - settledAED).toFixed(2)))
            const nextRemSDG = isFull ? 0 : Math.round(nextRemAED * liveCalc.effectiveRate)
            return {
                amountSDG,
                isFull,
                surplusSDG,
                settledFX: settledAED,
                nextRemFX: nextRemAED,
                nextRemSDG,
                settledPct: isFull ? 100 : Math.round((amountSDG / Math.max(1, liveCalc.dueTodaySDG)) * 100)
            }
        }

        if (liveCalc.mode === 'FLOATING_ITEM_PRICE') {
            const settledPct = isFull ? 100 : Math.min(100, Math.round((amountSDG / Math.max(1, liveCalc.dueTodaySDG)) * 100))
            const nextRemSDG = isFull ? 0 : Math.max(0, liveCalc.dueTodaySDG - amountSDG)
            return { amountSDG, isFull, surplusSDG, settledFX: 0, nextRemFX: 0, nextRemSDG, settledPct }
        }

        const nextRemSDG = isFull ? 0 : Math.max(0, liveCalc.dueTodaySDG - amountSDG)
        return {
            amountSDG,
            isFull,
            surplusSDG,
            settledFX: 0,
            nextRemFX: 0,
            nextRemSDG,
            settledPct: isFull ? 100 : Math.round((amountSDG / Math.max(1, liveCalc.dueTodaySDG)) * 100)
        }
    }, [amountInput, inputCurrency, liveCalc, valuation])

    const handleFillFullDue = () => {
        if (!valuation) return
        if (liveCalc.mode === 'FLOATING_USD' && inputCurrency === 'USD') {
            setAmountInput(String(Number(valuation.remainingUSD.toFixed(2))))
        } else if (liveCalc.mode === 'FLOATING_AED' && inputCurrency === 'AED') {
            setAmountInput(String(Number(valuation.remainingAED.toFixed(2))))
        } else {
            setAmountInput(String(liveCalc.dueTodaySDG))
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!saleId || !amountInput || parseFloat(amountInput) <= 0) return
        if (paymentMethod === 'BANK' && receiptCheck?.isDuplicate) return
        if (paymentMethod === 'BANK' && destinationType === 'SUPPLIER' && !supplierId) {
            setErrorMessage('يرجى اختيار المورد المستفيد من التحويل المباشر أولاً')
            return
        }

        setSubmitting(true)
        setErrorMessage(null)

        try {
            const itemPricesPayload: Record<number, number> = {}
            if (liveCalc.mode === 'FLOATING_ITEM_PRICE') {
                for (const item of liveCalc.itemsPreview) {
                    itemPricesPayload[item.saleItemId] = item.todayPrice
                }
            }

            const effectiveInputCurrency =
                liveCalc.mode === 'FLOATING_USD' && inputCurrency === 'USD'
                    ? 'USD'
                    : liveCalc.mode === 'FLOATING_AED' && inputCurrency === 'AED'
                    ? 'AED'
                    : 'SDG'

            const res = await fetch(`/api/sales/${saleId}/pay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: parseFloat(amountInput),
                    inputCurrency: effectiveInputCurrency,
                    paymentMethod,
                    destinationType: paymentMethod === 'BANK' ? destinationType : 'COMPANY',
                    supplierId: paymentMethod === 'BANK' && destinationType === 'SUPPLIER' ? parseInt(supplierId, 10) : null,
                    bankName:
                        paymentMethod === 'BANK'
                            ? destinationType === 'COMPANY'
                                ? `${companyAccount} — عبر ${bankName}`
                                : bankName
                            : null,
                    bankRef: paymentMethod === 'BANK' ? bankRef.trim() : null,
                    paymentExchangeRate: liveCalc.mode === 'FLOATING_USD' ? liveCalc.effectiveRate : undefined,
                    paymentAedRate: liveCalc.mode === 'FLOATING_AED' ? liveCalc.effectiveRate : undefined,
                    itemPrices: liveCalc.mode === 'FLOATING_ITEM_PRICE' ? itemPricesPayload : undefined,
                    notes: notes.trim() || undefined
                })
            })

            const data = await res.json()
            if (res.ok) {
                onSuccess(data)
                onClose()
            } else {
                setErrorMessage(data.error || 'حدث خطأ أثناء تسجيل الدفعة')
            }
        } catch {
            setErrorMessage('تعذر الاتصال بالخادم')
        } finally {
            setSubmitting(false)
        }
    }

    if (!isOpen) return null

    const isDupBlocked = paymentMethod === 'BANK' && Boolean(receiptCheck?.isDuplicate)

    return (
        <div
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 print:hidden animate-fade-in"
            onClick={() => { if (!submitting) onClose() }}
        >
            <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-500">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-amber-500/20 border border-amber-400/40 rounded-xl text-amber-300">
                            <CreditCard size={19} />
                        </div>
                        <div>
                            <h3 className="font-black text-sm sm:text-base">
                                تسديد / تحصيل دفعة {sale ? `— فاتورة #${sale.invoiceNumber || sale.id}` : ''}
                            </h3>
                            {sale && (
                                <p className="text-[11px] text-slate-300 font-bold">
                                    العميل: {sale.customer || 'عميل نقدي'} • {sale.branch?.name || ''}
                                </p>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
                    {loading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 font-bold">
                            <Loader2 size={28} className="animate-spin text-amber-600" />
                            <span>جاري حساب المستحق الفعلي بسعر اليوم...</span>
                        </div>
                    ) : !sale || !valuation ? (
                        <div className="py-8 text-center text-rose-600 font-black">
                            {errorMessage || 'تعذر تحميل بيانات الفاتورة'}
                        </div>
                    ) : (
                        <>
                            {/* Pricing Mode Banner */}
                            <div className={`p-3 rounded-xl border-2 flex flex-wrap items-center justify-between gap-2 ${
                                liveCalc.mode === 'FLOATING_USD'
                                    ? 'bg-blue-50 border-blue-300 text-blue-950'
                                    : liveCalc.mode === 'FLOATING_AED'
                                    ? 'bg-teal-50 border-teal-400 text-teal-950'
                                    : liveCalc.mode === 'FLOATING_ITEM_PRICE'
                                    ? 'bg-purple-50 border-purple-300 text-purple-950'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            }`}>
                                <div className="flex items-center gap-2 font-black">
                                    {liveCalc.mode === 'FLOATING_USD' ? (
                                        <DollarSign size={18} className="text-blue-600 shrink-0" />
                                    ) : liveCalc.mode === 'FLOATING_AED' ? (
                                        <Coins size={18} className="text-teal-700 shrink-0" />
                                    ) : liveCalc.mode === 'FLOATING_ITEM_PRICE' ? (
                                        <TrendingUp size={18} className="text-purple-600 shrink-0" />
                                    ) : (
                                        <Lock size={16} className="text-slate-500 shrink-0" />
                                    )}
                                    <div>
                                        <div>
                                            {liveCalc.mode === 'FLOATING_USD'
                                                ? 'آجل بسعر متحرك — مربوط بسعر صرف الدولار يوم السداد'
                                                : liveCalc.mode === 'FLOATING_AED'
                                                ? 'آجل بسعر متحرك — مربوط بسعر صرف الدرهم الإماراتي (AED) يوم السداد'
                                                : liveCalc.mode === 'FLOATING_ITEM_PRICE'
                                                ? 'آجل بسعر متحرك — مربوط بسعر الصنف يوم السداد'
                                                : 'آجل بسعر ثابت (بالجنيه السوداني)'}
                                        </div>
                                        {liveCalc.revaluationDiffSDG !== 0 && (
                                            <span className={`text-[11px] font-bold ${liveCalc.revaluationDiffSDG > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                                فرق إعادة التقييم بسعر اليوم: {liveCalc.revaluationDiffSDG > 0 ? '+' : ''}
                                                {liveCalc.revaluationDiffSDG.toLocaleString()} ج.س
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="text-left">
                                    <span className="text-[10px] font-bold block text-slate-500">المستحق اليوم للتصفية:</span>
                                    <span className="font-mono font-black text-lg text-rose-700">
                                        {liveCalc.dueTodaySDG.toLocaleString()} ج.س
                                    </span>
                                    {liveCalc.mode === 'FLOATING_USD' && (
                                        <span className="block font-mono font-black text-[11px] text-blue-800">
                                            (${Number(valuation.remainingUSD.toFixed(2)).toLocaleString()})
                                        </span>
                                    )}
                                    {liveCalc.mode === 'FLOATING_AED' && (
                                        <span className="block font-mono font-black text-[11px] text-teal-800">
                                            ({Number(valuation.remainingAED.toFixed(2)).toLocaleString()} د.إ)
                                        </span>
                                    )}
                                </div>
                            </div>

                            {/* Mode-Specific Live Valuation Details: USD */}
                            {liveCalc.mode === 'FLOATING_USD' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-blue-50/50 border border-blue-200 p-3 rounded-xl">
                                    <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                                        <span className="text-[10px] font-bold text-slate-500 block">المتبقي بالدولار:</span>
                                        <span className="font-mono font-black text-base text-blue-900">
                                            ${Number(valuation.remainingUSD.toFixed(2)).toLocaleString()}
                                        </span>
                                    </div>
                                    <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                                        <span className="text-[10px] font-bold text-slate-500 block">سعر الصرف يوم البيع:</span>
                                        <span className="font-mono font-black text-base text-slate-700">
                                            {valuation.saleExchangeRate.toLocaleString()} ج.س
                                        </span>
                                    </div>
                                    <div className="bg-white p-2 rounded-lg border-2 border-blue-400">
                                        <label className="text-[10px] font-black text-blue-800 block mb-0.5">
                                            سعر الدولار يوم السداد (اليوم):
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="1"
                                            value={todayRateInput}
                                            onChange={e => setTodayRateInput(e.target.value)}
                                            className="w-full font-mono font-black text-base text-blue-950 outline-none bg-transparent"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Mode-Specific Live Valuation Details: AED */}
                            {liveCalc.mode === 'FLOATING_AED' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-teal-50/60 border border-teal-200 p-3 rounded-xl">
                                    <div className="bg-white p-2.5 rounded-lg border border-teal-100">
                                        <span className="text-[10px] font-bold text-slate-500 block">المتبقي بالدرهم الإماراتي:</span>
                                        <span className="font-mono font-black text-base text-teal-900">
                                            {Number(valuation.remainingAED.toFixed(2)).toLocaleString()} د.إ
                                        </span>
                                    </div>
                                    <div className="bg-white p-2.5 rounded-lg border border-teal-100">
                                        <span className="text-[10px] font-bold text-slate-500 block">سعر الدرهم يوم البيع:</span>
                                        <span className="font-mono font-black text-base text-slate-700">
                                            {valuation.saleAedRate.toLocaleString()} ج.س
                                        </span>
                                    </div>
                                    <div className="bg-white p-2 rounded-lg border-2 border-teal-500">
                                        <label className="text-[10px] font-black text-teal-800 block mb-0.5">
                                            سعر الدرهم يوم السداد (اليوم):
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="1"
                                            value={todayRateInput}
                                            onChange={e => setTodayRateInput(e.target.value)}
                                            className="w-full font-mono font-black text-base text-teal-950 outline-none bg-transparent"
                                        />
                                    </div>
                                </div>
                            )}

                            {liveCalc.mode === 'FLOATING_ITEM_PRICE' && liveCalc.itemsPreview.length > 0 && (
                                <div className="border border-purple-200 rounded-xl overflow-hidden">
                                    <div className="bg-purple-100/70 px-3 py-1.5 font-black text-purple-950 text-[11px] flex justify-between">
                                        <span>إعادة تسعير الكميات المتبقية بسعر البيع اليوم (يمكنك تأكيد أو تعديل سعر اليوم):</span>
                                        <span className="font-mono">المتبقي {Math.round(valuation.remainingRatio * 100)}%</span>
                                    </div>
                                    <div className="overflow-x-auto max-h-44 overflow-y-auto">
                                        <table className="w-full text-right border-collapse text-[11px]">
                                            <thead className="bg-slate-100 text-slate-600 font-black sticky top-0">
                                                <tr>
                                                    <th className="p-2">الصنف</th>
                                                    <th className="p-2 text-center">المتبقي</th>
                                                    <th className="p-2 text-center">سعر البيع سابقاً</th>
                                                    <th className="p-2 text-center">سعر اليوم (ج.س)</th>
                                                    <th className="p-2 text-left">المستحق اليوم</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 bg-white">
                                                {liveCalc.itemsPreview.map(it => (
                                                    <tr key={it.saleItemId}>
                                                        <td className="p-2 font-black text-slate-900">{it.productName}</td>
                                                        <td className="p-2 text-center font-mono font-bold text-purple-800">
                                                            {Number(it.unpaidQuantity.toFixed(2))} / {it.quantity}
                                                        </td>
                                                        <td className="p-2 text-center font-mono text-slate-500">
                                                            {it.saleDayPrice.toLocaleString()}
                                                        </td>
                                                        <td className="p-1.5 text-center">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={itemPriceInputs[it.saleItemId] ?? String(it.todayPrice)}
                                                                onChange={e =>
                                                                    setItemPriceInputs(prev => ({
                                                                        ...prev,
                                                                        [it.saleItemId]: e.target.value
                                                                    }))
                                                                }
                                                                className="w-24 h-7 text-center font-mono font-black text-purple-950 bg-purple-50 border border-purple-300 focus:bg-white focus:border-purple-600 rounded-md outline-none"
                                                            />
                                                        </td>
                                                        <td className="p-2 text-left font-mono font-black text-slate-900">
                                                            {it.dueTodaySDG.toLocaleString()}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Amount Input Row + Quick Fill */}
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="font-black text-slate-800">
                                        قيمة الدفعة المسددة اليوم ({inputCurrency === 'USD' ? 'دولار $' : inputCurrency === 'AED' ? 'درهم د.إ' : 'ج.س'}) *:
                                    </label>
                                    <div className="flex items-center gap-2">
                                        {liveCalc.mode === 'FLOATING_USD' && (
                                            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setInputCurrency('SDG')}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                                        inputCurrency === 'SDG' ? 'bg-blue-600 text-white' : 'text-slate-600'
                                                    }`}
                                                >
                                                    ج.س
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setInputCurrency('USD')}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                                        inputCurrency === 'USD' ? 'bg-blue-600 text-white' : 'text-slate-600'
                                                    }`}
                                                >
                                                    دولار $
                                                </button>
                                            </div>
                                        )}
                                        {liveCalc.mode === 'FLOATING_AED' && (
                                            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-0.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setInputCurrency('SDG')}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                                        inputCurrency === 'SDG' ? 'bg-teal-600 text-white' : 'text-slate-600'
                                                    }`}
                                                >
                                                    ج.س
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setInputCurrency('AED')}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                                        inputCurrency === 'AED' ? 'bg-teal-600 text-white' : 'text-slate-600'
                                                    }`}
                                                >
                                                    درهم د.إ
                                                </button>
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            onClick={handleFillFullDue}
                                            className="text-[11px] font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors"
                                        >
                                            ملء كامل المستحق اليوم
                                        </button>
                                    </div>
                                </div>

                                <input
                                    type="number"
                                    step={inputCurrency === 'SDG' ? '1' : '0.01'}
                                    min="0.01"
                                    required
                                    autoFocus
                                    value={amountInput}
                                    onChange={e => setAmountInput(e.target.value)}
                                    placeholder={
                                        inputCurrency === 'USD'
                                            ? 'أدخل المبلغ بالدولار...'
                                            : inputCurrency === 'AED'
                                            ? 'أدخل المبلغ بالدرهم الإماراتي...'
                                            : 'أدخل المبلغ بالجنيه...'
                                    }
                                    className="w-full h-12 px-4 border-2 border-amber-300 focus:border-amber-600 rounded-xl font-mono font-black text-xl text-slate-950 outline-none bg-white"
                                />

                                {/* Live Settlement Impact Preview */}
                                {paymentPreview && (
                                    <div className={`p-3 rounded-xl border font-bold space-y-1 ${
                                        paymentPreview.isFull
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                            : 'bg-amber-50 border-amber-300 text-amber-950'
                                    }`}>
                                        {liveCalc.mode === 'FLOATING_USD' ? (
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span>
                                                    {paymentPreview.isFull
                                                        ? `تصفية كاملة للمتبقي ($${Number(valuation.remainingUSD.toFixed(2))} بسعر ${liveCalc.effectiveRate.toLocaleString()})`
                                                        : `هذه الدفعة (${paymentPreview.amountSDG.toLocaleString()} ج.س) تُسدّد $${paymentPreview.settledFX} بسعر اليوم (${liveCalc.effectiveRate.toLocaleString()})`}
                                                </span>
                                                <span className="font-mono font-black">
                                                    {paymentPreview.isFull
                                                        ? 'المتبقي بعد الدفع: 0'
                                                        : `المتبقي الجديد: $${paymentPreview.nextRemFX} (≈ ${paymentPreview.nextRemSDG.toLocaleString()} ج.س)`}
                                                </span>
                                            </div>
                                        ) : liveCalc.mode === 'FLOATING_AED' ? (
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span>
                                                    {paymentPreview.isFull
                                                        ? `تصفية كاملة للمتبقي (${Number(valuation.remainingAED.toFixed(2))} د.إ بسعر ${liveCalc.effectiveRate.toLocaleString()})`
                                                        : `هذه الدفعة (${paymentPreview.amountSDG.toLocaleString()} ج.س) تُسدّد ${paymentPreview.settledFX} د.إ بسعر الدرهم اليوم (${liveCalc.effectiveRate.toLocaleString()})`}
                                                </span>
                                                <span className="font-mono font-black">
                                                    {paymentPreview.isFull
                                                        ? 'المتبقي بعد الدفع: 0'
                                                        : `المتبقي الجديد: ${paymentPreview.nextRemFX} د.إ (≈ ${paymentPreview.nextRemSDG.toLocaleString()} ج.س)`}
                                                </span>
                                            </div>
                                        ) : liveCalc.mode === 'FLOATING_ITEM_PRICE' ? (
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span>
                                                    {paymentPreview.isFull
                                                        ? 'تصفية كاملة لجميع الأصناف المتبقية بسعر اليوم'
                                                        : `هذه الدفعة تغطي ${paymentPreview.settledPct}% من المتبقي بسعر اليوم`}
                                                </span>
                                                <span className="font-mono font-black">
                                                    {paymentPreview.isFull
                                                        ? 'المتبقي بعد الدفع: 0 ج.س'
                                                        : `المتبقي بسعر اليوم: ${paymentPreview.nextRemSDG.toLocaleString()} ج.س`}
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="flex justify-between">
                                                <span>{paymentPreview.isFull ? 'تصفية كاملة للفاتورة' : 'دفعة جزئية'}</span>
                                                <span className="font-mono font-black">
                                                    المتبقي بعد الدفع: {paymentPreview.nextRemSDG.toLocaleString()} ج.س
                                                </span>
                                            </div>
                                        )}

                                        {paymentPreview.surplusSDG > 0 && (
                                            <div className="text-indigo-700 font-black text-[11px] pt-1 border-t border-emerald-200">
                                                يوجد فائض سداد دائن للعميل بقيمة +{paymentPreview.surplusSDG.toLocaleString()} ج.س
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Payment Method (CASH vs BANK with live last-5-digits duplicate check) */}
                            <div className="space-y-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('CASH')}
                                        className={`h-10 rounded-xl font-black border flex items-center justify-center gap-1.5 transition-all ${
                                            paymentMethod === 'CASH'
                                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        <Banknote size={16} />
                                        <span>تحصيل نقدي (كاش)</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentMethod('BANK')}
                                        className={`h-10 rounded-xl font-black border flex items-center justify-center gap-1.5 transition-all ${
                                            paymentMethod === 'BANK'
                                                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        <Building2 size={16} />
                                        <span>تحويل بنكي (بنكك)</span>
                                    </button>
                                </div>

                                {paymentMethod === 'BANK' && (
                                    <div className={`border p-3 rounded-xl space-y-2.5 ${
                                        destinationType === 'SUPPLIER'
                                            ? 'bg-purple-50/80 border-purple-300'
                                            : 'bg-blue-50/80 border-blue-200'
                                    }`}>
                                        {/* Transfer Destination Toggle */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                                            <span className="text-[11px] font-black text-slate-700">وجهة التحويل البنكي:</span>
                                            <div className="flex bg-white p-0.5 rounded-lg border border-slate-200 gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setDestinationType('COMPANY')
                                                        setSupplierId('')
                                                    }}
                                                    className={`px-2.5 py-1 rounded-md text-[10px] font-black transition-all ${
                                                        destinationType === 'COMPANY'
                                                            ? 'bg-blue-600 text-white'
                                                            : 'text-slate-600 hover:bg-slate-100'
                                                    }`}
                                                >
                                                    حساب الشركة
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDestinationType('SUPPLIER')}
                                                    className={`px-2.5 py-1 rounded-md text-[10px] font-black transition-all ${
                                                        destinationType === 'SUPPLIER'
                                                            ? 'bg-purple-600 text-white'
                                                            : 'text-purple-800 hover:bg-purple-50'
                                                    }`}
                                                >
                                                    حساب مورد مباشرة
                                                </button>
                                            </div>
                                        </div>

                                        {destinationType === 'SUPPLIER' && (
                                            <div className="bg-purple-100/70 border border-purple-300 rounded-lg p-2 space-y-1">
                                                <label className="text-[10px] font-black text-purple-950 block">
                                                    المورد المستفيد * (يُخصم من مديونية العميل ويُقيد تلقائياً في حساب المورد):
                                                </label>
                                                <select
                                                    value={supplierId}
                                                    onChange={e => setSupplierId(e.target.value)}
                                                    required
                                                    className="w-full h-9 px-2.5 bg-white border-2 border-purple-300 focus:border-purple-600 rounded-lg font-black text-purple-950 outline-none"
                                                >
                                                    <option value="">-- اختر المورد / المصنع --</option>
                                                    {suppliers.map(s => (
                                                        <option key={s.id} value={s.id}>
                                                            {s.name}{s.company ? ` (${s.company})` : ''}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}

                                        <div className={`grid grid-cols-1 ${destinationType === 'COMPANY' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2`}>
                                            {destinationType === 'COMPANY' && (
                                                <div>
                                                    <label className="text-[10px] font-bold text-blue-900 block mb-0.5">لحسابنا المستلم</label>
                                                    <select
                                                        value={companyAccount}
                                                        onChange={e => setCompanyAccount(e.target.value)}
                                                        className="w-full h-9 px-2 bg-white border border-blue-300 rounded-lg font-extrabold text-blue-950 outline-none"
                                                    >
                                                        {companyBanks.map(b => (
                                                            <option key={b.key} value={b.name}>{b.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            )}
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">عبر البنك / التطبيق</label>
                                                <select
                                                    value={bankName}
                                                    onChange={e => setBankName(e.target.value)}
                                                    className="w-full h-9 px-2 bg-white border border-blue-200 rounded-lg font-bold outline-none"
                                                >
                                                    {COMMERCIAL_BANKS.map(b => (
                                                        <option key={b} value={b}>{b}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">آخر 5 أرقام من الإشعار</label>
                                                <input
                                                    type="text"
                                                    value={bankRef}
                                                    onChange={e => setBankRef(e.target.value)}
                                                    placeholder="مثال: 04821"
                                                    className={`w-full h-9 px-2.5 bg-white border rounded-lg font-mono font-black outline-none ${
                                                        receiptCheck?.isDuplicate
                                                            ? 'border-rose-500 text-rose-800'
                                                            : receiptCheck?.validFormat && !receiptCheck?.checking
                                                            ? 'border-emerald-500 text-emerald-900'
                                                            : 'border-blue-200'
                                                    }`}
                                                />
                                            </div>
                                        </div>

                                        {receiptCheck?.checking && (
                                            <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                                                <RefreshCw size={11} className="animate-spin" />
                                                <span>جاري التحقق من عدم تكرار الإشعار اليوم...</span>
                                            </div>
                                        )}
                                        {receiptCheck?.validFormat && !receiptCheck?.checking && !receiptCheck?.isDuplicate && (
                                            <div className="text-[11px] font-black text-emerald-700 flex items-center gap-1">
                                                <Check size={13} />
                                                <span>إشعار صالح لليوم ({receiptCheck.normalizedRef})</span>
                                            </div>
                                        )}
                                        {receiptCheck?.isDuplicate && (
                                            <div className="bg-rose-600 text-white p-2 rounded-lg font-black flex items-center gap-1.5 text-[11px]">
                                                <AlertTriangle size={14} className="shrink-0" />
                                                <span>
                                                    إشعار مكرر اليوم ({receiptCheck.normalizedRef}) — مسجّل في فاتورة #{receiptCheck.existingReceipt?.invoiceNumber || receiptCheck.existingReceipt?.saleId}!
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Optional Notes */}
                            <div>
                                <label className="text-[11px] font-bold text-slate-600 block mb-1">ملاحظة إضافية (اختياري):</label>
                                <input
                                    type="text"
                                    value={notes}
                                    onChange={e => setNotes(e.target.value)}
                                    placeholder="مثال: دفعة ثانية من العميل..."
                                    className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg font-bold outline-none focus:bg-white focus:border-amber-500"
                                />
                            </div>

                            {errorMessage && (
                                <div className="bg-rose-600 text-white p-2.5 rounded-xl font-bold text-xs">
                                    {errorMessage}
                                </div>
                            )}
                        </>
                    )}

                    {/* Sticky Footer inside form */}
                    <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                        <Button type="button" variant="outline" onClick={onClose} disabled={submitting} className="h-11 px-4 font-bold">
                            إلغاء
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading || submitting || !amountInput || parseFloat(amountInput) <= 0 || isDupBlocked}
                            className={`flex-1 sm:flex-none sm:min-w-[240px] h-11 font-black text-sm shadow-sm ${
                                isDupBlocked
                                    ? 'bg-rose-700 text-white cursor-not-allowed'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                        >
                            {submitting
                                ? 'جاري تسجيل الدفعة...'
                                : isDupBlocked
                                ? 'إشعار بنكي مكرر'
                                : paymentPreview?.isFull
                                ? `تصفية كاملة (${paymentPreview.amountSDG.toLocaleString()} ج.س)`
                                : paymentPreview
                                ? `اعتماد الدفعة (${paymentPreview.amountSDG.toLocaleString()} ج.س)`
                                : 'حفظ الدفعة'}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    )
}
