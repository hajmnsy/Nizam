'use client'

import { useEffect, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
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
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <Wallet size={16} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            الخزنة، تقفيل اليومية، وسجل الرقابة
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            متابعة حية للنقدية بالدرج وأرصدة الحسابات البنكية وسجل العمليات الأمني للفرع
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                        <button
                            onClick={() => setActiveTab('TREASURY')}
                            className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${activeTab === 'TREASURY' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            الخزنة وتقفيل الوردية
                        </button>
                        <button
                            onClick={() => setActiveTab('AUDIT')}
                            className={`px-3 py-1 rounded-md text-xs font-bold transition-all flex items-center gap-1 ${activeTab === 'AUDIT' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-indigo-700'}`}
                        >
                            <ShieldCheck size={13} />
                            <span>سجل الرقابة ({data?.auditLogs?.length || 0})</span>
                        </button>
                    </div>
                    <button onClick={loadData} className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700" title="تحديث">
                        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </section>

            {/* Compact 4-Card Live Today KPI Strip */}
            <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                <Card noPadding className="px-3 py-2 bg-white rounded-xl border border-gray-200 border-t-2 border-t-emerald-600 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">صافي النقدية المتوقع اليوم</span>
                        <div className="text-base font-black font-mono text-emerald-700 truncate">
                            {expectedCash.toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span>
                        </div>
                    </div>
                    <Wallet size={15} className="text-emerald-600 shrink-0" />
                </Card>

                <Card noPadding className="px-3 py-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">تحصيلات بنوك الشركة اليوم</span>
                        <div className="text-base font-black font-mono text-blue-700 truncate">
                            {(data?.today?.bankIn || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span>
                        </div>
                    </div>
                    <Building2 size={15} className="text-blue-600 shrink-0" />
                </Card>

                <Card noPadding className="px-3 py-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">منصرفات اليوم التشغيلية</span>
                        <div className="text-base font-black font-mono text-rose-700 truncate">
                            {(data?.today?.expensesOut || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span>
                        </div>
                    </div>
                    <TrendingDown size={15} className="text-rose-600 shrink-0" />
                </Card>

                <Card noPadding className="px-3 py-2 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">فواتير اليوم المعتمدة</span>
                        <div className="text-base font-black font-mono text-slate-900">
                            {data?.today?.salesCount || 0} <span className="text-[10px] font-sans text-slate-400">فاتورة</span>
                        </div>
                    </div>
                    <CheckCircle2 size={15} className="text-indigo-600 shrink-0" />
                </Card>
            </section>

            {/* Bounded Single-Screen Body */}
            {activeTab === 'TREASURY' ? (
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2">
                    {/* Right (4 cols): Shift Close Form */}
                    <Card noPadding className="lg:col-span-4 min-h-0 p-3 bg-white border border-slate-200 rounded-xl flex flex-col justify-between overflow-y-auto custom-scrollbar">
                        <div className="space-y-3">
                            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                                <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600"><Lock size={15} /></div>
                                <div>
                                    <h2 className="text-xs font-black text-slate-900">تقفيل اليومية وتسليم العهدة</h2>
                                    <p className="text-[10.5px] text-slate-500">وارد كاش ({(data?.today?.cashIn || 0).toLocaleString()}) − مصروف ({(data?.today?.expensesOut || 0).toLocaleString()})</p>
                                </div>
                            </div>

                            <form id="treasury-shift-form" onSubmit={handleShiftClose} className="space-y-2.5">
                                <div>
                                    <label className="text-[11px] font-bold text-slate-700 block mb-1">النقدية الفعلية بالخزنة الآن (ج.س):</label>
                                    <input
                                        type="number"
                                        value={actualCashInput}
                                        onChange={(e) => setActualCashInput(e.target.value)}
                                        className="w-full h-9 px-3 rounded-lg border-2 border-slate-200 focus:border-indigo-500 font-mono font-black text-base outline-none"
                                        required
                                    />
                                </div>

                                <div
                                    className={`px-2.5 py-2 rounded-lg text-xs font-bold flex justify-between items-center ${
                                        liveVariance === 0
                                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                            : liveVariance > 0
                                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                                    }`}
                                >
                                    <span>{liveVariance === 0 ? 'الخزنة مطابقة تماماً' : liveVariance > 0 ? 'زيادة بالصندوق:' : 'عجز بالصندوق:'}</span>
                                    <span className="font-mono">{liveVariance > 0 ? `+${liveVariance.toLocaleString()}` : liveVariance.toLocaleString()} ج.س</span>
                                </div>

                                <div>
                                    <label className="text-[11px] font-bold text-slate-600 block mb-1">ملاحظات التسليم:</label>
                                    <textarea
                                        value={shiftNotes}
                                        onChange={(e) => setShiftNotes(e.target.value)}
                                        rows={2}
                                        placeholder="مثال: تم تسليم النقدية للمدير المالي..."
                                        className="w-full p-2 rounded-lg border border-slate-200 text-xs font-semibold outline-none focus:border-indigo-500"
                                    />
                                </div>

                                <Button type="submit" disabled={submittingShift} className="w-full h-9 bg-slate-900 hover:bg-indigo-600 text-white font-bold text-xs rounded-lg">
                                    {submittingShift ? 'جاري الاعتماد...' : 'اعتماد وتوثيق تقفيل اليومية'}
                                </Button>
                            </form>
                        </div>
                    </Card>

                    {/* Left (8 cols): Bank Accounts + Shift History */}
                    <div className="lg:col-span-8 min-h-0 flex flex-col gap-2">
                        <Card noPadding className="shrink-0 max-h-[48%] p-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
                            <div className="shrink-0 flex justify-between items-center pb-1.5 mb-2 border-b border-slate-100">
                                <h2 className="text-xs font-black text-slate-900">أرصدة الحسابات البنكية الموثقة بالإشعارات</h2>
                                {(data?.today?.supplierDirectTransfers || 0) > 0 && (
                                    <span className="text-[10.5px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">
                                        حوالات مباشرة لموردين اليوم: {(data.today.supplierDirectTransfers).toLocaleString()} ج.س
                                    </span>
                                )}
                            </div>

                            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2">
                                {(data?.bankAccounts || []).length === 0 ? (
                                    <p className="text-xs text-slate-400 font-bold py-4 text-center">ستظهر هنا أرصدة البنوك تلقائياً فور تسجيل إشعارات الدفع</p>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                        {(data?.bankAccounts || []).map((b: any) => (
                                            <div key={b.bankKey} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                                                <div className="flex justify-between items-center gap-1">
                                                    <span className="text-[11px] font-black text-slate-800 truncate">{b.bankName}</span>
                                                    <span className="text-[9.5px] font-bold bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded-full shrink-0">{b.count} إشعار</span>
                                                </div>
                                                <div className="text-sm font-black font-mono text-blue-700 mt-0.5">
                                                    {Math.round(b.balance).toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                </div>
                                                <div className="text-[10px] text-emerald-700 font-bold">اليوم: {Math.round(b.todayAmount).toLocaleString()}</div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {(data?.supplierDirectTransfers || []).length > 0 && (
                                    <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {(data.supplierDirectTransfers || []).map((st: any, idx: number) => (
                                            <div key={idx} className="p-2 rounded-lg bg-purple-50/80 border border-purple-200 flex items-center justify-between text-xs">
                                                <div>
                                                    <span className="font-black text-purple-950 block text-[11px]">{st.supplierName} (حوالة مورد)</span>
                                                    <span className="text-[10px] text-purple-700">{st.count} إشعار</span>
                                                </div>
                                                <span className="font-mono font-black text-purple-800">{Math.round(st.totalAmount).toLocaleString()} ج.س</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </Card>

                        <Card noPadding className="flex-1 min-h-0 p-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
                            <h2 className="shrink-0 text-xs font-black text-slate-900 flex items-center gap-1.5 pb-1.5 mb-1.5 border-b border-slate-100">
                                <History size={14} className="text-slate-500" />
                                <span>سجل تقفيل الورديات السابقة ({(data?.shiftCloses || []).length})</span>
                            </h2>
                            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                <table className="w-full text-right text-xs border-collapse">
                                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-black text-[11px]">
                                        <tr>
                                            <th className="py-1.5 px-2">التاريخ</th>
                                            <th className="py-1.5 px-2">الموظف</th>
                                            <th className="py-1.5 px-2">المتوقع</th>
                                            <th className="py-1.5 px-2">الفعلي</th>
                                            <th className="py-1.5 px-2">الفرق</th>
                                            <th className="py-1.5 px-2">ملاحظات</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-bold text-[11.5px]">
                                        {(data?.shiftCloses || []).length === 0 ? (
                                            <tr><td colSpan={6} className="p-6 text-center text-slate-400">لا توجد عمليات تقفيل مسجلة بعد</td></tr>
                                        ) : (
                                            (data?.shiftCloses || []).map((sc: any) => (
                                                <tr key={sc.id}>
                                                    <td className="py-1.5 px-2 text-slate-600 font-mono text-[10.5px]">{new Date(sc.createdAt).toLocaleString('ar-SD')}</td>
                                                    <td className="py-1.5 px-2">{sc.closedByName || 'النظام'}</td>
                                                    <td className="py-1.5 px-2 font-mono">{sc.expectedCash.toLocaleString()}</td>
                                                    <td className="py-1.5 px-2 font-mono">{sc.actualCash.toLocaleString()}</td>
                                                    <td className={`py-1.5 px-2 font-mono font-black ${sc.varianceCash === 0 ? 'text-emerald-600' : sc.varianceCash > 0 ? 'text-blue-600' : 'text-rose-600'}`}>
                                                        {sc.varianceCash > 0 ? `+${sc.varianceCash.toLocaleString()}` : sc.varianceCash.toLocaleString()}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-slate-500 truncate max-w-[140px]">{sc.notes || '-'}</td>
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
                <Card noPadding className="flex-1 min-h-0 p-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
                    <h2 className="shrink-0 text-xs font-black text-slate-900 pb-2 mb-1.5 border-b border-slate-100">سجل الرقابة والتدقيق الزمني (Audit Log)</h2>
                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-600 font-black text-[11px]">
                                <tr>
                                    <th className="py-2 px-2.5">المستوى</th>
                                    <th className="py-2 px-2.5">العملية</th>
                                    <th className="py-2 px-2.5">البيان التفصيلي</th>
                                    <th className="py-2 px-2.5">المستخدم</th>
                                    <th className="py-2 px-2.5">التوقيت</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-bold">
                                {(data?.auditLogs || []).length === 0 ? (
                                    <tr><td colSpan={5} className="p-8 text-center text-slate-400">لا توجد سجلات رقابية بعد</td></tr>
                                ) : (
                                    (data?.auditLogs || []).map((log: any) => (
                                        <tr key={log.id} className="hover:bg-slate-50">
                                            <td className="py-1.5 px-2.5">
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${log.severity === 'CRITICAL' ? 'bg-rose-100 text-rose-800' : log.severity === 'WARNING' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                                    {log.severity === 'CRITICAL' && <AlertTriangle size={10} />}{log.severity}
                                                </span>
                                            </td>
                                            <td className="py-1.5 px-2.5 font-mono text-indigo-700">{log.action}</td>
                                            <td className="py-1.5 px-2.5 text-slate-800">{log.summary}</td>
                                            <td className="py-1.5 px-2.5 text-slate-600">{log.username || 'النظام'}</td>
                                            <td className="py-1.5 px-2.5 text-slate-500 font-mono text-[11px]">{new Date(log.createdAt).toLocaleString('ar-SD')}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}
        </WorkspaceShell>
    )
}
