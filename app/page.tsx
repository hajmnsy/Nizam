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
    PackageCheck,
    ArrowUpLeft
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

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

function formatCompact(n: number): string {
    if (!Number.isFinite(n) || n === 0) return '0'
    const abs = Math.abs(n)
    if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (abs >= 1_000) return `${(n / 1_000).toFixed(0)}K`
    return Math.round(n).toString()
}

export default function Home() {
    const { loading: authLoading, authenticated, user: tenantUser, tenant } = useTenant()
    const [data, setData] = useState<DashboardData | null>(null)
    const [cashflow, setCashflow] = useState<CashflowPoint[]>([])
    const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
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

    const chartGeometry = useMemo(() => {
        const points = cashflow
        if (!points.length) return null
        const W = 720
        const H = 200
        const padLeft = 48
        const padRight = 14
        const padTop = 16
        const padBottom = 28
        const plotW = W - padLeft - padRight
        const plotH = H - padTop - padBottom

        const rawMax = Math.max(1, ...points.map(p => Math.max(p.sales || 0, p.expenses || 0)))
        const yMax = rawMax * 1.15
        const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW / 2

        const coords = points.map((p, i) => {
            const x = points.length > 1 ? padLeft + i * stepX : padLeft + plotW / 2
            const ySales = padTop + plotH - ((p.sales || 0) / yMax) * plotH
            const yExp = padTop + plotH - ((p.expenses || 0) / yMax) * plotH
            const expH = Math.max(0, ((p.expenses || 0) / yMax) * plotH)
            return { x, ySales, yExp, expH, point: p }
        })

        // Smooth cubic Bezier path for sales
        let linePath = ''
        coords.forEach((c, i) => {
            if (i === 0) {
                linePath = `M ${c.x.toFixed(1)} ${c.ySales.toFixed(1)}`
            } else {
                const prev = coords[i - 1]
                const cx = ((prev.x + c.x) / 2).toFixed(1)
                linePath += ` C ${cx} ${prev.ySales.toFixed(1)}, ${cx} ${c.ySales.toFixed(1)}, ${c.x.toFixed(1)} ${c.ySales.toFixed(1)}`
            }
        })

        const baseY = padTop + plotH
        const areaPath =
            coords.length > 0
                ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`
                : ''

        const yTicks = [0, 0.33, 0.66, 1].map(frac => ({
            val: yMax * frac,
            y: padTop + plotH - frac * plotH
        }))

        const totalSales14d = points.reduce((s, p) => s + (p.sales || 0), 0)
        const totalExp14d = points.reduce((s, p) => s + (p.expenses || 0), 0)

        return { W, H, padLeft, padRight, padTop, padBottom, plotW, plotH, baseY, coords, linePath, areaPath, yTicks, totalSales14d, totalExp14d }
    }, [cashflow])

    if (!authLoading && !authenticated) {
        return <SaasLandingPage />
    }

    if (authLoading) {
        return (
            <div className="min-h-screen bg-[#f6f8fa] flex items-center justify-center text-slate-500 font-medium text-sm">
                جاري تحميل مساحة العمل...
            </div>
        )
    }

    const brandName = tenant?.name || 'نظام إدارة الأعمال'
    const rawColor = tenant?.primaryColor || '#1d4ed8'
    const brandColor = rawColor.toLowerCase() === '#0f172a' ? '#1d4ed8' : rawColor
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
    const activeDay = hoveredIdx !== null && cashflow[hoveredIdx] ? cashflow[hoveredIdx] : null

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-14">
            <Navbar />

            <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-6 space-y-6 animate-fade-in">
                {/* Flat Architectural Executive Header (Stripe / Qoyod Style — zero heavy box or clipped bars) */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-1">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div
                            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-gray-200 bg-white overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                            style={!tenant?.logoUrl ? { backgroundColor: brandColor, borderColor: brandColor } : undefined}
                        >
                            {tenant?.logoUrl ? (
                                <img
                                    src={tenant.logoUrl}
                                    alt={`شعار ${brandName}`}
                                    className="w-full h-full object-contain p-1 bg-white"
                                />
                            ) : (
                                <span className="text-lg font-bold text-white">{brandName.trim()[0] || 'ن'}</span>
                            )}
                        </div>

                        <div className="min-w-0 space-y-1">
                            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                                {brandName}
                            </h1>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    <span>{activeBranchName}</span>
                                </span>
                                <span className="text-gray-300">•</span>
                                <span className="inline-flex items-center gap-1 text-slate-500">
                                    <Calendar size={12} className="text-slate-400" />
                                    <span>{todayDateFormatted}</span>
                                </span>
                                {liveUsdRate > 0 && baseCurrency !== 'USD' && (
                                    <>
                                        <span className="text-gray-300 hidden sm:inline">•</span>
                                        <span
                                            dir="ltr"
                                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-gray-200 font-mono text-[11px] font-semibold text-slate-700"
                                        >
                                            1 USD = {liveUsdRate.toLocaleString('en-US')} {baseCurrency}
                                        </span>
                                    </>
                                )}
                                {liveAedRate > 0 && baseCurrency !== 'AED' && (
                                    <span
                                        dir="ltr"
                                        className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-gray-200 font-mono text-[11px] font-semibold text-slate-700"
                                    >
                                        1 AED = {liveAedRate.toLocaleString('en-US')} {baseCurrency}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Clean Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link href="/bank-receipts">
                            <Button variant="secondary" size="sm">
                                <ShieldCheck size={14} className="text-emerald-600" />
                                <span>فحص إشعار بنكي</span>
                            </Button>
                        </Link>
                        <Link href="/treasury">
                            <Button variant="secondary" size="sm">
                                <Receipt size={14} className="text-blue-600" />
                                <span>الخزنة والرقابة</span>
                            </Button>
                        </Link>
                        <Link href="/sales/new">
                            <Button variant="primary" size="sm">
                                <Plus size={14} />
                                <span>فاتورة بيع جديدة</span>
                            </Button>
                        </Link>
                    </div>
                </div>

                {/* 4 Precision KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Daily Sales */}
                    <Card variant="enterprise" className="p-5 hover:border-gray-300 transition-colors">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-medium text-slate-500">مبيعات اليوم</span>
                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                                <Activity size={15} />
                            </div>
                        </div>
                        <div className="text-[22px] font-bold text-slate-900 font-mono tabular-nums tracking-tight">
                            {loading ? '—' : (data?.dailySales || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span>إجمالي عمليات اليوم</span>
                            {liveUsdRate > 0 && baseCurrency !== 'USD' && data?.dailySales ? (
                                <span dir="ltr" className="font-mono font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                                    ${(data.dailySales / liveUsdRate).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                                </span>
                            ) : (
                                <span className="text-slate-400">مباشر</span>
                            )}
                        </div>
                    </Card>

                    {/* Monthly Sales */}
                    <Card variant="enterprise" className="p-5 hover:border-gray-300 transition-colors">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-medium text-slate-500">مبيعات الشهر</span>
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                                <TrendingUp size={15} />
                            </div>
                        </div>
                        <div className="text-[22px] font-bold text-slate-900 font-mono tabular-nums tracking-tight">
                            {loading ? '—' : (data?.monthlySales || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span>القيمة الحية للشهر</span>
                            {liveUsdRate > 0 && baseCurrency !== 'USD' && data?.monthlySales ? (
                                <span dir="ltr" className="font-mono font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                                    ${(data.monthlySales / liveUsdRate).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                                </span>
                            ) : (
                                <span className="text-slate-400">الشهر الحالي</span>
                            )}
                        </div>
                    </Card>

                    {/* Monthly Expenses */}
                    <Card variant="enterprise" className="p-5 hover:border-gray-300 transition-colors">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-medium text-slate-500">مصروفات الشهر</span>
                            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                                <TrendingDown size={15} />
                            </div>
                        </div>
                        <div className="text-[22px] font-bold text-slate-900 font-mono tabular-nums tracking-tight">
                            {loading ? '—' : (data?.monthlyExpenses || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span>تشغيلية، ترحيل ومرتبات</span>
                            <span className="text-rose-600 font-medium bg-rose-50 px-1.5 py-0.5 rounded">منصرفات</span>
                        </div>
                    </Card>

                    {/* Net Monthly Profit */}
                    <Card variant="enterprise" className="p-5 hover:border-gray-300 transition-colors border-t-2 border-t-emerald-600">
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-medium text-slate-500">صافي الربح الشهري</span>
                            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                                <DollarSign size={15} />
                            </div>
                        </div>
                        <div
                            className={`text-[22px] font-bold font-mono tabular-nums tracking-tight ${
                                (data?.netProfit || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                        >
                            {loading ? '—' : (data?.netProfit || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                            <span>المحقق + غير المحقق</span>
                            {liveUsdRate > 0 && baseCurrency !== 'USD' && data?.netProfit ? (
                                <span dir="ltr" className="font-mono font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                    ${(data.netProfit / liveUsdRate).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                                </span>
                            ) : (
                                <span className="text-emerald-700 font-medium">صافي</span>
                            )}
                        </div>
                    </Card>
                </div>

                {/* Smooth SVG Financial Area + Expense Chart (14 Days) */}
                <Card variant="enterprise" className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-gray-100">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-gray-100 text-slate-700 flex items-center justify-center">
                                <BarChart3 size={16} />
                            </div>
                            <div>
                                <h2 className="text-sm font-bold text-slate-900">
                                    الأداء المالي والتدفق النقدي (آخر 14 يوماً)
                                </h2>
                                <p className="text-xs text-slate-500">
                                    {activeDay ? (
                                        <span>
                                            يوم <strong className="text-slate-800">{activeDay.date}</strong> — المبيعات:{' '}
                                            <strong className="font-mono text-blue-700">{activeDay.sales.toLocaleString('en-US')}</strong>{' '}
                                            {curSym} • المصروفات:{' '}
                                            <strong className="font-mono text-rose-600">{activeDay.expenses.toLocaleString('en-US')}</strong>{' '}
                                            {curSym}
                                        </span>
                                    ) : (
                                        <span>تتبع يومي لمنحنى المبيعات مقارنة بحجم المصروفات والتشغيل</span>
                                    )}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-700" />
                                <span>المبيعات</span>
                                {chartGeometry && (
                                    <span className="font-mono font-semibold text-slate-900 mr-0.5">
                                        ({formatCompact(chartGeometry.totalSales14d)})
                                    </span>
                                )}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-sm bg-rose-400/75" />
                                <span>المصروفات</span>
                                {chartGeometry && (
                                    <span className="font-mono font-semibold text-slate-900 mr-0.5">
                                        ({formatCompact(chartGeometry.totalExp14d)})
                                    </span>
                                )}
                            </span>
                        </div>
                    </div>

                    {loading ? (
                        <div className="h-52 bg-gray-100 rounded-lg animate-pulse" />
                    ) : !chartGeometry || (chartGeometry.totalSales14d === 0 && chartGeometry.totalExp14d === 0) ? (
                        <div className="h-44 flex flex-col items-center justify-center gap-2 text-xs font-medium text-slate-400 bg-gray-50/70 rounded-lg border border-dashed border-gray-200">
                            <BarChart3 size={22} className="text-slate-300" />
                            <span>ستظهر بيانات التدفق النقدي تلقائياً بمجرد تسجيل المبيعات أو المصروفات</span>
                        </div>
                    ) : (
                        <div className="w-full overflow-x-auto">
                            <svg
                                viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                                className="w-full h-52 min-w-[520px] select-none"
                                onMouseLeave={() => setHoveredIdx(null)}
                            >
                                <defs>
                                    <linearGradient id="salesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.16" />
                                        <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.01" />
                                    </linearGradient>
                                </defs>

                                {/* Horizontal dashed gridlines & Y ticks */}
                                {chartGeometry.yTicks.map((t, i) => (
                                    <g key={i}>
                                        <line
                                            x1={chartGeometry.padLeft}
                                            x2={chartGeometry.W - chartGeometry.padRight}
                                            y1={t.y}
                                            y2={t.y}
                                            stroke="#e2e8f0"
                                            strokeWidth="1"
                                            strokeDasharray={i === 0 ? undefined : '3 3'}
                                        />
                                        <text
                                            x={chartGeometry.padLeft - 8}
                                            y={t.y + 3.5}
                                            textAnchor="end"
                                            fill="#94a3b8"
                                            fontSize="10"
                                            fontFamily="var(--font-inter), sans-serif"
                                        >
                                            {formatCompact(t.val)}
                                        </text>
                                    </g>
                                ))}

                                {/* Subtle Expense Bars */}
                                {chartGeometry.coords.map((c, i) => (
                                    <rect
                                        key={`exp-${i}`}
                                        x={c.x - 7}
                                        y={chartGeometry.baseY - c.expH}
                                        width={14}
                                        height={c.expH}
                                        rx={3}
                                        fill={hoveredIdx === i ? '#f43f5e' : '#fda4af'}
                                        fillOpacity={hoveredIdx === i ? 0.75 : 0.5}
                                        className="transition-all duration-150"
                                    />
                                ))}

                                {/* Smooth Sales Area & Line */}
                                <path d={chartGeometry.areaPath} fill="url(#salesAreaGrad)" />
                                <path
                                    d={chartGeometry.linePath}
                                    fill="none"
                                    stroke="#1d4ed8"
                                    strokeWidth="2.25"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />

                                {/* Hover vertical guide + Data points + X Labels */}
                                {chartGeometry.coords.map((c, i) => {
                                    const isHovered = hoveredIdx === i
                                    const showLabel = i % 2 === 0 || i === chartGeometry.coords.length - 1
                                    return (
                                        <g
                                            key={`pt-${i}`}
                                            className="cursor-pointer"
                                            onMouseEnter={() => setHoveredIdx(i)}
                                        >
                                            {isHovered && (
                                                <line
                                                    x1={c.x}
                                                    x2={c.x}
                                                    y1={chartGeometry.padTop}
                                                    y2={chartGeometry.baseY}
                                                    stroke="#94a3b8"
                                                    strokeWidth="1"
                                                    strokeDasharray="2 2"
                                                />
                                            )}
                                            <circle
                                                cx={c.x}
                                                cy={c.ySales}
                                                r={isHovered ? 5 : 3}
                                                fill={isHovered ? '#1d4ed8' : '#ffffff'}
                                                stroke="#1d4ed8"
                                                strokeWidth={isHovered ? 2.5 : 2}
                                            />
                                            {/* Invisible wide hover target */}
                                            <rect
                                                x={c.x - 22}
                                                y={chartGeometry.padTop}
                                                width={44}
                                                height={chartGeometry.plotH + 22}
                                                fill="transparent"
                                            />
                                            {showLabel && (
                                                <text
                                                    x={c.x}
                                                    y={chartGeometry.H - 8}
                                                    textAnchor="middle"
                                                    fill={isHovered ? '#0f172a' : '#94a3b8'}
                                                    fontWeight={isHovered ? '600' : '400'}
                                                    fontSize="10"
                                                >
                                                    {c.point.date}
                                                </text>
                                            )}
                                        </g>
                                    )
                                })}
                            </svg>
                        </div>
                    )}
                </Card>

                {/* Realized vs Unrealized Profit Statement (3 Calm Architectural White Cards) */}
                {!loading && monthPB && (
                    <Card variant="enterprise" className="p-5 sm:p-6">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-gray-100">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-blue-50 text-blue-700 rounded-lg flex items-center justify-center">
                                    <Scale size={16} />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">
                                        بيان الأرباح المحققة مقابل غير المحققة
                                    </h2>
                                    <p className="text-xs text-slate-500">
                                        فصل المحصّل الفعلي (نقدي/بنكي) عن الأرباح المعلّقة في الآجل وفروقات العملة
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/reports"
                                className="text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 hover:bg-blue-100/80 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors"
                            >
                                <span>تقرير الأرباح التفصيلي</span>
                                <ChevronLeft size={14} />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            {/* Realized Profit */}
                            <div className="rounded-xl bg-white border border-gray-200 border-t-2 border-t-emerald-600 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
                                        <CheckCircle2 size={13} />
                                        <span>الربح المحقق (المحصل)</span>
                                    </span>
                                    <span dir="ltr" className="font-mono text-xs font-semibold text-emerald-700">
                                        ${monthPB.netRealizedProfitUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-[11px] font-medium text-slate-500">صافي الربح المحقق بعد المصروفات</div>
                                    <div
                                        className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                                            monthPB.netRealizedProfitSDG >= 0 ? 'text-slate-900' : 'text-rose-700'
                                        }`}
                                    >
                                        {monthPB.netRealizedProfitSDG.toLocaleString('en-US')}{' '}
                                        <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                                    </div>
                                </div>

                                <div className="pt-3 border-t border-gray-100 space-y-1.5 text-xs text-slate-600">
                                    <div className="flex justify-between">
                                        <span>إجمالي الربح المحقق</span>
                                        <span className="font-mono font-semibold text-slate-900">
                                            {monthPB.realizedGrossProfitSDG.toLocaleString('en-US')} {curSym}
                                        </span>
                                    </div>
                                    {monthPB.realizedFxRevalSDG !== 0 && (
                                        <div className="flex justify-between">
                                            <span>فروقات صرف محققة</span>
                                            <span
                                                dir="ltr"
                                                className={`font-mono font-semibold ${
                                                    monthPB.realizedFxRevalSDG > 0 ? 'text-emerald-700' : 'text-rose-700'
                                                }`}
                                            >
                                                {monthPB.realizedFxRevalSDG > 0 ? '+' : ''}
                                                {monthPB.realizedFxRevalSDG.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                    )}
                                    <div className="flex justify-between text-slate-500">
                                        <span>التحصيلات الفعلية</span>
                                        <span className="font-mono font-medium text-slate-700">
                                            {monthPB.collectedRevenueSDG.toLocaleString('en-US')} {curSym}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Unrealized Profit */}
                            <div className="rounded-xl bg-white border border-gray-200 border-t-2 border-t-amber-500 p-4 space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md">
                                        <Clock size={13} />
                                        <span>الربح غير المحقق (الآجل)</span>
                                    </span>
                                    <span dir="ltr" className="font-mono text-xs font-semibold text-amber-800">
                                        ${monthPB.unrealizedGrossProfitUSD.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-[11px] font-medium text-slate-500">ربح معلّق في الفواتير الآجلة</div>
                                    <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                                        {monthPB.unrealizedGrossProfitSDG.toLocaleString('en-US')}{' '}
                                        <span className="text-xs font-sans font-medium text-slate-400">{curSym}</span>
                                    </div>
                                </div>

                                <div className="pt-3 border-t border-gray-100 space-y-1.5 text-xs text-slate-600">
                                    <div className="flex justify-between">
                                        <span>هامش تجاري آجل</span>
                                        <span className="font-mono font-semibold text-slate-900">
                                            {monthPB.unrealizedCreditMarginSDG.toLocaleString('en-US')} {curSym}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>إعادة تقييم العملة</span>
                                        <span
                                            dir="ltr"
                                            className={`font-mono font-semibold ${
                                                monthPB.unrealizedFxRevalSDG > 0
                                                    ? 'text-emerald-700'
                                                    : monthPB.unrealizedFxRevalSDG < 0
                                                    ? 'text-rose-700'
                                                    : 'text-slate-500'
                                            }`}
                                        >
                                            {monthPB.unrealizedFxRevalSDG > 0 ? '+' : ''}
                                            {monthPB.unrealizedFxRevalSDG.toLocaleString('en-US')}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-slate-500">
                                        <span>إجمالي الذمم المفتوحة</span>
                                        <span className="font-mono font-semibold text-rose-700">
                                            {(openPB?.liveReceivablesSDG ?? monthPB.uncollectedReceivablesSDG).toLocaleString('en-US')} {curSym}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Multi-Currency Floating Portfolio — Crisp White Architectural Card (No dark slab!) */}
                            <div className="rounded-xl bg-white border border-gray-200 border-t-2 border-t-blue-700 p-4 flex flex-col justify-between space-y-3">
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md">
                                        <Coins size={13} />
                                        <span>محفظة الآجل المفتوحة</span>
                                    </span>
                                    <span className="text-[11px] font-medium text-slate-500">
                                        {openPB?.openCreditCount || 0} فاتورة مفتوحة
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="bg-gray-50/90 rounded-lg p-3 border border-gray-200/80">
                                        <span className="text-[11px] font-medium text-slate-500 block">آجل متحرك (USD)</span>
                                        <span dir="ltr" className="inline-block font-mono font-bold text-base text-slate-900 tabular-nums mt-0.5">
                                            ${(openPB?.openRemainingUSD || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                                        </span>
                                        <span className="block text-[10px] text-slate-400 mt-0.5">
                                            {openPB?.openFloatingUsdCount || 0} فواتير
                                        </span>
                                    </div>
                                    <div className="bg-gray-50/90 rounded-lg p-3 border border-gray-200/80">
                                        <span className="text-[11px] font-medium text-slate-500 block">آجل متحرك (AED)</span>
                                        <span dir="ltr" className="inline-block font-mono font-bold text-base text-slate-900 tabular-nums mt-0.5">
                                            {(openPB?.openRemainingAED || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} AED
                                        </span>
                                        <span className="block text-[10px] text-slate-400 mt-0.5">
                                            {openPB?.openFloatingAedCount || 0} فواتير
                                        </span>
                                    </div>
                                </div>

                                <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                                    <span className="text-slate-500">إجمالي غير المحقق الكلي</span>
                                    <span className="font-mono font-bold text-blue-700">
                                        {(openPB?.unrealizedGrossProfitSDG || 0).toLocaleString('en-US')} {curSym}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </Card>
                )}

                {/* Bottom Grid: Clean Tabular Recent Sales & Stock Alerts */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Recent Sales Data Table (2 cols) */}
                    <div className="lg:col-span-2">
                        <Card variant="enterprise" className="p-0 overflow-hidden">
                            <div className="flex justify-between items-center px-5 py-4 border-b border-gray-100">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 bg-blue-50 text-blue-700 rounded-lg flex items-center justify-center">
                                        <ShoppingCart size={16} />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-slate-900">أحدث الفواتير والمبيعات</h2>
                                        <p className="text-xs text-slate-500">سجل الفواتير الصادرة حديثاً</p>
                                    </div>
                                </div>
                                <Link
                                    href="/sales"
                                    className="text-xs font-semibold text-blue-700 hover:text-blue-800 flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-blue-50 transition-colors"
                                >
                                    <span>عرض الكل</span>
                                    <ChevronLeft size={14} />
                                </Link>
                            </div>

                            {loading ? (
                                <div className="p-5 space-y-2.5">
                                    {[1, 2, 3, 4].map(i => (
                                        <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />
                                    ))}
                                </div>
                            ) : !data?.recentSales || data.recentSales.length === 0 ? (
                                <div className="text-center py-12 text-slate-400 font-medium text-xs">
                                    لا توجد فواتير مبيعات مسجلة حتى الآن
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-right border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50/90 border-b border-gray-200/80 text-[11px] font-semibold text-slate-500">
                                                <th className="py-2.5 px-4">رقم الفاتورة</th>
                                                <th className="py-2.5 px-4">العميل</th>
                                                <th className="py-2.5 px-4 hidden sm:table-cell">الوقت</th>
                                                <th className="py-2.5 px-4">الإجمالي</th>
                                                <th className="py-2.5 px-4">الحالة</th>
                                                <th className="py-2.5 px-3 w-8" />
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-xs">
                                            {data.recentSales.map((sale: any) => (
                                                <tr key={sale.id} className="hover:bg-gray-50/90 transition-colors group">
                                                    <td className="py-3 px-4 font-mono font-semibold text-slate-700">
                                                        <Link href={`/sales/${sale.id}`} className="hover:text-blue-700">
                                                            #{sale.invoiceNumber || sale.id}
                                                        </Link>
                                                    </td>
                                                    <td className="py-3 px-4">
                                                        <Link href={`/sales/${sale.id}`} className="font-semibold text-slate-900 hover:text-blue-700 flex items-center gap-1.5 flex-wrap">
                                                            <span>{sale.customer || 'عميل نقدي'}</span>
                                                            {sale.creditPricingMode === 'FLOATING_USD' && (
                                                                <span dir="ltr" className="text-[10px] bg-blue-50 text-blue-700 border border-blue-200/80 px-1.5 py-0.5 rounded font-mono font-semibold">
                                                                    USD
                                                                </span>
                                                            )}
                                                            {sale.creditPricingMode === 'FLOATING_AED' && (
                                                                <span dir="ltr" className="text-[10px] bg-teal-50 text-teal-700 border border-teal-200/80 px-1.5 py-0.5 rounded font-mono font-semibold">
                                                                    AED
                                                                </span>
                                                            )}
                                                        </Link>
                                                        <span className="text-[11px] text-slate-400 block sm:hidden">
                                                            {sale.items?.length || 0} أصناف
                                                        </span>
                                                    </td>
                                                    <td className="py-3 px-4 text-slate-500 hidden sm:table-cell whitespace-nowrap">
                                                        {new Date(sale.createdAt).toLocaleDateString('ar-SD', {
                                                            month: 'short',
                                                            day: 'numeric'
                                                        })}{' '}
                                                        •{' '}
                                                        {new Date(sale.createdAt).toLocaleTimeString('ar-SD', {
                                                            hour: '2-digit',
                                                            minute: '2-digit'
                                                        })}
                                                    </td>
                                                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                                        {sale.total.toLocaleString('en-US')}{' '}
                                                        <span className="text-[11px] font-sans font-normal text-slate-400">{curSym}</span>
                                                    </td>
                                                    <td className="py-3 px-4 whitespace-nowrap">
                                                        {sale.status === 'CREDIT' ? (
                                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200/80">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                                آجلة
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/80">
                                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                                مسددة
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3 text-left">
                                                        <Link
                                                            href={`/sales/${sale.id}`}
                                                            className="text-slate-300 group-hover:text-blue-700 transition-colors inline-flex"
                                                            aria-label="عرض الفاتورة"
                                                        >
                                                            <ArrowUpLeft size={14} />
                                                        </Link>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Card>
                    </div>

                    {/* Low Stock Alerts (1 col) */}
                    <div>
                        <Card variant="enterprise" className="p-5">
                            <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-gray-100">
                                <div className="w-8 h-8 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center">
                                    <AlertTriangle size={16} />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">تنبيهات المخزون</h2>
                                    <p className="text-xs text-slate-500">أصناف قاربت على الحد الأدنى</p>
                                </div>
                            </div>

                            <div className="space-y-2.5">
                                {loading ? (
                                    [1, 2, 3].map(i => <div key={i} className="h-12 bg-gray-100 rounded-lg animate-pulse" />)
                                ) : !data?.lowStockItems || data.lowStockItems.length === 0 ? (
                                    <div className="text-center py-8 px-4 text-slate-500 font-medium text-xs bg-gray-50 rounded-lg border border-dashed border-gray-200 flex flex-col items-center gap-2">
                                        <PackageCheck size={22} className="text-emerald-600" />
                                        <span>جميع الأصناف بمستويات مخزون آمنة</span>
                                    </div>
                                ) : (
                                    data.lowStockItems.map((item: any) => (
                                        <div key={item.id} className="p-3 rounded-lg bg-gray-50/80 border border-gray-200/80 space-y-2">
                                            <div className="flex justify-between items-center gap-2 text-xs">
                                                <span className="font-semibold text-slate-800 truncate">{item.name}</span>
                                                <span className="font-semibold text-amber-800 font-mono bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded text-[11px] shrink-0">
                                                    {item.quantity} متبقي
                                                </span>
                                            </div>
                                            <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                                                <div
                                                    className="bg-amber-500 h-1.5 rounded-full transition-all duration-500"
                                                    style={{ width: `${Math.min(100, Math.max(8, (item.quantity / 20) * 100))}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="mt-4 pt-3.5 border-t border-gray-100">
                                <Link href="/inventory/add">
                                    <Button variant="secondary" size="sm" className="w-full">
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
