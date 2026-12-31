'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    PieChart,
    RefreshCw,
    Download,
    TrendingUp,
    Award,
    AlertTriangle,
    Package,
    Users,
    Layers,
    Building2,
    Search,
    Loader2,
    Crown
} from 'lucide-react'

interface ProductProfitRow {
    productId: number
    sku?: string | null
    productName: string
    categoryName: string
    unitsSold: number
    revenue: number
    cogs: number
    grossProfit: number
    marginPct: number
    avgUnitPrice: number
    avgUnitCost: number
    invoicesCount: number
    revenueSharePct: number
    cumulativeSharePct: number
    abcClass: 'A' | 'B' | 'C'
    isLowMargin: boolean
}

interface CustomerProfitRow {
    customerKey: string
    customerId: number | null
    customerName: string
    invoicesCount: number
    unitsSold: number
    revenue: number
    cogs: number
    grossProfit: number
    marginPct: number
    avgOrderValue: number
    revenueSharePct: number
    cumulativeSharePct: number
    abcClass: 'A' | 'B' | 'C'
    isLowMargin: boolean
}

interface CategoryProfitRow {
    categoryName: string
    skuCount: number
    unitsSold: number
    revenue: number
    cogs: number
    grossProfit: number
    marginPct: number
    sharePct: number
}

interface BranchProfitRow {
    branchId: number
    branchName: string
    invoicesCount: number
    revenue: number
    returns: number
    netRevenue: number
    cogs: number
    grossProfit: number
    grossMarginPct: number
    opex: number
    netContribution: number
    netMarginPct: number
}

interface ProfitabilityData {
    branches: Array<{ id: number; name: string; code: string }>
    currencySymbol: string
    minMarginThreshold: number
    summary: {
        grossRevenue: number
        totalReturns: number
        netRevenue: number
        totalCogs: number
        grossProfit: number
        grossMarginPct: number
        totalOpex: number
        netOperatingContribution: number
        salesCount: number
        productsAnalyzed: number
        customersAnalyzed: number
        lowMarginProductsCount: number
        abc: {
            A: { count: number; revenue: number; grossProfit: number; revenuePct: number }
            B: { count: number; revenue: number; grossProfit: number; revenuePct: number }
            C: { count: number; revenue: number; grossProfit: number; revenuePct: number }
        }
        topStarProduct?: { name: string; grossProfit: number; marginPct: number } | null
        topStarCustomer?: { name: string; grossProfit: number; marginPct: number } | null
    }
    products: ProductProfitRow[]
    customers: CustomerProfitRow[]
    categories: CategoryProfitRow[]
    branchesProfitability: BranchProfitRow[]
}

const ABC_BADGE: Record<'A' | 'B' | 'C', string> = {
    A: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    B: 'bg-blue-100 text-blue-900 border-blue-300',
    C: 'bg-slate-100 text-slate-700 border-slate-300'
}

