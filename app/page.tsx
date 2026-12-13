'use client'

import Navbar from '@/components/Navbar'
import SaasLandingPage from '@/components/SaasLandingPage'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    TrendingUp,
    TrendingDown,
    DollarSign,
    AlertTriangle,
    ShoppingCart,
    Plus,
    Activity,
    Calendar,
    ShieldCheck,
    Receipt,
    ChevronLeft,
    Clock,
    CheckCircle2,
    Coins,
    Scale
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface ProfitBreakdownMonth {
    realizedGrossProfitSDG: number
    realizedGrossProfitUSD: number
    realizedTradingProfitSDG: number
    realizedFxRevalSDG: number
    netRealizedProfitSDG: number
    netRealizedProfitUSD: number
    unrealizedGrossProfitSDG: number
    unrealizedGrossProfitUSD: number
    unrealizedCreditMarginSDG: number
    unrealizedFxRevalSDG: number
    totalGrossProfitSDG: number
    totalGrossProfitUSD: number
    totalNetProfitSDG: number
    totalNetProfitUSD: number
    collectedRevenueSDG: number
    uncollectedReceivablesSDG: number
    openCreditCount: number
    openFloatingUsdCount: number
    openFloatingAedCount: number
    openFloatingItemCount: number
    openRemainingUSD: number
    openRemainingAED: number
}

interface DashboardData {
    dailySales: number
    monthlySales: number
    monthlyExpenses: number
    netProfit: number
    lowStockItems: any[]
    recentSales: any[]
    profitBreakdown?: {
        month: ProfitBreakdownMonth
        openCredits: {
            openCreditCount: number
            openFloatingUsdCount: number
            openFloatingAedCount: number
            openFloatingItemCount: number
            openFixedCreditCount: number
            liveReceivablesSDG: number
            openRemainingUSD: number
            openRemainingAED: number
            unrealizedGrossProfitSDG: number
            unrealizedGrossProfitUSD: number
            unrealizedCreditMarginSDG: number
            unrealizedFxRevalSDG: number
        }
        rates: {
            usdRate: number
            aedRate: number
        }
    }
}

