'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import {
    Building2, Download, Database, RefreshCw, ShieldAlert, TrendingUp,
    Wallet, PackageSearch, Award, ArrowLeftRight, AlertTriangle, CheckCircle2,
    BookOpen, ShieldCheck, Users, FileText, Layers
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

type BiTab = 'BRANCHES' | 'CASHFLOW' | 'MRP' | 'ABC'
const fmt = (n: number | undefined | null) => Math.round(Number(n) || 0).toLocaleString('en-US')

export default function MizanExecutiveBiCockpitPage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'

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
            if (res.status === 403) { setForbidden(true); return }
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) { console.error(err) }
        finally { setLoading(false) }
    }

    useEffect(() => { loadData(range) }, [range])

    const handleDownloadBackup = async () => {
        setDownloadingBackup(true)
        try {
            const res = await fetch('/api/backup')
            if (!res.ok) { alert('فشل تنزيل النسخة الاحتياطية'); return }
            const blob = await res.blob()
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `mizan-erp-backup-${new Date().toISOString().slice(0, 10)}.json`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(url)
        } finally { setDownloadingBackup(false) }
    }

    const handleExportExcel = () => {
        if (!data?.branches) return
        downloadExcelCsv(
            `mizan-bi-executive-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
            ['الفرع', 'الفواتير', `المبيعات (${cur})`, 'التكلفة COGS', 'مجمل الربح', 'الهامش %', 'ربح الطن', 'الربح الصافي', 'الديون المفتوحة', 'الأطنان المباعة', 'قيمة المخزون'],
            data.branches.map((b: any) => [b.branchName, b.salesCount, b.totalSalesSDG, b.totalCogsSDG, b.grossProfitTotalSDG, `${b.grossMarginPct}%`, b.profitPerTonSDG, b.netRealizedProfitSDG, b.openCreditLiveSDG, b.tonnageSoldTons, b.inventoryRetailValueSDG])
        )
    }

    const filteredMrpItems = useMemo(() => {
        const list: any[] = data?.mrp?.items || []
        return mrpFilter === 'ALL' ? list : list.filter(i => i.status === mrpFilter)
    }, [data, mrpFilter])

    if (forbidden) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="container mx-auto p-8 max-w-xl text-center">
                    <Card className="p-8 rounded-xl space-y-3">
                        <ShieldAlert className="mx-auto text-rose-600" size={44} />
                        <h1 className="text-lg font-black text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-xs text-slate-500 font-bold">لوحة التحليلات التنفيذية الموحدة مخصصة لمدير المنشأة.</p>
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

    const tabs = [
        { id: 'BRANCHES' as BiTab, label: 'مقارنة الفروع والطن', icon: Building2 },
        { id: 'CASHFLOW' as BiTab, label: 'التدفق النقدي (30 يوم)', icon: Wallet },
        { id: 'MRP' as BiTab, label: 'إعادة الطلب والراكد (MRP)', icon: PackageSearch, badge: (mrpSum.criticalCount || 0) + (mrpSum.lowCount || 0), badgeCls: 'bg-rose-600 text-white' },
        { id: 'ABC' as BiTab, label: 'ربحية الأصناف والعملاء (ABC)', icon: Award }
    ]

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0"><Navbar /></div>
            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. COMPACT WORKBENCH HEADER */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {tabs.map(t => {
                            const Icon = t.icon
                            const active = activeTab === t.id
                            return (
                                <button key={t.id} type="button" onClick={() => setActiveTab(t.id)}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 ${active ? 'bg-blue-700 text-white shadow-2xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                                    <Icon size={13} /><span>{t.label}</span>
                                    {(t.badge || 0) > 0 && <span className={`px-1.5 rounded-full text-[9.5px] font-mono font-black ${active ? 'bg-white text-blue-800' : t.badgeCls}`}>{t.badge}</span>}
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                            {[{ id: 'today', label: 'اليوم' }, { id: 'week', label: '7 أيام' }, { id: 'month', label: 'الشهر' }, { id: 'all', label: 'الكل' }].map(p => (
                                <button key={p.id} type="button" onClick={() => setRange(p.id as any)}
                                    className={`h-6 px-2 rounded text-[10.5px] font-bold ${range === p.id ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'}`}>{p.label}</button>
                            ))}
                        </div>
                        <Link href="/executive/consolidation" className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-700 text-blue-900 hover:text-white border border-blue-300 text-[11px] font-bold flex items-center gap-1"><Layers size={12} /><span>القوائم الموحدة</span></Link>
                        <Link href="/executive/boardroom" className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs"><FileText size={12} /><span>ملف مجلس الإدارة (A4)</span></Link>
                        <button type="button" onClick={handleExportExcel} className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-900 hover:text-white border border-emerald-300 text-[11px] font-bold flex items-center gap-1"><Download size={12} /><span>Excel</span></button>
                        <button type="button" onClick={handleDownloadBackup} disabled={downloadingBackup} className="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1"><Database size={12} /><span>نسخة احتياطية</span></button>
                        <button type="button" onClick={() => loadData(range)} className="h-7 w-7 rounded-md border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center"><RefreshCw size={12} className={loading ? 'animate-spin' : ''} /></button>
                    </div>
                </div>

                {/* 2. COMPACT KPI & QUICK LINKS STRIP */}
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-slate-600">المبيعات: <strong className="font-mono text-blue-800">{fmt(gt.totalSalesSDG)}</strong> <span className="text-[10px] text-slate-400">({gt.tonnageSoldTons || 0}ط)</span></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-emerald-700">مجمل الربح: <strong className="font-mono">{fmt(gt.grossProfitTotalSDG)}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">السيولة (GL): <strong className="font-mono text-indigo-800">{fmt(cf.totalLiquidCashSDG)}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">المخزون: <strong className="font-mono">{fmt(gt.inventoryRetailValueSDG)}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-rose-700">آجل مفتوح: <strong className="font-mono">{fmt(gt.openCreditLiveSDG)}</strong></span>
                    </div>
                    <div className="flex items-center gap-1">
                        <Link href="/accounting" className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-200 text-[10.5px] font-bold flex items-center gap-1"><BookOpen size={11} /> المحاسبة FI</Link>
                        <Link href="/approvals" className="h-6 px-2 rounded bg-amber-50 hover:bg-amber-600 text-amber-900 hover:text-white border border-amber-300 text-[10.5px] font-bold flex items-center gap-1"><ShieldCheck size={11} /> الاعتمادات ({gt.pendingApprovalsCount || 0})</Link>
                        <Link href="/employees" className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-800 text-slate-800 hover:text-white border border-slate-300 text-[10.5px] font-bold flex items-center gap-1"><Users size={11} /> الموارد البشرية</Link>
                    </div>
                </div>

                {/* 3. ZERO-SCROLL WORKSPACE */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    {activeTab === 'BRANCHES' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
                                <span className="font-extrabold text-slate-800 flex items-center gap-1.5"><TrendingUp size={13} className="text-blue-700" /> مقارنة أداء الفروع — متطابق مع دفتر الأستاذ العام (SAP FI)</span>
                                <span className="text-[10.5px] font-mono text-slate-500">USD: {fmt(data?.exchangeRates?.usd)} · AED: {fmt(data?.exchangeRates?.aed)}</span>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11.5px]">
                                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr><th className="py-2 px-2.5">الفرع</th><th className="py-2 px-2.5 w-44">المبيعات والحصة</th><th className="py-2 px-2.5 text-left">التكلفة COGS</th><th className="py-2 px-2.5 text-left">مجمل الربح</th><th className="py-2 px-2.5 text-left">المنصرفات / الصافي</th><th className="py-2 px-2.5 text-left">التحصيل والآجل</th><th className="py-2 px-2.5 text-center">الأطنان / ربح الطن</th><th className="py-2 px-2.5 text-left">قيمة المخزون</th></tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {loading ? <tr><td colSpan={8} className="py-10 text-center text-slate-400 font-bold">جاري التحليل...</td></tr>
                                        : branches.map((b: any) => (
                                            <tr key={b.branchId} className="hover:bg-slate-50/80">
                                                <td className="py-2 px-2.5"><div className="font-extrabold text-slate-900">{b.branchName}</div><div className="text-[10px] text-slate-500">{b.salesCount} فاتورة · {b.lowStockCount} نواقص</div></td>
                                                <td className="py-2 px-2.5"><div className="font-mono font-black text-blue-800">{fmt(b.totalSalesSDG)} {cur}</div><div className="h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1"><div className="h-full bg-blue-700 rounded-full" style={{ width: `${Math.round(((b.totalSalesSDG || 0) / maxBranchSales) * 100)}%` }} /></div></td>
                                                <td className="py-2 px-2.5 text-left font-mono font-bold text-slate-700">{fmt(b.totalCogsSDG)}</td>
                                                <td className="py-2 px-2.5 text-left font-mono"><div className="font-black text-emerald-700">{fmt(b.grossProfitTotalSDG)}</div><div className="text-[10px] font-bold text-emerald-800">هامش {b.grossMarginPct}%</div></td>
                                                <td className="py-2 px-2.5 text-left font-mono"><div className="text-rose-700 text-[10.5px]">مصروف: {fmt(b.totalExpensesSDG)}</div><div className={`font-black ${b.netRealizedProfitSDG >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>صافي: {fmt(b.netRealizedProfitSDG)}</div></td>
                                                <td className="py-2 px-2.5 text-left font-mono text-[10.5px]"><div className="text-emerald-700">كاش {fmt(b.cashCollectedSDG)} · بنك {fmt(b.bankCollectedSDG)}</div><div className="text-amber-800 font-extrabold">آجل: {fmt(b.openCreditLiveSDG)}</div></td>
                                                <td className="py-2 px-2.5 text-center font-mono"><div className="font-black">{b.tonnageSoldTons} طن</div>{b.profitPerTonSDG > 0 && <div className="text-[10px] text-blue-700 font-bold">{fmt(b.profitPerTonSDG)}/طن</div>}</td>
                                                <td className="py-2 px-2.5 text-left font-mono"><div className="font-extrabold">{fmt(b.inventoryRetailValueSDG)}</div><div className="text-[10px] text-slate-500">{fmt(b.inventoryUnits)} ق</div></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'CASHFLOW' && (
                        <div className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto text-xs">
                            <div className="lg:col-span-4 border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                                <div className="px-3 py-1.5 bg-slate-900 text-white font-extrabold flex justify-between"><span>السيولة الآن (GL)</span><span className="font-mono text-emerald-400">{fmt(cf.totalLiquidCashSDG)} {cur}</span></div>
                                <div className="divide-y divide-slate-100 text-[11.5px]">
                                    <div className="px-3 py-2 flex justify-between"><span className="font-bold text-slate-700">1110 — الصندوق (كاش)</span><strong className="font-mono text-emerald-700">{fmt(cf.cashOnHandSDG)}</strong></div>
                                    {(cf.bankBreakdown || []).map((bk: any) => <div key={bk.code} className="px-3 py-2 flex justify-between"><span className="font-bold text-slate-700">{bk.code} — {bk.name}</span><strong className="font-mono text-blue-800">{fmt(bk.balanceSDG)}</strong></div>)}
                                    <div className="px-3 py-2 flex justify-between bg-slate-50"><span className="text-slate-600">1160 — دفعات للموردين</span><strong className="font-mono text-indigo-800">{fmt(cf.supplierAdvancesSDG)}</strong></div>
                                    <div className="px-3 py-2 flex justify-between bg-slate-50"><span className="text-slate-600">2120 — أرصدة العملاء</span><strong className="font-mono text-amber-800">{fmt(cf.customerAdvancesSDG)}</strong></div>
                                </div>
                            </div>
                            <div className="lg:col-span-4 border border-emerald-200 rounded-lg overflow-hidden flex flex-col">
                                <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-950 font-extrabold flex justify-between"><span>التدفقات الداخلة (30 يوم)</span><span className="font-mono text-emerald-700">+{fmt(cf.inflows?.totalSDG)}</span></div>
                                <div className="divide-y divide-slate-100 text-[11.5px]">
                                    <div className="px-3 py-2 flex justify-between"><span>ذمم العملاء الآجلة (1140)</span><strong className="font-mono text-emerald-700">{fmt(cf.inflows?.openReceivablesSDG)}</strong></div>
                                    <div className="px-3 py-2 flex justify-between"><span>شيكات واردة (1130)</span><strong className="font-mono text-emerald-700">{fmt(cf.inflows?.incomingChequesSDG)}</strong></div>
                                    <div className="px-3 py-2 flex justify-between"><span>أقساط قروض الموظفين (1170)</span><strong className="font-mono text-emerald-700">{fmt(cf.inflows?.loanInstallmentsSDG)}</strong></div>
                                </div>
                            </div>
                            <div className="lg:col-span-4 flex flex-col gap-2.5">
                                <div className="border border-rose-200 rounded-lg overflow-hidden flex-1">
                                    <div className="px-3 py-1.5 bg-rose-50 border-b border-rose-200 text-rose-950 font-extrabold flex justify-between"><span>الالتزامات الخارجة (30 يوم)</span><span className="font-mono text-rose-700">-{fmt(cf.outflows?.totalSDG)}</span></div>
                                    <div className="divide-y divide-slate-100 text-[11.5px]">
                                        <div className="px-3 py-2 flex justify-between"><span>الرواتب الشهرية (HCM)</span><strong className="font-mono text-rose-700">{fmt(cf.outflows?.monthlyPayrollSDG)}</strong></div>
                                        <div className="px-3 py-2 flex justify-between"><span>ذمم الموردين (2110)</span><strong className="font-mono text-rose-700">{fmt(cf.outflows?.accountsPayableSDG)}</strong></div>
                                        <div className="px-3 py-2 flex justify-between"><span>متبقي أجور العربات</span><strong className="font-mono text-rose-700">{fmt(cf.outflows?.unpaidTruckFreightSDG)}</strong></div>
                                        <div className="px-3 py-2 flex justify-between"><span>شيكات صادرة</span><strong className="font-mono text-rose-700">{fmt(cf.outflows?.outgoingChequesSDG)}</strong></div>
                                    </div>
                                </div>
                                <div className="bg-slate-900 text-white rounded-lg p-3 flex items-center justify-between">
                                    <div><div className="text-xs font-extrabold">صافي الموقف النقدي المتوقع (30 يوم)</div><div className="text-[10px] text-slate-400">السيولة + المتحصلات - الالتزامات</div></div>
                                    <div className="font-mono font-black text-base text-emerald-400">{fmt(cf.projectedNetCash30dSDG)} {cur}</div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'MRP' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {[{ id: 'ALL', label: `الكل (${(data?.mrp?.items || []).length})` }, { id: 'CRITICAL', label: `حرج (${mrpSum.criticalCount || 0})` }, { id: 'LOW', label: `إعادة طلب (${mrpSum.lowCount || 0})` }, { id: 'DEAD_STOCK', label: `راكد (${mrpSum.deadStockCount || 0})` }].map(f => (
                                        <button key={f.id} type="button" onClick={() => setMrpFilter(f.id as any)} className={`h-6 px-2.5 rounded text-[10.5px] font-bold ${mrpFilter === f.id ? 'bg-blue-700 text-white' : 'bg-white border border-slate-300 text-slate-700'}`}>{f.label}</button>
                                    ))}
                                </div>
                                <div className="flex items-center gap-2 font-bold">
                                    <span className="text-indigo-800">فرص تحويل: <strong className="font-mono">{mrpSum.rebalanceOpportunitiesCount || 0}</strong></span>
                                    <span className="text-slate-300">|</span>
                                    <span className="text-amber-800">ميزانية إعادة الطلب: <strong className="font-mono">${fmt(mrpSum.totalSuggestedReorderUSD)}</strong></span>
                                </div>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11px]">
                                    <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr><th className="py-1.5 px-2">الفرع</th><th className="py-1.5 px-2">الصنف</th><th className="py-1.5 px-2 text-center">الرصيد</th><th className="py-1.5 px-2 text-center">مبيعات 30 يوم</th><th className="py-1.5 px-2 text-center">التغطية</th><th className="py-1.5 px-2 text-center">الحالة</th><th className="py-1.5 px-2">التوصية الذكية</th></tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredMrpItems.map((it: any) => (
                                            <tr key={it.id} className="hover:bg-slate-50/70">
                                                <td className="py-1.5 px-2 font-bold text-slate-700">{it.branchName}</td>
                                                <td className="py-1.5 px-2 font-extrabold text-slate-900">{it.name}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-black"><span className={it.quantity <= 0 ? 'text-rose-700' : 'text-slate-900'}>{it.quantity}</span></td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-blue-700">{it.sold30d}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold">{it.daysOfCover !== null ? `${it.daysOfCover} يوم` : '—'}</td>
                                                <td className="py-1.5 px-2 text-center"><span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${it.status === 'CRITICAL' ? 'bg-rose-50 text-rose-800 border-rose-300' : it.status === 'LOW' ? 'bg-amber-50 text-amber-900 border-amber-300' : it.status === 'DEAD_STOCK' ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>{it.status === 'CRITICAL' && <AlertTriangle size={10} />}{it.status === 'HEALTHY' && <CheckCircle2 size={10} />}{it.status === 'CRITICAL' ? 'حرج' : it.status === 'LOW' ? 'إعادة طلب' : it.status === 'DEAD_STOCK' ? 'راكد' : 'متوازن'}</span></td>
                                                <td className="py-1.5 px-2">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {it.rebalanceFrom && <Link href="/transfers" className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-300 text-[10px] font-extrabold"><ArrowLeftRight size={10} /> تحويل من {it.rebalanceFrom.branchName} ({it.rebalanceFrom.quantity})</Link>}
                                                        {it.suggestedReorderQty > 0 ? <Link href="/purchases/new" className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">اطلب {it.suggestedReorderQty} (${fmt(it.estimatedReorderUSD)})</Link> : it.status === 'DEAD_STOCK' ? <span className="text-[10px] text-slate-500">رأسمال راكد: {fmt(it.stockValueSDG)} {cur}</span> : <span className="text-[10px] text-emerald-700 font-bold">كافٍ ✓</span>}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'ABC' && (
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 overflow-hidden">
                            <div className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden">
                                <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-800">ترتيب الأصناف حسب المبيعات والربحية (ABC)</div>
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11px]">
                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] font-extrabold text-slate-700">
                                            <tr><th className="py-1.5 px-2">الصنف</th><th className="py-1.5 px-2 text-center">الكمية</th><th className="py-1.5 px-2 text-left">المبيعات</th><th className="py-1.5 px-2 text-left">الربح</th><th className="py-1.5 px-2 text-center">الهامش</th></tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {topProducts.map((p: any, idx: number) => (
                                                <tr key={idx} className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2 font-extrabold text-slate-900">{p.name}</td>
                                                    <td className="py-1.5 px-2 text-center font-mono font-bold">{p.unitsSold}</td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-extrabold text-blue-800">{fmt(p.revenueSDG)}</td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-extrabold text-emerald-700">{fmt(p.profitSDG)}</td>
                                                    <td className="py-1.5 px-2 text-center font-mono font-black"><span className={`px-1.5 py-0.5 rounded text-[10px] border ${p.marginPct >= 12 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>{p.marginPct}%</span></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            <div className="lg:col-span-5 flex flex-col min-h-0 overflow-hidden">
                                <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-800">كبار العملاء حسب المسحوبات والربحية</div>
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11px]">
                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] font-extrabold text-slate-700">
                                            <tr><th className="py-1.5 px-2">العميل</th><th className="py-1.5 px-2 text-left">المبيعات</th><th className="py-1.5 px-2 text-left">الربح</th><th className="py-1.5 px-2 text-left">الآجل</th></tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {topCustomers.map((c: any, idx: number) => (
                                                <tr key={idx} className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2"><div className="font-extrabold text-slate-900">{c.name}</div><div className="text-[10px] text-slate-500">{c.invoicesCount} فاتورة</div></td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-extrabold text-blue-800">{fmt(c.revenueSDG)}</td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-bold text-emerald-700">{fmt(c.profitSDG)}</td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-bold text-rose-700">{c.creditOpenSDG > 0 ? fmt(c.creditOpenSDG) : '—'}</td>
                                                </tr>
                                            ))}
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
