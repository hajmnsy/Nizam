'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Clock,
    AlertTriangle,
    MessageCircle,
    Download,
    RefreshCw,
    Search,
    CreditCard,
    Users,
    FileText,
    TrendingUp
} from 'lucide-react'
import { buildWhatsAppUrl, formatOverdueReminderText } from '@/lib/whatsapp'
import { downloadExcelCsv } from '@/lib/csvExport'

export default function AgingReportPage() {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)
    const [branchFilter, setBranchFilter] = useState('ALL')
    const [bucketFilter, setBucketFilter] = useState<'ALL' | '0_7' | '8_30' | '31_PLUS'>('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [activeTab, setActiveTab] = useState<'INVOICES' | 'CUSTOMERS'>('INVOICES')

    const loadData = async (bFilter = branchFilter) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/customers/aging?branchId=${encodeURIComponent(bFilter)}`, { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(branchFilter)
    }, [branchFilter])

    const filteredSales = useMemo(() => {
        const list = data?.sales || []
        return list.filter((s: any) => {
            if (bucketFilter !== 'ALL' && s.bucket !== bucketFilter) return false
            if (searchQuery.trim()) {
                const q = searchQuery.trim().toLowerCase()
                if (
                    !String(s.customer || '').toLowerCase().includes(q) &&
                    !String(s.invoiceNumber || '').includes(q)
                ) {
                    return false
                }
            }
            return true
        })
    }, [data, bucketFilter, searchQuery])

    const filteredCustomers = useMemo(() => {
        const list = data?.customerSummary || []
        if (!searchQuery.trim()) return list
        const q = searchQuery.trim().toLowerCase()
        return list.filter((c: any) => String(c.name || '').toLowerCase().includes(q))
    }, [data, searchQuery])

    const handleExportExcel = () => {
        const headers = [
            'رقم الفاتورة',
            'العميل',
            'الفرع',
            'تاريخ الفاتورة',
            'عمر الدين (يوم)',
            'المتبقي الدفتري (ج.س)',
            'القيمة الحالية بسعر اليوم (ج.س)',
            'فرق إعادة التقييم (ج.س)',
            'نوع التسعير'
        ]
        const rows = filteredSales.map((s: any) => [
            `#${s.invoiceNumber}`,
            s.customer,
            s.branch?.name || '-',
            new Date(s.createdAt).toLocaleDateString('ar-EG'),
            s.ageDays,
            s.recordedRemainingSDG,
            s.liveRemainingSDG,
            s.revaluationDiffSDG,
            s.isFloating ? 'سعر متحرك (يوم السداد)' : 'سعر ثابت'
        ])
        downloadExcelCsv(`تقرير-أعمار-الديون-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    const summary = data?.summary || {}
    const buckets = data?.buckets || { d0_7: { count: 0, amountSDG: 0 }, d8_30: { count: 0, amountSDG: 0 }, d31_plus: { count: 0, amountSDG: 0 } }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16 font-sans">
            <Navbar />
            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-7xl space-y-3 animate-fade-in">
                {/* Unified Slim Header */}
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                            <Clock className="text-rose-600" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                تقرير أعمار الديون والتحصيل
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                الفواتير الآجلة بإعادة التقييم اليومي — دولار <span className="font-mono font-bold text-slate-700">{(data?.exchangeRates?.usd || 0).toLocaleString()}</span> · درهم <span className="font-mono font-bold text-slate-700">{(data?.exchangeRates?.aed || 0).toLocaleString()}</span> ج.س
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {(data?.branches?.length || 0) > 1 && (
                            <select
                                value={branchFilter}
                                onChange={(e) => setBranchFilter(e.target.value)}
                                className="h-8 border border-slate-300 rounded-lg px-2.5 bg-white text-xs font-bold outline-none"
                            >
                                <option value="ALL">كل الفروع</option>
                                {(data?.branches || []).map((b: any) => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        )}
                        <Button
                            onClick={handleExportExcel}
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 font-bold text-xs flex items-center gap-1.5"
                        >
                            <Download size={14} />
                            <span>تصدير Excel</span>
                        </Button>
                        <Button
                            onClick={() => loadData(branchFilter)}
                            variant="secondary"
                            size="sm"
                            className="h-8 px-2.5 rounded-lg text-xs font-bold"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        </Button>
                    </div>
                </div>

                {/* Compact Aging Buckets Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <Card className="p-3 rounded-xl border border-blue-200 bg-white shadow-2xs">
                        <span className="text-[11px] font-bold text-blue-700 block">إجمالي الديون (بسعر اليوم)</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-slate-900 mt-0.5 block">
                            {(summary.totalLiveSDG || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 block">
                            {summary.totalOpenInvoices || 0} فاتورة مفتوحة
                            {summary.totalRevaluationDiffSDG > 0 && (
                                <span className="text-amber-700 mr-1"> (+{summary.totalRevaluationDiffSDG.toLocaleString()} فرق صرف)</span>
                            )}
                        </span>
                    </Card>

                    <button
                        type="button"
                        onClick={() => setBucketFilter(bucketFilter === '0_7' ? 'ALL' : '0_7')}
                        className={`text-right p-3 rounded-xl border transition-all shadow-2xs ${
                            bucketFilter === '0_7' ? 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500' : 'border-emerald-200 bg-white hover:bg-emerald-50/40'
                        }`}
                    >
                        <span className="text-[11px] font-bold text-emerald-800 block">حديثة (0 – 7 أيام)</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-emerald-950 mt-0.5 block">
                            {(buckets.d0_7.amountSDG || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-700">{buckets.d0_7.count} فاتورة</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setBucketFilter(bucketFilter === '8_30' ? 'ALL' : '8_30')}
                        className={`text-right p-3 rounded-xl border transition-all shadow-2xs ${
                            bucketFilter === '8_30' ? 'border-amber-500 bg-amber-50 ring-1 ring-amber-500' : 'border-amber-200 bg-white hover:bg-amber-50/40'
                        }`}
                    >
                        <span className="text-[11px] font-bold text-amber-800 block">متوسطة (8 – 30 يوماً)</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-amber-950 mt-0.5 block">
                            {(buckets.d8_30.amountSDG || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </span>
                        <span className="text-[11px] font-semibold text-amber-700">{buckets.d8_30.count} فاتورة</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => setBucketFilter(bucketFilter === '31_PLUS' ? 'ALL' : '31_PLUS')}
                        className={`text-right p-3 rounded-xl border transition-all shadow-2xs ${
                            bucketFilter === '31_PLUS' ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-500' : 'border-rose-200 bg-white hover:bg-rose-50/40'
                        }`}
                    >
                        <span className="text-[11px] font-bold text-rose-800 block">متأخرة (+30 يوماً)</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-rose-950 mt-0.5 block">
                            {(buckets.d31_plus.amountSDG || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </span>
                        <span className="text-[11px] font-semibold text-rose-700">
                            {buckets.d31_plus.count} فاتورة · تجاوز سقف: {summary.overLimitCustomersCount || 0}
                        </span>
                    </button>
                </div>

                {/* Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setActiveTab('INVOICES')}
                            className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-all ${
                                activeTab === 'INVOICES' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                            الفواتير الآجلة المفتوحة ({filteredSales.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('CUSTOMERS')}
                            className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                                activeTab === 'CUSTOMERS' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                        >
                            ملخص العملاء والسقف الائتماني ({filteredCustomers.length})
                        </button>
                    </div>
                    <div className="w-full sm:w-72">
                        <Input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="بحث باسم العميل أو رقم الفاتورة..."
                            className="h-10 text-xs font-bold bg-white"
                        />
                    </div>
                </div>

                {activeTab === 'INVOICES' ? (
                    <Card className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-black">
                                        <th className="p-3">الفاتورة والفرع</th>
                                        <th className="p-3">العميل</th>
                                        <th className="p-3 text-center">التاريخ والعمر</th>
                                        <th className="p-3 text-center">المتبقي الدفتري</th>
                                        <th className="p-3 text-center">المستحق بسعر اليوم</th>
                                        <th className="p-3 text-center">إجراءات التحصيل</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {loading ? (
                                        <tr><td colSpan={6} className="p-10 text-center text-slate-400">جاري التحميل...</td></tr>
                                    ) : filteredSales.length === 0 ? (
                                        <tr><td colSpan={6} className="p-10 text-center text-slate-400">لا توجد فواتير آجلة مفتوحة </td></tr>
                                    ) : (
                                        filteredSales.map((s: any) => {
                                            const waUrl = buildWhatsAppUrl(
                                                s.customerPhone,
                                                formatOverdueReminderText({
                                                    customerName: s.customer,
                                                    invoiceNumber: s.invoiceNumber,
                                                    daysOverdue: s.ageDays,
                                                    currentDueSDG: s.liveRemainingSDG,
                                                    currency: s.remainingUSD > 0 ? 'USD' : s.remainingAED > 0 ? 'AED' : 'SDG',
                                                    remainingForeign: s.remainingUSD > 0 ? s.remainingUSD : s.remainingAED
                                                })
                                            )
                                            return (
                                                <tr key={s.id} className="hover:bg-slate-50">
                                                    <td className="p-3">
                                                        <Link href={`/sales/${s.id}`} className="font-mono font-black text-indigo-700 hover:underline">
                                                            #{s.invoiceNumber}
                                                        </Link>
                                                        <div className="text-[10px] text-slate-500">{s.branch?.name}</div>
                                                    </td>
                                                    <td className="p-3">
                                                        <div className="font-black text-slate-900">{s.customer}</div>
                                                        {s.customerPhone && (
                                                            <div className="text-[10px] font-mono text-slate-400" dir="ltr">{s.customerPhone}</div>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-center">
                                                        <div className="font-mono text-slate-600">{new Date(s.createdAt).toLocaleDateString('ar-EG')}</div>
                                                        <span
                                                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black ${
                                                                s.bucket === '31_PLUS'
                                                                    ? 'bg-rose-100 text-rose-800'
                                                                    : s.bucket === '8_30'
                                                                    ? 'bg-amber-100 text-amber-800'
                                                                    : 'bg-emerald-100 text-emerald-800'
                                                            }`}
                                                        >
                                                            {s.ageDays} يوم
                                                        </span>
                                                    </td>
                                                    <td className="p-3 text-center font-mono text-slate-600">
                                                        {Number(s.recordedRemainingSDG || 0).toLocaleString()} ج.س
                                                    </td>
                                                    <td className="p-3 text-center font-mono">
                                                        <div className="font-black text-rose-700 text-sm">
                                                            {Number(s.liveRemainingSDG || 0).toLocaleString()} ج.س
                                                        </div>
                                                        {s.isFloating && (
                                                            <div className="text-[10px] text-amber-700">
                                                                {s.remainingUSD > 0
                                                                    ? `${s.remainingUSD.toFixed(2)} USD`
                                                                    : s.remainingAED > 0
                                                                    ? `${s.remainingAED.toFixed(2)} AED`
                                                                    : 'متحرك'}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-center">
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <Link
                                                                href={`/sales/${s.id}`}
                                                                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black"
                                                            >
                                                                تحصيل / سداد
                                                            </Link>
                                                            <a
                                                                href={waUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1"
                                                                title="إرسال تذكير سداد عبر واتساب"
                                                            >
                                                                <MessageCircle size={13} />
                                                                <span>واتساب</span>
                                                            </a>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                ) : (
                    <Card className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-black">
                                        <th className="p-3">العميل</th>
                                        <th className="p-3 text-center">عدد الفواتير</th>
                                        <th className="p-3 text-center">أقدم فاتورة</th>
                                        <th className="p-3 text-center">إجمالي الدين الحالي</th>
                                        <th className="p-3 text-center">الحد الائتماني المعتمد</th>
                                        <th className="p-3 text-center">نسبة الاستهلاك</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {filteredCustomers.length === 0 ? (
                                        <tr><td colSpan={6} className="p-10 text-center text-slate-400">لا توجد ديون مفتوحة</td></tr>
                                    ) : (
                                        filteredCustomers.map((c: any) => (
                                            <tr key={c.key} className={c.overLimit ? 'bg-rose-50/60' : 'hover:bg-slate-50'}>
                                                <td className="p-3 font-black text-slate-900">
                                                    <div>{c.name}</div>
                                                    {c.overLimit && (
                                                        <span className="text-[10px] text-rose-700 font-black flex items-center gap-1 mt-0.5">
                                                            <AlertTriangle size={11} /> متجاوز للسقف الائتماني!
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-center font-mono">{c.openInvoicesCount}</td>
                                                <td className="p-3 text-center font-mono">{c.maxAgeDays} يوم</td>
                                                <td className="p-3 text-center font-mono font-black text-rose-700">
                                                    {Number(c.liveDebtSDG).toLocaleString()} ج.س
                                                </td>
                                                <td className="p-3 text-center font-mono">
                                                    {c.creditLimit > 0 ? `${Number(c.creditLimit).toLocaleString()} ج.س` : 'غير محدد'}
                                                </td>
                                                <td className="p-3 text-center w-44">
                                                    {c.creditLimit > 0 ? (
                                                        <div className="space-y-1">
                                                            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                                                <div
                                                                    className={`h-full ${
                                                                        c.utilizationPct >= 100
                                                                            ? 'bg-rose-600'
                                                                            : c.utilizationPct >= 80
                                                                            ? 'bg-amber-500'
                                                                            : 'bg-emerald-500'
                                                                    }`}
                                                                    style={{ width: `${Math.min(100, c.utilizationPct)}%` }}
                                                                />
                                                            </div>
                                                            <span className="text-[10px] font-mono font-black">{c.utilizationPct}%</span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400">-</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>
        </main>
    )
}
