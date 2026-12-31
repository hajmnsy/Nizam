'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import {
    TrendingUp, TrendingDown, Activity, BarChart2, AlertCircle, Download,
    FileText, Calendar, DollarSign, Filter, CheckCircle2, Clock, Scale, Coins, Package
} from 'lucide-react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
    BarChart, Bar, Legend, PieChart as RePieChart, Pie, Cell, ComposedChart, Line
} from 'recharts'

type ReportsTab = 'PROFIT' | 'CHARTS'

export default function Reports() {
    const [activeTab, setActiveTab] = useState<ReportsTab>('PROFIT')
    const [data, setData] = useState<any>(null)
    const [loading, setLoading] = useState(true)

    const getTodayStr = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const getMonthStartStr = () => {
        const d = new Date()
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
    }

    const [profitPeriodType, setProfitPeriodType] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('month')
    const [profitStartDate, setProfitStartDate] = useState<string>(getMonthStartStr())
    const [profitEndDate, setProfitEndDate] = useState<string>(getTodayStr())
    const [profitData, setProfitData] = useState<any>(null)
    const [loadingProfit, setLoadingProfit] = useState(false)

    const fetchProfitData = (start = profitStartDate, end = profitEndDate) => {
        setLoadingProfit(true)
        fetch(`/api/reports/profit?startDate=${start}&endDate=${end}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(resData => {
                setProfitData(resData)
                setLoadingProfit(false)
            })
            .catch(err => {
                console.error(err)
                setLoadingProfit(false)
            })
    }

    useEffect(() => {
        fetch('/api/reports/analytics', { cache: 'no-store' })
            .then(res => res.json())
            .then(resData => {
                setData(resData)
                setLoading(false)
            })
            .catch(console.error)

        fetchProfitData(getMonthStartStr(), getTodayStr())
    }, [])

    const setQuickProfitPeriod = (type: 'today' | 'yesterday' | 'week' | 'month') => {
        setProfitPeriodType(type)
        const today = new Date()
        const todayStr = getTodayStr()

        if (type === 'today') {
            setProfitStartDate(todayStr)
            setProfitEndDate(todayStr)
            fetchProfitData(todayStr, todayStr)
        } else if (type === 'yesterday') {
            const y = new Date(today)
            y.setDate(y.getDate() - 1)
            const offset = y.getTimezoneOffset()
            const yStr = new Date(y.getTime() - (offset * 60 * 1000)).toISOString().split('T')[0]
            setProfitStartDate(yStr)
            setProfitEndDate(yStr)
            fetchProfitData(yStr, yStr)
        } else if (type === 'week') {
            const w = new Date(today)
            w.setDate(w.getDate() - 6)
            const offset = w.getTimezoneOffset()
            const wStr = new Date(w.getTime() - (offset * 60 * 1000)).toISOString().split('T')[0]
            setProfitStartDate(wStr)
            setProfitEndDate(todayStr)
            fetchProfitData(wStr, todayStr)
        } else if (type === 'month') {
            const mStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`
            setProfitStartDate(mStr)
            setProfitEndDate(todayStr)
            fetchProfitData(mStr, todayStr)
        }
    }

    const handleExportExcel = async () => {
        try {
            const res = await fetch('/api/reports/export', { cache: 'no-store' })
            const exportData = await res.json()

            const wb = XLSX.utils.book_new()

            const salesWs = XLSX.utils.json_to_sheet(exportData.sales.map((s: any) => ({
                'رقم الفاتورة': s.id,
                'العميل': s.customer || 'نقدي',
                'المبلغ الكلي': s.total,
                'الحالة': s.status,
                'التاريخ': new Date(s.createdAt).toLocaleDateString('ar-SD')
            })))
            XLSX.utils.book_append_sheet(wb, salesWs, 'المبيعات')

            const expensesWs = XLSX.utils.json_to_sheet(exportData.expenses.map((e: any) => ({
                'التصنيف': e.category,
                'الوصف': e.description,
                'المبلغ': e.amount,
                'التاريخ': new Date(e.date).toLocaleDateString('ar-SD')
            })))
            XLSX.utils.book_append_sheet(wb, expensesWs, 'المصروفات')

            const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
            const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
            saveAs(blob, `تقرير_النظام_${new Date().toLocaleDateString('en-GB').replace(/\//g, '-')}.xlsx`)
        } catch (error) {
            alert('حدث خطأ أثناء التصدير')
        }
    }

    const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b', '#14b8a6', '#0ea5e9']

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            return (
                <div className="bg-white p-2.5 rounded-lg shadow-lg border border-gray-200 flex flex-col gap-1 text-xs font-medium text-gray-700 dir-rtl text-right min-w-[140px]">
                    <p className="text-gray-500 mb-0.5 border-b border-gray-100 pb-1 text-[11px]">{label}</p>
                    {payload.map((entry: any, index: number) => (
                        <div key={`item-${index}`} className="flex justify-between items-center gap-3">
                            <div className="flex items-center gap-1.5">
                                <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: entry.color }}></div>
                                <span>{entry.name}</span>
                            </div>
                            <span className="font-mono font-semibold text-gray-900">{entry.value?.toLocaleString() || 0}</span>
                        </div>
                    ))}
                </div>
            )
        }
        return null
    }

    return (
        <WorkspaceShell printable maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
            {/* 1. Compact Header + Tabs + Quick Report Links */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-emerald-600 rounded-xl px-3 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                            <BarChart2 size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">التقارير التحليلية والأرباح</h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">نظرة موحدة على الربح المحقق وغير المحقق ومؤشرات التدفق</p>
                        </div>
                    </div>

                    <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                        <button
                            type="button"
                            onClick={() => setActiveTab('PROFIT')}
                            className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                                activeTab === 'PROFIT' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-700 hover:text-slate-900'
                            }`}
                        >
                            <Scale size={12} />
                            <span>تحليل الأرباح (محقق / غير محقق)</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('CHARTS')}
                            className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                                activeTab === 'CHARTS' ? 'bg-blue-700 text-white shadow-2xs' : 'text-slate-700 hover:text-slate-900'
                            }`}
                        >
                            <Activity size={12} />
                            <span>الرسوم البيانية والتدفق</span>
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                        href="/inventory"
                        className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold flex items-center gap-1"
                    >
                        <AlertCircle size={12} />
                        <span>نواقص ({data?.stats?.lowStockCount ?? 0})</span>
                    </Link>
                    <Link
                        href="/reports/movement"
                        className="h-7 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-[11px] font-bold flex items-center gap-1"
                    >
                        <FileText size={12} />
                        <span>حركة الصندوق</span>
                    </Link>
                    <Link
                        href="/reports/items"
                        className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold flex items-center gap-1"
                    >
                        <Package size={12} />
                        <span>حركة الأصناف</span>
                    </Link>
                    <button
                        type="button"
                        onClick={handleExportExcel}
                        className="h-7 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5"
                    >
                        <Download size={12} />
                        <span>Excel</span>
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex justify-center items-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                </div>
            ) : (
                <>
                    {/* 2. Compact 4-KPI Strip */}
                    <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                        <div className="bg-white rounded-xl px-3 py-2 border border-emerald-200 shadow-2xs flex flex-col justify-between">
                            <div className="flex justify-between items-center">
                                <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                                    <CheckCircle2 size={13} className="text-emerald-600" />
                                    الربح المحقق فعلياً
                                </span>
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded text-[9.5px] font-bold">الشهر</span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-0.5">
                                <span className="text-base font-black font-mono text-emerald-800 leading-tight">
                                    {(data?.stats?.realizedProfit ?? data?.stats?.netProfit ?? 0).toLocaleString()}
                                </span>
                                <span className="text-[10px] font-bold text-emerald-600">ج.س</span>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl px-3 py-2 border border-amber-200 shadow-2xs flex flex-col justify-between">
                            <div className="flex justify-between items-center">
                                <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                                    <Clock size={13} className="text-amber-600" />
                                    الربح غير المحقق
                                </span>
                                <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded text-[9.5px] font-bold">آجل وتقييم</span>
                            </div>
                            <div className="flex items-baseline justify-between mt-0.5">
                                <div className="flex items-baseline gap-1">
                                    <span className="text-base font-black font-mono text-amber-900 leading-tight">
                                        {(data?.stats?.unrealizedProfit ?? 0).toLocaleString()}
                                    </span>
                                    <span className="text-[10px] font-bold text-amber-700">ج.س</span>
                                </div>
                                {(data?.stats?.unrealizedFxReval ?? 0) !== 0 && (
                                    <span className="text-[10px] font-mono font-bold text-amber-700">
                                        تقييم: {data.stats.unrealizedFxReval > 0 ? '+' : ''}{data.stats.unrealizedFxReval.toLocaleString()}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="bg-white rounded-xl px-3 py-2 border border-slate-200 shadow-2xs flex flex-col justify-between">
                            <div className="flex justify-between items-center">
                                <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                                    <Activity size={13} className="text-blue-600" />
                                    إجمالي المبيعات (الشهر)
                                </span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-0.5">
                                <span className="text-base font-black font-mono text-slate-900 leading-tight">
                                    {(data?.stats?.monthlySales ?? 0).toLocaleString()}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500">ج.س</span>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl px-3 py-2 border border-slate-200 shadow-2xs flex flex-col justify-between">
                            <div className="flex justify-between items-center">
                                <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                                    <TrendingDown size={13} className="text-rose-600" />
                                    إجمالي المصروفات (الشهر)
                                </span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-0.5">
                                <span className="text-base font-black font-mono text-rose-700 leading-tight">
                                    {(data?.stats?.monthlyExpenses ?? 0).toLocaleString()}
                                </span>
                                <span className="text-[10px] font-bold text-rose-500">ج.س</span>
                            </div>
                        </div>
                    </div>

                    {/* 3. Main Bounded Workspace */}
                    <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
                        {activeTab === 'PROFIT' ? (
                            <>
                                {/* Compact Profit Query Filter Strip */}
                                <div className="shrink-0 px-3 py-2 bg-emerald-50/50 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {[
                                            { id: 'today', label: 'أرباح اليوم' },
                                            { id: 'yesterday', label: 'أمس' },
                                            { id: 'week', label: 'آخر 7 أيام' },
                                            { id: 'month', label: 'الشهر الحالي' }
                                        ].map(btn => (
                                            <button
                                                key={btn.id}
                                                type="button"
                                                onClick={() => setQuickProfitPeriod(btn.id as any)}
                                                className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition-colors border ${
                                                    profitPeriodType === btn.id
                                                        ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                                }`}
                                            >
                                                {btn.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-2 h-7">
                                            <Calendar size={12} className="text-emerald-600" />
                                            <input
                                                type="date"
                                                value={profitStartDate}
                                                onChange={e => {
                                                    setProfitStartDate(e.target.value)
                                                    setProfitPeriodType('custom')
                                                }}
                                                className="text-xs font-bold text-slate-800 outline-none bg-transparent"
                                            />
                                            <span className="text-[11px] text-slate-400">إلى</span>
                                            <input
                                                type="date"
                                                value={profitEndDate}
                                                onChange={e => {
                                                    setProfitEndDate(e.target.value)
                                                    setProfitPeriodType('custom')
                                                }}
                                                className="text-xs font-bold text-slate-800 outline-none bg-transparent"
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => fetchProfitData(profitStartDate, profitEndDate)}
                                            disabled={loadingProfit}
                                            className="h-7 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-lg flex items-center gap-1.5"
                                        >
                                            {loadingProfit ? (
                                                <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                                            ) : (
                                                <Filter size={12} />
                                            )}
                                            <span>عرض الأرباح</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Scrollable Profit Breakdown Grid */}
                                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar p-2.5 sm:p-3">
                                    {loadingProfit ? (
                                        <div className="flex justify-center items-center py-12">
                                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
                                        </div>
                                    ) : profitData ? (
                                        <div className="space-y-2.5">
                                            {/* Row 1: Primary Realized vs Unrealized vs Combined Profit Trio */}
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                                {/* 1. Realized Profit Card */}
                                                <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border-2 border-emerald-400 rounded-xl p-3 flex flex-col justify-between">
                                                    <div>
                                                        <div className="flex justify-between items-center mb-1.5">
                                                            <span className="text-[11px] font-black text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                                                                <CheckCircle2 size={12} />
                                                                <span>الربح المحقق (المحصل فعلياً)</span>
                                                            </span>
                                                            <TrendingUp size={16} className="text-emerald-600" />
                                                        </div>
                                                        <div className="flex items-baseline justify-between mt-1">
                                                            <span className="text-xl font-black font-mono text-emerald-800">
                                                                {(profitData.realizedGrossProfitSDG ?? profitData.profitSDG ?? 0).toLocaleString()}
                                                            </span>
                                                            <span className="text-xs font-bold text-emerald-800">ج.س</span>
                                                        </div>
                                                        <div className="flex items-baseline justify-between pt-1 mt-1 border-t border-emerald-200/70">
                                                            <span className="text-sm font-black font-mono text-emerald-950">
                                                                ${(profitData.realizedGrossProfitUSD ?? profitData.profitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                            <span className="text-[11px] font-bold text-emerald-700">USD</span>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 pt-1.5 border-t border-emerald-200/80 space-y-0.5 text-[11px] font-bold text-emerald-950">
                                                        <div className="flex justify-between">
                                                            <span>الصافي بعد المصروفات:</span>
                                                            <span className={`font-mono font-black ${(profitData.netRealizedProfitSDG ?? 0) >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                                                                {(profitData.netRealizedProfitSDG ?? 0).toLocaleString()} ج.س
                                                            </span>
                                                        </div>
                                                        {(profitData.realizedFxRevalSDG ?? 0) !== 0 && (
                                                            <div className="flex justify-between text-emerald-700">
                                                                <span>فروقات صرف محققة:</span>
                                                                <span className="font-mono font-black">
                                                                    {profitData.realizedFxRevalSDG > 0 ? '+' : ''}{profitData.realizedFxRevalSDG.toLocaleString()} ج.س
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* 2. Unrealized Profit Card */}
                                                <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-400 rounded-xl p-3 flex flex-col justify-between">
                                                    <div>
                                                        <div className="flex justify-between items-center mb-1.5">
                                                            <span className="text-[11px] font-black text-amber-950 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                                                                <Clock size={12} />
                                                                <span>الربح غير المحقق (آجل وتقييم)</span>
                                                            </span>
                                                            <Coins size={16} className="text-amber-600" />
                                                        </div>
                                                        <div className="flex items-baseline justify-between mt-1">
                                                            <span className="text-xl font-black font-mono text-amber-900">
                                                                {(profitData.unrealizedGrossProfitSDG ?? 0).toLocaleString()}
                                                            </span>
                                                            <span className="text-xs font-bold text-amber-800">ج.س</span>
                                                        </div>
                                                        <div className="flex items-baseline justify-between pt-1 mt-1 border-t border-amber-200/70">
                                                            <span className="text-sm font-black font-mono text-amber-950">
                                                                ${(profitData.unrealizedGrossProfitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                            <span className="text-[11px] font-bold text-amber-800">USD</span>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 pt-1.5 border-t border-amber-200/80 space-y-0.5 text-[11px] font-bold text-amber-950">
                                                        <div className="flex justify-between">
                                                            <span>هامش تجاري آجل لم يُحصّل:</span>
                                                            <span className="font-mono font-black">{(profitData.unrealizedCreditMarginSDG ?? 0).toLocaleString()} ج.س</span>
                                                        </div>
                                                        <div className="flex justify-between">
                                                            <span>فرق إعادة تقييم العملات:</span>
                                                            <span className={`font-mono font-black ${
                                                                (profitData.unrealizedFxRevalSDG ?? 0) > 0
                                                                    ? 'text-emerald-700'
                                                                    : (profitData.unrealizedFxRevalSDG ?? 0) < 0
                                                                    ? 'text-rose-700'
                                                                    : 'text-gray-500'
                                                            }`}>
                                                                {(profitData.unrealizedFxRevalSDG ?? 0) > 0 ? '+' : ''}{(profitData.unrealizedFxRevalSDG ?? 0).toLocaleString()} ج.س
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* 3. Total Combined Profit Card */}
                                                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl p-3 flex flex-col justify-between">
                                                    <div>
                                                        <div className="flex justify-between items-center mb-1.5">
                                                            <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200/80">
                                                                إجمالي الربح الكلي (محقق + غير محقق)
                                                            </span>
                                                            <Scale size={16} className="text-blue-700" />
                                                        </div>
                                                        <div className="flex items-baseline justify-between mt-1">
                                                            <span className="text-xl font-black font-mono text-slate-900">
                                                                {(profitData.totalGrossProfitSDG ?? profitData.profitSDG ?? 0).toLocaleString()}
                                                            </span>
                                                            <span className="text-xs font-medium text-slate-500">ج.س</span>
                                                        </div>
                                                        <div className="flex items-baseline justify-between pt-1 mt-1 border-t border-slate-100">
                                                            <span dir="ltr" className="text-sm font-bold font-mono text-emerald-700">
                                                                ${(profitData.totalGrossProfitUSD ?? profitData.profitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                            <span className="text-[11px] font-medium text-slate-400">USD</span>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 pt-1.5 border-t border-slate-100 space-y-0.5 text-[11px] text-slate-600">
                                                        <div className="flex justify-between">
                                                            <span>الصافي الكلي بعد المصروفات:</span>
                                                            <span className="font-mono font-bold text-blue-700">
                                                                {(profitData.totalNetProfitSDG ?? profitData.netProfitAfterExpensesSDG ?? 0).toLocaleString()} ج.س
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between text-slate-500">
                                                            <span>بالدولار:</span>
                                                            <span dir="ltr" className="font-mono font-semibold text-slate-900">
                                                                ${(profitData.totalNetProfitUSD ?? profitData.netProfitAfterExpensesUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Row 2: Total Revenue, Total Cost, and Multi-Currency Open Credit Summary */}
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-3">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className="text-[11px] font-bold text-blue-800 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
                                                            إجمالي المبيعات (القيمة الحية)
                                                        </span>
                                                        <Activity size={15} className="text-blue-600" />
                                                    </div>
                                                    <div className="flex items-baseline justify-between mt-1">
                                                        <span className="text-lg font-black font-mono text-blue-800">
                                                            {(profitData.totalSalesSDG ?? 0).toLocaleString()} <span className="text-[11px] font-sans">ج.س</span>
                                                        </span>
                                                        <span className="text-xs font-black font-mono text-blue-950">
                                                            ${(profitData.totalSalesUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1.5 pt-1.5 border-t border-blue-200/60 flex justify-between text-[11px] font-bold text-blue-900">
                                                        <span>محصّل: {(profitData.collectedRevenueSDG ?? 0).toLocaleString()}</span>
                                                        <span className="text-rose-700">آجل مفتوح: {(profitData.uncollectedReceivablesSDG ?? 0).toLocaleString()}</span>
                                                    </div>
                                                </div>

                                                <div className="bg-gradient-to-br from-slate-50 to-gray-100 border border-slate-200 rounded-xl p-3">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className="text-[11px] font-bold text-slate-800 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                                                            تكلفة البضاعة المباعة
                                                        </span>
                                                        <TrendingDown size={15} className="text-slate-600" />
                                                    </div>
                                                    <div className="flex items-baseline justify-between mt-1">
                                                        <span className="text-lg font-black font-mono text-slate-800">
                                                            {(profitData.totalCostSDG ?? 0).toLocaleString()} <span className="text-[11px] font-sans">ج.س</span>
                                                        </span>
                                                        <span className="text-xs font-black font-mono text-slate-900">
                                                            ${(profitData.totalCostUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1.5 pt-1.5 border-t border-slate-200 flex justify-between text-[11px] font-bold text-slate-600">
                                                        <span>المصروفات: {(profitData.expensesSDG ?? 0).toLocaleString()} ج.س</span>
                                                        <span>(${(profitData.expensesUSD ?? 0).toLocaleString()})</span>
                                                    </div>
                                                </div>

                                                <div className="bg-gradient-to-br from-teal-50 to-cyan-50 border border-teal-200 rounded-xl p-3">
                                                    <div className="flex justify-between items-center mb-1">
                                                        <span className="text-[11px] font-bold text-teal-900 bg-teal-100 px-2 py-0.5 rounded-full border border-teal-200">
                                                            الآجل المتحرك بالعملات ({profitData.openCreditCount ?? 0} فاتورة)
                                                        </span>
                                                        <DollarSign size={15} className="text-teal-700" />
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2 mt-1.5 text-xs">
                                                        <div className="bg-white/90 border border-blue-200 rounded-lg px-2 py-1">
                                                            <span className="text-[10px] font-bold text-blue-700 block">متبقي دولار ({profitData.openFloatingUsdCount ?? 0})</span>
                                                            <span className="font-mono font-black text-blue-950">
                                                                ${(profitData.openRemainingUSD ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                                            </span>
                                                        </div>
                                                        <div className="bg-white/90 border border-teal-200 rounded-lg px-2 py-1">
                                                            <span className="text-[10px] font-bold text-teal-700 block">متبقي درهم ({profitData.openFloatingAedCount ?? 0})</span>
                                                            <span className="font-mono font-black text-teal-950">
                                                                {(profitData.openRemainingAED ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Operational Summary Strip */}
                                            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
                                                <div className="flex flex-wrap items-center gap-4">
                                                    <span>
                                                        الفواتير: <span className="text-blue-700 font-mono">{profitData.salesCount}</span>{' '}
                                                        (<span className="text-emerald-700">{profitData.paidSalesCount ?? 0} مسددة</span> •{' '}
                                                        <span className="text-amber-700">{profitData.openCreditCount ?? 0} آجلة</span>)
                                                    </span>
                                                    <span>القطع: <span className="text-purple-700 font-mono">{profitData.totalItemsQuantity}</span></span>
                                                    <span>الدولار: <span className="text-blue-700 font-mono">{(profitData.currentUsdRate ?? profitData.averageExchangeRate ?? 0).toLocaleString()} ج.س</span></span>
                                                    {(profitData.currentAedRate ?? 0) > 0 && (
                                                        <span>الدرهم: <span className="text-teal-700 font-mono">{profitData.currentAedRate.toLocaleString()} ج.س</span></span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </>
                        ) : (
                            /* TAB 2: Interactive Recharts Visual Analytics — 5 Charts Fit Single Screen */
                            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 flex flex-col gap-2">
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 flex-1 min-h-[195px]">
                                    {/* Main Cashflow Area Chart */}
                                    <div className="lg:col-span-2 bg-slate-50/40 rounded-xl p-2.5 border border-slate-200 flex flex-col min-h-[195px]">
                                        <div className="shrink-0 mb-1 flex items-center justify-between">
                                            <h2 className="text-xs font-black text-slate-900">التدفق المالي (آخر 30 يوماً)</h2>
                                            <span className="text-[10.5px] font-bold text-slate-500">المبيعات مقابل المصروفات</span>
                                        </div>
                                        <div className="flex-1 w-full min-h-0" dir="ltr">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <AreaChart data={data?.cashflowChart || []} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                                                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#6b7280' }} dy={4} minTickGap={20} />
                                                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#6b7280' }} tickFormatter={(val) => val === 0 ? '0' : `${val / 1000}k`} />
                                                    <RechartsTooltip content={<CustomTooltip />} cursor={{ stroke: '#e5e7eb', strokeWidth: 1 }} />
                                                    <Legend wrapperStyle={{ paddingTop: '2px', fontSize: '10.5px' }} iconType="circle" />
                                                    <Area type="monotone" name="المبيعات" dataKey="sales" stroke="#3b82f6" strokeWidth={2} fillOpacity={0.1} fill="#3b82f6" activeDot={{ r: 4, strokeWidth: 0 }} />
                                                    <Area type="monotone" name="المصروفات" dataKey="expenses" stroke="#ef4444" strokeWidth={2} fillOpacity={0.1} fill="#ef4444" activeDot={{ r: 4, strokeWidth: 0 }} />
                                                </AreaChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </div>

                                    {/* Top Selling Products */}
                                    <div className="bg-slate-50/40 rounded-xl p-2.5 border border-slate-200 flex flex-col min-h-[195px]">
                                        <div className="shrink-0 mb-1 flex items-center justify-between">
                                            <h2 className="text-xs font-black text-slate-900">المنتجات الأكثر مبيعاً</h2>
                                            <span className="text-[10.5px] font-bold text-slate-500">هذا الشهر</span>
                                        </div>
                                        <div className="flex-1 w-full min-h-0" dir="ltr">
                                            {data?.topProducts && data.topProducts.length > 0 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <ComposedChart data={data.topProducts.slice(0, 5)} margin={{ top: 4, right: 8, bottom: 0, left: 4 }} layout="vertical">
                                                        <CartesianGrid stroke="#f3f4f6" horizontal={true} vertical={false} strokeDasharray="3 3" />
                                                        <XAxis type="number" hide />
                                                        <YAxis
                                                            dataKey="name"
                                                            type="category"
                                                            axisLine={false}
                                                            tickLine={false}
                                                            width={118}
                                                            interval={0}
                                                            tick={{ fontSize: 10, fill: '#334155' }}
                                                            tickFormatter={(val: string) => (val && val.length > 16 ? `${val.slice(0, 15)}…` : val)}
                                                        />
                                                        <RechartsTooltip content={<CustomTooltip />} cursor={{ fill: '#f9fafb' }} />
                                                        <Bar dataKey="revenue" name="العائد" barSize={10} fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                                                        <Line dataKey="quantity" name="الكمية" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{ r: 2.5 }} />
                                                    </ComposedChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center justify-center text-gray-400 text-xs">لا توجد بيانات</div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 flex-1 min-h-[195px]">
                                    {/* Sales Categories */}
                                    <div className="bg-slate-50/40 rounded-xl p-2.5 border border-slate-200 flex flex-col min-h-[195px]">
                                        <h2 className="shrink-0 text-xs font-black text-slate-900 mb-0.5">مبيعات الأقسام</h2>
                                        <div className="flex-1 w-full min-h-0" dir="ltr">
                                            {data?.salesByCategory && data.salesByCategory.length > 0 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <RePieChart>
                                                        <Pie data={data.salesByCategory} cx="50%" cy="44%" innerRadius={34} outerRadius={54} paddingAngle={2} dataKey="value" stroke="none">
                                                            {data.salesByCategory.map((_: any, index: number) => (
                                                                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                            ))}
                                                        </Pie>
                                                        <RechartsTooltip content={<CustomTooltip />} />
                                                        <Legend verticalAlign="bottom" height={24} wrapperStyle={{ fontSize: '10px' }} iconType="circle" />
                                                    </RePieChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center justify-center text-gray-400 text-xs">لا توجد مبيعات</div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Expenses By Category */}
                                    <div className="bg-slate-50/40 rounded-xl p-2.5 border border-slate-200 flex flex-col min-h-[195px]">
                                        <h2 className="shrink-0 text-xs font-black text-slate-900 mb-0.5">توزيع المصروفات</h2>
                                        <div className="flex-1 w-full min-h-0" dir="ltr">
                                            {data?.expensesByCategory && data.expensesByCategory.length > 0 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <RePieChart>
                                                        <Pie data={data.expensesByCategory} cx="50%" cy="44%" innerRadius={0} outerRadius={54} dataKey="value" stroke="none">
                                                            {data.expensesByCategory.map((_: any, index: number) => (
                                                                <Cell key={`cell-${index}`} fill={COLORS[(index + 3) % COLORS.length]} />
                                                            ))}
                                                        </Pie>
                                                        <RechartsTooltip content={<CustomTooltip />} />
                                                        <Legend verticalAlign="bottom" height={24} wrapperStyle={{ fontSize: '10px' }} iconType="circle" />
                                                    </RePieChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center justify-center text-gray-400 text-xs">لا توجد مصروفات</div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Top Customers */}
                                    <div className="bg-slate-50/40 rounded-xl p-2.5 border border-slate-200 flex flex-col min-h-[195px]">
                                        <h2 className="shrink-0 text-xs font-black text-slate-900 mb-0.5">أكبر العملاء</h2>
                                        <div className="flex-1 w-full min-h-0" dir="ltr">
                                            {data?.topCustomers && data.topCustomers.length > 0 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <BarChart data={data.topCustomers.slice(0, 5)} layout="vertical" margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                                                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f3f4f6" />
                                                        <XAxis type="number" hide />
                                                        <YAxis
                                                            dataKey="name"
                                                            type="category"
                                                            axisLine={false}
                                                            tickLine={false}
                                                            width={102}
                                                            interval={0}
                                                            tick={{ fontSize: 10, fill: '#334155' }}
                                                            tickFormatter={(val: string) => (val && val.length > 14 ? `${val.slice(0, 13)}…` : val)}
                                                        />
                                                        <RechartsTooltip content={<CustomTooltip />} cursor={{ fill: '#f9fafb' }} />
                                                        <Bar dataKey="total" name="المشتريات" fill="#14b8a6" radius={[0, 4, 4, 0]} barSize={11}>
                                                            {data.topCustomers.slice(0, 5).map((_: any, index: number) => (
                                                                <Cell key={`cell-${index}`} fill={COLORS[(index + 1) % COLORS.length]} />
                                                            ))}
                                                        </Bar>
                                                    </BarChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center justify-center text-gray-400 text-xs">لا توجد بيانات</div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </section>
                </>
            )}
        </WorkspaceShell>
    )
}
