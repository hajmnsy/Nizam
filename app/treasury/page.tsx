'use client'

import { useEffect, useState } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    Wallet,
    Building2,
    ShieldCheck,
    CheckCircle2,
    AlertTriangle,
    TrendingDown,
    Lock,
    History,
    RefreshCw
} from 'lucide-react'

export default function TreasuryAndAuditPage() {
    const [data, setData] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [actualCashInput, setActualCashInput] = useState('')
    const [shiftNotes, setShiftNotes] = useState('')
    const [submittingShift, setSubmittingShift] = useState(false)
    const [activeTab, setActiveTab] = useState<'TREASURY' | 'AUDIT'>('TREASURY')

    const loadData = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/treasury', { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) {
                setData(json)
                if (actualCashInput === '' && json.today?.expectedDrawerCash !== undefined) {
                    setActualCashInput(String(Math.max(0, json.today.expectedDrawerCash)))
                }
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    const expectedCash = data?.today?.expectedDrawerCash || 0
    const parsedActualCash = parseFloat(actualCashInput || '0') || 0
    const liveVariance = Math.round(parsedActualCash - expectedCash)

    const handleShiftClose = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmittingShift(true)
        try {
            const res = await fetch('/api/treasury', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    expectedCash,
                    actualCash: parsedActualCash,
                    totalBank: data?.today?.bankIn || 0,
                    totalCheque: data?.today?.chequeIn || 0,
                    totalExpenses: data?.today?.expensesOut || 0,
                    salesCount: data?.today?.salesCount || 0,
                    notes: shiftNotes
                })
            })
            if (res.ok) {
                alert('تم اعتماد تقفيل اليومية وتسجيله في سجل الرقابة بنجاح!')
                setShiftNotes('')
                loadData()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل حفظ تقفيل اليومية')
            }
        } catch (error) {
            console.error(error)
        } finally {
            setSubmittingShift(false)
        }
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-12">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-black text-slate-900">
                            الخزنة، تقفيل اليومية، وسجل الرقابة
                        </h1>
                        <p className="text-xs md:text-sm text-slate-500 font-bold mt-1">
                            متابعة حية للنقدية بالدرج وأرصدة الحسابات البنكية وسجل العمليات الأمني للفرع
                        </p>
                    </div>

                    <div className="flex items-center gap-2 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                        <button
                            onClick={() => setActiveTab('TREASURY')}
                            className={`px-4 py-2 rounded-lg text-xs font-black transition-all ${
                                activeTab === 'TREASURY'
                                    ? 'bg-slate-900 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            الخزنة وتقفيل الوردية
                        </button>
                        <button
                            onClick={() => setActiveTab('AUDIT')}
                            className={`px-4 py-2 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                activeTab === 'AUDIT'
                                    ? 'bg-indigo-600 text-white'
                                    : 'text-slate-600 hover:text-indigo-700'
                            }`}
                        >
                            <ShieldCheck size={14} />
                            <span>سجل الرقابة الأمني ({data?.auditLogs?.length || 0})</span>
                        </button>
                    </div>
                </div>

                {/* Live Today KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 bg-white rounded-xl border border-gray-200 border-t-2 border-t-emerald-600">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">صافي النقدية المتوقع بالدرج اليوم</span>
                            <Wallet size={18} className="text-emerald-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-emerald-700">
                            {expectedCash.toLocaleString()} <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">
                            وارد كاش ({(data?.today?.cashIn || 0).toLocaleString()}) - منصرفات ({(data?.today?.expensesOut || 0).toLocaleString()})
                        </p>
                    </Card>

                    <Card className="p-5 bg-white rounded-2xl border border-slate-200">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">تحصيلات بنوك الشركة اليوم</span>
                            <Building2 size={20} className="text-blue-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-blue-700">
                            {(data?.today?.bankIn || 0).toLocaleString()} <span className="text-xs font-sans text-slate-400">ج.س</span>
                        </div>
                        {(data?.today?.supplierDirectTransfers || 0) > 0 && (
                            <p className="text-[10px] font-bold text-purple-700 mt-1">
                                + {(data.today.supplierDirectTransfers).toLocaleString()} ج.س حُوّلت مباشرة لموردين (خارج حساباتنا)
                            </p>
                        )}
                    </Card>

                    <Card className="p-5 bg-white rounded-2xl border border-slate-200">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">منصرفات اليوم التشغيلية</span>
                            <TrendingDown size={20} className="text-rose-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-rose-700">
                            {(data?.today?.expensesOut || 0).toLocaleString()} <span className="text-xs font-sans text-slate-400">ج.س</span>
                        </div>
                    </Card>

                    <Card className="p-5 bg-white rounded-2xl border border-slate-200">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">فواتير اليوم المعتمدة</span>
                            <CheckCircle2 size={20} className="text-indigo-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-slate-900">
                            {data?.today?.salesCount || 0} <span className="text-xs font-sans text-slate-400">فاتورة</span>
                        </div>
                    </Card>
                </div>

                {activeTab === 'TREASURY' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* Shift Close Form */}
                        <Card className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
                            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                                    <Lock size={18} />
                                </div>
                                <div>
                                    <h2 className="text-base font-black text-slate-900">تقفيل اليومية وتسليم العهدة</h2>
                                    <p className="text-[11px] text-slate-500 font-bold">مطابقة النقدية الفعلية بالخزنة نهاية الدوام</p>
                                </div>
                            </div>

                            <form onSubmit={handleShiftClose} className="space-y-4">
                                <div>
                                    <label className="text-xs font-black text-slate-700 block mb-1.5">
                                        النقدية الفعلية المعدودة بالخزنة الآن (ج.س):
                                    </label>
                                    <input
                                        type="number"
                                        value={actualCashInput}
                                        onChange={(e) => setActualCashInput(e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 focus:border-indigo-500 font-mono font-black text-lg outline-none"
                                        required
                                    />
                                </div>

                                <div
                                    className={`p-3 rounded-xl text-xs font-black flex justify-between items-center ${
                                        liveVariance === 0
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                            : liveVariance > 0
                                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                                    }`}
                                >
                                    <span>
                                        {liveVariance === 0
                                            ? 'الخزنة مطابقة تماماً'
                                            : liveVariance > 0
                                            ? 'زيادة في الصندوق:'
                                            : 'عجز في الصندوق:'}
                                    </span>
                                    <span className="font-mono text-sm">
                                        {liveVariance > 0 ? `+${liveVariance.toLocaleString()}` : liveVariance.toLocaleString()} ج.س
                                    </span>
                                </div>

                                <div>
                                    <label className="text-xs font-bold text-slate-600 block mb-1">ملاحظات التسليم (اختياري):</label>
                                    <textarea
                                        value={shiftNotes}
                                        onChange={(e) => setShiftNotes(e.target.value)}
                                        rows={2}
                                        placeholder="مثال: تم تسليم النقدية للمدير المالي..."
                                        className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-bold outline-none focus:border-indigo-500"
                                    />
                                </div>

                                <Button
                                    type="submit"
                                    disabled={submittingShift}
                                    className="w-full bg-slate-900 hover:bg-indigo-600 text-white font-black text-xs py-3 rounded-xl"
                                >
                                    {submittingShift ? 'جاري الاعتماد...' : 'اعتماد وتوثيق تقفيل اليومية'}
                                </Button>
                            </form>
                        </Card>

                        {/* Bank Accounts Breakdown + Shift History */}
                        <div className="lg:col-span-2 space-y-6">
                            <Card className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
                                <div className="flex justify-between items-center">
                                    <h2 className="text-base font-black text-slate-900">أرصدة الحسابات البنكية الموثقة بالإشعارات</h2>
                                    <button onClick={loadData} className="text-xs font-bold text-indigo-600 flex items-center gap-1">
                                        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                                        تحديث
                                    </button>
                                </div>

                                {(data?.bankAccounts || []).length === 0 ? (
                                    <p className="text-xs text-slate-400 font-bold py-6 text-center">
                                        ستظهر هنا أرصدة كل بنك (بنكك، فوري، أوكاش...) تلقائياً فور تسجيل إشعارات الدفع البنكية
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        {(data?.bankAccounts || []).map((b: any) => (
                                            <div key={b.bankKey} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                                                <div className="flex justify-between items-center">
                                                    <span className="text-xs font-black text-slate-800">{b.bankName}</span>
                                                    <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                                                        {b.count} إشعار
                                                    </span>
                                                </div>
                                                <div className="text-xl font-black font-mono text-blue-700">
                                                    {Math.round(b.balance).toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                                                </div>
                                                <div className="text-[11px] text-emerald-700 font-bold">
                                                    وارد اليوم: {Math.round(b.todayAmount).toLocaleString()} ج.س
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {(data?.supplierDirectTransfers || []).length > 0 && (
                                    <div className="pt-3 mt-3 border-t border-slate-200 space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-black text-purple-900">
                                                حوالات عملاء مباشرة لحسابات الموردين (مسددة للموردين ولا تدخل أرصدة الشركة):
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            {(data.supplierDirectTransfers || []).map((st: any, idx: number) => (
                                                <div key={idx} className="p-3 rounded-xl bg-purple-50/80 border border-purple-200 space-y-0.5">
                                                    <div className="flex justify-between items-center">
                                                        <span className="text-xs font-black text-purple-950">{st.supplierName}</span>
                                                        <span className="text-[10px] font-bold bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full">
                                                            {st.count} إشعار
                                                        </span>
                                                    </div>
                                                    <div className="text-lg font-black font-mono text-purple-800">
                                                        {Math.round(st.totalAmount).toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                                                    </div>
                                                    <div className="text-[10px] text-purple-700 font-bold">
                                                        حوالات اليوم: {Math.round(st.todayAmount).toLocaleString()} ج.س
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </Card>

                            <Card className="p-6 bg-white border border-slate-200 rounded-2xl space-y-3">
                                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                                    <History size={17} className="text-slate-500" />
                                    <span>سجل تقفيل الورديات السابقة</span>
                                </h2>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-right text-xs">
                                        <thead>
                                            <tr className="border-b border-slate-200 text-slate-500 font-black">
                                                <th className="p-2.5">التاريخ</th>
                                                <th className="p-2.5">الموظف</th>
                                                <th className="p-2.5">المتوقع</th>
                                                <th className="p-2.5">الفعلي</th>
                                                <th className="p-2.5">الفرق</th>
                                                <th className="p-2.5">ملاحظات</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 font-bold">
                                            {(data?.shiftCloses || []).length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} className="p-6 text-center text-slate-400">
                                                        لا توجد عمليات تقفيل مسجلة بعد
                                                    </td>
                                                </tr>
                                            ) : (
                                                (data?.shiftCloses || []).map((sc: any) => (
                                                    <tr key={sc.id}>
                                                        <td className="p-2.5 text-slate-600">
                                                            {new Date(sc.createdAt).toLocaleString('ar-SD')}
                                                        </td>
                                                        <td className="p-2.5">{sc.closedByName || 'النظام'}</td>
                                                        <td className="p-2.5 font-mono">{sc.expectedCash.toLocaleString()}</td>
                                                        <td className="p-2.5 font-mono">{sc.actualCash.toLocaleString()}</td>
                                                        <td
                                                            className={`p-2.5 font-mono font-black ${
                                                                sc.varianceCash === 0
                                                                    ? 'text-emerald-600'
                                                                    : sc.varianceCash > 0
                                                                    ? 'text-blue-600'
                                                                    : 'text-rose-600'
                                                            }`}
                                                        >
                                                            {sc.varianceCash > 0 ? `+${sc.varianceCash.toLocaleString()}` : sc.varianceCash.toLocaleString()}
                                                        </td>
                                                        <td className="p-2.5 text-slate-500">{sc.notes || '-'}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        </div>
                    </div>
                ) : (
                    <Card className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
                        <h2 className="text-base font-black text-slate-900">سجل الرقابة والتدقيق الزمني (Audit Log)</h2>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black">
                                        <th className="p-3">المستوى</th>
                                        <th className="p-3">العملية</th>
                                        <th className="p-3">البيان التفصيلي</th>
                                        <th className="p-3">المستخدم</th>
                                        <th className="p-3">التوقيت</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold">
                                    {(data?.auditLogs || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="p-8 text-center text-slate-400">
                                                لا توجد سجلات رقابية بعد
                                            </td>
                                        </tr>
                                    ) : (
                                        (data?.auditLogs || []).map((log: any) => (
                                            <tr key={log.id} className="hover:bg-slate-50">
                                                <td className="p-3">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${
                                                            log.severity === 'CRITICAL'
                                                                ? 'bg-rose-100 text-rose-800'
                                                                : log.severity === 'WARNING'
                                                                ? 'bg-amber-100 text-amber-800'
                                                                : 'bg-emerald-100 text-emerald-800'
                                                        }`}
                                                    >
                                                        {log.severity === 'CRITICAL' && <AlertTriangle size={11} />}
                                                        {log.severity}
                                                    </span>
                                                </td>
                                                <td className="p-3 font-mono text-indigo-700">{log.action}</td>
                                                <td className="p-3 text-slate-800">{log.summary}</td>
                                                <td className="p-3 text-slate-600">{log.username || 'النظام'}</td>
                                                <td className="p-3 text-slate-500">
                                                    {new Date(log.createdAt).toLocaleString('ar-SD')}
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
