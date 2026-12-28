'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { useTenant } from '@/components/TenantProvider'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    ReceiptText,
    Download,
    Printer,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    Scale,
    Search,
    Landmark,
    FileSpreadsheet,
    Loader2
} from 'lucide-react'

const KIND_LABELS: Record<string, { label: string; badge: string }> = {
    SALE: { label: 'مبيعات (مخرجات)', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    RETURN: { label: 'مرتجع (إشعار دائن)', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    PURCHASE: { label: 'مشتريات (مدخلات)', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    MAINTENANCE: { label: 'صيانة (مدخلات)', badge: 'bg-orange-50 text-orange-800 border-orange-200' }
}

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function TaxAndVatCompliancePage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'

    const [activeTab, setActiveTab] = useState<'RETURN' | 'REGISTER'>('RETURN')
    const [loading, setLoading] = useState(true)
    const [period, setPeriod] = useState<'all' | 'year' | 'quarter' | 'month'>('all')
    const [branchId, setBranchId] = useState('ALL')
    const [vatRate, setVatRate] = useState('15')
    const [taxMode, setTaxMode] = useState<'INCLUSIVE' | 'EXCLUSIVE'>('INCLUSIVE')
    const [dirFilter, setDirFilter] = useState<'ALL' | 'OUTPUT' | 'INPUT'>('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [data, setData] = useState<any>(null)

    const loadTax = async () => {
        setLoading(true)
        try {
            const q = new URLSearchParams({ period, branchId, vatRate, mode: taxMode })
            const res = await fetch(`/api/tax/return?${q.toString()}`, { cache: 'no-store' })
            if (res.ok) setData(await res.json())
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadTax()
    }, [period, branchId, vatRate, taxMode])

    const filteredRegister = useMemo(() => {
        const list: any[] = data?.register || []
        const q = searchQuery.trim().toLowerCase()
        return list.filter(r => {
            if (dirFilter !== 'ALL' && r.direction !== dirFilter) return false
            if (!q) return true
            return (
                String(r.docNo).toLowerCase().includes(q) ||
                String(r.partyName).toLowerCase().includes(q) ||
                String(r.branchName).toLowerCase().includes(q)
            )
        })
    }, [data, dirFilter, searchQuery])

    const handleExportCsv = () => {
        const rows = filteredRegister.map(r => [
            r.docNo,
            KIND_LABELS[r.kind]?.label || r.kind,
            r.partyName,
            r.branchName,
            new Date(r.date).toISOString().slice(0, 10),
            r.taxableBase,
            r.vatAmount,
            r.grossTotal,
            r.zatcaReady ? 'جاهز ZATCA TLV' : 'بدون رقم ضريبي'
        ])
        downloadExcelCsv(
            `إقرار_وسجل_ضريبة_القيمة_المضافة_${vatRate}pct_${new Date().toISOString().slice(0, 10)}.csv`,
            ['رقم المستند', 'النوع', 'العميل / المورد', 'الفرع', 'التاريخ', 'الوعاء الخاضع', `قيمة الضريبة (${vatRate}%)`, 'الإجمالي الشامل', 'امتثال ZATCA'],
            rows
        )
    }

    const vr = data?.vatReturn || {}
    const zk = data?.zakat || {}

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] print:h-auto print:overflow-visible print:bg-white font-sans" dir="rtl">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden print:overflow-visible">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] print:hidden">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-center shrink-0">
                            <ReceiptText className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز الضرائب وإقرار القيمة المضافة والزكاة (Tax / VAT & ZATCA)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                احتساب آلي لضريبة المخرجات والمدخلات + تقدير الوعاء الزكوي (2.5%) من دفتر الأستاذ + تصدير للهيئة الضريبية
                            </p>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                        <button
                            onClick={() => setActiveTab('RETURN')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'RETURN' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                            }`}
                        >
                            <Scale className="w-3.5 h-3.5 text-emerald-700" />
                            نموذج الإقرار والزكاة
                        </button>
                        <button
                            onClick={() => setActiveTab('REGISTER')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'REGISTER' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                            }`}
                        >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-700" />
                            سجل الفواتير الضريبي
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-800 border border-blue-200">
                                {filteredRegister.length}
                            </span>
                        </button>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <select value={period} onChange={e => setPeriod(e.target.value as any)} className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white">
                            <option value="all">كامل السجل</option>
                            <option value="year">السنة الحالية</option>
                            <option value="quarter">الربع الحالي</option>
                            <option value="month">الشهر الحالي</option>
                        </select>
                        <select value={vatRate} onChange={e => setVatRate(e.target.value)} className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white">
                            <option value="15">VAT 15% (السعودية)</option>
                            <option value="17">VAT 17% (السودان)</option>
                            <option value="5">VAT 5% (الإمارات)</option>
                            <option value="0">معفى 0%</option>
                        </select>
                        <select value={taxMode} onChange={e => setTaxMode(e.target.value as any)} className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white">
                            <option value="INCLUSIVE">الأسعار شاملة الضريبة</option>
                            <option value="EXCLUSIVE">الضريبة مضافة للسعر</option>
                        </select>
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel للهيئة
                        </Button>
                        <Button size="sm" onClick={() => window.print()} className="h-8 px-2.5 text-xs bg-slate-900 hover:bg-slate-800 text-white">
                            <Printer className="w-3.5 h-3.5 ml-1" />
                            طباعة A4
                        </Button>
                    </div>
                </div>

                {/* 5 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-5 gap-2">
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">ضريبة المخرجات (مبيعات)</span>
                        <span className="text-sm font-black text-blue-950 font-mono">{fmt(vr.netOutputVat)} {cur}</span>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">ضريبة المدخلات (قابلة للخصم)</span>
                        <span className="text-sm font-black text-emerald-950 font-mono">{fmt(vr.totalInputVat)} {cur}</span>
                    </div>
                    <div className={`rounded-xl px-3 py-2 flex items-center justify-between border ${
                        (vr.netVatDue || 0) >= 0 ? 'bg-rose-50/70 border-rose-200' : 'bg-teal-50/70 border-teal-200'
                    }`}>
                        <span className="text-[11px] font-bold text-slate-800">
                            {(vr.netVatDue || 0) >= 0 ? 'صافي VAT مستحق السداد' : 'رصيد VAT قابل للاسترداد'}
                        </span>
                        <span className={`text-sm font-black font-mono ${(vr.netVatDue || 0) >= 0 ? 'text-rose-900' : 'text-teal-900'}`}>
                            {fmt(Math.abs(vr.netVatDue || 0))} {cur}
                        </span>
                    </div>
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-800">تقدير الزكاة (2.5%)</span>
                        <span className="text-sm font-black text-indigo-950 font-mono">{fmt(zk.estimatedZakat)} {cur}</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">الرقم الضريبي (ZATCA)</span>
                        <span className="text-xs font-mono font-black text-emerald-700 flex items-center gap-1">
                            {zk.hasTaxNumber ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                            {data?.tenant?.taxNumber || 'غير مسجل'}
                        </span>
                    </div>
                </div>

                {/* Main Content Panel (Zero Outer Scroll) */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs print:border-0">
                    {loading ? (
                        <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin" /> جاري احتساب الإقرار الضريبي والوعاء الزكوي...
                        </div>
                    ) : activeTab === 'RETURN' ? (
                        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                            {/* Official VAT Return Form Table (7 cols) */}
                            <div className="lg:col-span-7 border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                                <div className="px-3.5 py-2 bg-slate-900 text-white font-black flex items-center justify-between">
                                    <span>نموذج إقرار ضريبة القيمة المضافة ({vatRate}% — {taxMode === 'INCLUSIVE' ? 'شامل الضريبة' : 'مضاف للسعر'})</span>
                                    <span className="text-[10.5px] font-mono text-slate-300">ZATCA / VAT Return</span>
                                </div>
                                <table className="w-full text-right text-xs">
                                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                        <tr>
                                            <th className="py-2 px-3 font-bold">البند الضريبي</th>
                                            <th className="py-2 px-2 font-bold text-center">المستندات</th>
                                            <th className="py-2 px-2 font-bold text-center">الوعاء الخاضع ({cur})</th>
                                            <th className="py-2 px-3 font-bold text-center">مبلغ الضريبة ({cur})</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        <tr className="bg-blue-50/30">
                                            <td className="py-2 px-3 font-black text-blue-950">1. المبيعات الخاضعة للنسبة الأساسية (مخرجات)</td>
                                            <td className="py-2 px-2 text-center font-mono">{vr.salesCount || 0}</td>
                                            <td className="py-2 px-2 text-center font-mono font-bold">{fmt(vr.netOutputBase)}</td>
                                            <td className="py-2 px-3 text-center font-mono font-black text-blue-800">{fmt(vr.netOutputVat)}</td>
                                        </tr>
                                        <tr>
                                            <td className="py-2 px-3 font-bold text-slate-700 pr-6">ناقص: مرتجعات المبيعات (إشعارات دائنة)</td>
                                            <td className="py-2 px-2 text-center font-mono">{vr.returnsCount || 0}</td>
                                            <td className="py-2 px-2 text-center font-mono text-amber-800">({fmt(vr.returnsTotal)})</td>
                                            <td className="py-2 px-3 text-center font-mono text-amber-800">مخصومة أعلاه</td>
                                        </tr>
                                        <tr className="bg-emerald-50/30">
                                            <td className="py-2 px-3 font-black text-emerald-950">2. المشتريات المحلية والمستوردة (مدخلات)</td>
                                            <td className="py-2 px-2 text-center font-mono">{vr.purchasesCount || 0}</td>
                                            <td className="py-2 px-2 text-center font-mono font-bold">{fmt(vr.purchasesBase)}</td>
                                            <td className="py-2 px-3 text-center font-mono font-black text-emerald-800">{fmt(vr.purchasesVat)}</td>
                                        </tr>
                                        <tr>
                                            <td className="py-2 px-3 font-bold text-slate-700 pr-6">3. خدمات صيانة الأصول والمعدات المؤهلة (PM)</td>
                                            <td className="py-2 px-2 text-center font-mono">{vr.maintenanceCount || 0}</td>
                                            <td className="py-2 px-2 text-center font-mono font-bold">{fmt(vr.maintenanceBase)}</td>
                                            <td className="py-2 px-3 text-center font-mono font-bold text-emerald-800">{fmt(vr.maintenanceVat)}</td>
                                        </tr>
                                        <tr className="bg-slate-50 font-black">
                                            <td className="py-2 px-3 text-slate-900">إجمالي ضريبة المدخلات القابلة للاسترداد/الخصم</td>
                                            <td className="py-2 px-2 text-center font-mono">{(vr.purchasesCount || 0) + (vr.maintenanceCount || 0)}</td>
                                            <td className="py-2 px-2 text-center font-mono">{fmt(vr.totalInputBase)}</td>
                                            <td className="py-2 px-3 text-center font-mono text-emerald-800">{fmt(vr.totalInputVat)}</td>
                                        </tr>
                                        <tr className={(vr.netVatDue || 0) >= 0 ? 'bg-rose-50 font-black' : 'bg-teal-50 font-black'}>
                                            <td colSpan={3} className="py-2.5 px-3 text-sm text-slate-950">
                                                {(vr.netVatDue || 0) >= 0
                                                    ? 'صافي ضريبة القيمة المضافة المستحقة السداد للهيئة (المخرجات − المدخلات)'
                                                    : 'صافي الرصيد الضريبي الدائن القابل للاسترداد أو الترحيل للفترة القادمة'}
                                            </td>
                                            <td className={`py-2.5 px-3 text-center font-mono text-sm ${(vr.netVatDue || 0) >= 0 ? 'text-rose-800' : 'text-teal-800'}`}>
                                                {fmt(Math.abs(vr.netVatDue || 0))} {cur}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            {/* Zakat & GL Compliance Panel (5 cols) */}
                            <div className="lg:col-span-5 space-y-2.5">
                                <div className="border border-indigo-200 rounded-xl overflow-hidden">
                                    <div className="px-3.5 py-2 bg-indigo-950 text-white font-black flex items-center justify-between">
                                        <span className="flex items-center gap-1.5"><Landmark className="w-4 h-4" /> تقدير الوعاء الزكوي (2.5%) من دفتر الأستاذ</span>
                                        <span className="text-[10px] font-mono text-indigo-200">Universal GL</span>
                                    </div>
                                    <div className="p-3 space-y-2 text-[11.5px]">
                                        <div className="flex justify-between">
                                            <span className="text-slate-600">إجمالي الأصول المتداولة (11xx — نقد، عملاء، مخزون):</span>
                                            <strong className="font-mono text-slate-900">{fmt(zk.currentAssets)} {cur}</strong>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-slate-600">ناقص: الالتزامات المتداولة (21xx — موردون، ودائع):</span>
                                            <strong className="font-mono text-rose-700">({fmt(zk.currentLiabilities)}) {cur}</strong>
                                        </div>
                                        <div className="flex justify-between border-t border-slate-100 pt-1.5">
                                            <span className="font-black text-slate-800">صافي رأس المال العامل (الوعاء الزكوي التقديري):</span>
                                            <strong className="font-mono font-black text-indigo-900">{fmt(zk.workingCapitalBase)} {cur}</strong>
                                        </div>
                                        <div className="flex justify-between bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-2">
                                            <span className="font-black text-indigo-950">الزكاة الشرعية التقديرية (2.5%):</span>
                                            <strong className="font-mono text-sm font-black text-indigo-900">{fmt(zk.estimatedZakat)} {cur}</strong>
                                        </div>
                                        <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                                            <span>صافي الربح المحاسبي المسجل بدفتر الأستاذ:</span>
                                            <span className="font-mono font-bold text-emerald-700">{fmt(zk.netProfit)} {cur}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3 space-y-1.5">
                                    <div className="font-black text-emerald-950 flex items-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                        جاهزية الفوترة الإلكترونية (ZATCA Phase-1 TLV QR)
                                    </div>
                                    <p className="text-[11px] text-emerald-900 leading-relaxed">
                                        جميع فواتير المبيعات الصادرة تحمل رمز استجابة سريع مشفّر بصيغة <strong>TLV Base64</strong> يضم اسم المنشأة والرقم الضريبي ({data?.tenant?.taxNumber || '—'}) والتاريخ وإجمالي الفاتورة وقيمة الضريبة، وجاهزة للتصدير والمراجعة الفورية.
                                    </p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                                <div className="relative w-72">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        placeholder="بحث برقم الفاتورة، العميل، أو المورد..."
                                        className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                                <div className="flex items-center gap-1">
                                    {[
                                        { k: 'ALL', l: 'الكل' },
                                        { k: 'OUTPUT', l: 'ضريبة مخرجات (مبيعات)' },
                                        { k: 'INPUT', l: 'ضريبة مدخلات (مشتريات/صيانة)' }
                                    ].map(f => (
                                        <button
                                            key={f.k}
                                            onClick={() => setDirFilter(f.k as any)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                                                dirFilter === f.k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {f.l}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right text-xs">
                                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                        <tr>
                                            <th className="py-2 px-3 font-bold">رقم المستند</th>
                                            <th className="py-2 px-3 font-bold">التصنيف الضريبي</th>
                                            <th className="py-2 px-3 font-bold">العميل / المورد</th>
                                            <th className="py-2 px-2 font-bold">الفرع والتاريخ</th>
                                            <th className="py-2 px-2 font-bold text-center">الوعاء الخاضع</th>
                                            <th className="py-2 px-2 font-bold text-center">الضريبة ({vatRate}%)</th>
                                            <th className="py-2 px-3 font-bold text-center">الإجمالي الشامل</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredRegister.map(r => {
                                            const km = KIND_LABELS[r.kind] || KIND_LABELS.SALE
                                            return (
                                                <tr key={r.id} className="hover:bg-slate-50/80">
                                                    <td className="py-2 px-3 font-mono font-black text-slate-900">{r.docNo}</td>
                                                    <td className="py-2 px-3">
                                                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${km.badge}`}>
                                                            {km.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-2 px-3 font-bold text-slate-800">{r.partyName}</td>
                                                    <td className="py-2 px-2 text-[11px] text-slate-500">
                                                        {r.branchName} • <span className="font-mono">{new Date(r.date).toISOString().slice(0, 10)}</span>
                                                    </td>
                                                    <td className="py-2 px-2 text-center font-mono text-slate-700">{fmt(r.taxableBase)}</td>
                                                    <td className={`py-2 px-2 text-center font-mono font-black ${r.direction === 'OUTPUT' ? 'text-blue-800' : 'text-emerald-700'}`}>
                                                        {fmt(r.vatAmount)}
                                                    </td>
                                                    <td className="py-2 px-3 text-center font-mono font-black text-slate-900">{fmt(r.grossTotal)}</td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </main>
    )
}
