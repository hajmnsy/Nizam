'use client'

import { useState, useEffect } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Calculator,
    CheckCircle2,
    AlertTriangle,
    Banknote,
    Landmark,
    CreditCard,
    TrendingDown,
    Printer,
    Trash2,
    RefreshCw,
    Loader2,
    Building2,
    Calendar
} from 'lucide-react'

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function ShiftClosePage() {
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('')
    const [selectedDate, setSelectedDate] = useState<string>(getTodaySudanStr())
    const [preview, setPreview] = useState<any>(null)
    const [history, setHistory] = useState<any[]>([])

    const [actualCash, setActualCash] = useState<string>('')
    const [notes, setNotes] = useState<string>('')
    const [printRecord, setPrintRecord] = useState<any | null>(null)

    const loadData = async (bId = selectedBranchId, dt = selectedDate) => {
        setLoading(true)
        try {
            const params = new URLSearchParams({ date: dt })
            if (bId) params.set('branchId', bId)
            const [shiftRes, meRes] = await Promise.all([
                fetch(`/api/shifts?${params.toString()}`, { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])
            if (meRes && !meRes.error) setCurrentUser(meRes)
            if (shiftRes && !shiftRes.error) {
                setPreview(shiftRes.preview || null)
                setHistory(Array.isArray(shiftRes.history) ? shiftRes.history : [])
                setBranches(Array.isArray(shiftRes.branches) ? shiftRes.branches : [])
                if (!bId && shiftRes.activeBranchId) {
                    setSelectedBranchId(String(shiftRes.activeBranchId))
                }
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData('', selectedDate)
    }, [])

    const expectedCash = Number(preview?.expectedCash || 0)
    const actualNum = actualCash === '' ? null : parseFloat(actualCash)
    const liveVariance = actualNum !== null && Number.isFinite(actualNum) ? Math.round(actualNum - expectedCash) : null

    const handleCloseShift = async (e: React.FormEvent) => {
        e.preventDefault()
        if (actualCash === '' || isNaN(parseFloat(actualCash)) || parseFloat(actualCash) < 0) {
            return alert('يرجى إدخال مبلغ الكاش الفعلي المعدود في الدرج')
        }
        if (
            liveVariance !== null &&
            liveVariance !== 0 &&
            !confirm(
                `تنبيه: يوجد فرق في الخزنة بقيمة (${liveVariance > 0 ? `+${liveVariance.toLocaleString()} زيادة` : `${liveVariance.toLocaleString()} عجز`} ج.س).\nهل تريد اعتماد تقفيل الوردية وإرسال إشعار للإدارة؟`
            )
        ) {
            return
        }

        setSaving(true)
        try {
            const res = await fetch('/api/shifts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    date: selectedDate,
                    branchId: selectedBranchId ? parseInt(selectedBranchId, 10) : undefined,
                    actualCash: parseFloat(actualCash),
                    notes
                })
            })
            const data = await res.json()
            if (res.ok) {
                setActualCash('')
                setNotes('')
                await loadData(selectedBranchId, selectedDate)
                alert('تم تقفيل الوردية وتسجيل الجرد اليومي بنجاح!')
            } else {
                alert(data.error || 'فشل تقفيل الوردية')
            }
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteShift = async (id: number) => {
        if (!confirm(`هل أنت متأكد من حذف سجل تقفيل الوردية #${id}؟`)) return
        const res = await fetch(`/api/shifts/${id}`, { method: 'DELETE' })
        if (res.ok) {
            loadData(selectedBranchId, selectedDate)
        } else {
            const d = await res.json()
            alert(d.error || 'فشل الحذف')
        }
    }

    const activeBranchName =
        branches.find(b => String(b.id) === String(selectedBranchId || preview?.branchId))?.name || 'الفرع النشط'

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16 font-sans print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-6xl space-y-3 animate-fade-in print:hidden">
                {/* Unified Slim Header */}
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                            <Calculator className="text-emerald-700" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                تقفيل الوردية اليومي ومطابقة الخزنة
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                صافي الكاش المتوقع في الدرج (المبيعات والتحصيلات النقدية − المنصرفات النقدية) ومطابقته مع الجرد الفعلي
                            </p>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {currentUser?.role === 'ADMIN' && branches.length > 0 && (
                            <select
                                value={selectedBranchId}
                                onChange={(e) => {
                                    setSelectedBranchId(e.target.value)
                                    loadData(e.target.value, selectedDate)
                                }}
                                className="h-8 border border-slate-300 rounded-lg px-2.5 bg-white text-xs font-bold outline-none"
                            >
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        )}
                        <input
                            type="date"
                            value={selectedDate}
                            onChange={(e) => {
                                setSelectedDate(e.target.value)
                                loadData(selectedBranchId, e.target.value)
                            }}
                            className="h-8 border border-slate-300 rounded-lg px-2.5 bg-white text-xs font-mono font-bold outline-none"
                        />
                        <Button
                            onClick={() => loadData(selectedBranchId, selectedDate)}
                            variant="secondary"
                            size="sm"
                            className="h-8 px-2.5 rounded-lg text-xs font-bold"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        </Button>
                    </div>
                </div>

                {/* Live Expected Shift Summary */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <Card className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/50 shadow-2xs">
                        <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
                            <span>صافي الكاش المتوقع بالدرج</span>
                            <Banknote size={15} />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-emerald-950 mt-0.5">
                            {expectedCash.toLocaleString()} <span className="text-[11px] font-sans font-bold text-emerald-700">ج.س</span>
                        </div>
                        <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                            وارد: {(preview?.cashIn || 0).toLocaleString()} − مصروف: {(preview?.cashExpenses || 0).toLocaleString()}
                        </div>
                    </Card>

                    <Card className="p-3 rounded-xl border border-blue-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between text-[11px] font-bold text-blue-700">
                            <span>تحويلات بنكية للشركة</span>
                            <Landmark size={15} />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-blue-900 mt-0.5">
                            {(preview?.totalBank || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 mt-0.5">دون التحويل المباشر للموردين</div>
                    </Card>

                    <Card className="p-3 rounded-xl border border-purple-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between text-[11px] font-bold text-purple-700">
                            <span>الشيكات المستلمة</span>
                            <CreditCard size={15} />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-purple-900 mt-0.5">
                            {(preview?.totalCheque || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 mt-0.5">فواتير اليوم: {preview?.salesCount || 0}</div>
                    </Card>

                    <Card className="p-3 rounded-xl border border-rose-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between text-[11px] font-bold text-rose-700">
                            <span>إجمالي المنصرفات اليومية</span>
                            <TrendingDown size={15} />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-rose-900 mt-0.5">
                            {(preview?.totalExpenses || 0).toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 mt-0.5">الفرع: {activeBranchName}</div>
                    </Card>
                </div>

                {/* Close Shift Form */}
                <Card className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs">
                    <h2 className="text-sm font-extrabold text-slate-900 mb-3 flex items-center gap-2">
                        <CheckCircle2 className="text-emerald-600" size={17} />
                        اعتماد تقفيل وردية ({activeBranchName}) بتاريخ {selectedDate}
                    </h2>
                    <form onSubmit={handleCloseShift} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                        <div className="md:col-span-4">
                            <label className="block text-xs font-black text-slate-700 mb-1.5">
                                الكاش الفعلي المعدود في الدرج (ج.س) *
                            </label>
                            <Input
                                type="number"
                                step="any"
                                min="0"
                                value={actualCash}
                                onChange={(e) => setActualCash(e.target.value)}
                                placeholder={String(expectedCash)}
                                required
                                className="h-12 text-lg font-mono font-black border-2 border-emerald-400 text-emerald-900"
                            />
                        </div>
                        <div className="md:col-span-5">
                            <label className="block text-xs font-black text-slate-700 mb-1.5">
                                ملاحظات التسليم أو سبب الفرق (إن وجد)
                            </label>
                            <Input
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="مثال: تم تسليم العهدة للمدير / مطابقة تامة..."
                                className="h-12 text-xs font-bold"
                            />
                        </div>
                        <div className="md:col-span-3">
                            <Button
                                type="submit"
                                disabled={saving}
                                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-xl shadow-md flex items-center justify-center gap-2"
                            >
                                {saving ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}
                                <span>اعتماد تقفيل الوردية</span>
                            </Button>
                        </div>
                    </form>

                    {liveVariance !== null && (
                        <div
                            className={`mt-4 p-3.5 rounded-2xl border text-xs font-black flex items-center justify-between ${
                                liveVariance === 0
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    : liveVariance > 0
                                    ? 'bg-blue-50 border-blue-300 text-blue-900'
                                    : 'bg-rose-50 border-rose-300 text-rose-900'
                            }`}
                        >
                            <span className="flex items-center gap-2">
                                {liveVariance === 0 ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                                {liveVariance === 0
                                    ? 'مطابقة تامة 100%! لا يوجد أي عجز أو زيادة في الكاش.'
                                    : liveVariance > 0
                                    ? `يوجد زيادة نقدية في الدرج بمقدار (+${liveVariance.toLocaleString()} ج.س)`
                                    : `تنبيه: يوجد عجز نقدي في الدرج بمقدار (${liveVariance.toLocaleString()} ج.س)`}
                            </span>
                            <span className="font-mono text-sm">
                                {liveVariance > 0 ? `+${liveVariance.toLocaleString()}` : liveVariance.toLocaleString()} ج.س
                            </span>
                        </div>
                    )}
                </Card>

                {/* Shift History Table */}
                <Card className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                    <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                        <h3 className="text-sm font-black text-slate-800">سجل الورديات المقفلة السابقة ({history.length})</h3>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-right border-collapse text-xs">
                            <thead>
                                <tr className="bg-slate-100 text-slate-600 font-black border-b border-slate-200">
                                    <th className="p-3">#</th>
                                    <th className="p-3">التاريخ والفرع</th>
                                    <th className="p-3">الكاشير / المقفل</th>
                                    <th className="p-3 text-center">المتوقع (كاش)</th>
                                    <th className="p-3 text-center">الفعلي (كاش)</th>
                                    <th className="p-3 text-center">الفرق</th>
                                    <th className="p-3 text-center">بنك + شيكات</th>
                                    <th className="p-3 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                {history.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-slate-400">
                                            لم يتم تسجيل أي تقفيل وردية حتى الآن
                                        </td>
                                    </tr>
                                ) : (
                                    history.map(h => (
                                        <tr key={h.id} className="hover:bg-slate-50">
                                            <td className="p-3 font-mono text-slate-500">#{h.id}</td>
                                            <td className="p-3">
                                                <div className="font-mono text-slate-900">
                                                    {new Date(h.shiftDate).toLocaleDateString('ar-EG')}
                                                </div>
                                                <div className="text-[10px] text-indigo-700">{h.branch?.name}</div>
                                            </td>
                                            <td className="p-3">
                                                <div>{h.closedByName || '-'}</div>
                                                {h.notes && <div className="text-[10px] text-slate-400 truncate max-w-[180px]">{h.notes}</div>}
                                            </td>
                                            <td className="p-3 text-center font-mono">{Number(h.expectedCash || 0).toLocaleString()}</td>
                                            <td className="p-3 text-center font-mono font-black text-emerald-800">
                                                {Number(h.actualCash || 0).toLocaleString()}
                                            </td>
                                            <td className="p-3 text-center font-mono">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                                                        h.varianceCash === 0
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : h.varianceCash > 0
                                                            ? 'bg-blue-100 text-blue-800'
                                                            : 'bg-rose-100 text-rose-800'
                                                    }`}
                                                >
                                                    {h.varianceCash === 0
                                                        ? 'مطابق '
                                                        : h.varianceCash > 0
                                                        ? `+${Number(h.varianceCash).toLocaleString()}`
                                                        : Number(h.varianceCash).toLocaleString()}
                                                </span>
                                            </td>
                                            <td className="p-3 text-center font-mono text-[11px] text-slate-600">
                                                بنك: {Number(h.totalBank || 0).toLocaleString()} | شيك: {Number(h.totalCheque || 0).toLocaleString()}
                                            </td>
                                            <td className="p-3 text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPrintRecord(h)
                                                            setTimeout(() => window.print(), 200)
                                                        }}
                                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                        title="طباعة تقرير تسليم الوردية"
                                                    >
                                                        <Printer size={14} />
                                                    </button>
                                                    {currentUser?.role === 'ADMIN' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteShift(h.id)}
                                                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                                                            title="حذف السجل"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>

            {/* Printable A4 Shift Handover Voucher */}
            {printRecord && (
                <div className="hidden print:block p-8 bg-white text-slate-900 max-w-3xl mx-auto" dir="rtl">
                    <div className="text-center border-b-2 border-slate-900 pb-4 mb-6">
                        <h1 className="text-2xl font-black">المصنع السوداني الماليزي</h1>
                        <h2 className="text-lg font-bold mt-1">تقرير تقفيل الوردية وتسليم الخزنة رقم #{printRecord.id}</h2>
                        <p className="text-xs text-slate-600 mt-1">
                            الفرع: {printRecord.branch?.name} | تاريخ الوردية: {new Date(printRecord.shiftDate).toLocaleDateString('ar-EG')} | الكاشير: {printRecord.closedByName}
                        </p>
                    </div>
                    <table className="w-full border-collapse border border-slate-400 text-sm mb-6">
                        <tbody>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100 w-1/2">صافي الكاش المتوقع بالدرج</td>
                                <td className="p-3 font-mono font-black">{Number(printRecord.expectedCash).toLocaleString()} ج.س</td>
                            </tr>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100">الكاش الفعلي المعدود</td>
                                <td className="p-3 font-mono font-black">{Number(printRecord.actualCash).toLocaleString()} ج.س</td>
                            </tr>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100">الفرق (عجز / زيادة)</td>
                                <td className="p-3 font-mono font-black">{Number(printRecord.varianceCash).toLocaleString()} ج.س</td>
                            </tr>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100">إجمالي التحويلات البنكية للشركة</td>
                                <td className="p-3 font-mono">{Number(printRecord.totalBank).toLocaleString()} ج.س</td>
                            </tr>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100">إجمالي الشيكات المستلمة</td>
                                <td className="p-3 font-mono">{Number(printRecord.totalCheque).toLocaleString()} ج.س</td>
                            </tr>
                            <tr className="border-b border-slate-300">
                                <td className="p-3 font-black bg-slate-100">إجمالي المنصرفات اليومية</td>
                                <td className="p-3 font-mono">{Number(printRecord.totalExpenses).toLocaleString()} ج.س</td>
                            </tr>
                            <tr>
                                <td className="p-3 font-black bg-slate-100">عدد الفواتير الصادرة</td>
                                <td className="p-3 font-mono">{printRecord.salesCount} فاتورة</td>
                            </tr>
                        </tbody>
                    </table>
                    {printRecord.notes && (
                        <div className="p-3 border border-slate-300 rounded-lg text-xs mb-8">
                            <strong>ملاحظات:</strong> {printRecord.notes}
                        </div>
                    )}
                    <div className="grid grid-cols-2 gap-8 mt-12 text-center text-sm font-bold">
                        <div>
                            <p className="mb-8">توقيع الكاشير / المسلّم</p>
                            <div className="border-t border-slate-400 pt-1">{printRecord.closedByName}</div>
                        </div>
                        <div>
                            <p className="mb-8">توقيع المدير / المستلم</p>
                            <div className="border-t border-slate-400 pt-1">................................</div>
                        </div>
                    </div>
                </div>
            )}
        </main>
    )
}