export default function Home() {
    const { loading: authLoading, authenticated, user: tenantUser, tenant } = useTenant()
    const [data, setData] = useState<DashboardData | null>(null)
    const [loading, setLoading] = useState(true)
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [aedRate, setAedRate] = useState<number>(0)

    useEffect(() => {
        if (authLoading) return
        if (!authenticated) {
            setLoading(false)
            return
        }
        Promise.all([
            fetch('/api/dashboard', { cache: 'no-store' }).then(r => r.json()),
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => r.json())
        ]).then(([dashboardData, userData, rateData]) => {
            if (dashboardData && !dashboardData.error) setData(dashboardData)
            if (userData && !userData.error) setCurrentUser(userData)
            if (rateData && rateData.rate) setExchangeRate(rateData.rate)
            if (rateData && rateData.aedRate) setAedRate(rateData.aedRate)
        }).catch(console.error)
        .finally(() => setLoading(false))
    }, [authLoading, authenticated])

    if (!authLoading && !authenticated) {
        return <SaasLandingPage />
    }

    if (authLoading) {
        return (
            <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 font-bold text-sm">
                جاري تحميل المنصة...
            </div>
        )
    }

    const brandName = tenant?.name || 'نظام إدارة الأعمال'
    const brandColor = tenant?.primaryColor || '#0f172a'
    const curSym = tenant?.baseCurrencySymbol || 'ج.س'

    const todayDateFormatted = new Date().toLocaleDateString('ar-SD', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    })

    const monthPB = data?.profitBreakdown?.month
    const openPB = data?.profitBreakdown?.openCredits
    const liveUsdRate = exchangeRate || data?.profitBreakdown?.rates?.usdRate || 0
    const liveAedRate = aedRate || data?.profitBreakdown?.rates?.aedRate || 0

    return (
        <main className="min-h-screen bg-slate-50/80">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                
                {/* Executive Corporate Hero Header (Dynamic White-Label) */}
                <div
                    className="relative rounded-3xl text-white p-6 md:p-8 overflow-hidden shadow-2xl shadow-indigo-950/20 border border-slate-800"
                    style={{ background: `linear-gradient(135deg, ${brandColor} 0%, #0f172a 100%)` }}
                >
                    {/* Background Decorative Ambient Gradients */}
                    <div className="absolute top-0 right-0 w-96 h-96 bg-white/10 rounded-full blur-3xl pointer-events-none -translate-y-1/2 translate-x-1/3"></div>
                    <div className="absolute bottom-0 left-0 w-80 h-80 bg-blue-500/15 rounded-full blur-3xl pointer-events-none translate-y-1/3 -translate-x-1/4"></div>

                    <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div className="flex items-center gap-4">
                            <div className="w-16 h-16 md:w-20 md:h-20 flex items-center justify-center shrink-0 rounded-2xl bg-white/10 border border-white/20 p-1.5 overflow-hidden">
                                {tenant?.logoUrl ? (
                                    <img
                                        src={tenant.logoUrl}
                                        alt={`شعار ${brandName}`}
                                        className="w-full h-full object-contain rounded-xl bg-white/95 p-1"
                                    />
                                ) : (
                                    <span className="text-3xl font-black text-white">{brandName.trim()[0] || 'ن'}</span>
                                )}
                            </div>
                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                                        <span>🟢 {currentUser?.branch?.name || tenantUser?.branch?.name || brandName}</span>
                                    </span>
                                    <span className="text-slate-200 text-xs font-bold flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-full border border-white/15">
                                        <Calendar size={14} className="text-slate-300" />
                                        <span>{todayDateFormatted}</span>
                                    </span>
                                    {liveUsdRate > 0 && (
                                        <span className="text-blue-200 text-xs font-mono font-black bg-blue-500/20 px-3 py-1.5 rounded-full border border-blue-400/30">
                                            💵 1$ = {liveUsdRate.toLocaleString()} {curSym}
                                        </span>
                                    )}
                                    {liveAedRate > 0 && (
                                        <span className="text-teal-200 text-xs font-mono font-black bg-teal-500/20 px-3 py-1.5 rounded-full border border-teal-400/30">
                                            🇦🇪 1 د.إ = {liveAedRate.toLocaleString()} {curSym}
                                        </span>
                                    )}
                                </div>
                                <h1 className="text-xl md:text-2xl font-black text-white">{brandName}</h1>
                                <p className="text-xs text-slate-300 font-medium">
                                    {tenant?.tagline || 'نظام الإدارة التنفيذي والمخزون والمبيعات متعدد الفروع'}
                                </p>
                            </div>
                        </div>

                        {/* Quick Action Buttons */}
                        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                            <Link href="/sales/new" className="flex-1 md:flex-none">
                                <Button variant="gradient" size="lg" className="w-full font-black text-sm px-6 py-3 shadow-lg shadow-blue-500/25">
                                    <Plus size={18} />
                                    <span>فاتورة بيع جديدة</span>
                                </Button>
                            </Link>
                            <Link href="/bank-receipts" className="flex-1 md:flex-none">
                                <Button variant="glass" size="lg" className="w-full text-emerald-300 border-emerald-400/30 hover:bg-emerald-500/15 font-black text-sm px-5 py-3">
                                    <ShieldCheck size={18} />
                                    <span>فحص إشعار بنكي</span>
                                </Button>
                            </Link>
                            <Link href="/treasury" className="flex-1 md:flex-none">
                                <Button variant="glass" size="lg" className="w-full text-white border-white/20 hover:bg-white/10 font-black text-sm px-5 py-3">
                                    <Receipt size={18} />
                                    <span>الخزنة والرقابة</span>
                                </Button>
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Executive Metric KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    
                    {/* Daily Sales */}
                    <Card variant="enterprise" className="relative overflow-hidden group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 flex items-center justify-center font-bold transition-transform group-hover:scale-110">
                                <Activity size={24} />
                            </div>
                            {liveUsdRate > 0 && data?.dailySales ? (
                                <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                                    ${(data.dailySales / liveUsdRate).toFixed(1)}
                                </span>
                            ) : null}
                        </div>
                        <h3 className="text-slate-500 text-xs font-bold mb-1">مبيعات اليوم</h3>
                        <div className="text-2xl md:text-3xl font-black text-slate-800 tracking-tight font-mono">
                            {loading ? '...' : (data?.dailySales || 0).toLocaleString()} <span className="text-xs text-slate-400 font-bold font-sans">ج.س</span>
                        </div>
                    </Card>

                    {/* Monthly Sales */}
                    <Card variant="enterprise" className="relative overflow-hidden group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center font-bold transition-transform group-hover:scale-110">
                                <Calendar size={24} />
                            </div>
                            {liveUsdRate > 0 && data?.monthlySales ? (
                                <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                                    ${(data.monthlySales / liveUsdRate).toFixed(0)}
                                </span>
                            ) : null}
                        </div>
                        <h3 className="text-slate-500 text-xs font-bold mb-1">مبيعات الشهر (بالقيمة الحية)</h3>
                        <div className="text-2xl md:text-3xl font-black text-slate-800 tracking-tight font-mono">
                            {loading ? '...' : (data?.monthlySales || 0).toLocaleString()} <span className="text-xs text-slate-400 font-bold font-sans">ج.س</span>
                        </div>
                    </Card>

                    {/* Monthly Expenses */}
                    <Card variant="enterprise" className="relative overflow-hidden group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center font-bold transition-transform group-hover:scale-110">
                                <TrendingDown size={24} />
                            </div>
                            <span className="text-xs font-bold px-2 py-1 rounded-full bg-rose-50 text-rose-600 border border-rose-100">
                                تشغيلية ومرتبات
                            </span>
                        </div>
                        <h3 className="text-slate-500 text-xs font-bold mb-1">مصروفات الشهر</h3>
                        <div className="text-2xl md:text-3xl font-black text-rose-700 tracking-tight font-mono">
                            {loading ? '...' : (data?.monthlyExpenses || 0).toLocaleString()} <span className="text-xs text-rose-400 font-bold font-sans">ج.س</span>
                        </div>
                    </Card>

                    {/* Net Combined Monthly Profit */}
                    <Card variant="gradient" className="relative overflow-hidden group border-emerald-200">
                        <div className="flex justify-between items-start mb-4">
                            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold transition-transform group-hover:scale-110">
                                <DollarSign size={24} />
                            </div>
                            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100/80 text-emerald-800 border border-emerald-200">
                                محقق + غير محقق
                            </span>
                        </div>
                        <h3 className="text-slate-500 text-xs font-bold mb-1">إجمالي صافي الربح الشهري</h3>
                        <div className="text-2xl md:text-3xl font-black text-emerald-700 tracking-tight font-mono">
                            {loading ? '...' : (data?.netProfit || 0).toLocaleString()} <span className="text-xs text-emerald-500 font-bold font-sans">ج.س</span>
                        </div>
                    </Card>

                </div>

                {/* Realized vs. Unrealized Profit Panel (بيان الربح المحقق مقابل الربح غير المحقق) */}
                {!loading && monthPB && (
                    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 md:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100">
                                    <Scale size={20} />
                                </div>
                                <div>
                                    <h2 className="text-base md:text-lg font-black text-slate-900">
                                        تفصيل الأرباح: الربح المحقق فعلياً مقابل الربح غير المحقق (الآجل والعملات)
                                    </h2>
                                    <p className="text-xs text-slate-500 font-medium">
                                        يُفصل الربح المحصّل فعلياً عن الربح المعلّق في المبيعات الآجلة وفروقات أسعار الصرف (الدولار والدرهم الإماراتي)
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/reports"
                                className="text-xs font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3.5 py-2 rounded-xl flex items-center gap-1 transition-colors"
                            >
                                <span>تقرير الأرباح التفصيلي</span>
                                <ChevronLeft size={14} />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            {/* 1. Realized Profit Card */}
                            <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 border-2 border-emerald-300 p-4 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-900 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-full">
                                        <CheckCircle2 size={14} className="text-emerald-700" />
                                        <span>الربح المحقق (المحصل فعلياً)</span>
                                    </span>
                                    <span className="font-mono text-xs font-black text-emerald-800">
                                        ${monthPB.netRealizedProfitUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-xs font-bold text-slate-500">صافي الربح المحقق بعد المصروفات (الشهر):</div>
                                    <div className={`text-2xl font-black font-mono mt-0.5 ${monthPB.netRealizedProfitSDG >= 0 ? 'text-emerald-800' : 'text-rose-700'}`}>
                                        {monthPB.netRealizedProfitSDG.toLocaleString()} <span className="text-xs font-sans font-bold">ج.س</span>
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-emerald-200/80 space-y-1 text-[11px] font-bold text-slate-700">
                                    <div className="flex justify-between">
                                        <span>إجمالي الربح المحقق (قبل المصروفات):</span>
                                        <span className="font-mono font-black text-emerald-900">{monthPB.realizedGrossProfitSDG.toLocaleString()} ج.س</span>
                                    </div>
                                    {monthPB.realizedFxRevalSDG !== 0 && (
                                        <div className="flex justify-between">
                                            <span>فروقات صرف محققة (من دفعات مسددة):</span>
                                            <span className={`font-mono font-black ${monthPB.realizedFxRevalSDG > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                {monthPB.realizedFxRevalSDG > 0 ? '+' : ''}{monthPB.realizedFxRevalSDG.toLocaleString()} ج.س
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-slate-500">
                                        <span>التحصيلات الفعلية (كاش/بنك):</span>
                                        <span className="font-mono">{monthPB.collectedRevenueSDG.toLocaleString()} ج.س</span>
                                    </div>
                                </div>
                            </div>

                            {/* 2. Unrealized Profit Card */}
                            <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/60 border-2 border-amber-300 p-4 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-950 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-full">
                                        <Clock size={14} className="text-amber-700" />
                                        <span>الربح غير المحقق (آجل وإعادة تقييم)</span>
                                    </span>
                                    <span className="font-mono text-xs font-black text-amber-900">
                                        ${monthPB.unrealizedGrossProfitUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-xs font-bold text-slate-500">ربح معلّق في الفواتير الآجلة (الشهر):</div>
                                    <div className="text-2xl font-black font-mono text-amber-900 mt-0.5">
                                        {monthPB.unrealizedGrossProfitSDG.toLocaleString()} <span className="text-xs font-sans font-bold">ج.س</span>
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-amber-200/80 space-y-1 text-[11px] font-bold text-slate-700">
                                    <div className="flex justify-between">
                                        <span>هامش تجاري آجل لم يُحصّل بعد:</span>
                                        <span className="font-mono font-black text-amber-950">{monthPB.unrealizedCreditMarginSDG.toLocaleString()} ج.س</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>فرق إعادة تقييم (دولار / درهم / أصناف):</span>
                                        <span className={`font-mono font-black ${
                                            monthPB.unrealizedFxRevalSDG > 0
                                                ? 'text-emerald-700'
                                                : monthPB.unrealizedFxRevalSDG < 0
                                                ? 'text-rose-700'
                                                : 'text-slate-500'
                                        }`}>
                                            {monthPB.unrealizedFxRevalSDG > 0 ? '+' : ''}{monthPB.unrealizedFxRevalSDG.toLocaleString()} ج.س
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-slate-500">
                                        <span>إجمالي الذمم الآجلة المفتوحة الآن:</span>
                                        <span className="font-mono text-rose-700 font-black">
                                            {(openPB?.liveReceivablesSDG ?? monthPB.uncollectedReceivablesSDG).toLocaleString()} ج.س
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* 3. Open Multi-Currency Floating Credit Portfolio */}
                            <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white border border-slate-800 p-4 flex flex-col justify-between space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-200 bg-white/10 border border-white/15 px-2.5 py-1 rounded-full">
                                        <Coins size={14} className="text-amber-300" />
                                        <span>محفظة الآجل المفتوحة (كل الفترات)</span>
                                    </span>
                                    <span className="text-[11px] font-bold text-slate-300">
                                        {openPB?.openCreditCount || 0} فاتورة آجلة
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div className="bg-white/10 rounded-xl p-2.5 border border-white/10">
                                        <span className="text-[10px] font-bold text-blue-200 block">💵 آجل متحرك (دولار)</span>
                                        <span className="font-mono font-black text-base text-white">
                                            ${(openPB?.openRemainingUSD || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                        </span>
                                        <span className="block text-[10px] text-slate-300">{openPB?.openFloatingUsdCount || 0} فواتير</span>
                                    </div>
                                    <div className="bg-white/10 rounded-xl p-2.5 border border-white/10">
                                        <span className="text-[10px] font-bold text-teal-200 block">🇦🇪 آجل متحرك (درهم)</span>
                                        <span className="font-mono font-black text-base text-white">
                                            {(openPB?.openRemainingAED || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ
                                        </span>
                                        <span className="block text-[10px] text-slate-300">{openPB?.openFloatingAedCount || 0} فواتير</span>
                                    </div>
                                </div>

                                <div className="pt-2 border-t border-white/15 flex items-center justify-between text-[11px]">
                                    <span className="text-slate-300 font-bold">إجمالي الربح غير المحقق الكلي:</span>
                                    <span className="font-mono font-black text-amber-300">
                                        {(openPB?.unrealizedGrossProfitSDG || 0).toLocaleString()} ج.س
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Main Content Feed: Recent Operations & Stock Alerts */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                    {/* Recent Invoices Feed (2 Columns) */}
                    <div className="lg:col-span-2 space-y-4">
                        <Card variant="enterprise" className="p-6">
                            <div className="flex justify-between items-center mb-6 pb-4 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                                        <ShoppingCart size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-lg font-black text-slate-800">أحدث عمليات البيع والفواتير</h2>
                                        <p className="text-xs text-slate-400 font-medium">سجل المبيعات اليومية المباشرة</p>
                                    </div>
                                </div>
                                <Link href="/sales" className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors">
                                    <span>عرض الكل</span>
                                    <ChevronLeft size={14} />
                                </Link>
                            </div>

                            <div className="space-y-3">
                                {loading ? (
                                    [1, 2, 3].map(i => <div key={i} className="h-16 bg-slate-100 rounded-2xl animate-pulse"></div>)
                                ) : !data?.recentSales || data.recentSales.length === 0 ? (
                                    <div className="text-center py-10 text-slate-400 font-bold text-sm">
                                        لا توجد عمليات بيع حديثة
                                    </div>
                                ) : (
                                    data.recentSales.map((sale: any) => (
                                        <Link key={sale.id} href={`/sales/${sale.id}`}>
                                            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50/80 hover:bg-indigo-50/40 border border-slate-200/60 hover:border-indigo-200 transition-all duration-300 group">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center font-mono font-bold text-xs text-slate-700 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 transition-colors shadow-sm">
                                                        #{sale.invoiceNumber || sale.id}
                                                    </div>
                                                    <div>
                                                        <h4 className="font-bold text-slate-800 text-sm flex items-center gap-1.5 flex-wrap">
                                                            <span>{sale.customer || 'عميل نقدي'}</span>
                                                            {sale.creditPricingMode === 'FLOATING_USD' && (
                                                                <span className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-black">💵 دولار</span>
                                                            )}
                                                            {sale.creditPricingMode === 'FLOATING_AED' && (
                                                                <span className="text-[10px] bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded font-black">🇦🇪 درهم</span>
                                                            )}
                                                        </h4>
                                                        <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                                                            <span>{new Date(sale.createdAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}</span>
                                                            <span className="w-1 h-1 bg-slate-300 rounded-full"></span>
                                                            <span>{sale.items?.length || 0} أصناف</span>
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="text-left">
                                                    <div className="font-black text-slate-800 font-mono text-base">
                                                        {sale.total.toLocaleString()} <span className="text-xs text-slate-400 font-sans font-bold">ج.س</span>
                                                    </div>
                                                    {sale.status === 'CREDIT' ? (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200/80">
                                                            <Clock size={10} />
                                                            آجلة
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
                                                            <CheckCircle2 size={10} />
                                                            مسددة
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </Link>
                                    ))
                                )}
                            </div>
                        </Card>
                    </div>

                    {/* Stock Alert Feed (1 Column) */}
                    <div className="space-y-4">
                        <Card variant="enterprise" className="p-6 border-amber-200/60">
                            <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
                                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                                    <AlertTriangle size={20} />
                                </div>
                                <div>
                                    <h2 className="text-lg font-black text-slate-800">تنبيهات نواقص المخزون</h2>
                                    <p className="text-xs text-slate-400 font-medium">أصناف شارفت على النفاد</p>
                                </div>
                            </div>

                            <div className="space-y-3">
                                {loading ? (
                                    [1, 2].map(i => <div key={i} className="h-16 bg-slate-100 rounded-2xl animate-pulse"></div>)
                                ) : !data?.lowStockItems || data.lowStockItems.length === 0 ? (
                                    <div className="text-center py-8 text-slate-400 font-bold text-sm bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                                        جميع المنتجات متوفرة بشكل ممتاز 👍
                                    </div>
                                ) : (
                                    data.lowStockItems.map((item: any) => (
                                        <div key={item.id} className="p-3.5 rounded-2xl bg-amber-50/50 border border-amber-200/60 space-y-2">
                                            <div className="flex justify-between items-center text-xs">
                                                <span className="font-bold text-slate-800">{item.name}</span>
                                                <span className="font-bold text-amber-700 font-mono bg-amber-100 px-2 py-0.5 rounded-full">
                                                    المتبقي: {item.quantity}
                                                </span>
                                            </div>
                                            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                                <div 
                                                    className="bg-amber-500 h-1.5 rounded-full transition-all duration-500" 
                                                    style={{ width: `${Math.min(100, (item.quantity / 20) * 100)}%` }}
                                                ></div>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="mt-6 pt-4 border-t border-slate-100">
                                <Link href="/inventory/add">
                                    <Button variant="outline" className="w-full text-xs">
                                        <Plus size={14} />
                                        <span>إضافة كميات جديدة للمخزن</span>
                                    </Button>
                                </Link>
                            </div>
                        </Card>
                    </div>

                </div>

            </div>
        </main>
    )
}
