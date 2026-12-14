'use client'

import Navbar from '@/components/Navbar'
import SaasLandingPage from '@/components/SaasLandingPage'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    TrendingDown,
    TrendingUp,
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
    Scale,
    BarChart3,
    PackageCheck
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

interface CashflowPoint {
    date: string
    sales: number
    expenses: number
    profit: number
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
    const [cashflow, setCashflow] = useState<CashflowPoint[]>([])
    const [hoveredDay, setHoveredDay] = useState<CashflowPoint | null>(null)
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
            fetch('/api/dashboard', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
            fetch('/api/reports/analytics', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
        ])
            .then(([dashboardData, userData, rateData, analyticsData]) => {
                if (dashboardData && !dashboardData.error) setData(dashboardData)
                if (userData && !userData.error) setCurrentUser(userData)
                if (rateData && rateData.rate) setExchangeRate(rateData.rate)
                if (rateData && rateData.aedRate) setAedRate(rateData.aedRate)
                if (analyticsData && Array.isArray(analyticsData.cashflowChart)) {
                    setCashflow(analyticsData.cashflowChart.slice(-14))
                }
            })
            .catch(console.error)
            .finally(() => setLoading(false))
    }, [authLoading, authenticated])

    if (!authLoading && !authenticated) {
        return <SaasLandingPage />
    }

    if (authLoading) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-600 font-bold text-sm">
                جاري تحميل مساحة العمل...
            </div>
        )
    }

    const brandName = tenant?.name || 'نظام إدارة الأعمال'
    const brandColor = tenant?.primaryColor || '#0f172a'
    const baseCurrency = tenant?.baseCurrency || 'SDG'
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
    const activeBranchName = currentUser?.branch?.name || tenantUser?.branch?.name || 'الفرع الرئيسي'

    const maxChartVal = Math.max(
        1,
        ...cashflow.map(c => Math.max(c.sales || 0, c.expenses || 0, Math.max(0, c.profit || 0)))
    )

    return (
        <main className="min-h-screen bg-slate-50 pb-14">
            <Navbar />

            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-6 animate-fade-in">
                {/* Executive Header Bar (Clean SaaS Architectural Header) */}
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] relative overflow-hidden">
                    <div
                        className="absolute top-0 right-0 bottom-0 w-1.5"
                        style={{ backgroundColor: brandColor }}
                    />
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pr-2">
                        <div className="flex items-start sm:items-center gap-4">
                            <div
                                className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border border-slate-200 bg-slate-50 overflow-hidden shadow-xs"
                                style={!tenant?.logoUrl ? { backgroundColor: brandColor, borderColor: brandColor } : undefined}
                            >
                                {tenant?.logoUrl ? (
                                    <img
                                        src={tenant.logoUrl}
                                        alt={`شعار ${brandName}`}
                                        className="w-full h-full object-contain p-1.5 bg-white"
                                    />
                                ) : (
                                    <span className="text-2xl font-extrabold text-white">{brandName.trim()[0] || 'ن'}</span>
                                )}
                            </div>
                            <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                        <span>{activeBranchName}</span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                                        <Calendar size={12} className="text-slate-400" />
                                        <span>{todayDateFormatted}</span>
                                    </span>
                                    {liveUsdRate > 0 && baseCurrency !== 'USD' && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-blue-50 text-blue-700 border border-blue-200/70">
                                            1 USD = {liveUsdRate.toLocaleString()} {curSym}
                                        </span>
                                    )}
                                    {liveAedRate > 0 && baseCurrency !== 'AED' && (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-teal-50 text-teal-700 border border-teal-200/70">
                                            1 AED = {liveAedRate.toLocaleString()} {curSym}
                                        </span>
                                    )}
                                </div>
                                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
                                    {brandName}
                                </h1>
                                <p className="text-xs text-slate-500 font-medium">
                                    {tenant?.tagline || 'نظام الإدارة التنفيذي والمخزون والمبيعات متعدد الفروع'}
                                </p>
                            </div>
                        </div>

                        {/* Action Bar */}
                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                            <Link href="/sales/new">
                                <Button variant="primary" size="md" className="font-bold">
                                    <Plus size={16} />
                                    <span>فاتورة بيع جديدة</span>
                                </Button>
                            </Link>
                            <Link href="/bank-receipts">
                                <Button variant="secondary" size="md">
                                    <ShieldCheck size={16} className="text-emerald-600" />
                                    <span>فحص إشعار بنكي</span>
                                </Button>
                            </Link>
                            <Link href="/treasury">
                                <Button variant="secondary" size="md">
                                    <Receipt size={16} className="text-indigo-600" />
                                    <span>الخزنة والرقابة</span>
                                </Button>
                            </Link>
                        </div>
                    </div>
                </div>

                {/* 4 Executive Metric KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Daily Sales */}
                    <Card variant="enterprise">
                        <div className="flex justify-between items-start mb-3">
                            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
                                <Activity size={19} />
                            </div>
                            {liveUsdRate > 0 && baseCurrency !== 'USD' && data?.dailySales ? (
                                <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
                                    ${(data.dailySales / liveUsdRate).toFixed(1)}
                                </span>
                            ) : (
                                <span className="text-[11px] font-semibold text-slate-400">اليوم</span>
                            )}
                        </div>
                        <h3 className="text-slate-500 text-xs font-semibold mb-1">مبيعات اليوم</h3>
                        <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                            {loading ? '—' : (data?.dailySales || 0).toLocaleString()}{' '}
                            <span className="text-xs text-slate-400 font-sans font-semibold">{curSym}</span>
                        </div>
                    </Card>

                    {/* Monthly Sales */}
                    <Card variant="enterprise">
                        <div className="flex justify-between items-start mb-3">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                                <TrendingUp size={19} />
                            </div>
                            {liveUsdRate > 0 && baseCurrency !== 'USD' && data?.monthlySales ? (
                                <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
                                    ${(data.monthlySales / liveUsdRate).toFixed(0)}
                                </span>
                            ) : (
                                <span className="text-[11px] font-semibold text-slate-400">الشهر الحالي</span>
                            )}
                        </div>
                        <h3 className="text-slate-500 text-xs font-semibold mb-1">مبيعات الشهر (بالقيمة الحية)</h3>
                        <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums">
                            {loading ? '—' : (data?.monthlySales || 0).toLocaleString()}{' '}
                            <span className="text-xs text-slate-400 font-sans font-semibold">{curSym}</span>
                        </div>
                    </Card>

                    {/* Monthly Expenses */}
                    <Card variant="enterprise">
                        <div className="flex justify-between items-start mb-3">
                            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center">
                                <TrendingDown size={19} />
                            </div>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-100">
                                تشغيلية ومرتبات
                            </span>
                        </div>
                        <h3 className="text-slate-500 text-xs font-semibold mb-1">مصروفات الشهر</h3>
                        <div className="text-2xl font-extrabold text-rose-700 font-mono tabular-nums">
                            {loading ? '—' : (data?.monthlyExpenses || 0).toLocaleString()}{' '}
                            <span className="text-xs text-rose-400 font-sans font-semibold">{curSym}</span>
                        </div>
                    </Card>

                    {/* Net Monthly Profit */}
                    <Card variant="enterprise" className="border-emerald-200/80 bg-gradient-to-br from-white to-emerald-50/40">
                        <div className="flex justify-between items-start mb-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/80 flex items-center justify-center">
                                <DollarSign size={19} />
                            </div>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                محقق + غير محقق
                            </span>
                        </div>
                        <h3 className="text-slate-500 text-xs font-semibold mb-1">إجمالي صافي الربح الشهري</h3>
                        <div className="text-2xl font-extrabold text-emerald-700 font-mono tabular-nums">
                            {loading ? '—' : (data?.netProfit || 0).toLocaleString()}{' '}
                            <span className="text-xs text-emerald-500 font-sans font-semibold">{curSym}</span>
                        </div>
                    </Card>
                </div>

                {/* Interactive 14-Day Cashflow & Performance Chart */}
                <Card variant="enterprise">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                                <BarChart3 size={18} />
                            </div>
                            <div>
                                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                                    مؤشر الأداء والتدفق النقدي (آخر 14 يوماً)
                                </h2>
                                <p className="text-xs text-slate-500 font-medium">
                                    مقارنة يومية بين إجمالي المبيعات والمصروفات وصافي الهامش
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" />
                                المبيعات
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-xs bg-rose-400" />
                                المصروفات
                            </span>
                            {hoveredDay && (
                                <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-[11px]">
                                    {hoveredDay.date}: مبيعات {hoveredDay.sales.toLocaleString()} | مصروفات{' '}
                                    {hoveredDay.expenses.toLocaleString()}
                                </span>
                            )}
                        </div>
                    </div>

                    {loading ? (
                        <div className="h-44 bg-slate-100 rounded-xl animate-pulse" />
                    ) : cashflow.length === 0 ? (
                        <div className="h-36 flex items-center justify-center text-xs font-semibold text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                            ستظهر بيانات الرسم البياني تلقائياً بمجرد تسجيل أولى المبيعات أو المصروفات
                        </div>
                    ) : (
                        <div className="grid grid-cols-14 gap-1.5 sm:gap-2 items-end h-44 pt-4" style={{ gridTemplateColumns: `repeat(${cashflow.length}, minmax(0, 1fr))` }}>
                            {cashflow.map((point, idx) => {
                                const salesH = Math.max(4, Math.round(((point.sales || 0) / maxChartVal) * 100))
                                const expH = Math.max(point.expenses > 0 ? 4 : 0, Math.round(((point.expenses || 0) / maxChartVal) * 100))
                                return (
                                    <div
                                        key={idx}
                                        onMouseEnter={() => setHoveredDay(point)}
                                        onMouseLeave={() => setHoveredDay(null)}
                                        className="flex flex-col items-center h-full justify-end gap-1.5 group cursor-pointer"
                                    >
                                        <div className="w-full flex items-end justify-center gap-0.5 sm:gap-1 h-32 px-0.5 rounded-lg group-hover:bg-slate-50 transition-colors">
                                            <div
                                                className="w-2 sm:w-3 rounded-t-sm bg-indigo-600/90 group-hover:bg-indigo-600 transition-all"
                                                style={{ height: `${point.sales > 0 ? salesH : 2}%` }}
                                                title={`${point.date} — المبيعات: ${point.sales.toLocaleString()}`}
                                            />
                                            <div
                                                className="w-2 sm:w-3 rounded-t-sm bg-rose-400/85 group-hover:bg-rose-500 transition-all"
                                                style={{ height: `${point.expenses > 0 ? expH : 2}%` }}
                                                title={`${point.date} — المصروفات: ${point.expenses.toLocaleString()}`}
                                            />
                                        </div>
                                        <span className="text-[9px] sm:text-[10px] font-semibold text-slate-400 group-hover:text-slate-800 truncate max-w-full">
                                            {point.date}
                                        </span>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </Card>

                {/* Realized vs Unrealized Profit Statement */}
                {!loading && monthPB && (
                    <Card variant="enterprise">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-100">
                            <div className="flex items-center gap-3">
                                <div className="w-9 h-9 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100 flex items-center justify-center">
                                    <Scale size={18} />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                                        بيان الأرباح: الربح المحقق فعلياً مقابل الربح غير المحقق
                                    </h2>
                                    <p className="text-xs text-slate-500 font-medium">
                                        فصل المحصّل نقدياً وبنكياً عن الأرباح المعلّقة في الفواتير الآجلة وفروقات العملة
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/reports"
                                className="text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/70 border border-slate-200 px-3 py-1.5 rounded-xl flex items-center gap-1 transition-colors"
                            >
                                <span>تقرير الأرباح التفصيلي</span>
                                <ChevronLeft size={14} />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            {/* Realized Profit */}
                            <div className="rounded-xl bg-emerald-50/40 border border-emerald-200 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
                                        <CheckCircle2 size={13} className="text-emerald-600" />
                                        <span>الربح المحقق (المحصل)</span>
                                    </span>
                                    <span className="font-mono text-xs font-bold text-emerald-800">
                                        ${monthPB.netRealizedProfitUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-[11px] font-semibold text-slate-500">صافي الربح المحقق بعد المصروفات</div>
                                    <div
                                        className={`text-2xl font-extrabold font-mono tabular-nums mt-0.5 ${
                                            monthPB.netRealizedProfitSDG >= 0 ? 'text-emerald-800' : 'text-rose-700'
                                        }`}
                                    >
                                        {monthPB.netRealizedProfitSDG.toLocaleString()}{' '}
                                        <span className="text-xs font-sans font-semibold">{curSym}</span>
                                    </div>
                                </div>

                                <div className="pt-2.5 border-t border-emerald-200/70 space-y-1.5 text-[11px] font-semibold text-slate-600">
                                    <div className="flex justify-between">
                                        <span>إجمالي الربح المحقق:</span>
                                        <span className="font-mono font-bold text-slate-900">
                                            {monthPB.realizedGrossProfitSDG.toLocaleString()} {curSym}
                                        </span>
                                    </div>
                                    {monthPB.realizedFxRevalSDG !== 0 && (
                                        <div className="flex justify-between">
                                            <span>فروقات صرف محققة:</span>
                                            <span
                                                className={`font-mono font-bold ${
                                                    monthPB.realizedFxRevalSDG > 0 ? 'text-emerald-700' : 'text-rose-700'
                                                }`}
                                            >
                                                {monthPB.realizedFxRevalSDG > 0 ? '+' : ''}
                                                {monthPB.realizedFxRevalSDG.toLocaleString()} {curSym}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-slate-500">
                                        <span>التحصيلات الفعلية (كاش/بنك):</span>
                                        <span className="font-mono">
                                            {monthPB.collectedRevenueSDG.toLocaleString()} {curSym}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Unrealized Profit */}
                            <div className="rounded-xl bg-amber-50/40 border border-amber-200 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 bg-amber-100/80 px-2.5 py-1 rounded-lg">
                                        <Clock size={13} className="text-amber-700" />
                                        <span>الربح غير المحقق (الآجل)</span>
                                    </span>
                                    <span className="font-mono text-xs font-bold text-amber-900">
                                        ${monthPB.unrealizedGrossProfitUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-[11px] font-semibold text-slate-500">ربح معلّق في المبيعات الآجلة</div>
                                    <div className="text-2xl font-extrabold font-mono tabular-nums text-amber-900 mt-0.5">
                                        {monthPB.unrealizedGrossProfitSDG.toLocaleString()}{' '}
                                        <span className="text-xs font-sans font-semibold">{curSym}</span>
                                    </div>
                                </div>

                                <div className="pt-2.5 border-t border-amber-200/70 space-y-1.5 text-[11px] font-semibold text-slate-600">
                                    <div className="flex justify-between">
                                        <span>هامش تجاري آجل غير محصل:</span>
                                        <span className="font-mono font-bold text-slate-900">
                                            {monthPB.unrealizedCreditMarginSDG.toLocaleString()} {curSym}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>فرق إعادة تقييم العملة/الأصناف:</span>
                                        <span
                                            className={`font-mono font-bold ${
                                                monthPB.unrealizedFxRevalSDG > 0
                                                    ? 'text-emerald-700'
                                                    : monthPB.unrealizedFxRevalSDG < 0
                                                    ? 'text-rose-700'
                                                    : 'text-slate-500'
                                            }`}
                                        >
                                            {monthPB.unrealizedFxRevalSDG > 0 ? '+' : ''}
                                            {monthPB.unrealizedFxRevalSDG.toLocaleString()} {curSym}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-slate-500">
                                        <span>إجمالي الذمم الآجلة المفتوحة:</span>
                                        <span className="font-mono text-rose-700 font-bold">
                                            {(openPB?.liveReceivablesSDG ?? monthPB.uncollectedReceivablesSDG).toLocaleString()} {curSym}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Multi-Currency Floating Portfolio */}
                            <div className="rounded-xl bg-slate-900 text-white border border-slate-800 p-4 flex flex-col justify-between space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200 bg-white/10 px-2.5 py-1 rounded-lg">
                                        <Coins size={13} className="text-amber-300" />
                                        <span>محفظة الآجل المفتوحة</span>
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-400">
                                        {openPB?.openCreditCount || 0} فاتورة آجلة
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                                        <span className="text-[10px] font-semibold text-sky-300 block">آجل متحرك (دولار)</span>
                                        <span className="font-mono font-extrabold text-base text-white tabular-nums">
                                            ${(openPB?.openRemainingUSD || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                        </span>
                                        <span className="block text-[10px] text-slate-400 mt-0.5">
                                            {openPB?.openFloatingUsdCount || 0} فواتير
                                        </span>
                                    </div>
                                    <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                                        <span className="text-[10px] font-semibold text-teal-300 block">آجل متحرك (درهم)</span>
                                        <span className="font-mono font-extrabold text-base text-white tabular-nums">
                                            {(openPB?.openRemainingAED || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ
                                        </span>
                                        <span className="block text-[10px] text-slate-400 mt-0.5">
                                            {openPB?.openFloatingAedCount || 0} فواتير
                                        </span>
                                    </div>
                                </div>

                                <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px]">
                                    <span className="text-slate-400 font-semibold">إجمالي غير المحقق الكلي:</span>
                                    <span className="font-mono font-bold text-amber-300">
                                        {(openPB?.unrealizedGrossProfitSDG || 0).toLocaleString()} {curSym}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </Card>
                )}

                {/* Bottom Grid: Recent Sales & Stock Alerts */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Recent Sales (2 cols) */}
                    <div className="lg:col-span-2">
                        <Card variant="enterprise">
                            <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-100">
                                <div className="flex items-center gap-3">
                                    <div className="w-9 h-9 bg-blue-50 text-blue-600 rounded-xl border border-blue-100 flex items-center justify-center">
                                        <ShoppingCart size={18} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm sm:text-base font-extrabold text-slate-900">أحدث الفواتير والمبيعات</h2>
                                        <p className="text-xs text-slate-500 font-medium">سجل العمليات اليومية المباشرة</p>
                                    </div>
                                </div>
                                <Link
                                    href="/sales"
                                    className="text-xs font-bold text-slate-700 hover:text-slate-900 flex items-center gap-1 bg-slate-100 hover:bg-slate-200/70 px-3 py-1.5 rounded-lg transition-colors"
                                >
                                    <span>عرض الكل</span>
                                    <ChevronLeft size={14} />
                                </Link>
                            </div>

                            <div className="divide-y divide-slate-100">
                                {loading ? (
                                    [1, 2, 3].map(i => <div key={i} className="h-14 my-2 bg-slate-100 rounded-xl animate-pulse" />)
                                ) : !data?.recentSales || data.recentSales.length === 0 ? (
                                    <div className="text-center py-10 text-slate-400 font-semibold text-xs">
                                        لا توجد عمليات بيع حديثة حتى الآن
                                    </div>
                                ) : (
                                    data.recentSales.map((sale: any) => (
                                        <Link key={sale.id} href={`/sales/${sale.id}`} className="block py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors group">
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center font-mono font-bold text-xs text-slate-700 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900 transition-colors shrink-0">
                                                        #{sale.invoiceNumber || sale.id}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <h4 className="font-bold text-slate-800 text-sm flex items-center gap-1.5 flex-wrap truncate">
                                                            <span className="truncate">{sale.customer || 'عميل نقدي'}</span>
                                                            {sale.creditPricingMode === 'FLOATING_USD' && (
                                                                <span className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded font-bold">
                                                                    USD متحرك
                                                                </span>
                                                            )}
                                                            {sale.creditPricingMode === 'FLOATING_AED' && (
                                                                <span className="text-[10px] bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded font-bold">
                                                                    AED متحرك
                                                                </span>
                                                            )}
                                                        </h4>
                                                        <span className="text-[11px] text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                                                            <span>
                                                                {new Date(sale.createdAt).toLocaleTimeString('ar-SD', {
                                                                    hour: '2-digit',
                                                                    minute: '2-digit'
                                                                })}
                                                            </span>
                                                            <span className="w-1 h-1 bg-slate-300 rounded-full" />
                                                            <span>{sale.items?.length || 0} أصناف</span>
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="text-left shrink-0">
                                                    <div className="font-extrabold text-slate-900 font-mono text-sm sm:text-base tabular-nums">
                                                        {sale.total.toLocaleString()}{' '}
                                                        <span className="text-[11px] text-slate-400 font-sans font-semibold">{curSym}</span>
                                                    </div>
                                                    {sale.status === 'CREDIT' ? (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                            آجلة
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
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

                    {/* Low Stock Alerts (1 col) */}
                    <div>
                        <Card variant="enterprise">
                            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
                                <div className="w-9 h-9 bg-amber-50 text-amber-600 rounded-xl border border-amber-100 flex items-center justify-center">
                                    <AlertTriangle size={18} />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900">تنبيهات المخزون</h2>
                                    <p className="text-xs text-slate-500 font-medium">أصناف قاربت على الحد الأدنى</p>
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                {loading ? (
                                    [1, 2].map(i => <div key={i} className="h-14 bg-slate-100 rounded-xl animate-pulse" />)
                                ) : !data?.lowStockItems || data.lowStockItems.length === 0 ? (
                                    <div className="text-center py-8 px-4 text-slate-500 font-semibold text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200 flex flex-col items-center gap-2">
                                        <PackageCheck size={24} className="text-emerald-500" />
                                        <span>جميع الأصناف متوفرة بمستويات آمنة</span>
                                    </div>
                                ) : (
                                    data.lowStockItems.map((item: any) => (
                                        <div key={item.id} className="p-3 rounded-xl bg-amber-50/40 border border-amber-200/70 space-y-2">
                                            <div className="flex justify-between items-center text-xs">
                                                <span className="font-bold text-slate-800 truncate">{item.name}</span>
                                                <span className="font-bold text-amber-800 font-mono bg-amber-100 px-2 py-0.5 rounded-md shrink-0">
                                                    {item.quantity} متبقي
                                                </span>
                                            </div>
                                            <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                                                <div
                                                    className="bg-amber-500 h-1.5 rounded-full transition-all duration-500"
                                                    style={{ width: `${Math.min(100, (item.quantity / 20) * 100)}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="mt-5 pt-4 border-t border-slate-100">
                                <Link href="/inventory/add">
                                    <Button variant="secondary" className="w-full text-xs">
                                        <Plus size={14} />
                                        <span>تغذية أو إضافة صنف للمخزن</span>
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