export default function ProfitabilityPage() {
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState<ProfitabilityData | null>(null)
    const [branchId, setBranchId] = useState('ALL')
    const [period, setPeriod] = useState<'ALL' | '30D' | '90D' | 'YTD'>('ALL')
    const [activeTab, setActiveTab] = useState<'PRODUCTS' | 'CUSTOMERS' | 'CATEGORIES' | 'BRANCHES'>('PRODUCTS')
    const [abcFilter, setAbcFilter] = useState<'ALL' | 'A' | 'B' | 'C' | 'LOW_MARGIN'>('ALL')
    const [search, setSearch] = useState('')

    const fetchData = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch(`/api/profitability?branchId=${encodeURIComponent(branchId)}&period=${encodeURIComponent(period)}`, {
                cache: 'no-store'
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر تحميل تحليل الربحية')
            setData(json)
        } catch (err: any) {
            setError(err?.message || 'حدث خطأ في الاتصال')
        } finally {
            setLoading(false)
        }
    }, [branchId, period])

    useEffect(() => {
        fetchData()
    }, [fetchData])

    const filteredProducts = useMemo(() => {
        if (!data) return []
        const q = search.trim().toLowerCase()
        return data.products.filter(p => {
            if (abcFilter === 'LOW_MARGIN' && !p.isLowMargin) return false
            if ((abcFilter === 'A' || abcFilter === 'B' || abcFilter === 'C') && p.abcClass !== abcFilter) return false
            if (q && !p.productName.toLowerCase().includes(q) && !p.categoryName.toLowerCase().includes(q)) return false
            return true
        })
    }, [data, abcFilter, search])

    const filteredCustomers = useMemo(() => {
        if (!data) return []
        const q = search.trim().toLowerCase()
        return data.customers.filter(c => {
            if (abcFilter === 'LOW_MARGIN' && !c.isLowMargin) return false
            if ((abcFilter === 'A' || abcFilter === 'B' || abcFilter === 'C') && c.abcClass !== abcFilter) return false
            if (q && !c.customerName.toLowerCase().includes(q)) return false
            return true
        })
    }, [data, abcFilter, search])

    const handleExportCsv = () => {
        if (!data) return
        if (activeTab === 'PRODUCTS') {
            downloadExcelCsv(
                `mizan-copa-products-${period.toLowerCase()}`,
                ['التصنيف ABC', 'الصنف', 'الفئة', 'الكمية المباعة', 'الإيرادات', 'التكلفة COGS', 'مجمل الربح', 'هامش الربح %', 'الحصة %'],
                filteredProducts.map(p => [
                    p.abcClass,
                    p.productName,
                    p.categoryName,
                    p.unitsSold,
                    p.revenue,
                    p.cogs,
                    p.grossProfit,
                    p.marginPct,
                    p.revenueSharePct
                ])
            )
        } else if (activeTab === 'CUSTOMERS') {
            downloadExcelCsv(
                `mizan-copa-customers-${period.toLowerCase()}`,
                ['التصنيف ABC', 'العميل', 'عدد الفواتير', 'الإيرادات', 'التكلفة COGS', 'مجمل الربح', 'هامش الربح %', 'متوسط الفاتورة'],
                filteredCustomers.map(c => [
                    c.abcClass,
                    c.customerName,
                    c.invoicesCount,
                    c.revenue,
                    c.cogs,
                    c.grossProfit,
                    c.marginPct,
                    c.avgOrderValue
                ])
            )
        } else if (activeTab === 'CATEGORIES') {
            downloadExcelCsv(
                'mizan-copa-categories',
                ['الفئة', 'عدد الأصناف', 'الوحدات', 'الإيرادات', 'التكلفة COGS', 'مجمل الربح', 'الهامش %', 'الحصة %'],
                data.categories.map(c => [c.categoryName, c.skuCount, c.unitsSold, c.revenue, c.cogs, c.grossProfit, c.marginPct, c.sharePct])
            )
        } else {
            downloadExcelCsv(
                'mizan-copa-branches',
                ['الفرع', 'الفواتير', 'صافي المبيعات', 'التكلفة COGS', 'مجمل الربح', 'المصاريف التشغيلية', 'صافي مساهمة الفرع', 'صافي الهامش %'],
                data.branchesProfitability.map(b => [
                    b.branchName,
                    b.invoicesCount,
                    b.netRevenue,
                    b.cogs,
                    b.grossProfit,
                    b.opex,
                    b.netContribution,
                    b.netMarginPct
                ])
            )
        }
    }

    const cur = data?.currencySymbol || 'ج.س'

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header + Period & Branch Controls */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-emerald-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <PieChart size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز تحليل الربحية وتصنيف ABC (SAP CO-PA)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                تحليل هوامش المساهمة الحقيقية لكل صنف وعميل وفئة وفرع وفق قاعدة باريتو 80/20 وتكلفة الـ Landed Cost.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex rounded-lg border border-gray-200 bg-slate-50 p-0.5">
                            {[
                                { id: 'ALL', label: 'الكل' },
                                { id: '30D', label: '30 يوم' },
                                { id: '90D', label: '90 يوم' },
                                { id: 'YTD', label: 'هذا العام' }
                            ].map(p => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setPeriod(p.id as any)}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                        period === p.id ? 'bg-emerald-700 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>

                        <select
                            value={branchId}
                            onChange={e => setBranchId(e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                            <option value="ALL">كل الفروع (موحد)</option>
                            {(data?.branches || []).map(b => (
                                <option key={b.id} value={String(b.id)}>
                                    {b.name}
                                </option>
                            ))}
                        </select>

                        <button
                            type="button"
                            onClick={handleExportCsv}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                        >
                            <Download size={13} />
                            <span>Excel</span>
                        </button>

                        <button
                            type="button"
                            onClick={fetchData}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                        >
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </button>
                    </div>
                </div>

                {loading && !data ? (
                    <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl py-16 flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-500">
                        <Loader2 size={28} className="animate-spin text-emerald-600" />
                        <span>جاري تحليل الهوامش وتصنيف ABC متعدد الأبعاد (SAP CO-PA)...</span>
                    </div>
                ) : error ? (
                    <div className="shrink-0 bg-white border border-rose-200 rounded-xl p-6 text-center text-xs font-bold text-rose-700">
                        {error}
                    </div>
                ) : data ? (
                    <>
                        {/* 4 Compact CO-PA KPI Cards */}
                        <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                            <div className="bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                                    <span className="truncate">صافي المبيعات المحللة ({data.summary.salesCount} فاتورة)</span>
                                    <TrendingUp size={13} className="text-blue-600 shrink-0" />
                                </div>
                                <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                                    {data.summary.netRevenue.toLocaleString()}{' '}
                                    <span className="text-[10.5px] font-sans font-semibold text-slate-400">{cur}</span>
                                </div>
                                <div className="text-[10px] font-mono font-bold text-slate-500 mt-0.5 truncate">
                                    تكلفة المبيعات (COGS): {data.summary.totalCogs.toLocaleString()} {cur}
                                </div>
                            </div>

                            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
                                    <span className="truncate">مجمل الربح وهامش المساهمة</span>
                                    <Award size={13} className="text-emerald-700 shrink-0" />
                                </div>
                                <div className="text-base font-black font-mono text-emerald-900 mt-0.5 leading-tight flex items-baseline gap-2">
                                    <span>{data.summary.grossProfit.toLocaleString()}</span>
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-200/80 text-emerald-950 text-[10px] font-black">
                                        {data.summary.grossMarginPct}%
                                    </span>
                                </div>
                                <div className="text-[10px] font-mono font-bold text-emerald-700 mt-0.5 truncate">
                                    صافي المساهمة بعد التشغيل: {data.summary.netOperatingContribution.toLocaleString()} {cur}
                                </div>
                            </div>

                            <div className="bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                                    <span className="truncate">تركّز فئة A (باريتو 80/20)</span>
                                    <Crown size={13} className="text-indigo-600 shrink-0" />
                                </div>
                                <div className="text-base font-black font-mono text-indigo-900 mt-0.5 leading-tight flex items-baseline gap-2">
                                    <span>{data.summary.abc.A.revenuePct}%</span>
                                    <span className="text-[10.5px] font-sans font-bold text-slate-500 truncate">
                                        من الإيرادات ({data.summary.abc.A.count} أصناف)
                                    </span>
                                </div>
                                <div className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">
                                    النجم الأربح: <strong className="text-slate-800">{data.summary.topStarProduct?.name || '-'}</strong>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('PRODUCTS')
                                    setAbcFilter(data.summary.lowMarginProductsCount > 0 ? 'LOW_MARGIN' : 'ALL')
                                }}
                                className={`rounded-xl px-3 py-2 border text-right shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors ${
                                    data.summary.lowMarginProductsCount > 0
                                        ? 'bg-amber-50/70 hover:bg-amber-50 border-amber-300'
                                        : 'bg-white hover:bg-slate-50 border-gray-200'
                                }`}
                            >
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                                    <span className="truncate">رادار الهوامش المنخفضة (&lt; {data.minMarginThreshold}%)</span>
                                    <AlertTriangle size={13} className={`shrink-0 ${data.summary.lowMarginProductsCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
                                </div>
                                <div
                                    className={`text-base font-black font-mono mt-0.5 leading-tight truncate ${
                                        data.summary.lowMarginProductsCount > 0 ? 'text-amber-900' : 'text-emerald-700'
                                    }`}
                                >
                                    {data.summary.lowMarginProductsCount}{' '}
                                    <span className="text-[10.5px] font-sans font-bold">
                                        {data.summary.lowMarginProductsCount > 0 ? 'صنف بحاجة لمراجعة السعر' : 'جميع الهوامش صحية'}
                                    </span>
                                </div>
                                <div className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">
                                    أعلى عميل ربحاً: <strong className="text-slate-800">{data.summary.topStarCustomer?.name || '-'}</strong>
                                </div>
                            </button>
                        </div>

                        {/* Compact Visual ABC Pareto Strip */}
                        <div className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center gap-3">
                            <span className="text-[11px] font-black text-slate-700 shrink-0">توزيع باريتو ABC:</span>
                            <div className="flex-1 min-w-[200px] h-3.5 rounded-full bg-slate-100 overflow-hidden flex">
                                <div
                                    className="bg-emerald-600 h-full transition-all"
                                    style={{ width: `${Math.max(0, data.summary.abc.A.revenuePct)}%` }}
                                    title={`فئة A: ${data.summary.abc.A.revenuePct}%`}
                                />
                                <div
                                    className="bg-blue-600 h-full transition-all"
                                    style={{ width: `${Math.max(0, data.summary.abc.B.revenuePct)}%` }}
                                    title={`فئة B: ${data.summary.abc.B.revenuePct}%`}
                                />
                                <div
                                    className="bg-slate-400 h-full transition-all"
                                    style={{ width: `${Math.max(0, data.summary.abc.C.revenuePct)}%` }}
                                    title={`فئة C: ${data.summary.abc.C.revenuePct}%`}
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                                <span className="flex items-center gap-1 text-emerald-800">
                                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                                    فئة A ({data.summary.abc.A.count}): {data.summary.abc.A.revenuePct}%
                                </span>
                                <span className="flex items-center gap-1 text-blue-800">
                                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                                    فئة B ({data.summary.abc.B.count}): {data.summary.abc.B.revenuePct}%
                                </span>
                                <span className="flex items-center gap-1 text-slate-600">
                                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-400" />
                                    فئة C ({data.summary.abc.C.count}): {data.summary.abc.C.revenuePct}%
                                </span>
                            </div>
                        </div>

                        {/* Dimension Tabs + ABC Filters */}
                        <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                            <div className="shrink-0 px-3.5 py-1.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1">
                                    {[
                                        { id: 'PRODUCTS', label: `الأصناف (${data.products.length})`, icon: Package },
                                        { id: 'CUSTOMERS', label: `العملاء (${data.customers.length})`, icon: Users },
                                        { id: 'CATEGORIES', label: `الفئات (${data.categories.length})`, icon: Layers },
                                        { id: 'BRANCHES', label: `مساهمة الفروع (${data.branchesProfitability.length})`, icon: Building2 }
                                    ].map(t => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setActiveTab(t.id as any)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                                activeTab === t.id
                                                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                            }`}
                                        >
                                            <t.icon size={13} />
                                            <span>{t.label}</span>
                                        </button>
                                    ))}
                                </div>

                                {(activeTab === 'PRODUCTS' || activeTab === 'CUSTOMERS') && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {(['ALL', 'A', 'B', 'C', 'LOW_MARGIN'] as const).map(f => (
                                            <button
                                                key={f}
                                                type="button"
                                                onClick={() => setAbcFilter(f)}
                                                className={`px-2 py-1 rounded-md text-[10px] font-black border transition-colors ${
                                                    abcFilter === f
                                                        ? 'bg-slate-900 text-white border-slate-900'
                                                        : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                                }`}
                                            >
                                                {f === 'ALL' ? 'الكل' : f === 'LOW_MARGIN' ? 'هامش منخفض' : `فئة ${f}`}
                                            </button>
                                        ))}
                                        <div className="flex items-center gap-1.5 bg-white border border-gray-300 rounded-lg px-2 h-7 w-44">
                                            <Search size={12} className="text-slate-400" />
                                            <input
                                                type="text"
                                                value={search}
                                                onChange={e => setSearch(e.target.value)}
                                                placeholder="بحث سريع..."
                                                className="w-full text-[11px] font-bold outline-none bg-transparent text-slate-800"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Dimension Tables */}
                            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                {activeTab === 'PRODUCTS' && (
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0 z-10">
                                            <tr>
                                                <th className="p-2.5 text-center w-16">ABC</th>
                                                <th className="p-2.5">الصنف / الفئة</th>
                                                <th className="p-2.5 text-center">الكمية</th>
                                                <th className="p-2.5 text-center">الإيرادات</th>
                                                <th className="p-2.5 text-center">التكلفة (COGS)</th>
                                                <th className="p-2.5 text-center">مجمل الربح</th>
                                                <th className="p-2.5 text-center">الهامش %</th>
                                                <th className="p-2.5 text-center">الحصة / التراكمي</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {filteredProducts.map(p => (
                                                <tr key={p.productId} className="hover:bg-slate-50/80">
                                                    <td className="p-2.5 text-center">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${ABC_BADGE[p.abcClass]}`}>
                                                            {p.abcClass}
                                                        </span>
                                                    </td>
                                                    <td className="p-2.5">
                                                        <div className="font-black text-slate-900">{p.productName}</div>
                                                        <div className="text-[10px] text-slate-500 font-bold">{p.categoryName}</div>
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{p.unitsSold}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-slate-900">
                                                        {p.revenue.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono text-slate-600">
                                                        {p.cogs.toLocaleString()}
                                                    </td>
                                                    <td className={`p-2.5 text-center font-mono font-black ${p.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                        {p.grossProfit.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center">
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black font-mono border ${
                                                                p.isLowMargin
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            }`}
                                                        >
                                                            {p.marginPct}%
                                                        </span>
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono text-[11px] text-slate-500">
                                                        <strong className="text-slate-800">{p.revenueSharePct}%</strong> ({p.cumulativeSharePct}%)
                                                    </td>
                                                </tr>
                                            ))}
                                            {filteredProducts.length === 0 && (
                                                <tr>
                                                    <td colSpan={8} className="py-10 text-center text-xs text-slate-400">
                                                        لا توجد بيانات أصناف مطابقة للفلتر المحدد.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                )}

                                {activeTab === 'CUSTOMERS' && (
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0 z-10">
                                            <tr>
                                                <th className="p-2.5 text-center w-16">ABC</th>
                                                <th className="p-2.5">العميل</th>
                                                <th className="p-2.5 text-center">الفواتير</th>
                                                <th className="p-2.5 text-center">المبيعات</th>
                                                <th className="p-2.5 text-center">التكلفة (COGS)</th>
                                                <th className="p-2.5 text-center">مجمل الربح</th>
                                                <th className="p-2.5 text-center">الهامش %</th>
                                                <th className="p-2.5 text-center">متوسط الفاتورة</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {filteredCustomers.map(c => (
                                                <tr key={c.customerKey} className="hover:bg-slate-50/80">
                                                    <td className="p-2.5 text-center">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${ABC_BADGE[c.abcClass]}`}>
                                                            {c.abcClass}
                                                        </span>
                                                    </td>
                                                    <td className="p-2.5 font-black text-slate-900">{c.customerName}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{c.invoicesCount}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-slate-900">
                                                        {c.revenue.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono text-slate-600">{c.cogs.toLocaleString()}</td>
                                                    <td className="p-2.5 text-center font-mono font-black text-emerald-700">
                                                        {c.grossProfit.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-emerald-800">{c.marginPct}%</td>
                                                    <td className="p-2.5 text-center font-mono text-slate-600">
                                                        {c.avgOrderValue.toLocaleString()} {cur}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}

                                {activeTab === 'CATEGORIES' && (
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0 z-10">
                                            <tr>
                                                <th className="p-2.5">فئة المنتجات</th>
                                                <th className="p-2.5 text-center">الأصناف</th>
                                                <th className="p-2.5 text-center">الوحدات المباعة</th>
                                                <th className="p-2.5 text-center">الإيرادات</th>
                                                <th className="p-2.5 text-center">التكلفة (COGS)</th>
                                                <th className="p-2.5 text-center">مجمل الربح</th>
                                                <th className="p-2.5 text-center">الهامش %</th>
                                                <th className="p-2.5 text-center">الحصة من الإيراد</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {data.categories.map(c => (
                                                <tr key={c.categoryName} className="hover:bg-slate-50/80">
                                                    <td className="p-2.5 font-black text-slate-900">{c.categoryName}</td>
                                                    <td className="p-2.5 text-center font-mono">{c.skuCount}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{c.unitsSold}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{c.revenue.toLocaleString()}</td>
                                                    <td className="p-2.5 text-center font-mono text-slate-600">{c.cogs.toLocaleString()}</td>
                                                    <td className="p-2.5 text-center font-mono font-black text-emerald-700">
                                                        {c.grossProfit.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-emerald-800">{c.marginPct}%</td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-indigo-700">{c.sharePct}%</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}

                                {activeTab === 'BRANCHES' && (
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0 z-10">
                                            <tr>
                                                <th className="p-2.5">الفرع</th>
                                                <th className="p-2.5 text-center">الفواتير</th>
                                                <th className="p-2.5 text-center">صافي المبيعات</th>
                                                <th className="p-2.5 text-center">التكلفة (COGS)</th>
                                                <th className="p-2.5 text-center">مجمل الربح</th>
                                                <th className="p-2.5 text-center">المصاريف التشغيلية</th>
                                                <th className="p-2.5 text-center">صافي مساهمة الفرع</th>
                                                <th className="p-2.5 text-center">صافي الهامش %</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {data.branchesProfitability.map(b => (
                                                <tr key={b.branchId} className="hover:bg-slate-50/80">
                                                    <td className="p-2.5 font-black text-slate-900">{b.branchName}</td>
                                                    <td className="p-2.5 text-center font-mono">{b.invoicesCount}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{b.netRevenue.toLocaleString()}</td>
                                                    <td className="p-2.5 text-center font-mono text-slate-600">{b.cogs.toLocaleString()}</td>
                                                    <td className="p-2.5 text-center font-mono font-bold text-emerald-700">
                                                        {b.grossProfit.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono text-rose-700">
                                                        {b.opex.toLocaleString()}
                                                    </td>
                                                    <td
                                                        className={`p-2.5 text-center font-mono font-black ${
                                                            b.netContribution >= 0 ? 'text-emerald-800' : 'text-rose-700'
                                                        }`}
                                                    >
                                                        {b.netContribution.toLocaleString()} {cur}
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono font-bold">{b.netMarginPct}%</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    </>
                ) : null}
        </WorkspaceShell>
    )
}
