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
        <main className="min-h-screen bg-[#f6f8fa] pb-12">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                {/* Clean Architectural Verification Console */}
                <div className="rounded-xl bg-white border border-gray-200 border-t-2 border-t-blue-700 p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold">
                                <ShieldCheck size={13} />
                                <span>فحص فوري بآخر 5 أرقام + تاريخ اليوم عبر الفروع الثلاثة</span>
                            </div>
                            <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                                مركز فحص وسجل الإشعارات البنكية
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500">
                                يعتمد النظام تلقائياً آخر 5 أرقام من الإشعار مقترنة بتاريخ اليوم — تكرار نفس الأرقام في يوم مختلف يُسمح به ولا يُعدّ مكرراً
                            </p>
                        </div>

                        <Button
                            onClick={() => loadRegistry(searchQuery, selectedBank, filterDate)}
                            variant="secondary"
                            size="sm"
                            className="self-start"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث السجل</span>
                        </Button>
                    </div>

                    {/* Instant Receipt Verifier Input (Last 5 Digits + Date) */}
                    <div className="bg-gray-50/90 border border-gray-200 rounded-xl p-4 space-y-3">
                        <label className="text-xs font-semibold text-slate-700 block">
                            الفاحص الفوري (أدخل آخر 5 أرقام من الإشعار وتاريخ العملية):
                        </label>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <div className="md:col-span-3 relative">
                                <input
                                    type="text"
                                    value={verifyInput}
                                    onChange={(e) => setVerifyInput(e.target.value)}
                                    placeholder="أدخل آخر 5 أرقام (مثال: 48291 أو الصق رقم العملية كاملاً)..."
                                    className="w-full bg-white text-slate-900 border border-gray-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 rounded-lg px-4 py-2.5 text-sm md:text-base font-mono font-semibold outline-none transition-all"
                                />
                                {verifying && (
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 flex items-center gap-1.5">
                                        <RefreshCw size={13} className="animate-spin" />
                                        جاري الفحص...
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2 bg-white border border-gray-300 focus-within:border-blue-600 rounded-lg px-3 py-2">
                                <Calendar size={15} className="text-blue-700 shrink-0" />
                                <input
                                    type="date"
                                    value={verifyDate}
                                    onChange={(e) => setVerifyDate(e.target.value)}
                                    className="w-full bg-transparent text-slate-900 text-sm font-mono font-semibold outline-none"
                                />
                            </div>
                        </div>

                        {verifyResult && !verifying && verifyResult.validFormat && !verifyResult.isDuplicate && (
                            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-3.5 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                                    <div>
                                        <div className="text-xs sm:text-sm font-bold text-emerald-900">
                                            إشعار صالح ومتاح ليوم ({verifyResult.receiptDate}) — آخر 5 أرقام المعتمدة: ({verifyResult.normalizedRef})
                                        </div>
                                        {verifyResult.usedOnDifferentDay && verifyResult.previousDayReceipt ? (
                                            <div className="text-xs text-amber-800 font-medium mt-0.5">
                                                ملاحظة: وردت نفس الـ 5 أرقام في تاريخ سابق ({verifyResult.previousDayReceipt.receiptDate} — فاتورة #{verifyResult.previousDayReceipt.invoiceNumber || '-'}) وبما أنه يوم مختلف فالإشعار مسموح.
                                            </div>
                                        ) : (
                                            <div className="text-xs text-emerald-700">
                                                لم يسبق تسجيل هذه الأرقام في أي فرع خلال هذا اليوم.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}

                        {verifyResult && !verifying && verifyResult.isDuplicate && verifyResult.existingReceipt && (
                            <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-lg p-4 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 font-bold text-sm text-rose-800">
                                        <AlertTriangle size={18} className="text-rose-600 shrink-0" />
                                        <span>
                                            إشعار مكرر في نفس اليوم ({verifyResult.existingReceipt.receiptDate}) — آخر 5 أرقام ({verifyResult.existingReceipt.normalizedRef})
                                        </span>
                                    </div>
                                    {verifyResult.existingReceipt.saleId && (
                                        <Link
                                            href={`/sales/${verifyResult.existingReceipt.saleId}`}
                                            className="bg-rose-600 text-white hover:bg-rose-700 font-semibold text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1"
                                        >
                                            <span>عرض الفاتورة #{verifyResult.existingReceipt.invoiceNumber || verifyResult.existingReceipt.saleId}</span>
                                            <ExternalLink size={12} />
                                        </Link>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs bg-white border border-rose-200 p-3 rounded-lg font-medium">
                                    <div>
                                        <span className="text-slate-500 block text-[10px]">العميل المسجل له اليوم</span>
                                        <span className="font-semibold text-slate-900">{verifyResult.existingReceipt.customerName}</span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[10px]">المبلغ المعتمد</span>
                                        <span className="font-mono font-semibold text-slate-900">{Number(verifyResult.existingReceipt.amount).toLocaleString()} ج.س</span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[10px]">البنك</span>
                                        <span className="font-semibold text-slate-900">{verifyResult.existingReceipt.bankName}</span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[10px]">الفرع والموظف</span>
                                        <span className="font-semibold text-slate-900">{verifyResult.existingReceipt.branchName} ({verifyResult.existingReceipt.cashierName})</span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block text-[10px]">وقت الاعتماد</span>
                                        <span className="font-semibold text-slate-900">{new Date(verifyResult.existingReceipt.createdAt).toLocaleString('ar-SD')}</span>
                                    </div>
                                </div>
                            </div>
                        )}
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
                                <span className="text-purple-700">لموردين: {Math.round(data.summary.supplierDirectAmountSDG).toLocaleString()}</span>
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
                                    <option value="BANK_SOUQ">بنك السوق</option>
                                    <option value="BANK_GHABAT">بنك الغابات</option>
                                    <option value="BANK_MANTIGA">بنك المنطقة</option>
                                    <option value="BANK_MANAGER">بنك المدير</option>
                                    <option value="BANK_RESERVE">بنك احتياطي</option>
                                    <option value="BOK">بنك الخرطوم (سابق)</option>
                                    <option value="FAISAL">بنك فيصل (سابق)</option>
                                    <option value="OMDURMAN">أم درمان الوطني (سابق)</option>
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
                                                                لحساب المورد: {r.supplierName || r.recipientName || 'مورد'}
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
