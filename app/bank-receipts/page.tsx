'use client'

import { useEffect, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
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
        <WorkspaceShell>
            {/* Compact Header + Instant Verifier Strip */}
            <section className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-2xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <ShieldCheck size={16} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                                مركز فحص وسجل الإشعارات البنكية
                            </h1>
                            <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                                فحص فوري بآخر 5 أرقام + تاريخ اليوم عبر جميع الفروع لمنع التكرار
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 flex-1 max-w-xl justify-end">
                        <div className="relative flex-1 min-w-[200px]">
                            <input
                                type="text"
                                value={verifyInput}
                                onChange={(e) => setVerifyInput(e.target.value)}
                                placeholder="الفاحص الفوري: أدخل آخر 5 أرقام من الإشعار..."
                                className="w-full h-8 bg-slate-50 focus:bg-white text-slate-900 border border-slate-300 focus:border-blue-600 rounded-lg px-3 text-xs font-mono font-semibold outline-none"
                            />
                            {verifying && <RefreshCw size={12} className="animate-spin text-blue-600 absolute left-2.5 top-1/2 -translate-y-1/2" />}
                        </div>
                        <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-lg px-2 h-8">
                            <Calendar size={12} className="text-blue-700 shrink-0" />
                            <input type="date" value={verifyDate} onChange={(e) => setVerifyDate(e.target.value)} className="bg-transparent text-slate-900 text-[11px] font-mono font-bold outline-none w-[110px]" />
                        </div>
                        <Button onClick={() => loadRegistry(searchQuery, selectedBank, filterDate)} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                    </div>
                </div>

                {verifyResult && !verifying && verifyResult.validFormat && !verifyResult.isDuplicate && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs">
                        <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                        <span className="font-bold">
                            إشعار صالح ليوم ({verifyResult.receiptDate}) — آخر 5 أرقام: ({verifyResult.normalizedRef})
                            {verifyResult.usedOnDifferentDay && verifyResult.previousDayReceipt ? ` • ملاحظة: استُخدم في يوم سابق (${verifyResult.previousDayReceipt.receiptDate}) وهو مسموح.` : ' — لم يسبق استخدامه اليوم.'}
                        </span>
                    </div>
                )}

                {verifyResult && !verifying && verifyResult.isDuplicate && verifyResult.existingReceipt && (
                    <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-bold text-rose-800">
                            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                            <span>
                                مكرر اليوم ({verifyResult.existingReceipt.receiptDate}) • #{verifyResult.existingReceipt.normalizedRef} — {verifyResult.existingReceipt.customerName} ({Number(verifyResult.existingReceipt.amount).toLocaleString()} ج.س • {verifyResult.existingReceipt.bankName} • {verifyResult.existingReceipt.branchName})
                            </span>
                        </div>
                        {verifyResult.existingReceipt.saleId && (
                            <Link href={`/sales/${verifyResult.existingReceipt.saleId}`} className="bg-rose-600 text-white hover:bg-rose-700 font-bold text-[11px] px-2.5 py-1 rounded-md inline-flex items-center gap-1">
                                <span>فاتورة #{verifyResult.existingReceipt.invoiceNumber || verifyResult.existingReceipt.saleId}</span>
                                <ExternalLink size={11} />
                            </Link>
                        )}
                    </div>
                )}
            </section>

            {/* Compact 3-Card KPI Strip */}
            <section className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Card noPadding className="px-3 py-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                    <div>
                        <span className="text-[11px] font-bold text-slate-500 block">إجمالي الإشعارات الموثقة</span>
                        <div className="text-base font-black text-slate-900 font-mono">{(data?.summary?.totalReceiptsCount || 0).toLocaleString()}</div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600"><FileSpreadsheet size={15} /></div>
                </Card>

                <Card noPadding className="px-3 py-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">إجمالي التحصيلات البنكية</span>
                        <div className="text-base font-black text-emerald-700 font-mono truncate">
                            {Math.round(data?.summary?.totalAmountSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 shrink-0"><Building2 size={15} /></div>
                </Card>

                <Card noPadding className="px-3 py-2 bg-rose-50/40 border border-rose-200 rounded-xl flex items-center justify-between gap-2">
                    <div>
                        <span className="text-[11px] font-bold text-rose-700 block">محاولات التكرار المحظورة</span>
                        <div className="text-base font-black text-rose-700 font-mono">{(data?.summary?.blockedDuplicatesCount || 0).toLocaleString()}</div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-rose-100 text-rose-600"><ShieldAlert size={15} /></div>
                </Card>
            </section>

            {/* Bounded Tabs + Search + Table Container */}
            <Card noPadding className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
                <div className="shrink-0 px-3 py-1.5 border-b border-slate-100 flex flex-wrap justify-between items-center gap-2 bg-slate-50/50">
                    <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg">
                        <button onClick={() => setActiveTab('REGISTRY')} className={`px-3 py-1 rounded-md text-xs font-bold ${activeTab === 'REGISTRY' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'}`}>
                            سجل الإشعارات ({data?.receipts?.length || 0})
                        </button>
                        <button onClick={() => setActiveTab('BLOCKED')} className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${activeTab === 'BLOCKED' ? 'bg-rose-600 text-white' : 'text-slate-600'}`}>
                            <ShieldAlert size={12} /><span>التكرار المرصود ({data?.attempts?.length || 0})</span>
                        </button>
                    </div>

                    {activeTab === 'REGISTRY' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <div className="relative w-48">
                                <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && loadRegistry(searchQuery, selectedBank, filterDate)}
                                    placeholder="آخر 5 أرقام أو عميل..."
                                    className="w-full h-7 pr-7 pl-2 text-xs font-bold border border-slate-200 rounded-lg bg-white outline-none focus:border-indigo-500"
                                />
                            </div>
                            <input
                                type="date"
                                value={filterDate}
                                onChange={(e) => { setFilterDate(e.target.value); loadRegistry(searchQuery, selectedBank, e.target.value) }}
                                className="h-7 px-2 text-[11px] font-mono font-bold border border-slate-200 rounded-lg bg-white outline-none"
                            />
                            <select
                                value={selectedBank}
                                onChange={(e) => { setSelectedBank(e.target.value); loadRegistry(searchQuery, e.target.value, filterDate) }}
                                className="h-7 px-2 text-[11px] font-bold border border-slate-200 rounded-lg bg-white outline-none"
                            >
                                <option value="ALL">كل البنوك</option>
                                <option value="BOK">بنك الخرطوم</option>
                                <option value="FAISAL">بنك فيصل</option>
                                <option value="OMDURMAN">أم درمان</option>
                                <option value="NILE">بنك النيل</option>
                            </select>
                            <Button onClick={() => loadRegistry(searchQuery, selectedBank, filterDate)} className="h-7 bg-slate-900 hover:bg-indigo-600 text-white text-[11px] font-bold px-3 rounded-lg">بحث</Button>
                        </div>
                    )}
                </div>

                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                    {activeTab === 'REGISTRY' ? (
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 border-b border-slate-200 text-[11px] font-black">
                                <tr>
                                    <th className="py-2 px-2.5">التاريخ</th>
                                    <th className="py-2 px-2.5">آخر 5 أرقام</th>
                                    <th className="py-2 px-2.5">البنك</th>
                                    <th className="py-2 px-2.5">المبلغ</th>
                                    <th className="py-2 px-2.5">العملية</th>
                                    <th className="py-2 px-2.5">العميل</th>
                                    <th className="py-2 px-2.5">الفرع / الموظف</th>
                                    <th className="py-2 px-2.5">المرجع</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {(data?.receipts || []).length === 0 ? (
                                    <tr><td colSpan={8} className="p-8 text-center text-slate-400 font-bold">لا توجد إشعارات بنكية مسجلة مطابقة للبحث حالياً</td></tr>
                                ) : (
                                    (data?.receipts || []).map((r: any) => (
                                        <tr key={r.id} className="hover:bg-slate-50/80 font-bold">
                                            <td className="py-1.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">{r.receiptDate}</td>
                                            <td className="py-1.5 px-2.5 font-mono text-blue-700 font-black whitespace-nowrap">{r.normalizedRef}</td>
                                            <td className="py-1.5 px-2.5 text-slate-800">{r.bankName}</td>
                                            <td className="py-1.5 px-2.5 font-mono text-emerald-700 font-black whitespace-nowrap">
                                                {r.currency && r.currency !== 'SDG'
                                                    ? `${Number(r.amount || 0).toLocaleString()} ${r.currency}`
                                                    : `${Math.round(r.amount).toLocaleString()} ج.س`}
                                            </td>
                                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                                                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10.5px]">{sourceLabel(r.sourceType)}</span>
                                                {r.destinationType === 'SUPPLIER' && <span className="mr-1 px-1.5 py-0.2 rounded bg-purple-100 text-purple-900 text-[10px]">مورد</span>}
                                            </td>
                                            <td className="py-1.5 px-2.5 text-slate-800 max-w-[140px] truncate">{r.customerName || 'عميل نقدي'}</td>
                                            <td className="py-1.5 px-2.5 text-slate-600 text-[11px]">{r.branch?.name || 'الفرع'}</td>
                                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                                                {r.saleId ? (
                                                    <Link href={`/sales/${r.saleId}`} className="text-indigo-600 hover:underline inline-flex items-center gap-1">
                                                        <span>#{r.invoiceNumber || r.saleId}</span><ExternalLink size={11} />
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
                    ) : (
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="sticky top-0 z-10 bg-rose-50 text-rose-900 border-b border-rose-200 text-[11px] font-black">
                                <tr>
                                    <th className="py-2 px-2.5">التاريخ</th>
                                    <th className="py-2 px-2.5">الإشعار المحاول</th>
                                    <th className="py-2 px-2.5">العميل والمبلغ</th>
                                    <th className="py-2 px-2.5">الإشعار الأصلي</th>
                                    <th className="py-2 px-2.5">الموظف</th>
                                    <th className="py-2 px-2.5">الوقت</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-rose-100">
                                {(data?.attempts || []).length === 0 ? (
                                    <tr><td colSpan={6} className="p-8 text-center text-slate-400 font-bold">لم يتم رصد أي محاولات لإدخال إشعارات مكررة في نفس اليوم حتى الآن</td></tr>
                                ) : (
                                    (data?.attempts || []).map((a: any) => (
                                        <tr key={a.id} className="bg-rose-50/30 hover:bg-rose-50/70 font-bold">
                                            <td className="py-1.5 px-2.5 font-mono text-rose-900">{a.receiptDate || '-'}</td>
                                            <td className="py-1.5 px-2.5 font-mono text-rose-700 font-black">{a.normalizedRef} ({a.attemptedBank})</td>
                                            <td className="py-1.5 px-2.5 text-slate-800">{a.attemptedCustomer} — {Math.round(a.attemptedAmount).toLocaleString()} ج.س</td>
                                            <td className="py-1.5 px-2.5 text-slate-700">#{a.originalInvoiceNo || '-'} | {a.originalCustomer || '-'}</td>
                                            <td className="py-1.5 px-2.5 text-slate-700">{a.username || '-'} ({a.branch?.name || ''})</td>
                                            <td className="py-1.5 px-2.5 text-slate-500 font-mono text-[10.5px]">{new Date(a.createdAt).toLocaleString('ar-SD')}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    )}
                </div>
            </Card>
        </WorkspaceShell>
    )
}
