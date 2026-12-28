'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import {
    ShieldCheck,
    Printer,
    Wallet,
    FileSpreadsheet,
    PackageCheck,
    Phone,
    MapPin,
    Loader2,
    AlertTriangle,
    CheckCircle2,
    Building2,
    Scale,
    Send,
    Truck,
    Clock,
    Receipt,
    Award,
    Sparkles
} from 'lucide-react'

interface RfqQuote {
    id: number
    unitPrice: number
    totalPrice: number
    currency: string
    exchangeRate: number
    totalLocal: number
    deliveryDays: number
    paymentTerms?: string | null
    isWinner: boolean
    notes?: string | null
    createdAt: string
}

interface SupplierPortalData {
    tenant: {
        name: string
        tagline?: string | null
        logoUrl?: string | null
        primaryColor?: string | null
        phone?: string | null
        address?: string | null
        taxNumber?: string | null
        baseCurrency?: string
        baseCurrencySymbol?: string
        invoiceFooter?: string | null
    }
    branch: {
        name: string
        phone?: string | null
        address?: string | null
    }
    supplier: {
        id: number
        name: string
        company?: string | null
        phone?: string | null
        address?: string | null
    }
    rates: {
        usd: number
        aed: number
    }
    summary: {
        totalPurchases: number
        expensePayments: number
        directCustomerTransfersSDG: number
        totalPayments: number
        remainingBalance: number
        advanceBalanceByCurrency: { USD: number; AED: number; SDG: number }
        purchasesCount: number
        depositsCount: number
        goodsReceiptsCount: number
        totalScrapQty: number
        openRfqsCount: number
        submittedQuotesCount: number
    }
    purchases: Array<{
        id: number
        invoiceNumber?: string | null
        total: number
        currency: string
        currencyRate: number
        paymentMethod: string
        depositDeducted: number
        status: string
        receiptStatus: string
        createdAt: string
        branch?: { name: string }
        items: Array<{
            id: number
            quantity: number
            price: number
            purchasePriceCurrency?: number | null
            product?: { name: string }
        }>
    }>
    deposits: Array<{
        id: number
        amount: number
        currency: string
        currencyRate: number
        paymentMethod: string
        sourceType: string
        customerName?: string | null
        bankName?: string | null
        bankRef?: string | null
        chequeNumber?: string | null
        chequeBank?: string | null
        description?: string | null
        date: string
    }>
    expenses: Array<{
        id: number
        amount: number
        category: string
        description?: string | null
        date: string
    }>
    goodsReceipts: Array<{
        id: number
        receiptNumber: number
        truckPlate?: string | null
        driverName?: string | null
        receivedBy?: string | null
        receivedAt: string
        calculatedWeightTons: number
        weighbridgeTons: number
        status: string
        warehouseBranch?: { name: string }
        items: Array<{
            id: number
            productName: string
            orderedQuantity: number
            receivedQuantity: number
            scrapQuantity: number
            variance: number
        }>
    }>
    rfqs: Array<{
        id: number
        rfqNumber: number
        title: string
        productName: string
        quantity: number
        unitLabel: string
        targetBudget: number
        currency: string
        deadline?: string | null
        status: string
        notes?: string | null
        createdAt: string
        branch?: { name: string }
        quotes: RfqQuote[]
    }>
}

interface QuoteDraft {
    unitPrice: string
    currency: string
    exchangeRate: string
    deliveryDays: string
    paymentTerms: string
    notes: string
}

