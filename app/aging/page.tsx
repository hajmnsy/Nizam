'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import {
    Clock,
    AlertTriangle,
    MessageCircle,
    Download,
    RefreshCw,
    Search,
    Users,
    FileText,
    ShieldAlert,
    Lock,
    Unlock,
    CalendarCheck,
    CheckCircle2,
    Copy,
    Check,
    ExternalLink,
    X,
    Loader2
} from 'lucide-react'
import { buildWhatsAppUrl, formatOverdueReminderText } from '@/lib/whatsapp'
import { downloadExcelCsv } from '@/lib/csvExport'

function buildDunningMessage(params: {
    tenantName: string
    customerName: string
    dunningLevel: number
    amountDue: number
    currencySymbol: string
    invoicesCount: number
    invoiceNumbers: number[]
    portalUrl: string
}) {
    const invList = params.invoiceNumbers.slice(0, 6).map(n => `#${n}`).join('، ')
    const headerByLevel =
        params.dunningLevel >= 4
            ? `إشعار عاجل بخصوص تجميد التسهيلات الائتمانية`
            : params.dunningLevel === 3
            ? `إنذار نهائي لتسوية المديونية المستحقة`
            : params.dunningLevel === 2
            ? `إشعار ثانٍ لتسوية الفواتير الآجلة المستحقة`
            : `تذكير لطيف بموعد سداد الفواتير المستحقة`

    return [
        `السلام عليكم الأستاذ/ ${params.customerName}،`,
        `${headerByLevel} لدى *${params.tenantName}*:`,
        `• إجمالي المستحق حالياً: *${Math.round(params.amountDue).toLocaleString()} ${params.currencySymbol}*`,
        `• عدد الفواتير المفتوحة: ${params.invoicesCount} (${invList})`,
        ``,
        `يمكنكم الاطلاع على كشف الحساب التفصيلي والفواتير مباشرةً عبر بوابة العميل الآمنة:`,
        params.portalUrl,
        ``,
        `نرجو التفضل بالسداد أو إفادتنا بموعد التحويل، وشكراً لتعاونكم الدائم.`
    ].join('\n')
}

