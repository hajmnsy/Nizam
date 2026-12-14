'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import { TrendingUp, TrendingDown, Activity, BarChart2, AlertCircle, Download, Users, Package, FileText, Calendar, DollarSign, Filter, CheckCircle2, Clock, Scale, Coins } from 'lucide-react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import {
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
    BarChart, Bar, Legend, PieChart as RePieChart, Pie, Cell, ComposedChart, Line
} from 'recharts'

export default function Reports() {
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
            .then(data => {
                setData(data)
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

    // Professional, subdued color palette commonly used in enterprise apps
    const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b', '#14b8a6', '#0ea5e9'];

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            return (
                <div className="bg-white p-3 rounded-lg shadow-lg border border-gray-200 flex flex-col gap-1.5 text-sm font-medium text-gray-700 dir-rtl text-right min-w-[140px]">
                    <p className="text-gray-500 mb-1 border-b border-gray-100 pb-1.5 text-xs">{label}</p>
                    {payload.map((entry: any, index: number) => (
                        <div key={`item-${index}`} className="flex justify-between items-center gap-4">
                            <div className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }}></div>
                                <span>{entry.name}</span>
                            </div>
                            <span className="font-semibold text-gray-900">{entry.value?.toLocaleString() || 0}</span>
                        </div>
                    ))}
                </div>
            );
        }
        return null;
    };

    return (
        <main className="min-h-screen bg-gray-50 pb-10">
            <Navbar />

            <div className="container mx-auto p-4 md:px-6 max-w-7xl animate-fade-in-up">
                
                {/* Header Section */}
                <div className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
                            التقارير التحليلية
                        </h1>
                        <p className="text-sm text-gray-500 mt-1">نظرة شاملة على الأداء المالي والتشغيلي</p>
                    </div>
                    <div className="flex gap-3 items-center">
                        <button
                            onClick={async () => {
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
                                    XLSX.utils.book_append_sheet(wb, salesWs, "المبيعات")

                                    const expensesWs = XLSX.utils.json_to_sheet(exportData.expenses.map((e: any) => ({
                                        'التصنيف': e.category,
                                        'الوصف': e.description,
                                        'المبلغ': e.amount,
                                        'التاريخ': new Date(e.date).toLocaleDateString('ar-SD')
                                    })))
                                    XLSX.utils.book_append_sheet(wb, expensesWs, "المصروفات")

                                    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
                                    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
                                    saveAs(blob, `تقرير_النظام_${new Date().toLocaleDateString('en-GB').replace(/\//g, '-')}.xlsx`)

                                } catch (error) {
                                    alert('حدث خطأ أثناء التصدير')
                                }
                            }}
                            className="bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors shadow-sm"
                        >
                            <Download size={16} />
                            تصدير إلى Excel
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="flex justify-center items-center h-64">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                    </div>
                ) : (
                    <div className="flex flex-col gap-6">

                        {/* KPI Cards Row (Realized vs Unrealized + Sales + Expenses) */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            
                            {/* Realized Profit */}
                            <div className="bg-white rounded-xl p-5 border-2 border-emerald-200 shadow-sm flex flex-col justify-between">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-2">
                                        <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                                            <CheckCircle2 size={20} />
                                        </div>
                                        <h3 className="text-xs font-bold text-emerald-800">الربح المحقق فعلياً</h3>
                                    </div>
                                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-bold">الشهر</span>
                                </div>
                                <div>
                                    <div className="flex items-baseline gap-1">
                                        <p className="text-2xl font-black font-mono text-emerald-800">
                                            {(data.stats.realizedProfit ?? data.stats.netProfit ?? 0).toLocaleString()}
                                        </p>
                                        <span className="text-xs font-bold text-emerald-600">ج.س</span>
                                    </div>
                                    <p className="text-[11px] text-gray-500 mt-1">أرباح المبيعات المسددة والدفعات المحصّلة</p>
                                </div>
                            </div>

                            {/* Unrealized Profit */}
                            <div className="bg-white rounded-xl p-5 border-2 border-amber-200 shadow-sm flex flex-col justify-between">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-2">
                                        <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
                                            <Clock size={20} />
                                        </div>
                                        <h3 className="text-xs font-bold text-amber-900">الربح غير المحقق</h3>
                                    </div>
                                    <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-bold">آجل وتقييم</span>
                                </div>
                                <div>
                                    <div className="flex items-baseline gap-1">
                                        <p className="text-2xl font-black font-mono text-amber-900">
                                            {(data.stats.unrealizedProfit ?? 0).toLocaleString()}
                                        </p>
                                        <span className="text-xs font-bold text-amber-700">ج.س</span>
                                    </div>
                                    <p className="text-[11px] text-gray-500 mt-1">
                                        آجل غير محصّل {(data.stats.unrealizedFxReval ?? 0) !== 0 ? `• فرق تقييم: ${data.stats.unrealizedFxReval > 0 ? '+' : ''}${data.stats.unrealizedFxReval.toLocaleString()}` : ''}
                                    </p>
                                </div>
                            </div>

                            {/* Total Sales */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col justify-between">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-2">
                                        <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                                            <Activity size={20} />
                                        </div>
                                        <h3 className="text-xs font-bold text-gray-600">إجمالي المبيعات (الشهر)</h3>
                                    </div>
                                </div>
                                <div>
                                    <div className="flex items-baseline gap-1">
                                        <p className="text-2xl font-black font-mono text-gray-900">
                                            {data.stats.monthlySales.toLocaleString()}
                                        </p>
                                        <span className="text-xs font-bold text-gray-500">ج.س</span>
                                    </div>
                                </div>
                            </div>

                            {/* Total Expenses */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col justify-between">
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex items-center gap-2">
                                        <div className="p-2 bg-rose-50 text-rose-600 rounded-lg">
                                            <TrendingDown size={20} />
                                        </div>
                                        <h3 className="text-xs font-bold text-gray-600">إجمالي المصروفات (الشهر)</h3>
                                    </div>
                                </div>
                                <div>
                                    <div className="flex items-baseline gap-1">
                                        <p className="text-2xl font-black font-mono text-rose-700">
                                            {data.stats.monthlyExpenses.toLocaleString()}
                                        </p>
                                        <span className="text-xs font-bold text-rose-500">ج.س</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Profit Query Section by Date / Range: Realized vs Unrealized in SDG & USD */}
                        <div className="bg-white rounded-2xl p-5 md:p-6 border-2 border-emerald-200 shadow-sm">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 border-b border-gray-100 pb-4">
                                <div>
                                    <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                        <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                                            <Scale size={22} />
                                        </div>
                                        استعلام الأرباح: الربح المحقق مقابل الربح غير المحقق (ج.س & USD)
                                    </h2>
                                    <p className="text-sm text-gray-500 mt-1">
                                        يفصل بدقة بين الربح المحصّل فعلياً والربح غير المحقق (المعلّق في الآجل وإعادة تقييم الدولار والدرهم الإماراتي)
                                    </p>
                                </div>

                                {/* Quick Date Filters */}
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        onClick={() => setQuickProfitPeriod('today')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${profitPeriodType === 'today' ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        أرباح اليوم
                                    </button>
                                    <button
                                        onClick={() => setQuickProfitPeriod('yesterday')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${profitPeriodType === 'yesterday' ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        أمس
                                    </button>
                                    <button
                                        onClick={() => setQuickProfitPeriod('week')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${profitPeriodType === 'week' ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        آخر 7 أيام
                                    </button>
                                    <button
                                        onClick={() => setQuickProfitPeriod('month')}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${profitPeriodType === 'month' ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        الشهر الحالي
                                    </button>
                                </div>
                            </div>

                            {/* Date Inputs Controls */}
                            <div className="flex flex-col sm:flex-row items-end gap-4 mb-6 bg-emerald-50/50 p-4 rounded-xl border border-emerald-100">
                                <div className="w-full sm:w-auto flex-1">
                                    <label className="text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1">
                                        <Calendar size={14} className="text-emerald-600" />
                                        من تاريخ:
                                    </label>
                                    <input
                                        type="date"
                                        value={profitStartDate}
                                        onChange={e => {
                                            setProfitStartDate(e.target.value);
                                            setProfitPeriodType('custom');
                                        }}
                                        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-800 outline-none focus:border-emerald-500 shadow-sm"
                                    />
                                </div>
                                <div className="w-full sm:w-auto flex-1">
                                    <label className="text-xs font-bold text-gray-700 mb-1.5 flex items-center gap-1">
                                        <Calendar size={14} className="text-emerald-600" />
                                        إلى تاريخ:
                                    </label>
                                    <input
                                        type="date"
                                        value={profitEndDate}
                                        onChange={e => {
                                            setProfitEndDate(e.target.value);
                                            setProfitPeriodType('custom');
                                        }}
                                        className="w-full bg-white border border-gray-300 rounded-lg px-3 py-2 text-sm font-bold text-gray-800 outline-none focus:border-emerald-500 shadow-sm"
                                    />
                                </div>
                                <button
                                    onClick={() => fetchProfitData(profitStartDate, profitEndDate)}
                                    disabled={loadingProfit}
                                    className="w-full sm:w-auto bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm px-6 py-2.5 rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                                >
                                    {loadingProfit ? (
                                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                                    ) : (
                                        <Filter size={16} />
                                    )}
                                    عرض الأرباح
                                </button>
                            </div>

                            {/* Profit Display Cards */}
                            {loadingProfit ? (
                                <div className="flex justify-center items-center py-12">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
                                </div>
                            ) : profitData ? (
                                <div className="space-y-5">
                                    {/* Row 1: Primary Realized vs Unrealized vs Combined Profit Trio */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* 1. Realized Profit Card */}
                                        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border-2 border-emerald-400 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                                            <div>
                                                <div className="flex justify-between items-center mb-2">
                                                    <span className="text-xs font-black text-emerald-900 bg-emerald-100 px-2.5 py-1 rounded-full border border-emerald-300 flex items-center gap-1">
                                                        <CheckCircle2 size={13} />
                                                        <span>الربح المحقق (المحصل فعلياً)</span>
                                                    </span>
                                                    <TrendingUp size={20} className="text-emerald-600" />
                                                </div>
                                                <h4 className="text-xs font-bold text-gray-600 mb-2">أرباح المبيعات المسددة والأقساط المحصّلة</h4>
                                                <div className="space-y-1">
                                                    <div className="flex items-baseline justify-between">
                                                        <span className="text-2xl font-black font-mono text-emerald-800">
                                                            {(profitData.realizedGrossProfitSDG ?? profitData.profitSDG ?? 0).toLocaleString()}
                                                        </span>
                                                        <span className="text-sm font-bold text-emerald-800">ج.س</span>
                                                    </div>
                                                    <div className="flex items-baseline justify-between pt-1.5 border-t border-emerald-200/70">
                                                        <span className="text-lg font-black font-mono text-emerald-950">
                                                            ${(profitData.realizedGrossProfitUSD ?? profitData.profitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                        <span className="text-xs font-bold text-emerald-700">USD</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="mt-3 pt-2.5 border-t border-emerald-200/80 space-y-1 text-[11px] font-bold text-emerald-950">
                                                <div className="flex justify-between">
                                                    <span>الصافي المحقق بعد المصروفات:</span>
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
                                        <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-400 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                                            <div>
                                                <div className="flex justify-between items-center mb-2">
                                                    <span className="text-xs font-black text-amber-950 bg-amber-100 px-2.5 py-1 rounded-full border border-amber-300 flex items-center gap-1">
                                                        <Clock size={13} />
                                                        <span>الربح غير المحقق (آجل وتقييم)</span>
                                                    </span>
                                                    <Coins size={20} className="text-amber-600" />
                                                </div>
                                                <h4 className="text-xs font-bold text-gray-600 mb-2">معلّق في المديونية الآجلة وتغير أسعار العملات</h4>
                                                <div className="space-y-1">
                                                    <div className="flex items-baseline justify-between">
                                                        <span className="text-2xl font-black font-mono text-amber-900">
                                                            {(profitData.unrealizedGrossProfitSDG ?? 0).toLocaleString()}
                                                        </span>
                                                        <span className="text-sm font-bold text-amber-800">ج.س</span>
                                                    </div>
                                                    <div className="flex items-baseline justify-between pt-1.5 border-t border-amber-200/70">
                                                        <span className="text-lg font-black font-mono text-amber-950">
                                                            ${(profitData.unrealizedGrossProfitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                        <span className="text-xs font-bold text-amber-800">USD</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="mt-3 pt-2.5 border-t border-amber-200/80 space-y-1 text-[11px] font-bold text-amber-950">
                                                <div className="flex justify-between">
                                                    <span>هامش تجاري آجل لم يُحصّل:</span>
                                                    <span className="font-mono font-black">{(profitData.unrealizedCreditMarginSDG ?? 0).toLocaleString()} ج.س</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span>فرق إعادة تقييم (دولار/درهم/صنف):</span>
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

                                        {/* 3. Total Combined Profit Card — Clean Architectural White */}
                                        <div className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
                                            <div>
                                                <div className="flex justify-between items-center mb-2">
                                                    <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200/80">
                                                        إجمالي الربح الكلي (محقق + غير محقق)
                                                    </span>
                                                    <Scale size={18} className="text-blue-700" />
                                                </div>
                                                <h4 className="text-xs font-medium text-slate-500 mb-2">الربح الإجمالي الكلي للنشاط بالقيمة الحية</h4>
                                                <div className="space-y-1">
                                                    <div className="flex items-baseline justify-between">
                                                        <span className="text-2xl font-bold font-mono text-slate-900">
                                                            {(profitData.totalGrossProfitSDG ?? profitData.profitSDG ?? 0).toLocaleString()}
                                                        </span>
                                                        <span className="text-xs font-medium text-slate-500">ج.س</span>
                                                    </div>
                                                    <div className="flex items-baseline justify-between pt-1.5 border-t border-gray-100">
                                                        <span dir="ltr" className="text-base font-bold font-mono text-emerald-700">
                                                            ${(profitData.totalGrossProfitUSD ?? profitData.profitUSD ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                        <span className="text-xs font-medium text-slate-400">USD</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="mt-3 pt-2.5 border-t border-gray-100 space-y-1 text-xs text-slate-600">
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
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Total Sales Card */}
                                        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4 shadow-sm">
                                            <div className="flex justify-between items-center mb-1.5">
                                                <span className="text-xs font-bold text-blue-800 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
                                                    إجمالي المبيعات (القيمة الحية)
                                                </span>
                                                <Activity size={18} className="text-blue-600" />
                                            </div>
                                            <div className="flex items-baseline justify-between mt-2">
                                                <span className="text-xl font-black font-mono text-blue-800">
                                                    {profitData.totalSalesSDG.toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                                                </span>
                                                <span className="text-sm font-black font-mono text-blue-950">
                                                    ${profitData.totalSalesUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </span>
                                            </div>
                                            <div className="mt-2 pt-2 border-t border-blue-200/60 flex justify-between text-[11px] font-bold text-blue-900">
                                                <span>محصّل: {(profitData.collectedRevenueSDG ?? 0).toLocaleString()}</span>
                                                <span className="text-rose-700">آجل مفتوح: {(profitData.uncollectedReceivablesSDG ?? 0).toLocaleString()}</span>
                                            </div>
                                        </div>

                                        {/* Total Cost Card */}
                                        <div className="bg-gradient-to-br from-slate-50 to-gray-100 border border-gray-200 rounded-xl p-4 shadow-sm">
                                            <div className="flex justify-between items-center mb-1.5">
                                                <span className="text-xs font-bold text-gray-800 bg-white px-2 py-0.5 rounded-full border border-gray-200">
                                                    تكلفة البضاعة المباعة
                                                </span>
                                                <TrendingDown size={18} className="text-gray-600" />
                                            </div>
                                            <div className="flex items-baseline justify-between mt-2">
                                                <span className="text-xl font-black font-mono text-gray-800">
                                                    {profitData.totalCostSDG.toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                                                </span>
                                                <span className="text-sm font-black font-mono text-gray-900">
                                                    ${profitData.totalCostUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </span>
                                            </div>
                                            <div className="mt-2 pt-2 border-t border-gray-200 flex justify-between text-[11px] font-bold text-gray-600">
                                                <span>المصروفات: {(profitData.expensesSDG ?? 0).toLocaleString()} ج.س</span>
                                                <span>(${(profitData.expensesUSD ?? 0).toLocaleString()})</span>
                                            </div>
                                        </div>

                                        {/* Floating Currencies Portfolio */}
                                        <div className="bg-gradient-to-br from-teal-50 to-cyan-50 border border-teal-200 rounded-xl p-4 shadow-sm">
                                            <div className="flex justify-between items-center mb-1.5">
                                                <span className="text-xs font-bold text-teal-900 bg-teal-100 px-2 py-0.5 rounded-full border border-teal-200">
                                                    الآجل المتحرك بالعملات ({profitData.openCreditCount ?? 0} فاتورة)
                                                </span>
                                                <DollarSign size={18} className="text-teal-700" />
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                                                <div className="bg-white/90 border border-blue-200 rounded-lg p-2">
                                                    <span className="text-[10px] font-bold text-blue-700 block">متبقي دولار ({profitData.openFloatingUsdCount ?? 0})</span>
                                                    <span className="font-mono font-black text-blue-950">
                                                        ${(profitData.openRemainingUSD ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                                    </span>
                                                </div>
                                                <div className="bg-white/90 border border-teal-200 rounded-lg p-2">
                                                    <span className="text-[10px] font-bold text-teal-700 block">متبقي درهم ({profitData.openFloatingAedCount ?? 0})</span>
                                                    <span className="font-mono font-black text-teal-950">
                                                        {(profitData.openRemainingAED ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Operational Summary Strip */}
                                    <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs font-bold text-gray-700">
                                        <div className="flex flex-wrap items-center gap-4">
                                            <span>الفواتير: <span className="text-blue-700 font-mono text-sm">{profitData.salesCount}</span> (<span className="text-emerald-700">{profitData.paidSalesCount ?? 0} مسددة</span> • <span className="text-amber-700">{profitData.openCreditCount ?? 0} آجلة</span>)</span>
                                            <span>القطع: <span className="text-purple-700 font-mono text-sm">{profitData.totalItemsQuantity}</span></span>
                                            <span>الدولار: <span className="text-blue-700 font-mono text-sm">{(profitData.currentUsdRate ?? profitData.averageExchangeRate).toLocaleString()} ج.س</span></span>
                                            {(profitData.currentAedRate ?? 0) > 0 && (
                                                <span>الدرهم: <span className="text-teal-700 font-mono text-sm">{profitData.currentAedRate.toLocaleString()} ج.س</span></span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        {/* Action Cards Row */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-6">
                            {/* Inventory Alert Link */}
                            <Link href="/inventory" className="block outline-none focus:ring-2 focus:ring-amber-500 rounded-xl">
                                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:border-amber-300 transition-colors flex items-center gap-4 cursor-pointer h-full">
                                    <div className="p-3 bg-amber-50 text-amber-600 rounded-lg">
                                        <AlertCircle size={24} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <h3 className="text-gray-900 font-semibold text-lg">{data.stats.lowStockCount}</h3>
                                            <span className="text-gray-700 font-medium text-sm">عناصر</span>
                                        </div>
                                        <p className="text-gray-500 text-sm">منتجات قاربت على النفاد، يرجى مراجعة المخزون</p>
                                    </div>
                                </div>
                            </Link>

                            {/* Movement Report Link */}
                            <Link href="/reports/movement" className="block outline-none focus:ring-2 focus:ring-blue-500 rounded-xl">
                                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:border-blue-300 transition-colors flex items-center gap-4 cursor-pointer h-full">
                                    <div className="p-3 bg-blue-50 text-blue-600 rounded-lg">
                                        <FileText size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-gray-900 font-semibold text-lg mb-0.5">حركة المقبوضات والمصروفات</h3>
                                        <p className="text-gray-500 text-sm">كشف تفصيلي وعرض وطباعة تقارير الحركة اليومية</p>
                                    </div>
                                </div>
                            </Link>
                        </div>

                        {/* Charts Area */}
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-6">
                            
                            {/* Main Cashflow Area Chart */}
                            <div className="lg:col-span-2 bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col h-[380px]">
                                <div className="mb-4">
                                    <h2 className="text-base font-semibold text-gray-900">التدفق المالي</h2>
                                    <p className="text-sm text-gray-500">حركة المبيعات ضد المصروفات (آخر 30 يوماً)</p>
                                </div>
                                <div className="flex-1 w-full" dir="ltr">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={data.cashflowChart} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                                            <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7280' }} dy={10} minTickGap={20} />
                                            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#6b7280' }} tickFormatter={(val) => val === 0 ? '0' : `${val/1000}k`} />
                                            <RechartsTooltip content={<CustomTooltip />} cursor={{ stroke: '#e5e7eb', strokeWidth: 1 }} />
                                            <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }} iconType="circle" />
                                            <Area type="monotone" name="المبيعات" dataKey="sales" stroke="#3b82f6" strokeWidth={2} fillOpacity={0.1} fill="#3b82f6" activeDot={{ r: 5, strokeWidth: 0 }} />
                                            <Area type="monotone" name="المصروفات" dataKey="expenses" stroke="#ef4444" strokeWidth={2} fillOpacity={0.1} fill="#ef4444" activeDot={{ r: 5, strokeWidth: 0 }} />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            {/* Top Selling Products */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col h-[380px]">
                                <div className="mb-4">
                                    <h2 className="text-base font-semibold text-gray-900">المنتجات الأكثر مبيعاً</h2>
                                    <p className="text-sm text-gray-500">هذا الشهر</p>
                                </div>
                                <div className="flex-1 w-full" dir="ltr">
                                    {data.topProducts && data.topProducts.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <ComposedChart data={data.topProducts} margin={{ top: 10, right: 0, bottom: 0, left: -20 }} layout="vertical">
                                                <CartesianGrid stroke="#f3f4f6" horizontal={true} vertical={false} strokeDasharray="3 3" />
                                                <XAxis type="number" hide />
                                                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#4b5563' }} width={70} />
                                                <RechartsTooltip content={<CustomTooltip />} cursor={{fill: '#f9fafb'}} />
                                                <Bar dataKey="revenue" name="العائد" barSize={12} fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                                                <Line dataKey="quantity" name="الكمية" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                                            </ComposedChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex items-center justify-center text-gray-400 text-sm">لا توجد بيانات</div>
                                    )}
                                </div>
                            </div>

                        </div>

                        {/* Third Row (Donuts & Bars) */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
                            
                            {/* Sales Categories */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col h-[340px]">
                                <div className="mb-2">
                                    <h2 className="text-base font-semibold text-gray-900">مبيعات الأقسام</h2>
                                </div>
                                <div className="flex-1 w-full relative" dir="ltr">
                                    {data.salesByCategory && data.salesByCategory.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <RePieChart>
                                                <Pie
                                                    data={data.salesByCategory}
                                                    cx="50%"
                                                    cy="45%"
                                                    innerRadius={60}
                                                    outerRadius={80}
                                                    paddingAngle={2}
                                                    dataKey="value"
                                                    stroke="none"
                                                >
                                                    {data.salesByCategory.map((entry: any, index: number) => (
                                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                    ))}
                                                </Pie>
                                                <RechartsTooltip content={<CustomTooltip />} />
                                                <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '12px' }} iconType="circle" />
                                            </RePieChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex items-center justify-center text-gray-400 text-sm">لا توجد مبيعات</div>
                                    )}
                                </div>
                            </div>

                            {/* Expenses By Category */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col h-[340px]">
                                <div className="mb-2">
                                    <h2 className="text-base font-semibold text-gray-900">توزيع المصروفات</h2>
                                </div>
                                <div className="flex-1 w-full" dir="ltr">
                                    {data.expensesByCategory && data.expensesByCategory.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <RePieChart>
                                                <Pie
                                                    data={data.expensesByCategory}
                                                    cx="50%"
                                                    cy="45%"
                                                    innerRadius={0}
                                                    outerRadius={80}
                                                    dataKey="value"
                                                    stroke="none"
                                                >
                                                    {data.expensesByCategory.map((entry: any, index: number) => (
                                                        <Cell key={`cell-${index}`} fill={COLORS[(index + 3) % COLORS.length]} />
                                                    ))}
                                                </Pie>
                                                <RechartsTooltip content={<CustomTooltip />} />
                                                <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '12px' }} iconType="circle" />
                                            </RePieChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex items-center justify-center text-gray-400 text-sm">لا توجد مصروفات</div>
                                    )}
                                </div>
                            </div>

                            {/* Top Customers */}
                            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-sm flex flex-col h-[340px]">
                                <div className="mb-4">
                                    <h2 className="text-base font-semibold text-gray-900">أكبر العملاء</h2>
                                </div>
                                <div className="flex-1 w-full" dir="ltr">
                                    {data.topCustomers && data.topCustomers.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={data.topCustomers} layout="vertical" margin={{ top: 0, right: 10, left: 10, bottom: 0 }}>
                                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f3f4f6" />
                                                <XAxis type="number" hide />
                                                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#4b5563' }} width={70} />
                                                <RechartsTooltip content={<CustomTooltip />} cursor={{fill: '#f9fafb'}} />
                                                <Bar dataKey="total" name="المشتريات" fill="#14b8a6" radius={[0, 4, 4, 0]} barSize={14}>
                                                    {data.topCustomers.map((entry: any, index: number) => (
                                                        <Cell key={`cell-${index}`} fill={COLORS[(index + 1) % COLORS.length]} />
                                                    ))}
                                                </Bar>
                                            </BarChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex items-center justify-center text-gray-400 text-sm">لا توجد بيانات</div>
                                    )}
                                </div>
                            </div>
                            
                        </div>

                    </div>
                )}
            </div>
        </main>
    )
}
