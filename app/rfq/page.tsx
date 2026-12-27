'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Scale,
    Plus,
    RefreshCw,
    Search,
    Download,
    Trophy,
    CheckCircle2,
    Loader2,
    Trash2,
    X,
    ShoppingBag,
    Clock,
    Sparkles
} from 'lucide-react'

export default function SupplierRfqPage() {
    const { tenant } = useTenant()
    const currencySymbol = tenant?.baseCurrencySymbol || 'ج.س'

    const [loading, setLoading] = useState(true)
    const [rfqs, setRfqs] = useState<any[]>([])
    const [suppliers, setSuppliers] = useState<any[]>([])
    const [products, setProducts] = useState<any[]>([])
    const [rates, setRates] = useState({ usd: 1, aed: 1 })
    const [summary, setSummary] = useState<any>({})
    const [selectedRfqId, setSelectedRfqId] = useState<number | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)
    const [banner, setBanner] = useState<{ type: '' | 'success' | 'error'; text: string; purchaseId?: number | null }>({
        type: '',
        text: ''
    })

    // Create RFQ Modal
    const [showRfqModal, setShowRfqModal] = useState(false)
    const [creatingRfq, setCreatingRfq] = useState(false)
    const [rfqForm, setRfqForm] = useState({
        title: '',
        productId: '',
        productName: '',
        quantity: '20',
        unitLabel: 'طن',
        targetBudget: '',
        deadline: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        notes: ''
    })

    // Add Quote Modal
    const [showQuoteModal, setShowQuoteModal] = useState(false)
    const [savingQuote, setSavingQuote] = useState(false)
    const [quoteForm, setQuoteForm] = useState({
        supplierId: '',
        supplierName: '',
        unitPrice: '',
        currency: 'SDG',
        exchangeRate: '1',
        deliveryDays: '3',
        paymentTerms: 'تحويل بنكي عند الاستلام',
        notes: ''
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/rfq', { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) {
                const list = Array.isArray(data.rfqs) ? data.rfqs : []
                setRfqs(list)
                setSuppliers(Array.isArray(data.suppliers) ? data.suppliers : [])
                setProducts(Array.isArray(data.products) ? data.products : [])
                if (data.rates) setRates(data.rates)
                setSummary(data.summary || {})
                if (list.length > 0 && (!selectedRfqId || !list.some((r: any) => r.id === selectedRfqId))) {
                    setSelectedRfqId(list[0].id)
                }
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredRfqs = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return rfqs
        return rfqs.filter(
            r =>
                (r.title || '').toLowerCase().includes(q) ||
                (r.productName || '').toLowerCase().includes(q) ||
                `rfq-${String(r.rfqNumber).padStart(4, '0')}`.includes(q)
        )
    }, [rfqs, searchQuery])

    const selectedRfq = useMemo(
        () => rfqs.find(r => r.id === selectedRfqId) || filteredRfqs[0] || null,
        [rfqs, filteredRfqs, selectedRfqId]
    )

    const handleCreateRfq = async (e: React.FormEvent) => {
        e.preventDefault()
        setCreatingRfq(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/rfq', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(rfqForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowRfqModal(false)
                setRfqForm({
                    title: '',
                    productId: '',
                    productName: '',
                    quantity: '20',
                    unitLabel: 'طن',
                    targetBudget: '',
                    deadline: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
                    notes: ''
                })
                setSelectedRfqId(data.id)
                setBanner({ type: 'success', text: `تم إنشاء طلب عرض السعر #RFQ-${String(data.rfqNumber).padStart(4, '0')} بنجاح.` })
                await loadAll()
            } else {
                alert(data.error || 'فشل إنشاء الطلب')
            }
        } finally {
            setCreatingRfq(false)
        }
    }

    const handleAddQuote = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedRfq) return
        setSavingQuote(true)
        try {
            const res = await fetch(`/api/rfq/${selectedRfq.id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(quoteForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowQuoteModal(false)
                setQuoteForm({
                    supplierId: '',
                    supplierName: '',
                    unitPrice: '',
                    currency: 'SDG',
                    exchangeRate: '1',
                    deliveryDays: '3',
                    paymentTerms: 'تحويل بنكي عند الاستلام',
                    notes: ''
                })
                await loadAll()
            } else {
                alert(data.error || 'تعذر تسجيل العرض')
            }
        } finally {
            setSavingQuote(false)
        }
    }

    const handleAwardQuote = async (quote: any) => {
        if (!selectedRfq) return
        if (
            !confirm(
                `ترسية طلب عرض السعر #RFQ-${String(selectedRfq.rfqNumber).padStart(4, '0')} لصالح (${quote.supplierName}) بمبلغ ${Math.round(quote.totalLocal).toLocaleString()} ${currencySymbol} وإصدار أمر شراء (PO) تلقائياً؟`
            )
        ) {
            return
        }
        setBusyId(`aw-${quote.id}`)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch(`/api/rfq/${selectedRfq.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'AWARD', quoteId: quote.id, createPurchaseOrder: true })
            })
            const data = await res.json()
            if (res.ok) {
                setBanner({
                    type: 'success',
                    text: `تمت الترسية لصالح (${quote.supplierName})${
                        data.convertedPurchaseId ? ` وإصدار أمر شراء #${data.convertedPurchaseId} جاهز للمطابقة والاستلام!` : ' بنجاح!'
                    }`,
                    purchaseId: data.convertedPurchaseId
                })
                await loadAll()
            } else {
                alert(data.error || 'تعذر تنفيذ الترسية')
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteRfq = async (rfq: any) => {
        if (!confirm(`حذف طلب عرض السعر #RFQ-${String(rfq.rfqNumber).padStart(4, '0')}؟`)) return
        const res = await fetch(`/api/rfq/${rfq.id}`, { method: 'DELETE' })
        if (res.ok) {
            setSelectedRfqId(null)
            await loadAll()
        }
    }

    const handleExportExcel = () => {
        const rows: any[] = []
        for (const r of rfqs) {
            for (const q of r.quotes || []) {
                rows.push([
                    `RFQ-${String(r.rfqNumber).padStart(4, '0')}`,
                    r.title,
                    r.productName,
                    r.quantity,
                    q.supplierName,
                    q.unitPrice,
                    q.currency,
                    q.totalLocal,
                    q.deliveryDays,
                    q.paymentTerms || '',
                    q.isWinner ? 'فائز / تمت الترسية' : r.status
                ])
            }
        }
        downloadExcelCsv(
            `مقارنة-عروض-الموردين-RFQ.csv`,
            ['رقم RFQ', 'العنوان', 'الصنف', 'الكمية', 'المورد', 'سعر الوحدة', 'العملة', 'الإجمالي بالعملة الأساسية', 'مدة التوريد (أيام)', 'شروط السداد', 'الحالة'],
            rows
        )
    }

    const selectedQuotes = selectedRfq?.quotes || []
    const highestQuoteLocal = selectedQuotes.length >= 2 ? Math.max(...selectedQuotes.map((q: any) => q.totalLocal || 0)) : 0
    const lowestQuoteLocal = selectedQuotes.length >= 1 ? Math.min(...selectedQuotes.map((q: any) => q.totalLocal || 0)) : 0

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                            <Scale size={15} />
                        </div>
                        <div>
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                طلبات عروض الأسعار ومقارنة الموردين (SAP MM RFQ)
                            </h1>
                            <p className="text-[10px] text-slate-500 hidden sm:block">
                                مقارنة عروض الموردين المتنافسة، تمييز أقل سعر تلقائياً، والترسية الفورية مع إصدار أمر شراء (PO)
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button onClick={handleExportExcel} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Download size={13} />
                            <span>Excel</span>
                        </Button>
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                        <Button onClick={() => setShowRfqModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                            <Plus size={13} />
                            <span>طلب عرض سعر (RFQ)</span>
                        </Button>
                    </div>
                </div>

                {banner.text && (
                    <div className="shrink-0 px-3 py-1.5 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span>{banner.text}</span>
                            {banner.purchaseId && (
                                <Link href="/purchases" className="underline text-blue-700 font-black">
                                    عرض أمر الشراء في المشتريات ⬅
                                </Link>
                            )}
                        </div>
                        <button onClick={() => setBanner({ type: '', text: '' })}><X size={14} /></button>
                    </div>
                )}

                {/* Compact 5-Card KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">طلبات مفتوحة</span>
                        <span className="text-lg font-black font-mono text-amber-700">{summary.openCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">تمت الترسية (PO)</span>
                        <span className="text-lg font-black font-mono text-emerald-800">{summary.awardedCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">العروض المستلمة</span>
                        <span className="text-lg font-black font-mono text-blue-900">{summary.totalQuotesReceived || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-emerald-600 rounded-xl flex items-center justify-between col-span-2">
                        <div>
                            <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                                <Sparkles size={12} />
                                <span>الوفورات المحققة من المقارنة (Procurement Savings)</span>
                            </div>
                            <div className="text-[10px] text-slate-400">الفرق بين أعلى عرض وأفضل عرض فائز</div>
                        </div>
                        <span className="text-base font-black font-mono text-emerald-800">
                            {(summary.estimatedSavingsLocal || 0).toLocaleString()}{' '}
                            <span className="text-[10px] font-sans font-normal text-slate-400">{currencySymbol}</span>
                        </span>
                    </div>
                </div>

                {/* Split Master-Detail Comparison Workbench */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                    {/* Right Master List (5 cols) */}
                    <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl flex flex-col min-h-0 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="shrink-0 p-2.5 border-b border-gray-200 bg-slate-50/70">
                            <div className="relative">
                                <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    placeholder="بحث بطلب عرض السعر أو الصنف..."
                                    className="w-full h-8 pr-8 pl-2.5 text-xs font-medium border border-gray-200 rounded-lg bg-white outline-none"
                                />
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100">
                            {loading ? (
                                <div className="py-12 flex justify-center"><Loader2 className="animate-spin text-blue-700" size={26} /></div>
                            ) : (
                                filteredRfqs.map(r => {
                                    const active = selectedRfq?.id === r.id
                                    const best = r.quotes?.length > 0 ? Math.min(...r.quotes.map((q: any) => q.totalLocal || 0)) : 0
                                    return (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => setSelectedRfqId(r.id)}
                                            className={`w-full text-right p-3 transition-colors space-y-1 ${
                                                active ? 'bg-blue-50/70 border-r-2 border-r-blue-700' : 'hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono font-black text-xs text-blue-800">
                                                    #RFQ-{String(r.rfqNumber).padStart(4, '0')}
                                                </span>
                                                <span
                                                    className={`px-2 py-0.2 rounded-full text-[10px] font-bold border ${
                                                        r.status === 'AWARDED'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : r.status === 'OPEN'
                                                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                            : 'bg-slate-100 text-slate-500 border-slate-200'
                                                    }`}
                                                >
                                                    {r.status === 'AWARDED' ? 'تمت الترسية' : r.status === 'OPEN' ? 'مفتوح للمنافسة' : 'ملغى'}
                                                </span>
                                            </div>
                                            <div className="font-bold text-xs text-slate-900 truncate">{r.title}</div>
                                            <div className="text-[11px] text-slate-500 flex items-center justify-between">
                                                <span>{r.productName} ({r.quantity} {r.unitLabel})</span>
                                                <span className="font-mono font-bold text-slate-700">{r.quotes?.length || 0} عروض</span>
                                            </div>
                                            {best > 0 && (
                                                <div className="text-[10px] font-mono font-bold text-emerald-700">
                                                    أقل عرض: {Math.round(best).toLocaleString()} {currencySymbol}
                                                </div>
                                            )}
                                        </button>
                                    )
                                })
                            )}
                            {!loading && filteredRfqs.length === 0 && (
                                <div className="py-12 text-center text-xs text-slate-400">لا توجد طلبات عروض أسعار بعد.</div>
                            )}
                        </div>
                    </div>

                    {/* Left Detail Quote Comparison Matrix (8 cols) */}
                    <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl flex flex-col min-h-0 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        {selectedRfq ? (
                            <>
                                <div className="shrink-0 px-4 py-3 border-b border-gray-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono font-black text-sm text-blue-800">
                                                #RFQ-{String(selectedRfq.rfqNumber).padStart(4, '0')}
                                            </span>
                                            <h2 className="font-bold text-sm text-slate-900">{selectedRfq.title}</h2>
                                        </div>
                                        <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                            <span>الصنف: <strong>{selectedRfq.productName}</strong></span>
                                            <span>الكمية: <strong className="font-mono">{selectedRfq.quantity} {selectedRfq.unitLabel}</strong></span>
                                            {selectedRfq.targetBudget > 0 && (
                                                <span>الميزانية المستهدفة: <strong className="font-mono">{Math.round(selectedRfq.targetBudget).toLocaleString()}</strong></span>
                                            )}
                                            {selectedRfq.deadline && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Clock size={11} />
                                                    آخر موعد: {new Date(selectedRfq.deadline).toLocaleDateString('ar-SD')}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        {selectedRfq.status === 'OPEN' && (
                                            <>
                                                <Button onClick={() => setShowQuoteModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                                                    <Plus size={13} />
                                                    <span>إضافة عرض مورد</span>
                                                </Button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteRfq(selectedRfq)}
                                                    className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200"
                                                    title="حذف الطلب"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            </>
                                        )}
                                        {selectedRfq.convertedPurchaseId && (
                                            <Link
                                                href="/purchases"
                                                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1"
                                            >
                                                <ShoppingBag size={13} />
                                                <span>أمر الشراء #{selectedRfq.convertedPurchaseId}</span>
                                            </Link>
                                        )}
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                            <tr>
                                                <th className="px-3 py-2.5">المورد والمصنع</th>
                                                <th className="px-3 py-2.5 text-center">سعر الوحدة</th>
                                                <th className="px-3 py-2.5 text-center">الإجمالي المعادل ({currencySymbol})</th>
                                                <th className="px-3 py-2.5 text-center">مدة التوريد</th>
                                                <th className="px-3 py-2.5">شروط السداد</th>
                                                <th className="px-3 py-2.5 text-center">قرار الترسية</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {selectedQuotes.map((q: any) => {
                                                const isBestPrice = q.totalLocal === lowestQuoteLocal && selectedQuotes.length >= 2
                                                const savingVsHighest = highestQuoteLocal > q.totalLocal ? highestQuoteLocal - q.totalLocal : 0
                                                return (
                                                    <tr
                                                        key={q.id}
                                                        className={
                                                            q.isWinner
                                                                ? 'bg-emerald-50/70'
                                                                : isBestPrice
                                                                ? 'bg-blue-50/35'
                                                                : 'hover:bg-slate-50'
                                                        }
                                                    >
                                                        <td className="px-3 py-2.5">
                                                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                                <span>{q.supplierName}</span>
                                                                {isBestPrice && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 text-[9px] font-black inline-flex items-center gap-0.5">
                                                                        <Trophy size={9} />
                                                                        <span>أقل سعر</span>
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {q.notes && <div className="text-[10px] text-slate-500 mt-0.5">{q.notes}</div>}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-center font-mono">
                                                            <div className="font-bold">{Number(q.unitPrice).toLocaleString()} {q.currency}</div>
                                                            {q.currency !== 'SDG' && (
                                                                <div className="text-[10px] text-slate-400">صرف: {q.exchangeRate}</div>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-center font-mono">
                                                            <div className="font-black text-slate-900">
                                                                {Math.round(q.totalLocal).toLocaleString()}
                                                            </div>
                                                            {savingVsHighest > 0 && (
                                                                <div className="text-[10px] font-bold text-emerald-700">
                                                                    وفر {Math.round(savingVsHighest).toLocaleString()}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-700">
                                                            {q.deliveryDays} أيام
                                                        </td>
                                                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                                                            {q.paymentTerms || '-'}
                                                        </td>
                                                        <td className="px-3 py-2.5 text-center">
                                                            {q.isWinner ? (
                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold">
                                                                    <CheckCircle2 size={11} />
                                                                    <span>العرض الفائز</span>
                                                                </span>
                                                            ) : selectedRfq.status === 'OPEN' ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={busyId === `aw-${q.id}`}
                                                                    onClick={() => handleAwardQuote(q)}
                                                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                                                >
                                                                    <Trophy size={11} />
                                                                    <span>ترسية وإصدار PO</span>
                                                                </button>
                                                            ) : (
                                                                <span className="text-[10px] text-slate-400">غير مختار</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                            {selectedQuotes.length === 0 && (
                                                <tr>
                                                    <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                        لم يتم تسجيل أي عروض موردين لهذا الطلب بعد. اضغط «إضافة عرض مورد» للمقارنة.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        ) : (
                            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                                اختر طلب عرض سعر من القائمة أو أنشئ طلباً جديداً.
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Modal 1: Create RFQ */}
            {showRfqModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-lg bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Scale className="text-blue-700" size={18} />
                                <span>إنشاء طلب عرض سعر جديد (RFQ)</span>
                            </h3>
                            <button onClick={() => setShowRfqModal(false)}><X size={18} /></button>
                        </div>

                        <form onSubmit={handleCreateRfq} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">عنوان طلب الشراء / المناقصة *</label>
                                <Input
                                    required
                                    value={rfqForm.title}
                                    onChange={e => setRfqForm(p => ({ ...p, title: e.target.value }))}
                                    placeholder="مثال: توريد 30 طن حديد تسليح 12 ملم للموسم الجديد"
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ربط بصنف من المخزن (لإصدار PO آلياً)</label>
                                    <select
                                        value={rfqForm.productId}
                                        onChange={e => {
                                            const pr = products.find(x => String(x.id) === e.target.value)
                                            setRfqForm(p => ({
                                                ...p,
                                                productId: e.target.value,
                                                productName: pr ? pr.name : p.productName
                                            }))
                                        }}
                                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="">اختر الصنف...</option>
                                        {products.map(pr => (
                                            <option key={pr.id} value={pr.id}>{pr.name} — ({pr.branch?.name})</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم الصنف *</label>
                                    <Input
                                        required
                                        value={rfqForm.productName}
                                        onChange={e => setRfqForm(p => ({ ...p, productName: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الكمية المطلوبة *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={rfqForm.quantity}
                                        onChange={e => setRfqForm(p => ({ ...p, quantity: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الميزانية المستهدفة ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={rfqForm.targetBudget}
                                        onChange={e => setRfqForm(p => ({ ...p, targetBudget: e.target.value }))}
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowRfqModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creatingRfq} variant="primary">
                                    {creatingRfq ? 'جاري الإنشاء...' : 'إنشاء الطلب'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Modal 2: Add Supplier Quote */}
            {showQuoteModal && selectedRfq && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900">
                                إضافة عرض مورد لـ #RFQ-{String(selectedRfq.rfqNumber).padStart(4, '0')}
                            </h3>
                            <button onClick={() => setShowQuoteModal(false)}><X size={18} /></button>
                        </div>

                        <form onSubmit={handleAddQuote} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اختيار مورد مسجل</label>
                                <select
                                    value={quoteForm.supplierId}
                                    onChange={e => {
                                        const s = suppliers.find(x => String(x.id) === e.target.value)
                                        setQuoteForm(p => ({ ...p, supplierId: e.target.value, supplierName: s ? s.name : p.supplierName }))
                                    }}
                                    className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                                >
                                    <option value="">مورد خارجي / جديد</option>
                                    {suppliers.map(s => (
                                        <option key={s.id} value={s.id}>{s.name} {s.company ? `— ${s.company}` : ''}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اسم المورد / المصنع *</label>
                                <Input
                                    required
                                    value={quoteForm.supplierName}
                                    onChange={e => setQuoteForm(p => ({ ...p, supplierName: e.target.value }))}
                                />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">سعر الوحدة *</label>
                                    <Input
                                        type="number"
                                        min="0.01"
                                        step="any"
                                        required
                                        value={quoteForm.unitPrice}
                                        onChange={e => setQuoteForm(p => ({ ...p, unitPrice: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">العملة</label>
                                    <select
                                        value={quoteForm.currency}
                                        onChange={e => {
                                            const c = e.target.value
                                            setQuoteForm(p => ({
                                                ...p,
                                                currency: c,
                                                exchangeRate: c === 'USD' ? String(rates.usd) : c === 'AED' ? String(rates.aed) : '1'
                                            }))
                                        }}
                                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="SDG">SDG</option>
                                        <option value="USD">USD</option>
                                        <option value="AED">AED</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">سعر الصرف</label>
                                    <Input
                                        type="number"
                                        step="any"
                                        disabled={quoteForm.currency === 'SDG'}
                                        value={quoteForm.exchangeRate}
                                        onChange={e => setQuoteForm(p => ({ ...p, exchangeRate: e.target.value }))}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">مدة التوريد (أيام)</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={quoteForm.deliveryDays}
                                        onChange={e => setQuoteForm(p => ({ ...p, deliveryDays: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">شروط السداد</label>
                                    <Input
                                        value={quoteForm.paymentTerms}
                                        onChange={e => setQuoteForm(p => ({ ...p, paymentTerms: e.target.value }))}
                                    />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowQuoteModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={savingQuote} variant="primary">
                                    {savingQuote ? 'جاري الحفظ...' : 'إضافة العرض للمقارنة'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