export default function AgingFscmWorkbenchPage() {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)
    const [branchFilter, setBranchFilter] = useState('ALL')
    const [levelFilter, setLevelFilter] = useState<'ALL' | 'L1' | 'L23' | 'L4'>('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [activeTab, setActiveTab] = useState<'COLLECTIONS' | 'INVOICES'>('COLLECTIONS')
    const [busyKey, setBusyKey] = useState<string | null>(null)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Dunning WhatsApp Modal
    const [dunningModal, setDunningModal] = useState<{
        customerName: string
        phone: string | null
        dunningLevel: number
        portalUrl: string
        messageText: string
        waUrl: string
        copied: boolean
    } | null>(null)

    // Promise-to-Pay Modal
    const [promiseModal, setPromiseModal] = useState<{
        customerId: number
        customerName: string
        date: string
        note: string
        saving: boolean
    } | null>(null)

    const loadData = useCallback(async (bFilter = branchFilter) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/customers/aging?branchId=${encodeURIComponent(bFilter)}`, { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }, [branchFilter])

    useEffect(() => {
        loadData(branchFilter)
    }, [branchFilter, loadData])

    const filteredCustomers = useMemo(() => {
        const list = data?.customerSummary || []
        const q = searchQuery.trim().toLowerCase()
        return list.filter((c: any) => {
            if (levelFilter === 'L1' && c.dunningLevel !== 1) return false
            if (levelFilter === 'L23' && c.dunningLevel !== 2 && c.dunningLevel !== 3) return false
            if (levelFilter === 'L4' && c.dunningLevel !== 4) return false
            if (q && !String(c.name || '').toLowerCase().includes(q) && !String(c.phone || '').includes(q)) return false
            return true
        })
    }, [data, levelFilter, searchQuery])

    const filteredSales = useMemo(() => {
        const list = data?.sales || []
        const q = searchQuery.trim().toLowerCase()
        return list.filter((s: any) => {
            if (levelFilter === 'L1' && s.bucket !== '0_30') return false
            if (levelFilter === 'L23' && s.bucket !== '31_60' && s.bucket !== '61_90') return false
            if (levelFilter === 'L4' && s.bucket !== '91_PLUS') return false
            if (q && !String(s.customer || '').toLowerCase().includes(q) && !String(s.invoiceNumber || '').includes(q)) {
                return false
            }
            return true
        })
    }, [data, levelFilter, searchQuery])

    const handleTriggerDunning = async (c: any) => {
        if (!c.customerId) {
            setBanner({ type: 'error', text: 'هذا العميل غير مربوط بملف عميل مسجل لإصدار رابط بوابة.' })
            return
        }
        setBusyKey(`DUN:${c.customerId}`)
        setBanner(null)
        try {
            const res = await fetch('/api/customers/aging', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'LOG_DUNNING',
                    customerId: c.customerId,
                    dunningLevel: c.dunningLevel,
                    amountDue: c.liveDebtSDG
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر تجهيز مطالبة التحصيل')
            const origin = typeof window !== 'undefined' ? window.location.origin : ''
            const portalUrl = `${origin}${json.portalPath}`
            const messageText = buildDunningMessage({
                tenantName: data?.tenantName || 'ميزان ERP',
                customerName: c.name,
                dunningLevel: c.dunningLevel,
                amountDue: c.liveDebtSDG,
                currencySymbol: data?.currencySymbol || 'ج.س',
                invoicesCount: c.openInvoicesCount,
                invoiceNumbers: c.invoiceNumbers || [],
                portalUrl
            })
            setDunningModal({
                customerName: c.name,
                phone: json.customerPhone || c.phone || null,
                dunningLevel: c.dunningLevel,
                portalUrl,
                messageText,
                waUrl: buildWhatsAppUrl(json.customerPhone || c.phone || '', messageText),
                copied: false
            })
            await loadData(branchFilter)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ أثناء تجهيز المطالبة' })
        } finally {
            setBusyKey(null)
        }
    }

    const handleSavePromise = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!promiseModal) return
        setPromiseModal(prev => (prev ? { ...prev, saving: true } : null))
        setBanner(null)
        try {
            const res = await fetch('/api/customers/aging', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'PROMISE_TO_PAY',
                    customerId: promiseModal.customerId,
                    promiseToPayDate: promiseModal.date,
                    promiseToPayNote: promiseModal.note
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر حفظ وعد السداد')
            setBanner({
                type: 'success',
                text: `تم تسجيل وعد السداد للعميل (${promiseModal.customerName}) بتاريخ ${promiseModal.date} وتوثيقه في سجل التدقيق.`
            })
            setPromiseModal(null)
            await loadData(branchFilter)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ في الحفظ' })
            setPromiseModal(prev => (prev ? { ...prev, saving: false } : null))
        }
    }

    const handleToggleHold = async (c: any) => {
        if (!c.customerId) return
        setBusyKey(`HOLD:${c.customerId}`)
        setBanner(null)
        try {
            const res = await fetch('/api/customers/aging', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'TOGGLE_CREDIT_HOLD',
                    customerId: c.customerId,
                    creditHold: !c.creditHold
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر تحديث حالة تجميد الائتمان')
            setBanner({
                type: 'success',
                text: !c.creditHold
                    ? `تم تجميد الائتمان (Credit Hold) على العميل (${c.name}) بنجاح.`
                    : `تم فك تجميد الائتمان عن العميل (${c.name}) بنجاح.`
            })
            await loadData(branchFilter)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusyKey(null)
        }
    }

    const handleExportExcel = () => {
        if (activeTab === 'COLLECTIONS') {
            downloadExcelCsv(
                `mizan-fscm-collections-${new Date().toISOString().slice(0, 10)}`,
                ['العميل', 'الهاتف', 'مستوى المطالبة', 'الفواتير المفتوحة', 'أقدم فاتورة (يوم)', 'المستحق بسعر اليوم', 'السقف الائتماني', 'نسبة الاستهلاك %', 'حالة الائتمان', 'وعد السداد'],
                filteredCustomers.map((c: any) => [
                    c.name,
                    c.phone || '-',
                    c.dunningLabel,
                    c.openInvoicesCount,
                    c.maxAgeDays,
                    c.liveDebtSDG,
                    c.creditLimit || 0,
                    c.utilizationPct || 0,
                    c.creditHold ? 'مجمّد' : 'نشط',
                    c.promiseToPayDate ? new Date(c.promiseToPayDate).toISOString().slice(0, 10) : '-'
                ])
            )
            return
        }
        downloadExcelCsv(
            `mizan-fscm-aging-invoices-${new Date().toISOString().slice(0, 10)}`,
            ['رقم الفاتورة', 'العميل', 'الفرع', 'التاريخ', 'العمر (يوم)', 'المتبقي الدفتري', 'المستحق بسعر اليوم', 'فرق التقييم'],
            filteredSales.map((s: any) => [
                `#${s.invoiceNumber}`,
                s.customer,
                s.branch?.name || '-',
                new Date(s.createdAt).toLocaleDateString('ar-SD'),
                s.ageDays,
                s.recordedRemainingSDG,
                s.liveRemainingSDG,
                s.revaluationDiffSDG
            ])
        )
    }

    const summary = data?.summary || {}
    const buckets = data?.buckets || {
        d0_30: { count: 0, amountSDG: 0 },
        d31_60: { count: 0, amountSDG: 0 },
        d61_90: { count: 0, amountSDG: 0 },
        d91_plus: { count: 0, amountSDG: 0 }
    }
    const cur = data?.currencySymbol || 'ج.س'
    const d31_90Count = (buckets.d31_60?.count || 0) + (buckets.d61_90?.count || 0)
    const d31_90Amount = (buckets.d31_60?.amountSDG || 0) + (buckets.d61_90?.amountSDG || 0)

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-rose-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                            <ShieldAlert size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز التحصيل والإنذارات وأعمار الديون (SAP FSCM)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                تصنيف المطالبات (4 مستويات)، إرسال رابط بوابة العميل عبر واتساب، متابعة وعود السداد، وتجميد الائتمان (USD: {(data?.exchangeRates?.usd || 0).toLocaleString()}).
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {(data?.branches?.length || 0) > 1 && (
                            <select
                                value={branchFilter}
                                onChange={e => setBranchFilter(e.target.value)}
                                className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل الفروع</option>
                                {(data?.branches || []).map((b: any) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        )}
                        <button
                            type="button"
                            onClick={handleExportExcel}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                        >
                            <Download size={13} />
                            <span>Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => loadData(branchFilter)}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                        >
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </button>
                    </div>
                </div>

                {banner && (
                    <div
                        className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            {banner.type === 'success' ? (
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                            إغلاق
                        </button>
                    </div>
                )}

                {/* 4 Compact SAP FSCM Dunning Bucket KPI Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <button
                        type="button"
                        onClick={() => setLevelFilter('ALL')}
                        className={`text-right px-3 py-2 rounded-xl border transition-all ${
                            levelFilter === 'ALL' ? 'bg-indigo-50/70 border-indigo-400' : 'bg-white border-gray-200 hover:bg-slate-50'
                        }`}
                    >
                        <div className="text-[11px] font-bold text-indigo-800 truncate">إجمالي الذمم المستحقة (بسعر اليوم)</div>
                        <div className="text-base font-black font-mono text-indigo-950 mt-0.5 leading-tight">
                            {(summary.totalLiveSDG || 0).toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-indigo-600">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">
                            {summary.totalOpenInvoices || 0} فاتورة مفتوحة • وعود سداد: <strong className="text-sky-700">{summary.activePromisesCount || 0}</strong>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setLevelFilter(levelFilter === 'L1' ? 'ALL' : 'L1')}
                        className={`text-right px-3 py-2 rounded-xl border transition-all ${
                            levelFilter === 'L1' ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-gray-200 hover:bg-emerald-50/40'
                        }`}
                    >
                        <div className="text-[11px] font-bold text-emerald-800 truncate">مستوى 1 — تذكير لطيف (0–30 يوم)</div>
                        <div className="text-base font-black font-mono text-emerald-950 mt-0.5 leading-tight">
                            {(buckets.d0_30?.amountSDG || 0).toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-emerald-600">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-emerald-700 mt-0.5">{buckets.d0_30?.count || 0} فاتورة ضمن المهلة</div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setLevelFilter(levelFilter === 'L23' ? 'ALL' : 'L23')}
                        className={`text-right px-3 py-2 rounded-xl border transition-all ${
                            levelFilter === 'L23' ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-200 hover:bg-amber-50/40'
                        }`}
                    >
                        <div className="text-[11px] font-bold text-amber-800 truncate">مستوى 2 و 3 — إنذار (31–90 يوم)</div>
                        <div className="text-base font-black font-mono text-amber-950 mt-0.5 leading-tight">
                            {d31_90Amount.toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-amber-600">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-amber-700 mt-0.5">{d31_90Count} فاتورة تستدعي مطالبة</div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setLevelFilter(levelFilter === 'L4' ? 'ALL' : 'L4')}
                        className={`text-right px-3 py-2 rounded-xl border transition-all ${
                            levelFilter === 'L4' ? 'bg-rose-50 border-rose-400' : 'bg-white border-gray-200 hover:bg-rose-50/40'
                        }`}
                    >
                        <div className="text-[11px] font-bold text-rose-800 truncate">مستوى 4 — متعثر (+90 يوم / تجميد)</div>
                        <div className="text-base font-black font-mono text-rose-950 mt-0.5 leading-tight">
                            {(buckets.d91_plus?.amountSDG || 0).toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-rose-600">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-rose-700 mt-0.5 truncate">
                            مجمّد ائتمانياً: {summary.creditHoldCount || 0} • تجاوز سقف: {summary.overLimitCustomersCount || 0}
                        </div>
                    </button>
                </div>

                {/* Main FSCM Workbench Card */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                    <div className="shrink-0 px-3.5 py-1.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setActiveTab('COLLECTIONS')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'COLLECTIONS'
                                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                }`}
                            >
                                <Users size={13} />
                                <span>مكتب التحصيل والإنذارات ({filteredCustomers.length})</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('INVOICES')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'INVOICES'
                                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                }`}
                            >
                                <FileText size={13} />
                                <span>تفاصيل الفواتير الآجلة ({filteredSales.length})</span>
                            </button>
                        </div>

                        <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2.5 h-8 w-full sm:w-64">
                            <Search size={13} className="text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث بالعميل، الهاتف، أو رقم الفاتورة..."
                                className="w-full text-xs font-bold outline-none bg-transparent text-slate-800"
                            />
                        </div>
                    </div>

                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        {activeTab === 'COLLECTIONS' ? (
                            <table className="w-full text-right border-collapse text-xs">
                                <thead className="bg-slate-100 border-b border-gray-200 text-slate-700 font-bold sticky top-0 z-10">
                                    <tr>
                                        <th className="p-2.5">العميل وحالة التحصيل</th>
                                        <th className="p-2.5 text-center">مستوى المطالبة (Dunning)</th>
                                        <th className="p-2.5 text-center">إجمالي المستحق</th>
                                        <th className="p-2.5 text-center">السقف الائتماني</th>
                                        <th className="p-2.5 text-center">إجراءات SAP FSCM</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 font-bold text-slate-800">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={5} className="py-12 text-center text-slate-400">
                                                جاري تحميل مكتب التحصيل...
                                            </td>
                                        </tr>
                                    ) : filteredCustomers.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="py-12 text-center text-slate-400">
                                                لا توجد مديونيات مفتوحة مطابقة للفلتر المحدد.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredCustomers.map((c: any) => {
                                            const dunBadge =
                                                c.dunningLevel === 4
                                                    ? 'bg-rose-100 text-rose-900 border-rose-300'
                                                    : c.dunningLevel === 3
                                                    ? 'bg-orange-100 text-orange-900 border-orange-300'
                                                    : c.dunningLevel === 2
                                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            return (
                                                <tr key={c.key} className={c.creditHold ? 'bg-rose-50/50' : 'hover:bg-slate-50/80'}>
                                                    <td className="p-2.5">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-black text-slate-900">{c.name}</span>
                                                            {c.creditHold && (
                                                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
                                                                    <Lock size={9} /> مجمّد ائتمانياً
                                                                </span>
                                                            )}
                                                            {c.promiseToPayDate && (
                                                                <span
                                                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-300 text-[10px] font-black"
                                                                    title={c.promiseToPayNote || ''}
                                                                >
                                                                    <CalendarCheck size={10} /> وعد سداد:{' '}
                                                                    {new Date(c.promiseToPayDate).toLocaleDateString('ar-SD')}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                                            {c.phone && <span dir="ltr" className="font-mono">{c.phone}</span>}
                                                            <span>{c.openInvoicesCount} فاتورة مفتوحة</span>
                                                            {c.lastDunnedAt && (
                                                                <span className="text-emerald-700">
                                                                    • آخر مطالبة: {new Date(c.lastDunnedAt).toLocaleDateString('ar-SD')}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="p-2.5 text-center">
                                                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black border ${dunBadge}`}>
                                                            {c.dunningLabel}
                                                        </span>
                                                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                                            أقدم فاتورة: {c.maxAgeDays} يوم
                                                        </div>
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono">
                                                        <div className="font-black text-rose-700 text-sm">
                                                            {Number(c.liveDebtSDG).toLocaleString()} {cur}
                                                        </div>
                                                    </td>
                                                    <td className="p-2.5 text-center w-36">
                                                        {c.creditLimit > 0 ? (
                                                            <div className="space-y-1">
                                                                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                                                    <div
                                                                        className={`h-full ${
                                                                            c.utilizationPct >= 100
                                                                                ? 'bg-rose-600'
                                                                                : c.utilizationPct >= 80
                                                                                ? 'bg-amber-500'
                                                                                : 'bg-emerald-500'
                                                                        }`}
                                                                        style={{ width: `${Math.min(100, c.utilizationPct)}%` }}
                                                                    />
                                                                </div>
                                                                <div className="text-[10px] font-mono text-slate-600">
                                                                    {c.utilizationPct}% من {Number(c.creditLimit).toLocaleString()}
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">غير محدد</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2.5 text-center">
                                                        {c.customerId ? (
                                                            <div className="flex flex-wrap items-center justify-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    disabled={busyKey === `DUN:${c.customerId}`}
                                                                    onClick={() => handleTriggerDunning(c)}
                                                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-xs"
                                                                >
                                                                    {busyKey === `DUN:${c.customerId}` ? (
                                                                        <Loader2 size={12} className="animate-spin" />
                                                                    ) : (
                                                                        <MessageCircle size={12} />
                                                                    )}
                                                                    <span>مطالبة + بوابة</span>
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setPromiseModal({
                                                                            customerId: c.customerId,
                                                                            customerName: c.name,
                                                                            date: c.promiseToPayDate
                                                                                ? new Date(c.promiseToPayDate).toISOString().slice(0, 10)
                                                                                : new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                                                                            note: c.promiseToPayNote || '',
                                                                            saving: false
                                                                        })
                                                                    }
                                                                    className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1"
                                                                >
                                                                    <CalendarCheck size={12} />
                                                                    <span>وعد سداد</span>
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    disabled={busyKey === `HOLD:${c.customerId}`}
                                                                    onClick={() => handleToggleHold(c)}
                                                                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                                        c.creditHold
                                                                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                                                            : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                                                                    }`}
                                                                    title={c.creditHold ? 'فك تجميد الائتمان' : 'تجميد الائتمان (Credit Hold)'}
                                                                >
                                                                    {c.creditHold ? <Unlock size={11} /> : <Lock size={11} />}
                                                                    <span>{c.creditHold ? 'فك التجميد' : 'تجميد'}</span>
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">عميل غير مسجل</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        ) : (
                            <table className="w-full text-right border-collapse text-xs">
                                <thead className="bg-slate-100 border-b border-gray-200 text-slate-700 font-bold sticky top-0 z-10">
                                    <tr>
                                        <th className="p-2.5">الفاتورة والفرع</th>
                                        <th className="p-2.5">العميل</th>
                                        <th className="p-2.5 text-center">التاريخ والعمر</th>
                                        <th className="p-2.5 text-center">المتبقي الدفتري</th>
                                        <th className="p-2.5 text-center">المستحق بسعر اليوم</th>
                                        <th className="p-2.5 text-center">إجراءات التحصيل</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 font-bold text-slate-800">
                                    {filteredSales.map((s: any) => {
                                        const waUrl = buildWhatsAppUrl(
                                            s.customerPhone,
                                            formatOverdueReminderText({
                                                customerName: s.customer,
                                                invoiceNumber: s.invoiceNumber,
                                                daysOverdue: s.ageDays,
                                                currentDueSDG: s.liveRemainingSDG,
                                                currency: s.remainingUSD > 0 ? 'USD' : s.remainingAED > 0 ? 'AED' : 'SDG',
                                                remainingForeign: s.remainingUSD > 0 ? s.remainingUSD : s.remainingAED
                                            })
                                        )
                                        return (
                                            <tr key={s.id} className="hover:bg-slate-50">
                                                <td className="p-2.5">
                                                    <Link href={`/sales/${s.id}`} className="font-mono font-black text-indigo-700 hover:underline">
                                                        #{s.invoiceNumber}
                                                    </Link>
                                                    <div className="text-[10px] text-slate-500">{s.branch?.name}</div>
                                                </td>
                                                <td className="p-2.5 font-black text-slate-900">{s.customer}</td>
                                                <td className="p-2.5 text-center">
                                                    <div className="font-mono text-slate-600">{new Date(s.createdAt).toLocaleDateString('ar-SD')}</div>
                                                    <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-700">
                                                        {s.ageDays} يوم
                                                    </span>
                                                </td>
                                                <td className="p-2.5 text-center font-mono text-slate-600">
                                                    {Number(s.recordedRemainingSDG || 0).toLocaleString()} {cur}
                                                </td>
                                                <td className="p-2.5 text-center font-mono font-black text-rose-700">
                                                    {Number(s.liveRemainingSDG || 0).toLocaleString()} {cur}
                                                </td>
                                                <td className="p-2.5 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Link
                                                            href={`/sales/${s.id}`}
                                                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black"
                                                        >
                                                            تحصيل / سداد
                                                        </Link>
                                                        <a
                                                            href={waUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1"
                                                        >
                                                            <MessageCircle size={12} />
                                                            <span>واتساب</span>
                                                        </a>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>

            {/* WhatsApp Dunning Dispatch + Customer Portal Modal */}
            {dunningModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-lg bg-white border border-gray-200 rounded-2xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                            <div>
                                <h3 className="text-sm font-black text-slate-900">
                                    مطالبة تحصيل جاهزة للإرسال — مستوى {dunningModal.dunningLevel}
                                </h3>
                                <p className="text-[11px] text-slate-500 font-bold">{dunningModal.customerName}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setDunningModal(null)}
                                className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-slate-600 block">نص رسالة المطالبة (متضمّناً رابط كشف الحساب الذاتي)</label>
                            <textarea
                                readOnly
                                rows={7}
                                value={dunningModal.messageText}
                                className="w-full p-3 rounded-xl border border-gray-300 bg-slate-50 text-xs font-medium text-slate-800 leading-relaxed resize-none"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <a
                                href={dunningModal.waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                            >
                                <MessageCircle size={14} />
                                <span>إرسال عبر واتساب</span>
                            </a>
                            <button
                                type="button"
                                onClick={async () => {
                                    await navigator.clipboard.writeText(dunningModal.messageText).catch(() => {})
                                    setDunningModal(prev => (prev ? { ...prev, copied: true } : null))
                                    setTimeout(() => setDunningModal(prev => (prev ? { ...prev, copied: false } : null)), 2000)
                                }}
                                className="py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5"
                            >
                                {dunningModal.copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                                <span>{dunningModal.copied ? 'تم النسخ' : 'نسخ الرسالة'}</span>
                            </button>
                            <a
                                href={dunningModal.portalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-black flex items-center justify-center gap-1.5"
                            >
                                <ExternalLink size={14} />
                                <span>معاينة البوابة</span>
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {/* Promise-to-Pay Modal */}
            {promiseModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <form
                        onSubmit={handleSavePromise}
                        className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-5 shadow-2xl space-y-3.5"
                    >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                            <div>
                                <h3 className="text-sm font-black text-slate-900">تسجيل وعد بالسداد (Promise-to-Pay)</h3>
                                <p className="text-[11px] text-slate-500 font-bold">{promiseModal.customerName}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPromiseModal(null)}
                                className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ السداد الموعود *</label>
                            <input
                                type="date"
                                required
                                value={promiseModal.date}
                                onChange={e => setPromiseModal(prev => (prev ? { ...prev, date: e.target.value } : null))}
                                className="w-full h-10 px-3 rounded-xl border border-gray-300 text-xs font-mono font-bold text-slate-900 outline-none focus:ring-2 focus:ring-sky-500"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات المحصّل / وسيلة التحويل المتوقعة</label>
                            <input
                                type="text"
                                value={promiseModal.note}
                                onChange={e => setPromiseModal(prev => (prev ? { ...prev, note: e.target.value } : null))}
                                placeholder="مثال: وعد بالتحويل عبر بنكك صباح الخميس"
                                className="w-full h-10 px-3 rounded-xl border border-gray-300 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-sky-500"
                            />
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setPromiseModal(null)}
                                className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                                إلغاء
                            </button>
                            <button
                                type="submit"
                                disabled={promiseModal.saving}
                                className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black flex items-center gap-1.5"
                            >
                                {promiseModal.saving && <Loader2 size={13} className="animate-spin" />}
                                <span>حفظ وعد السداد</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </WorkspaceShell>
    )
}
