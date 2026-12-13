'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    BarChart3,
    Building2,
    Download,
    Database,
    RefreshCw,
    ShieldAlert,
    TrendingUp,
    Scale,
    AlertTriangle,
    CreditCard,
    Clock,
    ShieldCheck,
    Calculator,
    ClipboardList
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

export default function ExecutiveDashboardPage() {
    const { tenant } = useTenant()
    const [loading, setLoading] = useState(true)
    const [forbidden, setForbidden] = useState(false)
    const [range, setRange] = useState<'today' | 'week' | 'month' | 'all'>('month')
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

    const handleExportComparisonExcel = () => {
        if (!data?.branches) return
        const headers = [
            'الفرع',
            'عدد الفواتير',
            'إجمالي المبيعات (ج.س)',
            'الكاش المحصّل',
            'البنك المحصّل',
            'تحويل مباشر لموردين',
            'المنصرفات',
            'الربح المحقق (ج.س)',
            'الربح غير المحقق (ج.س)',
            'الديون المفتوحة (ج.س)',
            'الأطنان المباعة',
            'قيمة المخزون (ج.س)',
            'أصناف تحت الحد الأدنى'
        ]
        const rows = data.branches.map((b: any) => [
            b.branchName,
            b.salesCount,
            b.totalSalesSDG,
            b.cashCollectedSDG,
            b.bankCollectedSDG,
            b.supplierDirectSDG,
            b.totalExpensesSDG,
            b.netRealizedProfitSDG,
            b.unrealizedProfitSDG,
            b.openCreditLiveSDG,
            b.tonnageSoldTons,
            b.inventoryRetailValueSDG,
            b.lowStockCount
        ])
        downloadExcelCsv(`مقارنة-الفروع-${range}-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    if (forbidden) {
        return (
            <main className="min-h-screen bg-slate-50">
                <Navbar />
                <div className="container mx-auto p-8 max-w-xl text-center">
                    <Card className="p-8 rounded-3xl space-y-3">
                        <ShieldAlert className="mx-auto text-rose-600" size={48} />
                        <h1 className="text-xl font-black text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-sm text-slate-500 font-bold">
                            لوحة الإدارة الموحدة لكل الفروع مخصصة لمدير النظام العام فقط.
                        </p>
                    </Card>
                </div>
            </main>
        )
    }

    const gt = data?.grandTotals || {}
    const branches = data?.branches || []
    const maxBranchSales = Math.max(1, ...branches.map((b: any) => b.totalSalesSDG || 0))

    return (
        <main className="min-h-screen bg-slate-50 pb-16 font-sans">
            <Navbar />
            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                {/* Hero Header */}
                <div className="rounded-3xl bg-slate-900 text-white p-6 shadow-xl border border-slate-800 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-xs font-black mb-2">
                            <BarChart3 size={14} />
                            <span>{tenant?.name || 'نظام إدارة الأعمال'} — لوحة الإدارة العليا الموحدة</span>
                        </div>
                        <h1 className="text-2xl md:text-3xl font-black">
                            مقارنة جميع فروع ومخازن المنشأة معاً
                        </h1>
                        <p className="text-xs text-slate-300 font-bold mt-1">
                            صورة موحدة فورية للمبيعات، الأرباح المحققة وغير المحققة، الأطنان المباعة، قيمة المخزون، والرقابة التشغيلية.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
                            {[
                                { id: 'today', label: 'اليوم' },
                                { id: 'week', label: '7 أيام' },
                                { id: 'month', label: 'هذا الشهر' },
                                { id: 'all', label: 'الكل' }
                            ].map(tab => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setRange(tab.id as any)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                        range === tab.id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                        <Button
                            onClick={handleExportComparisonExcel}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-1.5"
                        >
                            <Download size={14} />
                            <span>Excel</span>
                        </Button>
                        <Button
                            onClick={handleDownloadBackup}
                            disabled={downloadingBackup}
                            className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black px-3.5 py-2 rounded-xl flex items-center gap-1.5"
                        >
                            <Database size={14} />
                            <span>{downloadingBackup ? 'جاري التجهيز...' : 'نسخة احتياطية كاملة'}</span>
                        </Button>
                    </div>
                </div>

                {/* Grand Totals KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-4 rounded-2xl border-2 border-indigo-200 bg-white">
                        <span className="text-xs font-bold text-indigo-700 block">إجمالي المبيعات (كل الفروع)</span>
                        <span className="text-2xl font-black font-mono text-indigo-950 mt-1 block">
                            {(gt.totalSalesSDG || 0).toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">{gt.salesCount || 0} فاتورة · ⚖️ {(gt.tonnageSoldTons || 0).toFixed(3)} طن</span>
                    </Card>

                    <Card className="p-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/40">
                        <span className="text-xs font-bold text-emerald-800 block">الربح المحقق / غير المحقق</span>
                        <span className="text-xl font-black font-mono text-emerald-900 mt-1 block">
                            محقق: {(gt.netRealizedProfitSDG || 0).toLocaleString()} ج.س
                        </span>
                        <span className="text-[11px] font-black font-mono text-amber-800 block mt-0.5">
                            غير محقق (آجل/صرف): {(gt.unrealizedProfitSDG || 0).toLocaleString()} ج.س
                        </span>
                    </Card>

                    <Card className="p-4 rounded-2xl border border-blue-200 bg-white">
                        <span className="text-xs font-bold text-blue-700 block">قيمة المخزون الكلي (3 فروع)</span>
                        <span className="text-2xl font-black font-mono text-blue-950 mt-1 block">
                            {(gt.inventoryRetailValueSDG || 0).toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                            {(gt.inventoryUnits || 0).toLocaleString()} قطعة · ⚖️ {(gt.inventoryTons || 0).toFixed(2)} طن
                        </span>
                    </Card>

                    <Card className="p-4 rounded-2xl border border-rose-200 bg-rose-50/40">
                        <span className="text-xs font-bold text-rose-800 block">ديون مفتوحة وشيكات وتنبيهات</span>
                        <span className="text-xl font-black font-mono text-rose-900 mt-1 block">
                            ديون: {(gt.openCreditLiveSDG || 0).toLocaleString()} ج.س
                        </span>
                        <span className="text-[11px] font-bold text-amber-800 block mt-0.5">
                            شيكات معلقة: {gt.pendingChequesCount || 0} · نواقص: {gt.lowStockCount || 0}
                        </span>
                    </Card>
                </div>

                {/* Quick Control Shortcuts */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {[
                        { href: '/audit', label: 'سجل الرقابة والتدقيق', icon: ShieldCheck, color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
                        { href: '/shifts', label: 'تقفيل الورديات', icon: Calculator, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
                        { href: '/aging', label: 'أعمار الديون', icon: Clock, color: 'text-rose-700 bg-rose-50 border-rose-200' },
                        { href: '/cheques', label: `الشيكات (${gt.pendingChequesCount || 0})`, icon: CreditCard, color: 'text-purple-700 bg-purple-50 border-purple-200' },
                        { href: '/stocktake', label: `الجرد والنواقص (${gt.lowStockCount || 0})`, icon: ClipboardList, color: 'text-amber-800 bg-amber-50 border-amber-200' },
                        { href: '/transfers', label: `تحويلات قيد الطريق (${gt.inTransitTransfers || 0})`, icon: Building2, color: 'text-blue-700 bg-blue-50 border-blue-200' }
                    ].map(item => {
                        const Icon = item.icon
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`p-3 rounded-2xl border font-black text-xs flex items-center gap-2 hover:shadow-sm transition-all ${item.color}`}
                            >
                                <Icon size={16} className="shrink-0" />
                                <span className="truncate">{item.label}</span>
                            </Link>
                        )
                    })}
                </div>

                {/* Branch Comparison Table */}
                <Card className="rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-sm">
                    <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                            <Building2 className="text-indigo-600" size={18} />
                            المقارنة التفصيلية لأداء الفروع
                        </h2>
                        <Button onClick={() => loadData(range)} variant="outline" size="sm" className="text-xs font-bold">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-900 text-white font-black">
                                    <th className="p-3.5">الفرع</th>
                                    <th className="p-3.5 text-center">المبيعات وحصة السوق</th>
                                    <th className="p-3.5 text-center">الكاش + البنك</th>
                                    <th className="p-3.5 text-center">المنصرفات</th>
                                    <th className="p-3.5 text-center">الربح المحقق</th>
                                    <th className="p-3.5 text-center">الديون المفتوحة</th>
                                    <th className="p-3.5 text-center">الأطنان المباعة</th>
                                    <th className="p-3.5 text-center">قيمة المخزون والنواقص</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                {loading ? (
                                    <tr><td colSpan={8} className="p-10 text-center text-slate-400">جاري تحليل أداء الفروع...</td></tr>
                                ) : (
                                    branches.map((b: any) => {
                                        const pct = Math.round(((b.totalSalesSDG || 0) / maxBranchSales) * 100)
                                        return (
                                            <tr key={b.branchId} className="hover:bg-slate-50">
                                                <td className="p-3.5">
                                                    <div className="font-black text-slate-900 text-sm">{b.branchName}</div>
                                                    <div className="text-[10px] text-slate-400">{b.salesCount} فاتورة</div>
                                                </td>
                                                <td className="p-3.5 text-center w-48">
                                                    <div className="font-mono font-black text-indigo-800">
                                                        {b.totalSalesSDG.toLocaleString()} ج.س
                                                    </div>
                                                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-1">
                                                        <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                                                    </div>
                                                </td>
                                                <td className="p-3.5 text-center font-mono text-[11px]">
                                                    <div className="text-emerald-700">كاش: {b.cashCollectedSDG.toLocaleString()}</div>
                                                    <div className="text-blue-700">بنك: {b.bankCollectedSDG.toLocaleString()}</div>
                                                    {b.supplierDirectSDG > 0 && (
                                                        <div className="text-purple-700">مورد: {b.supplierDirectSDG.toLocaleString()}</div>
                                                    )}
                                                </td>
                                                <td className="p-3.5 text-center font-mono text-rose-700">
                                                    {b.totalExpensesSDG.toLocaleString()} ج.س
                                                </td>
                                                <td className="p-3.5 text-center font-mono">
                                                    <div className={`font-black ${b.netRealizedProfitSDG >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                        {b.netRealizedProfitSDG.toLocaleString()} ج.س
                                                    </div>
                                                    {b.unrealizedProfitSDG !== 0 && (
                                                        <div className="text-[10px] text-amber-700">
                                                            غير محقق: {b.unrealizedProfitSDG.toLocaleString()}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3.5 text-center font-mono font-black text-amber-800">
                                                    {b.openCreditLiveSDG.toLocaleString()} ج.س
                                                </td>
                                                <td className="p-3.5 text-center font-mono font-black text-slate-800">
                                                    {b.tonnageSoldTons.toFixed(3)} طن
                                                </td>
                                                <td className="p-3.5 text-center font-mono">
                                                    <div className="font-black text-blue-900">{b.inventoryRetailValueSDG.toLocaleString()} ج.س</div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {b.inventoryUnits.toLocaleString()} قطعة ({b.inventoryTons.toFixed(2)} طن)
                                                    </div>
                                                    {b.lowStockCount > 0 && (
                                                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900">
                                                            ⚠️ {b.lowStockCount} نواقص
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </main>
    )
}
