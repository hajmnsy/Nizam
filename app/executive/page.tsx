'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import DailyDigestModal from '@/components/DailyDigestModal'
import Card from '@/components/ui/Card'
import {
    Building2,
    Download,
    Database,
    RefreshCw,
    ShieldAlert,
    TrendingUp,
    Wallet,
    PackageSearch,
    Award,
    ArrowLeftRight,
    AlertTriangle,
    CheckCircle2,
    BookOpen,
    ShieldCheck,
    Users
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

type BiTab = 'BRANCHES' | 'CASHFLOW' | 'MRP' | 'ABC'

const fmt = (n: number | undefined | null) => Math.round(Number(n) || 0).toLocaleString('en-US')

export default function ExecutiveBiCockpitPage() {
    const [activeTab, setActiveTab] = useState<BiTab>('BRANCHES')
    const [loading, setLoading] = useState(true)
    const [forbidden, setForbidden] = useState(false)
    const [range, setRange] = useState<'today' | 'week' | 'month' | 'all'>('month')
    const [mrpFilter, setMrpFilter] = useState<'ALL' | 'CRITICAL' | 'LOW' | 'DEAD_STOCK'>('ALL')
    const [data, setData] = useState<any>(null)
    const [downloadingBackup, setDownloadingBackup] = useState(false)

    const loadData = async (r = range) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/executive?range=${encodeURIComponent(r)}`, { cache: 'no-store' })
            if (res.status === 403) {
                setForbidden(true)
                return
            }
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(range)
    }, [range])

    const handleDownloadBackup = async () => {
        setDownloadingBackup(true)
        try {
            const res = await fetch('/api/backup')
            if (!res.ok) {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'فشل تنزيل النسخة الاحتياطية')
                return
            }
            const blob = await res.blob()
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `nizam-v2-backup-${new Date().toISOString().slice(0, 10)}.json`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(url)
        } finally {
            setDownloadingBackup(false)
        }
    }

    const handleExportExcel = () => {
        if (!data?.branches) return
        const headers = [
            'الفرع',
            'الفواتير',
            'إجمالي المبيعات (ج.س)',
            'تكلفة البضاعة المباعة',
            'مجمل الربح',
            'هامش الربح %',
            'ربح الطن (ج.س)',
            'الربح المحقق الصافي',
            'الديون المفتوحة',
            'الأطنان المباعة',
            'قيمة المخزون (ج.س)',
            'نواقص'
        ]
        const rows = data.branches.map((b: any) => [
            b.branchName,
            b.salesCount,
            b.totalSalesSDG,
            b.totalCogsSDG,
            b.grossProfitTotalSDG,
            `${b.grossMarginPct}%`,
            b.profitPerTonSDG,
            b.netRealizedProfitSDG,
            b.openCreditLiveSDG,
            b.tonnageSoldTons,
            b.inventoryRetailValueSDG,
            b.lowStockCount
        ])
        downloadExcelCsv(`sap-bi-executive-${range}-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    const filteredMrpItems = useMemo(() => {
        const list: any[] = data?.mrp?.items || []
        if (mrpFilter === 'ALL') return list
        return list.filter(i => i.status === mrpFilter)
    }, [data, mrpFilter])

    if (forbidden) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="container mx-auto p-8 max-w-xl text-center">
                    <Card className="p-8 rounded-xl space-y-3">
                        <ShieldAlert className="mx-auto text-rose-600" size={48} />
                        <h1 className="text-xl font-black text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-sm text-slate-500 font-bold">
                            لوحة التحليلات التنفيذية الموحدة مخصصة لمدير النظام العام فقط.
                        </p>
                    </Card>
                </div>
            </main>
        )
    }

    const gt = data?.grandTotals || {}
    const branches = data?.branches || []
    const cf = data?.cashFlow || {}
    const mrpSum = data?.mrp?.summary || {}
    const topProducts = data?.abc?.topProducts || []
    const topCustomers = data?.abc?.topCustomers || []
    const maxBranchSales = Math.max(1, ...branches.map((b: any) => b.totalSalesSDG || 0))

    const tabs: Array<{ id: BiTab; label: string; icon: any; badge?: number; badgeCls?: string }> = [
        { id: 'BRANCHES', label: 'مقارنة الفروع والطن', icon: Building2 },
        { id: 'CASHFLOW', label: 'التدفق النقدي (30 يوم)', icon: Wallet },
        {
            id: 'MRP',
            label: 'إعادة الطلب والمخزون الراكد (MRP)',
            icon: PackageSearch,
            badge: (mrpSum.criticalCount || 0) + (mrpSum.lowCount || 0),
            badgeCls: 'bg-rose-600 text-white'
        },
        { id: 'ABC', label: 'ربحية الأصناف والعملاء (ABC)', icon: Award }
    ]

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. COMPACT SINGLE-LINE SAP BI WORKBENCH HEADER */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {tabs.map(t => {
                            const Icon = t.icon
                            const active = activeTab === t.id
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setActiveTab(t.id)}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                                        active
                                            ? 'bg-blue-700 text-white shadow-2xs'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                >
                                    <Icon size={13} />
                                    <span>{t.label}</span>
                                    {(t.badge || 0) > 0 && (
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-black ${
                                                active ? 'bg-white text-blue-800' : t.badgeCls
                                            }`}
                                        >
                                            {t.badge}
                                        </span>
                                    )}
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Period Switcher */}
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                            {[
                                { id: 'today', label: 'اليوم' },
                                { id: 'week', label: '7 أيام' },
                                { id: 'month', label: 'الشهر' },
                                { id: 'all', label: 'الكل' }
                            ].map(p => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setRange(p.id as any)}
                                    className={`h-6 px-2 rounded text-[10.5px] font-bold transition-colors ${
                                        range === p.id ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>

                        <DailyDigestModal label="واتساب الإدارة" />

                        <button
                            type="button"
                            onClick={handleExportExcel}
                            className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-900 hover:text-white border border-emerald-300 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <Download size={12} />
                            <span>Excel</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadBackup}
                            disabled={downloadingBackup}
                            className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <Database size={12} />
                            <span>{downloadingBackup ? '...' : 'نسخة احتياطية'}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => loadData(range)}
                            className="h-7 w-7 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center"
                            title="تحديث التحليلات"
                        >
                            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* 2. COMPACT EXECUTIVE KPI & QUICK NAVIGATION BAR */}
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-slate-600">
                            المبيعات: <strong className="font-mono text-blue-800">{fmt(gt.totalSalesSDG)}</strong>{' '}
                            <span className="text-[10px] text-slate-400">({gt.tonnageSoldTons || 0} طن)</span>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-emerald-700">
                            مجمل الربح: <strong className="font-mono">{fmt(gt.grossProfitTotalSDG)}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            السيولة (GL): <strong className="font-mono text-indigo-800">{fmt(cf.totalLiquidCashSDG)}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            المخزون: <strong className="font-mono text-slate-900">{fmt(gt.inventoryRetailValueSDG)}</strong>{' '}
                            <span className="text-[10px] text-slate-400">({gt.inventoryTons || 0} طن)</span>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-rose-700">
                            ديون آجلة: <strong className="font-mono">{fmt(gt.openCreditLiveSDG)}</strong>
                        </span>
                    </div>

                    <div className="flex items-center gap-1 flex-wrap">
                        <Link
                            href="/accounting"
                            className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-200 text-[10.5px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <BookOpen size={11} />
                            <span>المحاسبة FI</span>
                        </Link>
                        <Link
                            href="/approvals"
                            className="h-6 px-2 rounded bg-amber-50 hover:bg-amber-600 text-amber-900 hover:text-white border border-amber-300 text-[10.5px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <ShieldCheck size={11} />
                            <span>الاعتمادات ({gt.pendingApprovalsCount || 0})</span>
                        </Link>
                        <Link
                            href="/employees"
                            className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-800 text-slate-800 hover:text-white border border-slate-300 text-[10.5px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <Users size={11} />
                            <span>الموارد البشرية</span>
                        </Link>
                    </div>
                </div>

                {/* 3. MAIN ZERO-SCROLL WORKSPACE */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    {/* TAB 1: BRANCH COMPARISON & TONNAGE PROFITABILITY */}
                    {activeTab === 'BRANCHES' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
                                <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                                    <TrendingUp size={13} className="text-blue-700" />
                                    <span>مقارنة أداء الفروع الثلاثة — التكلفة والربح المحقق متطابق مع دفتر الأستاذ العام (SAP FI)</span>
                                </span>
                                <span className="text-[10.5px] font-mono text-slate-500">
                                    USD: {fmt(data?.exchangeRates?.usd)} · AED: {fmt(data?.exchangeRates?.aed)}
                                </span>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11.5px]">
                                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr>
                                            <th className="py-2 px-2.5">الفرع / مركز التكلفة</th>
                                            <th className="py-2 px-2.5 w-44">المبيعات وحصة الفروع</th>
                                            <th className="py-2 px-2.5 text-left">التكلفة (COGS)</th>
                                            <th className="py-2 px-2.5 text-left">مجمل الربح / الهامش</th>
                                            <th className="py-2 px-2.5 text-left">المنصرفات / الصافي</th>
                                            <th className="py-2 px-2.5 text-left">التحصيل والديون</th>
                                            <th className="py-2 px-2.5 text-center">الأطنان / ربح الطن</th>
                                            <th className="py-2 px-2.5 text-left">قيمة المخزون</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {loading ? (
                                            <tr>
                                                <td colSpan={8} className="py-10 text-center text-slate-400 font-bold">
                                                    جاري تحليل أداء الفروع...
                                                </td>
                                            </tr>
                                        ) : (
                                            branches.map((b: any) => {
                                                const sharePct = Math.round(((b.totalSalesSDG || 0) / maxBranchSales) * 100)
                                                return (
                                                    <tr key={b.branchId} className="hover:bg-slate-50/80">
                                                        <td className="py-2 px-2.5">
                                                            <div className="font-extrabold text-slate-900">{b.branchName}</div>
                                                            <div className="text-[10px] text-slate-500">
                                                                {b.salesCount} فاتورة · {b.lowStockCount} صنف منخفض
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-2.5">
                                                            <div className="font-mono font-black text-blue-800">
                                                                {fmt(b.totalSalesSDG)} ج.س
                                                            </div>
                                                            <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                                                                <div
                                                                    className="h-full bg-blue-700 rounded-full"
                                                                    style={{ width: `${sharePct}%` }}
                                                                />
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-2.5 text-left font-mono font-bold text-slate-700">
                                                            {fmt(b.totalCogsSDG)}
                                                        </td>
                                                        <td className="py-2 px-2.5 text-left font-mono">
                                                            <div className="font-black text-emerald-700">
                                                                {fmt(b.grossProfitTotalSDG)}
                                                            </div>
                                                            <div className="text-[10px] font-bold text-emerald-800">
                                                                هامش {b.grossMarginPct}%
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-2.5 text-left font-mono">
                                                            <div className="text-rose-700 text-[10.5px]">
                                                                مصروف: {fmt(b.totalExpensesSDG)}
                                                            </div>
                                                            <div
                                                                className={`font-black ${
                                                                    b.netRealizedProfitSDG >= 0
                                                                        ? 'text-emerald-800'
                                                                        : 'text-rose-800'
                                                                }`}
                                                            >
                                                                صافي محقق: {fmt(b.netRealizedProfitSDG)}
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-2.5 text-left font-mono text-[10.5px]">
                                                            <div className="text-emerald-700">
                                                                كاش {fmt(b.cashCollectedSDG)} · بنك {fmt(b.bankCollectedSDG)}
                                                            </div>
                                                            <div className="text-amber-800 font-extrabold">
                                                                آجل مفتوح: {fmt(b.openCreditLiveSDG)}
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-2.5 text-center font-mono">
                                                            <div className="font-black text-slate-900">
                                                                {b.tonnageSoldTons} طن
                                                            </div>
                                                            {b.profitPerTonSDG > 0 && (
                                                                <div className="text-[10px] text-blue-700 font-bold">
                                                                    {fmt(b.profitPerTonSDG)} ج.س/طن
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-2.5 text-left font-mono">
                                                            <div className="font-extrabold text-slate-900">
                                                                {fmt(b.inventoryRetailValueSDG)}
                                                            </div>
                                                            <div className="text-[10px] text-slate-500">
                                                                {fmt(b.inventoryUnits)} ق · {b.inventoryTons} طن
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* TAB 2: 30-DAY SAP CASH FLOW & LIQUIDITY FORECAST */}
                    {activeTab === 'CASHFLOW' && (
                        <div className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto text-xs">
                            {/* Current Liquid Cash Position (Live from SAP FI GL) */}
                            <div className="lg:col-span-4 border border-slate-200 rounded-lg overflow-hidden flex flex-col bg-white">
                                <div className="px-3 py-1.5 bg-slate-900 text-white font-extrabold flex items-center justify-between">
                                    <span>السيولة المتاحة الآن (من دفتر الأستاذ FI)</span>
                                    <span className="font-mono text-emerald-400">{fmt(cf.totalLiquidCashSDG)} ج.س</span>
                                </div>
                                <div className="divide-y divide-slate-100 text-[11.5px] flex-1">
                                    <div className="px-3 py-2 flex justify-between">
                                        <span className="font-bold text-slate-700">1110 — الصندوق والخزينة (كاش)</span>
                                        <strong className="font-mono text-emerald-700">{fmt(cf.cashOnHandSDG)} ج.س</strong>
                                    </div>
                                    {(cf.bankBreakdown || []).map((bk: any) => (
                                        <div key={bk.code} className="px-3 py-2 flex justify-between">
                                            <span className="font-bold text-slate-700">
                                                {bk.code} — {bk.name}
                                            </span>
                                            <strong className="font-mono text-blue-800">{fmt(bk.balanceSDG)} ج.س</strong>
                                        </div>
                                    ))}
                                    <div className="px-3 py-2 flex justify-between bg-slate-50">
                                        <span className="text-slate-600 font-semibold">1160 — رصيدنا المودع بالمصانع</span>
                                        <strong className="font-mono text-indigo-800">{fmt(cf.supplierAdvancesSDG)} ج.س</strong>
                                    </div>
                                    <div className="px-3 py-2 flex justify-between bg-slate-50">
                                        <span className="text-slate-600 font-semibold">2120 — أرصدة العملاء لدينا</span>
                                        <strong className="font-mono text-amber-800">{fmt(cf.customerAdvancesSDG)} ج.س</strong>
                                    </div>
                                </div>
                            </div>

                            {/* Expected 30-Day Inflows */}
                            <div className="lg:col-span-4 border border-emerald-200 rounded-lg overflow-hidden flex flex-col bg-white">
                                <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-950 font-extrabold flex items-center justify-between">
                                    <span>التدفقات الداخلة المتوقعة (30 يوم)</span>
                                    <span className="font-mono text-emerald-700">+{fmt(cf.inflows?.totalSDG)} ج.س</span>
                                </div>
                                <div className="divide-y divide-slate-100 text-[11.5px] flex-1">
                                    <div className="px-3 py-2 flex justify-between">
                                        <span className="font-bold text-slate-700">ذمم العملاء الآجلة المفتوحة (1140)</span>
                                        <strong className="font-mono text-emerald-700">{fmt(cf.inflows?.openReceivablesSDG)}</strong>
                                    </div>
                                    <div className="px-3 py-2 flex justify-between">
                                        <span className="font-bold text-slate-700">شيكات واردة تحت التحصيل (1130)</span>
                                        <strong className="font-mono text-emerald-700">{fmt(cf.inflows?.incomingChequesSDG)}</strong>
                                    </div>
                                    <div className="px-3 py-2 flex justify-between">
                                        <span className="font-bold text-slate-700">أقساط قروض الموظفين المستحقة (1170)</span>
                                        <strong className="font-mono text-emerald-700">{fmt(cf.inflows?.loanInstallmentsSDG)}</strong>
                                    </div>
                                </div>
                            </div>

                            {/* Expected 30-Day Outflows + Net Projection */}
                            <div className="lg:col-span-4 flex flex-col gap-2.5">
                                <div className="border border-rose-200 rounded-lg overflow-hidden bg-white flex-1 flex flex-col">
                                    <div className="px-3 py-1.5 bg-rose-50 border-b border-rose-200 text-rose-950 font-extrabold flex items-center justify-between">
                                        <span>الالتزامات الخارجة المتوقعة (30 يوم)</span>
                                        <span className="font-mono text-rose-700">-{fmt(cf.outflows?.totalSDG)} ج.س</span>
                                    </div>
                                    <div className="divide-y divide-slate-100 text-[11.5px]">
                                        <div className="px-3 py-2 flex justify-between">
                                            <span className="font-bold text-slate-700">التزام الرواتب الشهرية (HCM)</span>
                                            <strong className="font-mono text-rose-700">{fmt(cf.outflows?.monthlyPayrollSDG)}</strong>
                                        </div>
                                        <div className="px-3 py-2 flex justify-between">
                                            <span className="font-bold text-slate-700">ذمم الموردين الدائنة (2110)</span>
                                            <strong className="font-mono text-rose-700">{fmt(cf.outflows?.accountsPayableSDG)}</strong>
                                        </div>
                                        <div className="px-3 py-2 flex justify-between">
                                            <span className="font-bold text-slate-700">متبقي أجور العربات والترحيل</span>
                                            <strong className="font-mono text-rose-700">{fmt(cf.outflows?.unpaidTruckFreightSDG)}</strong>
                                        </div>
                                        <div className="px-3 py-2 flex justify-between">
                                            <span className="font-bold text-slate-700">شيكات صادرة مستحقة</span>
                                            <strong className="font-mono text-rose-700">{fmt(cf.outflows?.outgoingChequesSDG)}</strong>
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-slate-900 text-white rounded-lg p-3 flex items-center justify-between">
                                    <div>
                                        <div className="text-xs font-extrabold">صافي الموقف النقدي المتوقع (بعد 30 يوم)</div>
                                        <div className="text-[10px] text-slate-400">السيولة الحالية + المتحصلات - الالتزامات</div>
                                    </div>
                                    <div className="font-mono font-black text-base text-emerald-400">
                                        {fmt(cf.projectedNetCash30dSDG)} ج.س
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 3: SAP MRP REORDER INTELLIGENCE & DEAD STOCK */}
                    {activeTab === 'MRP' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {[
                                        { id: 'ALL', label: `الكل (${(data?.mrp?.items || []).length})` },
                                        { id: 'CRITICAL', label: `حرج / نفاد (${mrpSum.criticalCount || 0})` },
                                        { id: 'LOW', label: `إعادة طلب قريبة (${mrpSum.lowCount || 0})` },
                                        { id: 'DEAD_STOCK', label: `مخزون راكد 30 يوم (${mrpSum.deadStockCount || 0})` }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setMrpFilter(f.id as any)}
                                            className={`h-6 px-2.5 rounded text-[10.5px] font-bold transition-colors ${
                                                mrpFilter === f.id
                                                    ? 'bg-blue-700 text-white'
                                                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center gap-2 font-bold">
                                    <span className="text-indigo-800">
                                        فرص تحويل بين الفروع: <strong className="font-mono">{mrpSum.rebalanceOpportunitiesCount || 0}</strong>
                                    </span>
                                    <span className="text-slate-300">|</span>
                                    <span className="text-amber-800">
                                        ميزانية إعادة الطلب المقترحة: <strong className="font-mono">${fmt(mrpSum.totalSuggestedReorderUSD)}</strong>
                                    </span>
                                </div>
                            </div>

                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11px]">
                                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr>
                                            <th className="py-1.5 px-2">الفرع</th>
                                            <th className="py-1.5 px-2">الصنف والمواصفات</th>
                                            <th className="py-1.5 px-2 text-center">الرصيد الحالي</th>
                                            <th className="py-1.5 px-2 text-center">مبيعات 30 يوم</th>
                                            <th className="py-1.5 px-2 text-center">أيام التغطية</th>
                                            <th className="py-1.5 px-2 text-center">الحالة (MRP)</th>
                                            <th className="py-1.5 px-2">التوصية التنفيذية الذكية</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredMrpItems.map((it: any) => (
                                            <tr key={it.id} className="hover:bg-slate-50/70">
                                                <td className="py-1.5 px-2 font-bold text-slate-700 whitespace-nowrap">
                                                    {it.branchName}
                                                </td>
                                                <td className="py-1.5 px-2 font-extrabold text-slate-900">
                                                    {it.name}
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono font-black">
                                                    <span className={it.quantity <= 0 ? 'text-rose-700' : 'text-slate-900'}>
                                                        {it.quantity}
                                                    </span>{' '}
                                                    <span className="text-[9.5px] text-slate-400">({it.stockTons}ط)</span>
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-blue-700">
                                                    {it.sold30d}
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold">
                                                    {it.daysOfCover !== null ? `${it.daysOfCover} يوم` : '—'}
                                                </td>
                                                <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${
                                                            it.status === 'CRITICAL'
                                                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                                                : it.status === 'LOW'
                                                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                                                : it.status === 'DEAD_STOCK'
                                                                ? 'bg-slate-100 text-slate-700 border-slate-300'
                                                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                        }`}
                                                    >
                                                        {it.status === 'CRITICAL' && <AlertTriangle size={10} />}
                                                        {it.status === 'HEALTHY' && <CheckCircle2 size={10} />}
                                                        {it.status === 'CRITICAL'
                                                            ? 'حرج / نفاد'
                                                            : it.status === 'LOW'
                                                            ? 'إعادة طلب'
                                                            : it.status === 'DEAD_STOCK'
                                                            ? 'راكد 30 يوم'
                                                            : 'متوازن'}
                                                    </span>
                                                </td>
                                                <td className="py-1.5 px-2">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {it.rebalanceFrom ? (
                                                            <Link
                                                                href="/transfers"
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-700 text-indigo-800 hover:text-white border border-indigo-300 text-[10px] font-extrabold transition-colors"
                                                            >
                                                                <ArrowLeftRight size={10} />
                                                                <span>
                                                                    متوفر بـ{it.rebalanceFrom.branchName} ({it.rebalanceFrom.quantity}) — تحويل فوري
                                                                </span>
                                                            </Link>
                                                        ) : null}
                                                        {it.suggestedReorderQty > 0 ? (
                                                            <Link
                                                                href="/purchases/new"
                                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-200 text-[10px] font-bold transition-colors"
                                                            >
                                                                <span>
                                                                    اطلب {it.suggestedReorderQty} ق (${fmt(it.estimatedReorderUSD)})
                                                                </span>
                                                            </Link>
                                                        ) : it.status === 'DEAD_STOCK' ? (
                                                            <span className="text-[10px] text-slate-500 font-semibold">
                                                                رأسمال راكد: {fmt(it.stockValueSDG)} ج.س — راجع التسعير أو النقل
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] text-emerald-700 font-bold">مخزون كافٍ ✓</span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* TAB 4: ABC PRODUCT & CUSTOMER PROFITABILITY */}
                    {activeTab === 'ABC' && (
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 overflow-hidden">
                            {/* Top Products by Revenue & Margin */}
                            <div className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden">
                                <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-800">
                                    ترتيب الأصناف حسب المبيعات وهامش الربح (تحليل ABC)
                                </div>
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11px]">
                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] font-extrabold text-slate-700">
                                            <tr>
                                                <th className="py-1.5 px-2">الصنف</th>
                                                <th className="py-1.5 px-2 text-center">الكمية / طن</th>
                                                <th className="py-1.5 px-2 text-left">المبيعات</th>
                                                <th className="py-1.5 px-2 text-left">مجمل الربح</th>
                                                <th className="py-1.5 px-2 text-center">الهامش %</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {topProducts.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="py-8 text-center text-slate-400 font-bold">
                                                        لا توجد مبيعات في هذه الفترة.
                                                    </td>
                                                </tr>
                                            ) : (
                                                topProducts.map((p: any, idx: number) => (
                                                    <tr key={idx} className="hover:bg-slate-50/70">
                                                        <td className="py-1.5 px-2 font-extrabold text-slate-900">{p.name}</td>
                                                        <td className="py-1.5 px-2 text-center font-mono font-bold">
                                                            {p.unitsSold} <span className="text-[10px] text-slate-400">({p.tonsSold}ط)</span>
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-extrabold text-blue-800">
                                                            {fmt(p.revenueSDG)}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-extrabold text-emerald-700">
                                                            {fmt(p.profitSDG)}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-center font-mono font-black">
                                                            <span
                                                                className={`px-1.5 py-0.5 rounded text-[10px] border ${
                                                                    p.marginPct >= 12
                                                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                                        : p.marginPct >= 8
                                                                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                                                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                                                }`}
                                                            >
                                                                {p.marginPct}%
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Top Customers by Volume & Profit */}
                            <div className="lg:col-span-5 flex flex-col min-h-0 overflow-hidden">
                                <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-800">
                                    كبار العملاء حسب حجم المسحوبات والربحية
                                </div>
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11px]">
                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] font-extrabold text-slate-700">
                                            <tr>
                                                <th className="py-1.5 px-2">العميل</th>
                                                <th className="py-1.5 px-2 text-left">المبيعات</th>
                                                <th className="py-1.5 px-2 text-left">الربح</th>
                                                <th className="py-1.5 px-2 text-left">الآجل</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {topCustomers.length === 0 ? (
                                                <tr>
                                                    <td colSpan={4} className="py-8 text-center text-slate-400 font-bold">
                                                        لا توجد بيانات عملاء في هذه الفترة.
                                                    </td>
                                                </tr>
                                            ) : (
                                                topCustomers.map((c: any, idx: number) => (
                                                    <tr key={idx} className="hover:bg-slate-50/70">
                                                        <td className="py-1.5 px-2">
                                                            <div className="font-extrabold text-slate-900">{c.name}</div>
                                                            <div className="text-[10px] text-slate-500">
                                                                {c.invoicesCount} فاتورة · {c.tonsSold} طن
                                                            </div>
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-extrabold text-blue-800">
                                                            {fmt(c.revenueSDG)}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-bold text-emerald-700">
                                                            {fmt(c.profitSDG)}
                                                        </td>
                                                        <td className="py-1.5 px-2 text-left font-mono font-bold text-rose-700">
                                                            {c.creditOpenSDG > 0 ? fmt(c.creditOpenSDG) : '—'}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </section>
            </div>
        </main>
    )
}
