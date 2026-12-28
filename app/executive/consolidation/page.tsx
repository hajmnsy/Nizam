'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Layers,
    ArrowRight,
    Download,
    Printer,
    RefreshCw,
    Scale,
    Building2,
    Globe,
    CheckCircle2,
    Loader2
} from 'lucide-react'

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function FinancialConsolidationPage() {
    const [scope, setScope] = useState<'BRANCHES' | 'HOLDING'>('BRANCHES')
    const [tab, setTab] = useState<'PL' | 'BS' | 'SCORECARD'>('PL')
    const [displayMode, setDisplayMode] = useState<'LOCAL' | 'USD'>('LOCAL')
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const p = new URLSearchParams(window.location.search)
            if (p.get('scope')?.toUpperCase() === 'HOLDING') setScope('HOLDING')
        }
    }, [])

    const loadData = async (sc = scope) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/executive/consolidation?scope=${sc}`, { cache: 'no-store' })
            if (res.ok) setData(await res.json())
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (scope === 'HOLDING') setDisplayMode('USD')
        loadData(scope)
    }, [scope])

    const usdRate = data?.usdRate || 2650
    const isUsd = displayMode === 'USD'
    const unitSym = isUsd ? '$' : (data?.reportingSymbol || 'ج.س')
    const convert = (val: number | null | undefined, entityRate?: number) => {
        const num = Number(val) || 0
        if (!isUsd) return Math.round(num)
        const r = entityRate && entityRate > 0 ? entityRate : usdRate
        return Math.round(num / (r > 0 ? r : 1))
    }

    const entities: any[] = data?.entities || []
    const con = data?.consolidated || {}

    const plRows = [
        { label: 'إجمالي الإيرادات (4xxx)', key: 'revenue', bold: true, tone: 'text-blue-900' },
        { label: 'ناقص: تكلفة البضاعة المباعة (5100 — COGS)', key: 'cogs', bold: false, tone: 'text-slate-700' },
        { label: 'مجمل الربح التشغيلي (Gross Profit)', key: 'grossProfit', bold: true, highlight: 'bg-emerald-50/40', tone: 'text-emerald-800' },
        { label: 'المصروفات التشغيلية والإدارية (52xx)', key: 'operatingExpenses', bold: false, tone: 'text-rose-700' },
        { label: '  • منها: مصروف صيانة الآلات والمعدات (5245)', key: 'maintenanceExpense', bold: false, tone: 'text-orange-700' },
        { label: '  • منها: مصروف إهلاك الأصول الثابتة (5260)', key: 'depreciationExpense', bold: false, tone: 'text-slate-600' },
        { label: 'صافي الربح الموحّد (Net Profit)', key: 'netProfit', bold: true, highlight: 'bg-blue-50/60', tone: 'text-blue-950' }
    ]

    const bsRows = [
        { label: 'النقدية والخزائن والحسابات البنكية (1110 + 112x)', key: 'cashAndBanks', bold: true, tone: 'text-sky-900' },
        { label: 'ذمم العملاء المدينة (1140)', key: 'accountsReceivable', bold: false, tone: 'text-slate-700' },
        { label: 'المخزون والبضاعة (1150)', key: 'inventory', bold: false, tone: 'text-slate-700' },
        { label: 'صافي الأصول الثابتة بعد مجمع الإهلاك (1210 − 1290)', key: 'fixedAssetsNet', bold: false, tone: 'text-indigo-800' },
        { label: 'إجمالي الأصول الموحدة (Total Assets)', key: 'totalAssets', bold: true, highlight: 'bg-blue-50/60', tone: 'text-blue-950' },
        { label: 'إجمالي الالتزامات والذمم الدائنة (Total Liabilities)', key: 'totalLiabilities', bold: false, tone: 'text-rose-800' },
        { label: 'إجمالي حقوق الملكية والأرباح (Total Equity)', key: 'totalEquity', bold: true, highlight: 'bg-emerald-50/50', tone: 'text-emerald-900' }
    ]

    const handleExportCsv = () => {
        const activeRows = tab === 'BS' ? bsRows : plRows
        const headers = ['البند المحاسبي', ...entities.map(e => `${e.name} (${unitSym})`), `الإجمالي الموحد (${unitSym})`, 'المعادل بالدولار ($)']
        const rows = activeRows.map(r => [
            r.label.trim(),
            ...entities.map(e => convert(e[r.key], e.usdRate)),
            convert(con[r.key], usdRate),
            Math.round((Number(con[r.key]) || 0) / (usdRate || 1))
        ])
        downloadExcelCsv(`التوحيد_المالي_الموحد_${tab}_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    const activeMatrixRows = tab === 'BS' ? bsRows : plRows

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] print:h-auto print:overflow-visible print:bg-white font-sans" dir="rtl">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden print:overflow-visible">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] print:hidden">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 flex items-center justify-center shrink-0">
                            <Layers className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                التوحيد المالي للشركات والفروع (SAP Group Reporting / Consolidation)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                تجميع لحظي لقوائم الدخل والمركز المالي عبر {entities.length} وحدة/فرع مع ترجمة فورية للدولار (سعر الصرف: {fmt(usdRate)})
                            </p>
                        </div>
                    </div>

                    {/* Statement Tabs */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                        <button onClick={() => setTab('PL')} className={`px-2.5 py-1 rounded-md text-xs font-bold ${tab === 'PL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                            قائمة الدخل الموحدة
                        </button>
                        <button onClick={() => setTab('BS')} className={`px-2.5 py-1 rounded-md text-xs font-bold ${tab === 'BS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                            المركز المالي الموحد
                        </button>
                        <button onClick={() => setTab('SCORECARD')} className={`px-2.5 py-1 rounded-md text-xs font-bold ${tab === 'SCORECARD' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}>
                            بطاقة مقارنة الوحدات
                        </button>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {data?.canViewHolding && (
                            <div className="flex items-center bg-indigo-50 p-0.5 rounded-lg border border-indigo-200">
                                <button
                                    onClick={() => setScope('BRANCHES')}
                                    className={`px-2 py-1 rounded text-[11px] font-bold ${scope === 'BRANCHES' ? 'bg-indigo-700 text-white' : 'text-indigo-800'}`}
                                >
                                    فروع المنشأة
                                </button>
                                <button
                                    onClick={() => setScope('HOLDING')}
                                    className={`px-2 py-1 rounded text-[11px] font-bold ${scope === 'HOLDING' ? 'bg-indigo-700 text-white' : 'text-indigo-800'}`}
                                >
                                    المجموعة القابضة
                                </button>
                            </div>
                        )}
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <button
                                onClick={() => setDisplayMode('LOCAL')}
                                className={`px-2 py-1 rounded text-[11px] font-bold ${displayMode === 'LOCAL' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                            >
                                {data?.reportingSymbol || 'ج.س'}
                            </button>
                            <button
                                onClick={() => setDisplayMode('USD')}
                                className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 ${displayMode === 'USD' ? 'bg-emerald-700 text-white' : 'text-slate-600'}`}
                            >
                                <Globe className="w-3 h-3" /> USD
                            </button>
                        </div>
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" /> Excel
                        </Button>
                        <Button size="sm" onClick={() => window.print()} className="h-8 px-2.5 text-xs bg-slate-900 text-white">
                            <Printer className="w-3.5 h-3.5 ml-1" /> A4
                        </Button>
                        <Link href="/executive" className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1">
                            <ArrowRight className="w-3.5 h-3.5" />
                            التنفيذية
                        </Link>
                    </div>
                </div>

                {/* 5 Consolidated KPI Cards */}
                <div className="shrink-0 grid grid-cols-5 gap-2">
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">الإيرادات الموحدة</span>
                        <span className="text-sm font-black font-mono text-blue-950">{fmt(isUsd ? con.revenueUSD : con.revenue)} {unitSym}</span>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">صافي الربح الموحد</span>
                        <span className="text-sm font-black font-mono text-emerald-950">{fmt(isUsd ? con.netProfitUSD : con.netProfit)} {unitSym}</span>
                    </div>
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-800">الأصول الموحدة</span>
                        <span className="text-sm font-black font-mono text-indigo-950">{fmt(isUsd ? con.totalAssetsUSD : con.totalAssets)} {unitSym}</span>
                    </div>
                    <div className="bg-sky-50/70 border border-sky-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-sky-800">السيولة الموحدة</span>
                        <span className="text-sm font-black font-mono text-sky-950">{fmt(isUsd ? con.cashAndBanksUSD : con.cashAndBanks)} {unitSym}</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">توازن المجموعة</span>
                        <span className="text-xs font-black text-emerald-700 flex items-center gap-1">
                            <Scale className="w-3.5 h-3.5" />
                            {con.isBalanced ? 'متوازن 100%' : 'مراجعة'}
                        </span>
                    </div>
                </div>

                {/* Main Consolidation Table Card (Zero Outer Scroll) */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                    <div className="shrink-0 px-3.5 py-2 border-b border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
                        <span className="font-black text-slate-900">
                            {data?.groupName || 'القوائم الموحدة'} — {tab === 'PL' ? 'قائمة الدخل الموحدة (Consolidated P&L)' : tab === 'BS' ? 'المركز المالي الموحد (Consolidated Balance Sheet)' : 'مقارنة الأداء المالي للوحدات'}
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-500">
                            عملة العرض: <strong>{isUsd ? 'USD ($)' : `${data?.reportingCurrency || 'SDG'} (${unitSym})`}</strong> • إجمالي ميزان المراجعة: {fmt(convert(con.totalDebit))} {unitSym}
                        </span>
                    </div>

                    <div className="flex-1 min-h-0 overflow-auto">
                        {loading ? (
                            <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
                                <Loader2 className="w-4 h-4 animate-spin" /> جاري توحيد دفاتر الأستاذ عبر الوحدات...
                            </div>
                        ) : tab === 'SCORECARD' ? (
                            <table className="w-full text-right text-xs">
                                <thead className="sticky top-0 bg-slate-900 text-white z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">الفرع / الشركة التابعة</th>
                                        <th className="py-2 px-2 font-bold text-center">الإيرادات ({unitSym})</th>
                                        <th className="py-2 px-2 font-bold text-center">صافي الربح ({unitSym})</th>
                                        <th className="py-2 px-2 font-bold text-center">الهامش %</th>
                                        <th className="py-2 px-2 font-bold text-center">الأصول ({unitSym})</th>
                                        <th className="py-2 px-2 font-bold text-center">السيولة ({unitSym})</th>
                                        <th className="py-2 px-2 font-bold text-center">العقود PS ({unitSym})</th>
                                        <th className="py-2 px-3 font-bold text-center">توازن الدفتر</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {entities.map(e => (
                                        <tr key={e.id} className="hover:bg-slate-50">
                                            <td className="py-2.5 px-3 font-black text-slate-900 flex items-center gap-1.5">
                                                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                                                {e.name} <span className="font-mono text-[10px] text-slate-400">({e.code})</span>
                                            </td>
                                            <td className="py-2.5 px-2 text-center font-mono font-bold text-blue-900">{fmt(convert(e.revenue, e.usdRate))}</td>
                                            <td className="py-2.5 px-2 text-center font-mono font-black text-emerald-800">{fmt(convert(e.netProfit, e.usdRate))}</td>
                                            <td className="py-2.5 px-2 text-center font-mono font-bold">{e.netMarginPct}%</td>
                                            <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800">{fmt(convert(e.totalAssets, e.usdRate))}</td>
                                            <td className="py-2.5 px-2 text-center font-mono font-bold text-sky-800">{fmt(convert(e.cashAndBanks, e.usdRate))}</td>
                                            <td className="py-2.5 px-2 text-center font-mono text-cyan-800 font-bold">{fmt(convert(e.contractsValue, e.usdRate))}</td>
                                            <td className="py-2.5 px-3 text-center">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                                    <CheckCircle2 className="w-3 h-3" /> {e.isBalanced ? 'متوازن' : 'حركة مشتركة'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    <tr className="bg-indigo-50/70 font-black border-t-2 border-indigo-200">
                                        <td className="py-2.5 px-3 text-indigo-950">الإجمالي الموحّد للمجموعة ({entities.length} وحدة)</td>
                                        <td className="py-2.5 px-2 text-center font-mono text-blue-950">{fmt(convert(con.revenue))}</td>
                                        <td className="py-2.5 px-2 text-center font-mono text-emerald-900">{fmt(convert(con.netProfit))}</td>
                                        <td className="py-2.5 px-2 text-center font-mono">{con.netMarginPct}%</td>
                                        <td className="py-2.5 px-2 text-center font-mono text-indigo-950">{fmt(convert(con.totalAssets))}</td>
                                        <td className="py-2.5 px-2 text-center font-mono text-sky-950">{fmt(convert(con.cashAndBanks))}</td>
                                        <td className="py-2.5 px-2 text-center font-mono text-cyan-950">{fmt(convert(con.contractsValue))}</td>
                                        <td className="py-2.5 px-3 text-center text-emerald-800">100% ✓</td>
                                    </tr>
                                </tbody>
                            </table>
                        ) : (
                            <table className="w-full text-right text-xs">
                                <thead className="sticky top-0 bg-slate-900 text-white z-10">
                                    <tr>
                                        <th className="py-2.5 px-3 font-bold w-[34%]">البند المحاسبي (Universal GL)</th>
                                        {entities.map(e => (
                                            <th key={e.id} className="py-2.5 px-2.5 font-bold text-center">
                                                {e.name}
                                                <span className="block text-[9.5px] font-mono text-slate-300 font-normal">{unitSym}</span>
                                            </th>
                                        ))}
                                        <th className="py-2.5 px-3 font-black text-center bg-blue-900">
                                            الإجمالي الموحد ({unitSym})
                                        </th>
                                        <th className="py-2.5 px-3 font-bold text-center bg-emerald-900">
                                            المعادل بالدولار ($)
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {activeMatrixRows.map((row, idx) => {
                                        const conDisplayVal = entities.reduce((acc, e) => acc + convert(e[row.key], e.usdRate), 0)
                                        const conUsdVal = entities.reduce(
                                            (acc, e) => acc + Math.round((Number(e[row.key]) || 0) / (e.usdRate > 0 ? e.usdRate : usdRate || 1)),
                                            0
                                        )
                                        return (
                                            <tr key={idx} className={`${row.highlight || 'hover:bg-slate-50/80'} ${row.bold ? 'font-black' : 'font-bold'}`}>
                                                <td className={`py-2.5 px-3 ${row.tone}`}>{row.label}</td>
                                                {entities.map(e => (
                                                    <td key={e.id} className="py-2.5 px-2.5 text-center font-mono text-slate-800">
                                                        {fmt(convert(e[row.key], e.usdRate))}
                                                    </td>
                                                ))}
                                                <td className={`py-2.5 px-3 text-center font-mono bg-blue-50/40 ${row.tone}`}>
                                                    {fmt(conDisplayVal)}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono bg-emerald-50/30 text-emerald-900">
                                                    ${fmt(conUsdVal)}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>
        </main>
    )
}
