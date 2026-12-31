'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Sparkles,
    RefreshCw,
    Download,
    TrendingUp,
    TrendingDown,
    Wallet,
    Package,
    AlertTriangle,
    CheckCircle2,
    Loader2,
    Scale,
    ArrowUpLeft,
    Search,
    ShieldCheck,
    Clock,
    Flame
} from 'lucide-react'

interface CashflowBucket {
    key: string
    label: string
    days: number
    arCollections: number
    incomingCheques: number
    projectMilestones: number
    baselineCashSales: number
    payrollBurn: number
    opexBurn: number
    apAndCheques: number
    totalInflows: number
    totalOutflows: number
    netCashflow: number
    projectedClosingCash: number
}

interface MrpItem {
    productId: number
    sku?: string | null
    productName: string
    categoryName: string
    branchId: number
    branchName: string
    currentQty: number
    minStock: number
    sold30d: number
    sold90d: number
    dailyVelocity: number
    daysOfCover: number
    reorderPoint: number
    recommendedOrderQty: number
    unitCostLocal: number
    estimatedOrderCost: number
    urgency: 'CRITICAL' | 'WARNING' | 'HEALTHY'
    openRfq?: { id: number; rfqNumber: number; quantity: number } | null
}

interface ForecastData {
    branches: Array<{ id: number; name: string; code: string }>
    currencySymbol: string
    parameters: { leadDays: number; safetyDays: number; usdRate: number }
    summary: {
        openingCash: number
        projectedCash30d: number
        projectedCash60d: number
        projectedCash90d: number
        monthlyPayrollBurn: number
        monthlyOpexBurn: number
        monthlyBurnRate: number
        cashRunwayMonths: number
        totalArPending: number
        totalApBalance: number
        incomingChequesTotal: number
        outgoingChequesTotal: number
        pendingMilestonesTotal: number
        criticalSkuCount: number
        warningSkuCount: number
        totalSkus: number
        totalReorderInvestment: number
    }
    cashflowBuckets: CashflowBucket[]
    mrpItems: MrpItem[]
}

type ScenarioKey = 'CONSERVATIVE' | 'BASE' | 'OPTIMISTIC'

const SCENARIO_CONFIG: Record<ScenarioKey, { label: string; inflowMult: number; outflowMult: number; badge: string }> = {
    CONSERVATIVE: { label: 'متحفظ', inflowMult: 0.8, outflowMult: 1.1, badge: 'تحصيل 80% / مصاريف 110%' },
    BASE: { label: 'أساسي', inflowMult: 1.0, outflowMult: 1.0, badge: 'الواقع الفعلي 100%' },
    OPTIMISTIC: { label: 'متفائل', inflowMult: 1.15, outflowMult: 0.95, badge: 'تحصيل 115% / مصاريف 95%' }
}