export default function SupplierSelfServicePortalPage() {
    const params = useParams()
    const token = String(params?.token || '')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState<SupplierPortalData | null>(null)
    const [activeTab, setActiveTab] = useState<'RFQS' | 'LEDGER' | 'RECEIPTS'>('RFQS')
    const [drafts, setDrafts] = useState<Record<number, QuoteDraft>>({})
    const [submittingRfqId, setSubmittingRfqId] = useState<number | null>(null)
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const loadPortal = useCallback(
        async (isInitial = false) => {
            if (!token) return
            if (isInitial) setLoading(true)
            try {
                const res = await fetch(`/api/supplier-portal/${encodeURIComponent(token)}`, { cache: 'no-store' })
                const json = await res.json()
                if (!res.ok) throw new Error(json.error || 'الرابط غير صالح')
                setData(json)
                if (json?.tenant?.name) {
                    document.title = `بوابة المورد — ${json.supplier?.name} | ${json.tenant.name}`
                }
                if (isInitial && (json?.summary?.openRfqsCount || 0) === 0) {
                    setActiveTab('LEDGER')
                }
                // Initialize quote drafts from any existing bids
                setDrafts(prev => {
                    const next: Record<number, QuoteDraft> = { ...prev }
                    for (const r of json.rfqs || []) {
                        if (!next[r.id]) {
                            const existing: RfqQuote | undefined = r.quotes?.[0]
                            next[r.id] = {
                                unitPrice: existing ? String(existing.unitPrice) : '',
                                currency: existing ? existing.currency : (r.currency || 'SDG'),
                                exchangeRate: existing
                                    ? String(existing.exchangeRate)
                                    : r.currency === 'USD'
                                    ? String(json.rates?.usd || 1)
                                    : r.currency === 'AED'
                                    ? String(json.rates?.aed || 1)
                                    : '1',
                                deliveryDays: existing ? String(existing.deliveryDays) : '3',
                                paymentTerms: existing?.paymentTerms || 'تحويل بنكي عند الاستلام',
                                notes: ''
                            }
                        }
                    }
                    return next
                })
            } catch (err: any) {
                setError(err?.message || 'تعذر تحميل بيانات بوابة المورد')
            } finally {
                if (isInitial) setLoading(false)
            }
        },
        [token]
    )

    useEffect(() => {
        loadPortal(true)
    }, [loadPortal])

    const updateDraft = (rfqId: number, patch: Partial<QuoteDraft>) => {
        setDrafts(prev => {
            const curr = prev[rfqId] || {
                unitPrice: '',
                currency: 'SDG',
                exchangeRate: '1',
                deliveryDays: '3',
                paymentTerms: 'تحويل بنكي عند الاستلام',
                notes: ''
            }
            const updated = { ...curr, ...patch }
            if (patch.currency && data) {
                if (patch.currency === 'SDG') updated.exchangeRate = '1'
                else if (patch.currency === 'USD') updated.exchangeRate = String(data.rates?.usd || 1)
                else if (patch.currency === 'AED') updated.exchangeRate = String(data.rates?.aed || 1)
            }
            return { ...prev, [rfqId]: updated }
        })
    }

    const handleSubmitQuote = async (rfqId: number, rfqNumber: number) => {
        const draft = drafts[rfqId]
        if (!draft || !(parseFloat(draft.unitPrice) > 0)) {
            setFeedback({ type: 'error', text: 'يرجى إدخال سعر وحدة صحيح أكبر من الصفر قبل الإرسال.' })
            return
        }
        setSubmittingRfqId(rfqId)
        setFeedback(null)
        try {
            const res = await fetch(`/api/supplier-portal/${encodeURIComponent(token)}/quote`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    rfqId,
                    unitPrice: parseFloat(draft.unitPrice),
                    currency: draft.currency,
                    exchangeRate: parseFloat(draft.exchangeRate) || 1,
                    deliveryDays: parseInt(draft.deliveryDays, 10) || 3,
                    paymentTerms: draft.paymentTerms,
                    notes: draft.notes
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر إرسال عرض السعر')
            setFeedback({
                type: 'success',
                text: `تم ${json.updated ? 'تحديث' : 'إرسال'} عرض السعر بنجاح على #RFQ-${String(rfqNumber).padStart(4, '0')} وظهوره لحظياً في نظام المشتريات.`
            })
            await loadPortal(false)
        } catch (err: any) {
            setFeedback({ type: 'error', text: err?.message || 'حدث خطأ أثناء إرسال العرض' })
        } finally {
            setSubmittingRfqId(null)
        }
    }

    const ledgerRows = useMemo(() => {
        if (!data) return []
        const rows: Array<{
            date: string
            kind: 'PURCHASE' | 'DEPOSIT' | 'DIRECT_TRANSFER' | 'PAYMENT'
            ref: string
            description: string
            method: string
            creditToSupplier: number
            debitPaid: number
            foreignLabel?: string
        }> = []

        for (const p of data.purchases) {
            rows.push({
                date: p.createdAt,
                kind: 'PURCHASE',
                ref: p.invoiceNumber || `PO-#${p.id}`,
                description: `فاتورة مشتريات وتوريد (${p.items.length} أصناف) — ${p.branch?.name || ''}`,
                method: p.paymentMethod === 'CREDIT' ? 'آجل' : p.paymentMethod === 'BANK' ? 'تحويل بنكي' : 'نقدي',
                creditToSupplier: Math.round(p.total || 0),
                debitPaid: 0
            })
        }

        for (const d of data.deposits) {
            const rate = d.currency === 'SDG' ? 1 : d.currencyRate || 1
            const localVal = Math.round((d.amount || 0) * rate)
            const isDirect = d.sourceType === 'CUSTOMER_DIRECT_TRANSFER'
            rows.push({
                date: d.date,
                kind: isDirect ? 'DIRECT_TRANSFER' : 'DEPOSIT',
                ref: d.bankRef ? `إشعار #${d.bankRef}` : `دفعة #${d.id}`,
                description: isDirect
                    ? `حوالة عميل مباشرة (${d.customerName || 'عميل'}): ${d.description || ''}`
                    : d.description || 'دفعة مقدمة تحت حساب التوريدات',
                method:
                    d.paymentMethod === 'BANK'
                        ? d.bankName || 'تحويل بنكي'
                        : d.paymentMethod === 'CHEQUE'
                        ? `شيك #${d.chequeNumber || ''}`
                        : 'نقدي',
                creditToSupplier: 0,
                debitPaid: localVal,
                foreignLabel: d.currency !== 'SDG' ? `${Number(d.amount).toLocaleString()} ${d.currency}` : undefined
            })
        }

        for (const e of data.expenses) {
            rows.push({
                date: e.date,
                kind: 'PAYMENT',
                ref: `سند #${e.id}`,
                description: e.description || 'سداد دفعة للمورد',
                method: e.category || 'سداد',
                creditToSupplier: 0,
                debitPaid: Math.round(e.amount || 0)
            })
        }

        return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    }, [data])

    if (loading) {
        return (
            <div className="min-h-screen bg-[#f6f8fa] flex flex-col items-center justify-center gap-3 p-6 font-sans" dir="rtl">
                <Loader2 className="animate-spin text-indigo-700" size={34} />
                <p className="text-xs font-bold text-slate-600">جاري تحميل بوابة الموردين والمصانع الذاتية...</p>
            </div>
        )
    }

    if (error || !data) {
        return (
            <div className="min-h-screen bg-[#f6f8fa] flex items-center justify-center p-6 font-sans" dir="rtl">
                <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-3 shadow-sm">
                    <AlertTriangle size={40} className="mx-auto text-amber-500" />
                    <h1 className="text-lg font-bold text-slate-900">تعذر فتح بوابة المورد</h1>
                    <p className="text-xs text-slate-500 leading-relaxed">
                        {error || 'رابط البوابة غير صالح أو تم تحديثه. يرجى طلب رابط جديد من إدارة المشتريات.'}
                    </p>
                </div>
            </div>
        )
    }

    const { tenant, branch, supplier, summary, purchases, goodsReceipts, rfqs } = data
    const brandColor = tenant.primaryColor && tenant.primaryColor !== '#0f172a' ? tenant.primaryColor : '#1d4ed8'
    const currencySymbol = tenant.baseCurrencySymbol || 'ج.س'
    const adv = summary.advanceBalanceByCurrency || { USD: 0, AED: 0, SDG: 0 }

    return (
        <div className="min-h-screen bg-[#f6f8fa] text-slate-900 font-sans pb-8 print:bg-white print:pb-0" dir="rtl">
            {/* Branded Top Bar */}
            <header className="bg-white border-b border-gray-200 sticky top-0 z-30 print:static print:border-b-2 print:border-slate-900">
                <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        {tenant.logoUrl ? (
                            <img
                                src={tenant.logoUrl}
                                alt={tenant.name}
                                className="w-9 h-9 rounded-lg object-contain border border-gray-200 bg-white p-1"
                            />
                        ) : (
                            <div
                                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-black text-sm shadow-xs"
                                style={{ backgroundColor: brandColor }}
                            >
                                {(tenant.name || 'م').trim()[0]}
                            </div>
                        )}
                        <div>
                            <div className="font-bold text-sm text-slate-900 leading-tight">{tenant.name}</div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-indigo-700 font-bold">
                                    <ShieldCheck size={12} />
                                    <span>بوابة الموردين والمصانع الذاتية (SAP Ariba)</span>
                                </span>
                                {tenant.taxNumber && <span dir="ltr" className="font-mono text-[10px]">TIN: {tenant.taxNumber}</span>}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 print:hidden">
                        <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-gray-200 text-[11px] font-bold text-slate-700">
                            <Building2 size={12} className="text-indigo-600" />
                            <span>{supplier.name}</span>
                        </span>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                        >
                            <Printer size={13} />
                            <span>طباعة كشف الحساب A4</span>
                        </button>
                    </div>
                </div>
            </header>

            <div className="max-w-6xl mx-auto px-4 py-3.5 space-y-3">
                {/* Compact Supplier Identity + 4 KPI Cards */}
                <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <h1 className="text-base sm:text-lg font-black text-slate-900">{supplier.name}</h1>
                            {supplier.company && (
                                <span className="text-xs font-bold text-slate-500 inline-flex items-center gap-1">
                                    <Building2 size={12} />
                                    <span>{supplier.company}</span>
                                </span>
                            )}
                            {supplier.phone && (
                                <span className="text-xs font-mono text-slate-500 inline-flex items-center gap-1" dir="ltr">
                                    <Phone size={12} />
                                    <span>{supplier.phone}</span>
                                </span>
                            )}
                            <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                                <MapPin size={12} />
                                <span>الفرع: {branch.name}</span>
                            </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500">
                            تحديث مباشر: <strong className="text-slate-800">{new Date().toLocaleDateString('ar-SD')}</strong>
                        </span>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                        {/* KPI 1: Net Payable */}
                        <div
                            className={`rounded-xl p-3 border ${
                                summary.remainingBalance > 0
                                    ? 'bg-amber-50/80 border-amber-300'
                                    : summary.remainingBalance < 0
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : 'bg-slate-50 border-gray-200'
                            }`}
                        >
                            <div className="text-[11px] font-bold text-slate-600">
                                {summary.remainingBalance > 0
                                    ? 'صافي المستحق للمورد (له)'
                                    : summary.remainingBalance < 0
                                    ? 'رصيد أمانات لنا عند المورد'
                                    : 'صافي الرصيد المالي'}
                            </div>
                            <div
                                className={`text-base sm:text-lg font-black font-mono mt-0.5 ${
                                    summary.remainingBalance > 0
                                        ? 'text-amber-900'
                                        : summary.remainingBalance < 0
                                        ? 'text-emerald-800'
                                        : 'text-slate-900'
                                }`}
                            >
                                {Math.abs(Math.round(summary.remainingBalance)).toLocaleString()}{' '}
                                <span className="text-[11px] font-sans font-semibold">{currencySymbol}</span>
                            </div>
                        </div>

                        {/* KPI 2: Multi-Currency Advance Balances */}
                        <div className="rounded-xl p-3 bg-emerald-50/40 border border-emerald-200">
                            <div className="text-[11px] font-bold text-emerald-800">الودائع والدفعات المقدمة</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 font-mono text-xs font-black">
                                <span className="px-1.5 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800" dir="ltr">
                                    ${(adv.USD || 0).toLocaleString()} USD
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-white border border-purple-200 text-purple-800" dir="ltr">
                                    {(adv.AED || 0).toLocaleString()} AED
                                </span>
                                {adv.SDG !== 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 text-blue-800">
                                        {adv.SDG.toLocaleString()} {currencySymbol}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* KPI 3: Total Purchases & Goods Receipts */}
                        <div className="rounded-xl p-3 bg-white border border-gray-200">
                            <div className="text-[11px] font-bold text-slate-500">
                                إجمالي التوريدات ({summary.purchasesCount} فاتورة • {summary.goodsReceiptsCount} وارد)
                            </div>
                            <div className="text-base sm:text-lg font-black font-mono text-blue-800 mt-0.5">
                                {summary.totalPurchases.toLocaleString()}{' '}
                                <span className="text-[11px] font-sans font-normal text-slate-400">{currencySymbol}</span>
                            </div>
                        </div>

                        {/* KPI 4: Open RFQs */}
                        <button
                            type="button"
                            onClick={() => setActiveTab('RFQS')}
                            className="rounded-xl p-3 bg-indigo-50/70 hover:bg-indigo-50 border border-indigo-200 text-right transition-colors"
                        >
                            <div className="text-[11px] font-bold text-indigo-800 flex items-center justify-between">
                                <span>طلبات التسعير المفتوحة (RFQ)</span>
                                <Scale size={13} className="text-indigo-600" />
                            </div>
                            <div className="text-base sm:text-lg font-black font-mono text-indigo-900 mt-0.5 flex items-baseline gap-2">
                                <span>{summary.openRfqsCount}</span>
                                <span className="text-[11px] font-sans font-bold text-indigo-700">
                                    منافسة مفتوحة ({summary.submittedQuotesCount} عرض مقدّم)
                                </span>
                            </div>
                        </button>
                    </div>
                </div>

                {/* Live Feedback Banner */}
                {feedback && (
                    <div
                        className={`rounded-xl px-4 py-2.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                            feedback.type === 'success'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            {feedback.type === 'success' ? (
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                            )}
                            <span>{feedback.text}</span>
                        </span>
                        <button
                            type="button"
                            onClick={() => setFeedback(null)}
                            className="text-[11px] underline opacity-80 hover:opacity-100"
                        >
                            إغلاق
                        </button>
                    </div>
                )}

                {/* Tab Switcher */}
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                    {[
                        {
                            id: 'RFQS',
                            label: `طلبات عروض الأسعار المفتوحة (${summary.openRfqsCount})`,
                            icon: Scale,
                            highlight: summary.openRfqsCount > 0
                        },
                        {
                            id: 'LEDGER',
                            label: `كشف الحساب والدفعات (${ledgerRows.length})`,
                            icon: FileSpreadsheet,
                            highlight: false
                        },
                        {
                            id: 'RECEIPTS',
                            label: `المشتريات والوارد المستلم (${purchases.length + goodsReceipts.length})`,
                            icon: PackageCheck,
                            highlight: false
                        }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id as any)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                activeTab === tab.id
                                    ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-50'
                            }`}
                        >
                            <tab.icon size={14} />
                            <span>{tab.label}</span>
                            {tab.highlight && activeTab !== tab.id && (
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            )}
                        </button>
                    ))}
                </div>

                {/* TAB 1: Live SAP Ariba Online RFQ Quote Submission */}
                {activeTab === 'RFQS' && (
                    <div className="space-y-3">
                        {rfqs.length === 0 ? (
                            <div className="bg-white border border-gray-200 rounded-xl py-12 text-center text-xs text-slate-400">
                                لا توجد طلبات عروض أسعار (RFQ) مفتوحة حالياً من {tenant.name}.
                            </div>
                        ) : (
                            rfqs.map(rfq => {
                                const myQuote = rfq.quotes?.[0]
                                const draft = drafts[rfq.id] || {
                                    unitPrice: '',
                                    currency: rfq.currency || 'SDG',
                                    exchangeRate: '1',
                                    deliveryDays: '3',
                                    paymentTerms: 'تحويل بنكي عند الاستلام',
                                    notes: ''
                                }
                                const parsedUnit = parseFloat(draft.unitPrice) || 0
                                const parsedRate = draft.currency === 'SDG' ? 1 : parseFloat(draft.exchangeRate) || 1
                                const previewTotal = Math.round(parsedUnit * rfq.quantity * 100) / 100
                                const previewLocal = Math.round(previewTotal * parsedRate)
                                const isSubmitting = submittingRfqId === rfq.id

                                return (
                                    <div
                                        key={rfq.id}
                                        className="bg-white border border-gray-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3"
                                    >
                                        {/* RFQ Header */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-xs font-black">
                                                    #RFQ-{String(rfq.rfqNumber).padStart(4, '0')}
                                                </span>
                                                <h2 className="text-sm font-black text-slate-900">{rfq.title}</h2>
                                                <span className="px-2 py-0.5 rounded bg-slate-100 border border-gray-200 text-[11px] font-bold text-slate-700">
                                                    {rfq.productName} × <strong className="font-mono">{rfq.quantity}</strong> {rfq.unitLabel}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                {rfq.deadline && (
                                                    <span className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                                                        <Clock size={12} />
                                                        <span>الموعد النهائي: {new Date(rfq.deadline).toLocaleDateString('ar-SD')}</span>
                                                    </span>
                                                )}
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                                        rfq.status === 'OPEN'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : 'bg-blue-50 text-blue-700 border-blue-200'
                                                    }`}
                                                >
                                                    {rfq.status === 'OPEN' ? 'مفتوح للتسعير المباشر' : 'تمت الترسية'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Existing Quote Confirmation Strip */}
                                        {myQuote && (
                                            <div
                                                className={`rounded-lg px-3 py-2 text-xs font-bold border flex flex-wrap items-center justify-between gap-2 ${
                                                    myQuote.isWinner
                                                        ? 'bg-emerald-100/80 border-emerald-400 text-emerald-950'
                                                        : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                                }`}
                                            >
                                                <div className="flex items-center gap-1.5">
                                                    {myQuote.isWinner ? (
                                                        <Award size={15} className="text-emerald-700" />
                                                    ) : (
                                                        <CheckCircle2 size={15} className="text-emerald-600" />
                                                    )}
                                                    <span>
                                                        {myQuote.isWinner
                                                            ? 'مبارك! تمت ترسية هذا الطلب على عرضكم:'
                                                            : 'تم استلام عرض السعر الخاص بكم بنجاح:'}
                                                    </span>
                                                    <span className="font-mono font-black">
                                                        {myQuote.unitPrice.toLocaleString()} {myQuote.currency === 'SDG' ? currencySymbol : myQuote.currency} / وحدة
                                                    </span>
                                                    <span className="text-emerald-700 font-mono">
                                                        (الإجمالي: {myQuote.totalLocal.toLocaleString()} {currencySymbol} • التسليم خلال {myQuote.deliveryDays} يوم)
                                                    </span>
                                                </div>
                                                {rfq.status === 'OPEN' && (
                                                    <span className="text-[10px] text-emerald-700">
                                                        يمكنك تعديل التسعير وإعادة الإرسال قبل الترسية
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {/* Live Online Quote Submission Form (only when OPEN) */}
                                        {rfq.status === 'OPEN' && (
                                            <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3 space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-black text-slate-700 flex items-center gap-1">
                                                        <Sparkles size={12} className="text-indigo-600" />
                                                        <span>
                                                            {myQuote ? 'تحديث عرض السعر المقدّم إلكترونياً' : 'تقديم عرض سعر مباشر (يصل فوراً لإدارة المشتريات)'}
                                                        </span>
                                                    </span>
                                                    {parsedUnit > 0 && (
                                                        <span className="text-[11px] font-mono font-black text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                                                            الإجمالي: {previewLocal.toLocaleString()} {currencySymbol}
                                                            {draft.currency !== 'SDG' ? ` (${previewTotal.toLocaleString()} ${draft.currency})` : ''}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                                                    <div className="col-span-1">
                                                        <label className="block text-[10px] font-bold text-slate-600 mb-1">سعر الوحدة *</label>
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            placeholder="0.00"
                                                            value={draft.unitPrice}
                                                            onChange={e => updateDraft(rfq.id, { unitPrice: e.target.value })}
                                                            className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                                                        />
                                                    </div>

                                                    <div className="col-span-1">
                                                        <label className="block text-[10px] font-bold text-slate-600 mb-1">العملة</label>
                                                        <select
                                                            value={draft.currency}
                                                            onChange={e => updateDraft(rfq.id, { currency: e.target.value })}
                                                            className="w-full h-9 px-2 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                                                        >
                                                            <option value="SDG">{currencySymbol} (محلي)</option>
                                                            <option value="USD">دولار (USD)</option>
                                                            <option value="AED">درهم (AED)</option>
                                                        </select>
                                                    </div>

                                                    {draft.currency !== 'SDG' ? (
                                                        <div className="col-span-1">
                                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">سعر الصرف</label>
                                                            <input
                                                                type="number"
                                                                step="any"
                                                                value={draft.exchangeRate}
                                                                onChange={e => updateDraft(rfq.id, { exchangeRate: e.target.value })}
                                                                className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                                                            />
                                                        </div>
                                                    ) : (
                                                        <div className="col-span-1">
                                                            <label className="block text-[10px] font-bold text-slate-600 mb-1">مدة التوريد (أيام)</label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={draft.deliveryDays}
                                                                onChange={e => updateDraft(rfq.id, { deliveryDays: e.target.value })}
                                                                className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                                                            />
                                                        </div>
                                                    )}

                                                    <div className="col-span-1 sm:col-span-2">
                                                        <label className="block text-[10px] font-bold text-slate-600 mb-1">شروط الدفع وملاحظات التوريد</label>
                                                        <input
                                                            type="text"
                                                            value={draft.paymentTerms}
                                                            onChange={e => updateDraft(rfq.id, { paymentTerms: e.target.value })}
                                                            placeholder="مثال: تحويل بنكي عند الاستلام — شامل الترحيل"
                                                            className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                                                        />
                                                    </div>

                                                    <div className="col-span-2 sm:col-span-1">
                                                        <button
                                                            type="button"
                                                            disabled={isSubmitting}
                                                            onClick={() => handleSubmitQuote(rfq.id, rfq.rfqNumber)}
                                                            className="w-full h-9 px-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                                                        >
                                                            {isSubmitting ? (
                                                                <Loader2 size={14} className="animate-spin" />
                                                            ) : (
                                                                <Send size={13} />
                                                            )}
                                                            <span>{myQuote ? 'تحديث العرض' : 'إرسال العرض'}</span>
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            })
                        )}
                    </div>
                )}

                {/* TAB 2: Account Statement & Deposits Ledger */}
                {activeTab === 'LEDGER' && (
                    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="px-4 py-2.5 border-b border-gray-200 bg-slate-50 flex items-center justify-between">
                            <h2 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                <Wallet size={14} className="text-emerald-600" />
                                <span>كشف الحساب الموحّد — المشتريات، الدفعات المقدمة، وحوالات العملاء المباشرة</span>
                            </h2>
                            <span className="text-[11px] font-mono text-slate-500">{ledgerRows.length} حركة</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="p-2.5">التاريخ</th>
                                        <th className="p-2.5">المرجع</th>
                                        <th className="p-2.5">البيان والتفاصيل</th>
                                        <th className="p-2.5 text-center">الوسيلة</th>
                                        <th className="p-2.5 text-center">توريدات (له)</th>
                                        <th className="p-2.5 text-center">مدفوعات / ودائع (عليه)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {ledgerRows.map((r, idx) => (
                                        <tr
                                            key={idx}
                                            className={`hover:bg-slate-50/70 ${r.kind === 'DIRECT_TRANSFER' ? 'bg-purple-50/40' : ''}`}
                                        >
                                            <td className="p-2.5 font-mono text-slate-500 whitespace-nowrap">
                                                {new Date(r.date).toLocaleDateString('ar-SD')}
                                            </td>
                                            <td className="p-2.5 font-mono font-bold text-indigo-800 whitespace-nowrap">{r.ref}</td>
                                            <td className="p-2.5 font-semibold">
                                                {r.kind === 'DIRECT_TRANSFER' && (
                                                    <span className="inline-block ml-1.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-black">
                                                        حوالة عميل مباشرة
                                                    </span>
                                                )}
                                                {r.description}
                                            </td>
                                            <td className="p-2.5 text-center">
                                                <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold text-slate-600">
                                                    {r.method}
                                                </span>
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-bold text-blue-700">
                                                {r.creditToSupplier > 0 ? `${r.creditToSupplier.toLocaleString()} ${currencySymbol}` : '-'}
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-bold text-emerald-700">
                                                {r.debitPaid > 0 ? (
                                                    <div>
                                                        <div>{r.debitPaid.toLocaleString()} {currencySymbol}</div>
                                                        {r.foreignLabel && (
                                                            <div className="text-[10px] text-emerald-600" dir="ltr">
                                                                ({r.foreignLabel})
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    '-'
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {ledgerRows.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد حركات مالية مسجلة حتى الآن.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* TAB 3: Purchases & Goods Receipts (with Scrap & Variance) */}
                {activeTab === 'RECEIPTS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {/* Purchases List */}
                        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                            <div className="px-4 py-2.5 border-b border-gray-200 bg-slate-50 flex items-center justify-between">
                                <h2 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                    <Receipt size={14} className="text-blue-700" />
                                    <span>فواتير وأوامر الشراء ({purchases.length})</span>
                                </h2>
                            </div>
                            <div className="divide-y divide-gray-100">
                                {purchases.map(p => (
                                    <div key={p.id} className="p-3 space-y-1.5 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-mono font-black text-blue-800">
                                                {p.invoiceNumber || `PO-#${p.id}`}
                                            </span>
                                            <span className="font-mono font-black text-slate-900">
                                                {Math.round(p.total).toLocaleString()} {currencySymbol}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                            {p.items.map(it => (
                                                <span
                                                    key={it.id}
                                                    className="px-2 py-0.5 rounded bg-slate-50 border border-gray-200 text-[11px] font-semibold text-slate-700"
                                                >
                                                    {it.product?.name} × <strong>{it.quantity}</strong>
                                                </span>
                                            ))}
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                                            <span>{new Date(p.createdAt).toLocaleDateString('ar-SD')} • {p.branch?.name}</span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full font-bold ${
                                                    p.receiptStatus === 'RECEIVED'
                                                        ? 'bg-emerald-50 text-emerald-700'
                                                        : 'bg-amber-50 text-amber-800'
                                                }`}
                                            >
                                                {p.receiptStatus === 'RECEIVED' ? 'تم استلام البضاعة' : 'بانتظار الاستلام المخزني'}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                                {purchases.length === 0 && (
                                    <div className="py-10 text-center text-xs text-slate-400">لا توجد فواتير مشتريات مسجلة.</div>
                                )}
                            </div>
                        </div>

                        {/* Goods Receipts & Scrap */}
                        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                            <div className="px-4 py-2.5 border-b border-gray-200 bg-slate-50 flex items-center justify-between">
                                <h2 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                    <Truck size={14} className="text-emerald-700" />
                                    <span>أذونات الوارد المستلم والاسكراب ({goodsReceipts.length})</span>
                                </h2>
                                {summary.totalScrapQty > 0 && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                                        إجمالي الاسكراب: {summary.totalScrapQty}
                                    </span>
                                )}
                            </div>
                            <div className="divide-y divide-gray-100">
                                {goodsReceipts.map(gr => (
                                    <div key={gr.id} className="p-3 space-y-1.5 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-mono font-black text-emerald-800">
                                                وارد #{gr.receiptNumber}
                                            </span>
                                            <span className="text-[11px] text-slate-500 font-mono">
                                                {new Date(gr.receivedAt).toLocaleDateString('ar-SD')}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                                            <span>المخزن: <strong>{gr.warehouseBranch?.name || '-'}</strong></span>
                                            {gr.truckPlate && <span className="font-mono">عربة: {gr.truckPlate}</span>}
                                            {gr.weighbridgeTons > 0 && <span className="font-mono">ميزان: {gr.weighbridgeTons} طن</span>}
                                        </div>
                                        <div className="space-y-1">
                                            {gr.items.map(it => (
                                                <div
                                                    key={it.id}
                                                    className="flex flex-wrap items-center justify-between gap-1 bg-slate-50 border border-gray-200 rounded px-2 py-1 text-[11px]"
                                                >
                                                    <span className="font-bold text-slate-800">{it.productName}</span>
                                                    <div className="flex items-center gap-2 font-mono text-[10px]">
                                                        <span className="text-slate-600">مطلوب: {it.orderedQuantity}</span>
                                                        <span className="text-emerald-700 font-bold">مستلم: {it.receivedQuantity}</span>
                                                        {it.scrapQuantity > 0 && (
                                                            <span className="text-rose-700 font-bold">اسكراب: {it.scrapQuantity}</span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                                {goodsReceipts.length === 0 && (
                                    <div className="py-10 text-center text-xs text-slate-400">لا توجد أذونات وارد مستلم مسجلة.</div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <footer className="text-center text-[11px] text-slate-400 pt-1">
                    {tenant.invoiceFooter ? `${tenant.invoiceFooter} • ` : ''}
                    شبكة الموردين والمصانع الذاتية (SAP Ariba Grade) — نظام ميزان (Mizan ERP)
                </footer>
            </div>
        </div>
    )
}
