'use client'

import { useEffect, useState } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import {
    ShieldCheck,
    ShieldAlert,
    Search,
    CheckCircle2,
    AlertTriangle,
    Building2,
    RefreshCw,
    ExternalLink,
    FileSpreadsheet,
    Clock,
    User,
    Calendar
} from 'lucide-react'

export default function BankReceiptsCenter() {
    const getTodaySudan = () => {
        const now = new Date()
        return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
    }

    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)
    const [activeTab, setActiveTab] = useState<'REGISTRY' | 'BLOCKED'>('REGISTRY')
    const [searchQuery, setSearchQuery] = useState('')
    const [selectedBank, setSelectedBank] = useState('ALL')
    const [filterDate, setFilterDate] = useState('')

    // Instant live verifier box (Last 5 digits + Date)
    const [verifyInput, setVerifyInput] = useState('')
    const [verifyDate, setVerifyDate] = useState(getTodaySudan())
    const [verifying, setVerifying] = useState(false)
    const [verifyResult, setVerifyResult] = useState<any | null>(null)

    const loadRegistry = async (q = searchQuery, bank = selectedBank, dt = filterDate) => {
        setLoading(true)
        try {
            const res = await fetch(
                `/api/bank-receipts?q=${encodeURIComponent(q)}&bank=${encodeURIComponent(bank)}&date=${encodeURIComponent(dt)}&scope=ALL`,
                { cache: 'no-store' }
            )
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadRegistry('', 'ALL', '')
    }, [])

    useEffect(() => {
        if (!verifyInput.trim() || verifyInput.trim().length < 3) {
            setVerifyResult(null)
            return
        }
        setVerifying(true)
        const timer = setTimeout(async () => {
            try {
                const res = await fetch(
                    `/api/bank-receipts/check?ref=${encodeURIComponent(verifyInput)}&date=${encodeURIComponent(verifyDate)}`,
                    { cache: 'no-store' }
                )
                const json = await res.json()
                if (res.ok) setVerifyResult(json)
            } catch (e) {
                console.error(e)
            } finally {
                setVerifying(false)
            }
        }, 220)
        return () => clearTimeout(timer)
    }, [verifyInput, verifyDate])

    const sourceLabel = (t: string) => {
        if (t === 'SALE') return 'فاتورة مبيعات'
        if (t === 'INSTALLMENT') return 'سداد مديونية'
        if (t === 'CUSTOMER_DEPOSIT') return 'إيداع أمانة عميل'
        return t
    }

    return (
        <main className="min-h-screen bg-slate-50 pb-12">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                {/* Hero Verification Banner */}
                <div className="rounded-3xl bg-slate-900 text-white p-6 md:p-8 shadow-xl border border-slate-800 relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none -translate-x-1/3 -translate-y-1/3" />
                    <div className="relative z-10 space-y-5">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-1">
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-black">
                                    <ShieldCheck size={14} />
                                    <span>كشف ذكي بآخر 5 أرقام + تاريخ اليوم عبر الفروع الثلاثة</span>
                                </div>
                                <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                    مركز فحص وسجل الإشعارات البنكية
                                </h1>
                                <p className="text-xs md:text-sm text-slate-400 font-medium">
                                    يعتمد النظام تلقائياً آخر 5 أرقام من الإشعار مقترنة بتاريخ اليوم — تكرار نفس الـ 5 أرقام في يوم مختلف يُسمح به ولا يُعدّ مكرراً
                                </p>
                            </div>

                            <Button
                                onClick={() => loadRegistry(searchQuery, selectedBank, filterDate)}
                                variant="glass"
                                className="text-white border-white/20 hover:bg-white/10 text-xs font-bold px-4 py-2.5 self-start"
                            >
                                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                                <span>تحديث السجل</span>
                            </Button>
                        </div>

                        {/* Instant Receipt Verifier Input (Last 5 Digits + Date) */}
                        <div className="bg-slate-800/90 border border-slate-700 rounded-2xl p-4 space-y-3">
                            <label className="text-xs font-black text-slate-300 block">
                                🔍 الفاحص الفوري (أدخل آخر 5 أرقام من الإشعار وتاريخ العملية):
                            </label>
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                                <div className="md:col-span-3 relative">
                                    <input
                                        type="text"
                                        value={verifyInput}
                                        onChange={(e) => setVerifyInput(e.target.value)}
                                        placeholder="أدخل آخر 5 أرقام (مثال: 48291 أو ٠٤٨٢١ أو الصق رقم العملية كاملاً)..."
                                        className="w-full bg-slate-950 text-white border-2 border-slate-700 focus:border-blue-500 rounded-xl px-4 py-3 text-base md:text-lg font-mono font-bold outline-none transition-all"
                                    />
                                    {verifying && (
                                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs text-slate-400 flex items-center gap-1.5">
                                            <RefreshCw size={14} className="animate-spin" />
                                            جاري الفحص...
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 bg-slate-950 border-2 border-slate-700 rounded-xl px-3 py-2">
                                    <Calendar size={16} className="text-sky-400 shrink-0" />
                                    <input
                                        type="date"
                                        value={verifyDate}
                                        onChange={(e) => setVerifyDate(e.target.value)}
                                        className="w-full bg-transparent text-white text-sm font-mono font-bold outline-none"
                                    />
                                </div>
                            </div>

                            {verifyResult && !verifying && verifyResult.validFormat && !verifyResult.isDuplicate && (
                                <div className="bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
                                        <div>
                                            <div className="text-sm font-black text-white">
                                                ✓ إشعار صالح ومتاح ليوم ({verifyResult.receiptDate}) — آخر 5 أرقام المعتمدة: ({verifyResult.normalizedRef})
                                            </div>
                                            {verifyResult.usedOnDifferentDay && verifyResult.previousDayReceipt ? (
                                                <div className="text-xs text-amber-200 font-bold mt-0.5">
                                                    ملاحظة: وردت نفس الـ 5 أرقام في تاريخ سابق ({verifyResult.previousDayReceipt.receiptDate} — فاتورة #{verifyResult.previousDayReceipt.invoiceNumber || '-'}) وبما أنه يوم مختلف فالإشعار مسموح وغير مكرر اليوم.
                                                </div>
                                            ) : (
                                                <div className="text-xs text-emerald-300">
                                                    لم يسبق تسجيل هذه الـ 5 أرقام في أي فرع خلال هذا اليوم.
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {verifyResult && !verifying && verifyResult.isDuplicate && verifyResult.existingReceipt && (
                                <div className="bg-rose-600/95 border-2 border-rose-300 text-white rounded-xl p-4 space-y-2.5 shadow-lg">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 font-black text-base">
                                            <AlertTriangle size={22} className="shrink-0" />
                                            <span>
                                                🚨 إشعار مكرر في نفس اليوم ({verifyResult.existingReceipt.receiptDate}) — آخر 5 أرقام ({verifyResult.existingReceipt.normalizedRef})!
                                            </span>
                                        </div>
                                        {verifyResult.existingReceipt.saleId && (
                                            <Link
                                                href={`/sales/${verifyResult.existingReceipt.saleId}`}
                                                className="bg-white text-rose-700 hover:bg-rose-50 font-black text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1"
                                            >
                                                <span>عرض الفاتورة #{verifyResult.existingReceipt.invoiceNumber || verifyResult.existingReceipt.saleId}</span>
                                                <ExternalLink size={13} />
                                            </Link>
                                        )}
                                    </div>
                                    <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs bg-rose-950/40 p-3 rounded-lg font-bold">
                                        <div>
                                            <span className="text-rose-200 block text-[10px]">العميل المسجل له اليوم</span>
                                            <span>{verifyResult.existingReceipt.customerName}</span>
                                        </div>
                                        <div>
                                            <span className="text-rose-200 block text-[10px]">المبلغ المعتمد</span>
                                            <span className="font-mono">{Number(verifyResult.existingReceipt.amount).toLocaleString()} ج.س</span>
                                        </div>
                                        <div>
                                            <span className="text-rose-200 block text-[10px]">البنك</span>
                                            <span>{verifyResult.existingReceipt.bankName}</span>
                                        </div>
                                        <div>
                                            <span className="text-rose-200 block text-[10px]">الفرع والموظف</span>
                                            <span>{verifyResult.existingReceipt.branchName} ({verifyResult.existingReceipt.cashierName})</span>
                                        </div>
                                        <div>
                                            <span className="text-rose-200 block text-[10px]">وقت الاعتماد</span>
                                            <span>{new Date(verifyResult.existingReceipt.createdAt).toLocaleString('ar-SD')}</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* KPI Summary Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Card className="p-5 bg-white border border-slate-200 rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">إجمالي الإشعارات الموثقة</span>
                            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
                                <FileSpreadsheet size={18} />
                            </div>
                        </div>
                        <div className="text-2xl font-black text-slate-900 font-mono">
                            {(data?.summary?.totalReceiptsCount || 0).toLocaleString()}
                        </div>
                    </Card>

                    <Card className="p-5 bg-white border border-slate-200 rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">إجمالي التحصيلات البنكية</span>
                            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                                <Building2 size={18} />
                            </div>
                        </div>
                        <div className="text-2xl font-black text-emerald-700 font-mono">
                            {Math.round(data?.summary?.totalAmountSDG || 0).toLocaleString()}{' '}
                            <span className="text-xs font-sans text-slate-500">ج.س</span>
                        </div>
                        {(data?.summary?.supplierDirectAmountSDG || 0) > 0 && (
                            <div className="text-[11px] font-bold mt-1 flex flex-wrap gap-2">
                                <span className="text-emerald-700">لحساباتنا: {Math.round(data.summary.companyAmountSDG || 0).toLocaleString()}</span>
                                <span className="text-slate-300">|</span>
                                <span className="text-purple-700">🏭 لموردين: {Math.round(data.summary.supplierDirectAmountSDG).toLocaleString()}</span>
                            </div>
                        )}
                    </Card>

                    <Card className="p-5 bg-white border border-rose-200 rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-rose-600">محاولات التكرار بنفس اليوم (المحظورة)</span>
                            <div className="p-2 rounded-xl bg-rose-50 text-rose-600">
                                <ShieldAlert size={18} />
                            </div>
                        </div>
                        <div className="text-2xl font-black text-rose-700 font-mono">
                            {(data?.summary?.blockedDuplicatesCount || 0).toLocaleString()}
                        </div>
                    </Card>
                </div>

                {/* Tabs & Search Bar */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 shadow-xs">
                    <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
                        <div className="flex gap-2 bg-slate-100 p-1 rounded-xl self-start">
                            <button
                                onClick={() => setActiveTab('REGISTRY')}
                                className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                                    activeTab === 'REGISTRY'
                                        ? 'bg-white text-indigo-700 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                سجل الإشعارات المعتمدة ({data?.receipts?.length || 0})
                            </button>
                            <button
                                onClick={() => setActiveTab('BLOCKED')}
                                className={`px-4 py-2 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                    activeTab === 'BLOCKED'
                                        ? 'bg-rose-600 text-white shadow-xs'
                                        : 'text-slate-600 hover:text-rose-700'
                                }`}
                            >
                                <ShieldAlert size={14} />
                                <span>محاولات التكرار المرصودة ({data?.attempts?.length || 0})</span>
                            </button>
                        </div>

                        {activeTab === 'REGISTRY' && (
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative flex-1 min-w-[200px]">
                                    <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && loadRegistry(searchQuery, selectedBank, filterDate)}
                                        placeholder="ابحث بآخر 5 أرقام أو اسم العميل..."
                                        className="w-full pr-9 pl-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none focus:border-indigo-500"
                                    />
                                </div>
                                <input
                                    type="date"
                                    value={filterDate}
                                    onChange={(e) => {
                                        setFilterDate(e.target.value)
                                        loadRegistry(searchQuery, selectedBank, e.target.value)
                                    }}
                                    className="px-3 py-2 text-xs font-mono font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                                />
                                <select
                                    value={selectedBank}
                                    onChange={(e) => {
                                        setSelectedBank(e.target.value)
                                        loadRegistry(searchQuery, e.target.value, filterDate)
                                    }}
                                    className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                                >
                                    <option value="ALL">كل البنوك</option>
                                    <option value="BOK">بنك الخرطوم (بنكك)</option>
                                    <option value="FAISAL">بنك فيصل (فوري)</option>
                                    <option value="OMDURMAN">أم درمان الوطني (أوكاش)</option>
                                    <option value="NILE">بنك النيل</option>
                                </select>
                                <Button
                                    onClick={() => loadRegistry(searchQuery, selectedBank, filterDate)}
                                    className="bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold px-4 py-2 rounded-xl"
                                >
                                    بحث
                                </Button>
                            </div>
                        )}
                    </div>

                    {activeTab === 'REGISTRY' ? (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-black">
                                        <th className="p-3">تاريخ اليوم</th>
                                        <th className="p-3">آخر 5 أرقام</th>
                                        <th className="p-3">البنك</th>
                                        <th className="p-3">المبلغ</th>
                                        <th className="p-3">نوع العملية</th>
                                        <th className="p-3">العميل</th>
                                        <th className="p-3">الفرع / الموظف</th>
                                        <th className="p-3">مرجع الفاتورة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(data?.receipts || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="p-8 text-center text-slate-400 font-bold">
                                                لا توجد إشعارات بنكية مسجلة مطابقة للبحث حالياً
                                            </td>
                                        </tr>
                                    ) : (
                                        (data?.receipts || []).map((r: any) => (
                                            <tr key={r.id} className="hover:bg-slate-50/80 transition-colors font-bold">
                                                <td className="p-3 font-mono text-slate-700">{r.receiptDate}</td>
                                                <td className="p-3 font-mono text-blue-700 font-black text-sm">
                                                    {r.normalizedRef}
                                                    {r.rawRef !== r.normalizedRef && (
                                                        <span className="block text-[10px] text-slate-400 font-normal">({r.rawRef})</span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-slate-800">
                                                    <div>{r.bankName}</div>
                                                    {r.recipientName && (
                                                        <span className="block text-[10px] text-indigo-700 font-bold">
                                                            المستلم: {r.recipientName}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-3 font-mono text-emerald-700 font-black">
                                                    {r.currency && r.currency !== 'SDG' ? (
                                                        <div>
                                                            <div>
                                                                {Number(r.amount || 0).toLocaleString()} {r.currency}
                                                            </div>
                                                            <span className="block text-[10px] text-slate-500 font-bold">
                                                                = {Math.round(Number(r.amount || 0) * (Number(r.exchangeRate || 1) || 1)).toLocaleString()} ج.س
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <span>{Math.round(r.amount).toLocaleString()} ج.س</span>
                                                    )}
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex flex-col gap-1 items-start">
                                                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px]">
                                                            {sourceLabel(r.sourceType)}
                                                        </span>
                                                        {r.destinationType === 'SUPPLIER' && (
                                                            <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-200 text-[10px] font-black">
                                                                🏭 لحساب المورد: {r.supplierName || r.recipientName || 'مورد'}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-3 text-slate-800">{r.customerName || 'عميل نقدي'}</td>
                                                <td className="p-3 text-slate-600">
                                                    {r.branch?.name || 'الفرع'}{' '}
                                                    {r.createdBy?.fullName || r.createdBy?.username
                                                        ? `(${r.createdBy.fullName || r.createdBy.username})`
                                                        : ''}
                                                </td>
                                                <td className="p-3">
                                                    {r.saleId ? (
                                                        <Link
                                                            href={`/sales/${r.saleId}`}
                                                            className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                                                        >
                                                            <span>فاتورة #{r.invoiceNumber || r.saleId}</span>
                                                            <ExternalLink size={12} />
                                                        </Link>
                                                    ) : (
                                                        <span className="text-slate-400">إيداع حساب</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead>
                                    <tr className="bg-rose-50 text-rose-900 border-b border-rose-200 font-black">
                                        <th className="p-3">تاريخ العملية</th>
                                        <th className="p-3">الإشعار المحاول إدخاله</th>
                                        <th className="p-3">العميل والمبلغ المحاول</th>
                                        <th className="p-3">الإشعار الأصلي المسجل بنفس اليوم</th>
                                        <th className="p-3">الموظف والفرع</th>
                                        <th className="p-3">وقت المحاولة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-rose-100">
                                    {(data?.attempts || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="p-8 text-center text-slate-400 font-bold">
                                                لم يتم رصد أي محاولات لإدخال إشعارات مكررة في نفس اليوم حتى الآن
                                            </td>
                                        </tr>
                                    ) : (
                                        (data?.attempts || []).map((a: any) => (
                                            <tr key={a.id} className="bg-rose-50/30 hover:bg-rose-50/70 font-bold">
                                                <td className="p-3 font-mono text-rose-900">{a.receiptDate || '-'}</td>
                                                <td className="p-3 font-mono text-rose-700 font-black">
                                                    {a.normalizedRef} ({a.attemptedBank})
                                                </td>
                                                <td className="p-3 text-slate-800">
                                                    {a.attemptedCustomer} — {Math.round(a.attemptedAmount).toLocaleString()} ج.س
                                                </td>
                                                <td className="p-3 text-slate-700">
                                                    فاتورة #{a.originalInvoiceNo || '-'} | {a.originalCustomer || '-'} (
                                                    {Math.round(a.originalAmount || 0).toLocaleString()} ج.س - {a.originalBranchName})
                                                </td>
                                                <td className="p-3 text-slate-700 flex items-center gap-1">
                                                    <User size={13} className="text-slate-400" />
                                                    <span>
                                                        {a.username || 'غير معروف'} ({a.branch?.name || 'الفرع'})
                                                    </span>
                                                </td>
                                                <td className="p-3 text-slate-500">
                                                    <span className="inline-flex items-center gap-1">
                                                        <Clock size={12} />
                                                        {new Date(a.createdAt).toLocaleString('ar-SD')}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </main>
    )
}