export default function ForecastingPage() {
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState<ForecastData | null>(null)
    const [branchId, setBranchId] = useState('ALL')
    const [scenario, setScenario] = useState<ScenarioKey>('BASE')
    const [activeTab, setActiveTab] = useState<'CASHFLOW' | 'MRP'>('CASHFLOW')
    const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'HEALTHY'>('ALL')
    const [search, setSearch] = useState('')
    const [creatingRfqId, setCreatingRfqId] = useState<number | null>(null)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const fetchForecast = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch(`/api/forecasting?branchId=${encodeURIComponent(branchId)}`, { cache: 'no-store' })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر تحميل بيانات التنبؤ')
            setData(json)
        } catch (err: any) {
            setError(err?.message || 'حدث خطأ في تحميل البيانات')
        } finally {
            setLoading(false)
        }
    }, [branchId])

    useEffect(() => {
        fetchForecast()
    }, [fetchForecast])

    const adjustedBuckets = useMemo(() => {
        if (!data) return []
        const cfg = SCENARIO_CONFIG[scenario]
        let running = data.summary.openingCash
        return data.cashflowBuckets.map(b => {
            const arCollections = Math.round(b.arCollections * cfg.inflowMult)
            const incomingCheques = Math.round(b.incomingCheques * cfg.inflowMult)
            const projectMilestones = Math.round(b.projectMilestones * cfg.inflowMult)
            const baselineCashSales = Math.round(b.baselineCashSales * cfg.inflowMult)
            const totalInflows = arCollections + incomingCheques + projectMilestones + baselineCashSales

            const payrollBurn = Math.round(b.payrollBurn * cfg.outflowMult)
            const opexBurn = Math.round(b.opexBurn * cfg.outflowMult)
            const apAndCheques = Math.round(b.apAndCheques * cfg.outflowMult)
            const totalOutflows = payrollBurn + opexBurn + apAndCheques

            const netCashflow = totalInflows - totalOutflows
            running += netCashflow
            return {
                ...b,
                arCollections,
                incomingCheques,
                projectMilestones,
                baselineCashSales,
                payrollBurn,
                opexBurn,
                apAndCheques,
                totalInflows,
                totalOutflows,
                netCashflow,
                projectedClosingCash: running
            }
        })
    }, [data, scenario])

    const filteredMrp = useMemo(() => {
        if (!data) return []
        const q = search.trim().toLowerCase()
        return data.mrpItems.filter(item => {
            if (urgencyFilter !== 'ALL' && item.urgency !== urgencyFilter) return false
            if (q && !item.productName.toLowerCase().includes(q) && !(item.sku || '').toLowerCase().includes(q) && !item.branchName.toLowerCase().includes(q)) {
                return false
            }
            return true
        })
    }, [data, urgencyFilter, search])

    const handleAutoRfq = async (item: MrpItem) => {
        const qty = Math.max(10, item.recommendedOrderQty || item.minStock * 2 || 20)
        setCreatingRfqId(item.productId)
        setBanner(null)
        try {
            const res = await fetch('/api/forecasting', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    productId: item.productId,
                    quantity: qty,
                    estimatedCost: item.estimatedOrderCost
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر إصدار طلب عرض السعر')
            const rfqNum = String(json.rfq?.rfqNumber || 0).padStart(4, '0')
            setBanner({
                type: 'success',
                text: json.alreadyExists
                    ? json.message
                    : `تم إصدار طلب عرض السعر التلقائي #RFQ-${rfqNum} لصنف (${item.productName}) بكمية ${qty} وإتاحته فوراً في /rfq وبوابة الموردين!`
            })
            await fetchForecast()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ أثناء إصدار الطلب' })
        } finally {
            setCreatingRfqId(null)
        }
    }

    const handleExportCsv = () => {
        if (!data) return
        if (activeTab === 'CASHFLOW') {
            downloadExcelCsv(
                `mizan-ibp-cashflow-${scenario.toLowerCase()}`,
                ['الفترة', 'تحصيل الذمم', 'شيكات واردة', 'مستخلصات العقود', 'مبيعات نقدية', 'إجمالي التدفقات الداخلة', 'الرواتب', 'التشغيل', 'ذمم وشيكات صادرة', 'إجمالي الخارجة', 'صافي التدفق', 'الرصيد المتوقع'],
                adjustedBuckets.map(b => [
                    b.label,
                    b.arCollections,
                    b.incomingCheques,
                    b.projectMilestones,
                    b.baselineCashSales,
                    b.totalInflows,
                    b.payrollBurn,
                    b.opexBurn,
                    b.apAndCheques,
                    b.totalOutflows,
                    b.netCashflow,
                    b.projectedClosingCash
                ])
            )
        } else {
            downloadExcelCsv(
                'mizan-ibp-mrp-reorder',
                ['الصنف', 'الفرع', 'الرصيد الحالي', 'الحد الأدنى', 'السحب اليومي', 'أيام التغطية', 'الكمية المقترحة', 'التكلفة التقديرية', 'الأولوية'],
                filteredMrp.map(i => [
                    i.productName,
                    i.branchName,
                    i.currentQty,
                    i.minStock,
                    i.dailyVelocity,
                    i.daysOfCover >= 999 ? 'آمن' : i.daysOfCover,
                    i.recommendedOrderQty,
                    i.estimatedOrderCost,
                    i.urgency === 'CRITICAL' ? 'حرج' : i.urgency === 'WARNING' ? 'قريب' : 'آمن'
                ])
            )
        }
    }

    const cur = data?.currencySymbol || 'ج.س'
    const openingCash = data?.summary.openingCash || 0
    const cash30 = adjustedBuckets[0]?.projectedClosingCash ?? openingCash
    const cash60 = adjustedBuckets[1]?.projectedClosingCash ?? openingCash
    const cash90 = adjustedBuckets[2]?.projectedClosingCash ?? openingCash
    const delta90 = cash90 - openingCash

    const trajectoryPoints = [
        { label: 'اليوم (الفعلي)', value: openingCash, sub: 'رصيد الأستاذ GL' },
        { label: '+30 يوماً', value: cash30, sub: `صافي ${adjustedBuckets[0]?.netCashflow >= 0 ? '+' : ''}${(adjustedBuckets[0]?.netCashflow || 0).toLocaleString()}` },
        { label: '+60 يوماً', value: cash60, sub: `صافي ${adjustedBuckets[1]?.netCashflow >= 0 ? '+' : ''}${(adjustedBuckets[1]?.netCashflow || 0).toLocaleString()}` },
        { label: '+90 يوماً', value: cash90, sub: `صافي ${adjustedBuckets[2]?.netCashflow >= 0 ? '+' : ''}${(adjustedBuckets[2]?.netCashflow || 0).toLocaleString()}` }
    ]
    const maxTrajectory = Math.max(1, ...trajectoryPoints.map(p => Math.abs(p.value)))

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header + Scenario & Branch Controls */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-indigo-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                            <Sparkles size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 flex items-center gap-2 leading-tight">
                                <span>التخطيط التنبؤي للسيولة والمخزون (SAP IBP)</span>
                                <span className="hidden md:inline-block px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                                    {SCENARIO_CONFIG[scenario].badge}
                                </span>
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                توقع التدفقات النقدية لـ 90 يوماً ورادار نفاد المخزون المرتبط بإصدار طلبات (RFQ) وبوابة الموردين.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {/* Scenario Switcher */}
                        <div className="inline-flex rounded-lg border border-gray-200 bg-slate-50 p-0.5">
                            {(['CONSERVATIVE', 'BASE', 'OPTIMISTIC'] as ScenarioKey[]).map(key => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setScenario(key)}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                        scenario === key
                                            ? 'bg-indigo-700 text-white shadow-xs'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {SCENARIO_CONFIG[key].label}
                                </button>
                            ))}
                        </div>

                        <select
                            value={branchId}
                            onChange={e => setBranchId(e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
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
                            onClick={fetchForecast}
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
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <div className="flex items-center gap-3 shrink-0">
                            {banner.type === 'success' && (
                                <Link href="/rfq" className="underline text-indigo-800 font-black">
                                    فتح مصفوفة RFQ ←
                                </Link>
                            )}
                            <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                                إغلاق
                            </button>
                        </div>
                    </div>
                )}

                {loading && !data ? (
                    <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl py-16 flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-500">
                        <Loader2 size={28} className="animate-spin text-indigo-600" />
                        <span>جاري تشغيل محرك التنبؤ المالي وتخطيط المخزون (SAP IBP)...</span>
                    </div>
                ) : error ? (
                    <div className="shrink-0 bg-white border border-rose-200 rounded-xl p-6 text-center text-xs font-bold text-rose-700">
                        {error}
                    </div>
                ) : data ? (
                    <>
                        {/* 4 Compact Predictive CFO KPI Cards */}
                        <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                            <div className="bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                                    <span>السيولة الفورية الآن (GL)</span>
                                    <Wallet size={13} className="text-blue-600" />
                                </div>
                                <div className={`text-base font-black font-mono mt-0.5 leading-tight ${openingCash >= 0 ? 'text-slate-900' : 'text-rose-700'}`}>
                                    {openingCash.toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-slate-400">{cur}</span>
                                </div>
                                <div className="text-[10px] font-bold text-emerald-700 mt-0.5 flex items-center gap-1 truncate">
                                    <ShieldCheck size={11} className="shrink-0" />
                                    <span className="truncate">
                                        كفاية نقدية (Runway):{' '}
                                        {data.summary.cashRunwayMonths >= 99 ? 'ممتازة (+24 شهراً)' : `${data.summary.cashRunwayMonths} شهراً`}
                                    </span>
                                </div>
                            </div>

                            <div className="bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                                    <span>السيولة المتوقعة (+30 يوماً)</span>
                                    <TrendingUp size={13} className="text-emerald-600" />
                                </div>
                                <div className={`text-base font-black font-mono mt-0.5 leading-tight ${cash30 >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                                    {cash30.toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-slate-400">{cur}</span>
                                </div>
                                <div className="text-[10px] font-mono font-bold text-slate-500 mt-0.5 truncate">
                                    صافي 30 يوم: {(adjustedBuckets[0]?.netCashflow || 0) >= 0 ? '+' : ''}
                                    {(adjustedBuckets[0]?.netCashflow || 0).toLocaleString()} {cur}
                                </div>
                            </div>

                            <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                                <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800">
                                    <span>السيولة المتوقعة (+90 يوماً)</span>
                                    {delta90 >= 0 ? <TrendingUp size={13} className="text-indigo-700" /> : <TrendingDown size={13} className="text-rose-600" />}
                                </div>
                                <div className={`text-base font-black font-mono mt-0.5 leading-tight ${cash90 >= 0 ? 'text-indigo-950' : 'text-rose-700'}`}>
                                    {cash90.toLocaleString()} <span className="text-[10.5px] font-sans font-semibold text-indigo-600">{cur}</span>
                                </div>
                                <div className={`text-[10px] font-mono font-bold mt-0.5 truncate ${delta90 >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                    نمو تراكمي: {delta90 >= 0 ? '+' : ''}
                                    {delta90.toLocaleString()} {cur}
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setActiveTab('MRP')}
                                className="bg-white hover:bg-amber-50/40 border border-amber-200 rounded-xl px-3 py-2 text-right shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors"
                            >
                                <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                                    <span>رادار نفاد المخزون (MRP)</span>
                                    <Flame size={13} className="text-amber-600" />
                                </div>
                                <div className="flex items-baseline gap-2 mt-0.5 leading-tight">
                                    <span className="text-base font-black font-mono text-rose-700">
                                        {data.summary.criticalSkuCount} حرج
                                    </span>
                                    <span className="text-xs font-black font-mono text-amber-700">
                                        • {data.summary.warningSkuCount} قريب
                                    </span>
                                </div>
                                <div className="text-[10px] font-mono font-bold text-slate-500 mt-0.5 truncate">
                                    تموين مقترح: {data.summary.totalReorderInvestment.toLocaleString()} {cur}
                                </div>
                            </button>
                        </div>

                        {/* Tab Switcher */}
                        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('CASHFLOW')}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                        activeTab === 'CASHFLOW'
                                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                                            : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-50'
                                    }`}
                                >
                                    <TrendingUp size={14} />
                                    <span>توقعات السيولة النقدية (30 / 60 / 90 يوماً)</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('MRP')}
                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                        activeTab === 'MRP'
                                            ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
                                            : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-50'
                                    }`}
                                >
                                    <Package size={14} />
                                    <span>رادار نفاد المخزون وإعادة الطلب الذكي ({data.summary.totalSkus} صنف)</span>
                                </button>
                            </div>

                            <div className="hidden md:flex items-center gap-3 text-[11px] font-bold text-slate-500">
                                <span>الذمم المدينة (AR): <strong className="font-mono text-slate-800">{data.summary.totalArPending.toLocaleString()}</strong></span>
                                <span>•</span>
                                <span>مستخلصات العقود (PS): <strong className="font-mono text-indigo-700">{data.summary.pendingMilestonesTotal.toLocaleString()}</strong></span>
                                <span>•</span>
                                <span>معدل الحرق الشهري: <strong className="font-mono text-rose-700">{data.summary.monthlyBurnRate.toLocaleString()}</strong></span>
                            </div>
                        </div>

                        {/* TAB 1: 30 / 60 / 90-Day Predictive Cashflow Forecast */}
                        {activeTab === 'CASHFLOW' && (
                            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                                {/* Trajectory Visual Bar Panel */}
                                <div className="lg:col-span-5 min-h-0 bg-white border border-gray-200 rounded-xl p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-2 overflow-y-auto custom-scrollbar">
                                    <div>
                                        <div className="flex items-center justify-between mb-2.5">
                                            <h2 className="text-xs font-black text-slate-900">منحنى السيولة المتوقعة (90 يوماً)</h2>
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                سيناريو: {SCENARIO_CONFIG[scenario].label}
                                            </span>
                                        </div>

                                        <div className="space-y-2">
                                            {trajectoryPoints.map((pt, idx) => {
                                                const widthPct = Math.max(12, Math.min(100, Math.round((Math.abs(pt.value) / maxTrajectory) * 100)))
                                                const isNeg = pt.value < 0
                                                return (
                                                    <div key={pt.label} className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-[11px]">
                                                            <span className="font-bold text-slate-700">{pt.label}</span>
                                                            <span className={`font-mono font-black ${isNeg ? 'text-rose-700' : idx === 0 ? 'text-slate-900' : 'text-indigo-800'}`}>
                                                                {pt.value.toLocaleString()} {cur}
                                                            </span>
                                                        </div>
                                                        <div className="w-full h-5 rounded-lg bg-slate-100 overflow-hidden flex items-center">
                                                            <div
                                                                className={`h-full rounded-lg transition-all duration-300 flex items-center justify-end px-2 text-[10px] font-bold text-white ${
                                                                    isNeg
                                                                        ? 'bg-rose-600'
                                                                        : idx === 0
                                                                        ? 'bg-slate-800'
                                                                        : idx === 1
                                                                        ? 'bg-blue-600'
                                                                        : idx === 2
                                                                        ? 'bg-indigo-600'
                                                                        : 'bg-emerald-600'
                                                                }`}
                                                                style={{ width: `${widthPct}%` }}
                                                            >
                                                                <span className="truncate">{pt.sub}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    <div className="shrink-0 grid grid-cols-3 gap-2 pt-2 border-t border-gray-100 text-center">
                                        <div className="rounded-lg bg-slate-50 border border-gray-200 p-2">
                                            <div className="text-[10px] font-bold text-slate-500">الرواتب الشهرية</div>
                                            <div className="text-xs font-black font-mono text-slate-900 mt-0.5">
                                                {data.summary.monthlyPayrollBurn.toLocaleString()}
                                            </div>
                                        </div>
                                        <div className="rounded-lg bg-slate-50 border border-gray-200 p-2">
                                            <div className="text-[10px] font-bold text-slate-500">شيكات واردة</div>
                                            <div className="text-xs font-black font-mono text-emerald-700 mt-0.5">
                                                {data.summary.incomingChequesTotal.toLocaleString()}
                                            </div>
                                        </div>
                                        <div className="rounded-lg bg-slate-50 border border-gray-200 p-2">
                                            <div className="text-[10px] font-bold text-slate-500">الذمم الدائنة (AP)</div>
                                            <div className="text-xs font-black font-mono text-amber-800 mt-0.5">
                                                {data.summary.totalApBalance.toLocaleString()}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Cashflow Waterfall Matrix Table */}
                                <div className="lg:col-span-7 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                                    <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                                        <h2 className="text-xs font-black text-slate-900">جدول التدفقات النقدية التفصيلي (Waterfall Forecast)</h2>
                                        <span className="text-[10px] font-bold text-slate-500">العملة: {cur}</span>
                                    </div>
                                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                        <table className="w-full text-right text-xs border-collapse">
                                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                                <tr>
                                                    <th className="py-2 px-2.5">البند المالي</th>
                                                    {adjustedBuckets.map(b => (
                                                        <th key={b.key} className="py-2 px-2.5 text-center font-mono">
                                                            {b.label}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100 text-[11px]">
                                                <tr className="bg-emerald-50/40 font-bold text-emerald-900">
                                                    <td className="py-1.5 px-2.5">تحصيل ذمم العملاء (AR Aging)</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono">
                                                            +{b.arCollections.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2.5 font-semibold text-slate-700">الشيكات الواردة تحت التحصيل</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono text-emerald-700">
                                                            +{b.incomingCheques.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2.5 font-semibold text-slate-700">مستخلصات العقود والمشاريع (PS)</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono text-indigo-700 font-bold">
                                                            +{b.projectMilestones.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2.5 font-semibold text-slate-700">تدفق المبيعات النقدية المتوقع</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono text-emerald-700">
                                                            +{b.baselineCashSales.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="bg-rose-50/40 text-rose-900">
                                                    <td className="py-1.5 px-2.5 font-bold">الرواتب الشهرية والأجور (HCM)</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono">
                                                            -{b.payrollBurn.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2.5 font-semibold text-slate-700">المصروفات التشغيلية الثابتة</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono text-rose-700">
                                                            -{b.opexBurn.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2.5 font-semibold text-slate-700">سداد الموردين (AP) والشيكات الصادرة</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-1.5 px-2.5 text-center font-mono text-rose-700">
                                                            -{b.apAndCheques.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-300">
                                                    <td className="py-2 px-2.5">صافي التدفق النقدي للفترة</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td
                                                            key={b.key}
                                                            className={`py-2 px-2.5 text-center font-mono ${b.netCashflow >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}
                                                        >
                                                            {b.netCashflow >= 0 ? '+' : ''}
                                                            {b.netCashflow.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                                <tr className="bg-indigo-900 text-white font-black">
                                                    <td className="py-2 px-2.5">الرصيد النقدي المتراكم (Closing Cash)</td>
                                                    {adjustedBuckets.map(b => (
                                                        <td key={b.key} className="py-2 px-2.5 text-center font-mono">
                                                            {b.projectedClosingCash.toLocaleString()}
                                                        </td>
                                                    ))}
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB 2: Smart MRP Stockout Radar & 1-Click Auto-RFQ */}
                        {activeTab === 'MRP' && (
                            <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                                <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {[
                                            { id: 'ALL', label: `الكل (${data.mrpItems.length})` },
                                            { id: 'CRITICAL', label: `نفاد وشيك (${data.summary.criticalSkuCount})` },
                                            { id: 'WARNING', label: `إعادة طلب قريبة (${data.summary.warningSkuCount})` },
                                            { id: 'HEALTHY', label: 'مخزون آمن' }
                                        ].map(f => (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setUrgencyFilter(f.id as any)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                                    urgencyFilter === f.id
                                                        ? 'bg-slate-900 text-white border-slate-900'
                                                        : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                                }`}
                                            >
                                                {f.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex items-center gap-2 bg-white border border-gray-300 rounded-lg px-2.5 h-8 w-full sm:w-64">
                                        <Search size={13} className="text-slate-400" />
                                        <input
                                            type="text"
                                            value={search}
                                            onChange={e => setSearch(e.target.value)}
                                            placeholder="بحث باسم الصنف أو الفرع..."
                                            className="w-full text-xs font-bold outline-none text-slate-800 placeholder-slate-400 bg-transparent"
                                        />
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0 z-10">
                                            <tr>
                                                <th className="p-2.5">الصنف / الفرع</th>
                                                <th className="p-2.5 text-center">الرصيد / الحد</th>
                                                <th className="p-2.5 text-center">السحب اليومي</th>
                                                <th className="p-2.5 text-center">أيام التغطية</th>
                                                <th className="p-2.5 text-center">الكمية المقترحة</th>
                                                <th className="p-2.5 text-center">إجراء التموين (Ariba RFQ)</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {filteredMrp.map(item => {
                                                const isCreating = creatingRfqId === item.productId
                                                return (
                                                    <tr key={item.productId} className="hover:bg-slate-50/80">
                                                        <td className="p-2.5">
                                                            <div className="font-black text-slate-900">{item.productName}</div>
                                                            <div className="text-[10px] text-slate-500 font-bold">
                                                                {item.branchName} • {item.categoryName}
                                                            </div>
                                                        </td>
                                                        <td className="p-2.5 text-center font-mono">
                                                            <span
                                                                className={`font-black ${
                                                                    item.currentQty <= item.minStock ? 'text-rose-700' : 'text-slate-900'
                                                                }`}
                                                            >
                                                                {item.currentQty}
                                                            </span>
                                                            <span className="text-slate-400 text-[10px]"> / {item.minStock}</span>
                                                        </td>
                                                        <td className="p-2.5 text-center font-mono">
                                                            <div className="font-bold text-slate-800">{item.dailyVelocity} / يوم</div>
                                                            <div className="text-[10px] text-slate-400">مبيع 30 يوم: {item.sold30d}</div>
                                                        </td>
                                                        <td className="p-2.5 text-center">
                                                            <span
                                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border font-mono ${
                                                                    item.urgency === 'CRITICAL'
                                                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                        : item.urgency === 'WARNING'
                                                                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                }`}
                                                            >
                                                                <Clock size={10} />
                                                                <span>
                                                                    {item.daysOfCover >= 999
                                                                        ? 'آمن (+90 يوم)'
                                                                        : item.daysOfCover === 0
                                                                        ? 'نفاد فوري'
                                                                        : `${item.daysOfCover} يوم`}
                                                                </span>
                                                            </span>
                                                        </td>
                                                        <td className="p-2.5 text-center font-mono">
                                                            {item.recommendedOrderQty > 0 ? (
                                                                <div>
                                                                    <div className="font-black text-indigo-800">+{item.recommendedOrderQty} وحدة</div>
                                                                    <div className="text-[10px] text-slate-500">
                                                                        ~{item.estimatedOrderCost.toLocaleString()} {cur}
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <span className="text-[10px] text-slate-400 font-sans">لا يحتاج طلب</span>
                                                            )}
                                                        </td>
                                                        <td className="p-2.5 text-center">
                                                            {item.openRfq ? (
                                                                <Link
                                                                    href="/rfq"
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-black"
                                                                >
                                                                    <span>مفتوح #RFQ-{String(item.openRfq.rfqNumber).padStart(4, '0')}</span>
                                                                    <ArrowUpLeft size={12} />
                                                                </Link>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    disabled={isCreating}
                                                                    onClick={() => handleAutoRfq(item)}
                                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors ${
                                                                        item.urgency !== 'HEALTHY'
                                                                            ? 'bg-indigo-700 hover:bg-indigo-800 text-white shadow-xs'
                                                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-gray-200'
                                                                    }`}
                                                                >
                                                                    {isCreating ? (
                                                                        <Loader2 size={12} className="animate-spin" />
                                                                    ) : (
                                                                        <Scale size={12} />
                                                                    )}
                                                                    <span>إصدار RFQ تلقائي</span>
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                            {filteredMrp.length === 0 && (
                                                <tr>
                                                    <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                                                        لا توجد أصناف مطابقة للفلتر المحدد.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </>
                ) : null}
        </WorkspaceShell>
    )
}
