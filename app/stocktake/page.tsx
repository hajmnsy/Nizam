'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    ClipboardList,
    AlertTriangle,
    Plus,
    CheckCircle2,
    XCircle,
    ArrowLeftRight,
    Download,
    RefreshCw,
    Trash2,
    Save,
    Send,
    Building2,
    Search
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

export default function StocktakePage() {
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<'SESSIONS' | 'LOW_STOCK'>('SESSIONS')
    const [sessions, setSessions] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [lowStockAlerts, setLowStockAlerts] = useState<any[]>([])
    const [productsForMinStock, setProductsForMinStock] = useState<any[]>([])
    const [currentUser, setCurrentUser] = useState<any>(null)

    const [newBranchId, setNewBranchId] = useState('')
    const [creating, setCreating] = useState(false)
    const [selectedSession, setSelectedSession] = useState<any | null>(null)
    const [countsMap, setCountsMap] = useState<Record<number, string>>({})
    const [savingCounts, setSavingCounts] = useState(false)
    const [itemSearch, setItemSearch] = useState('')

    const [minStockDrafts, setMinStockDrafts] = useState<Record<number, string>>({})
    const [savingMinId, setSavingMinId] = useState<number | null>(null)
    const [lowSearch, setLowSearch] = useState('')

    const loadAll = async () => {
        setLoading(true)
        try {
            const [stData, meData] = await Promise.all([
                fetch('/api/stocktake', { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])
            if (meData && !meData.error) setCurrentUser(meData)
            if (stData && !stData.error) {
                const list = Array.isArray(stData.sessions) ? stData.sessions : []
                setSessions(list)
                setBranches(Array.isArray(stData.branches) ? stData.branches : [])
                setLowStockAlerts(Array.isArray(stData.lowStockAlerts) ? stData.lowStockAlerts : [])
                setProductsForMinStock(Array.isArray(stData.productsForMinStock) ? stData.productsForMinStock : [])
                if (!newBranchId && stData.branches?.length > 0) {
                    setNewBranchId(String(meData?.branchId || stData.branches[0].id))
                }
                if (selectedSession) {
                    const updatedSel = list.find((s: any) => s.id === selectedSession.id)
                    if (updatedSel) openSession(updatedSel)
                }
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const openSession = (s: any) => {
        setSelectedSession(s)
        const map: Record<number, string> = {}
        for (const it of s.items || []) {
            map[it.id] = String(it.countedQuantity ?? it.systemQuantity)
        }
        setCountsMap(map)
        setItemSearch('')
    }

    const handleStartSession = async () => {
        if (!newBranchId) return alert('اختر الفرع أولاً')
        setCreating(true)
        try {
            const res = await fetch('/api/stocktake', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ branchId: parseInt(newBranchId, 10) })
            })
            const data = await res.json()
            if (res.ok) {
                await loadAll()
                openSession(data)
            } else {
                alert(data.error || 'فشل بدء جلسة الجرد')
            }
        } finally {
            setCreating(false)
        }
    }

    const handleSaveSession = async (action: 'SAVE_COUNTS' | 'SUBMIT_FOR_APPROVAL') => {
        if (!selectedSession) return
        setSavingCounts(true)
        try {
            const payloadItems = (selectedSession.items || []).map((it: any) => ({
                id: it.id,
                countedQuantity: Math.max(0, parseInt(countsMap[it.id] ?? String(it.systemQuantity), 10) || 0)
            }))
            const res = await fetch(`/api/stocktake/${selectedSession.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, items: payloadItems })
            })
            const data = await res.json()
            if (res.ok) {
                openSession(data)
                await loadAll()
                alert(
                    action === 'SUBMIT_FOR_APPROVAL'
                        ? 'تم إرسال جلسة الجرد لاعتماد المدير بنجاح!'
                        : 'تم حفظ كميات الجرد كمسودة بنجاح!'
                )
            } else {
                alert(data.error || 'فشل حفظ الجرد')
            }
        } finally {
            setSavingCounts(false)
        }
    }

    const handleApproveOrReject = async (action: 'APPROVE' | 'REJECT') => {
        if (!selectedSession) return
        const msg =
            action === 'APPROVE'
                ? `هل أنت متأكد من اعتماد جلسة الجرد #${selectedSession.sessionNumber}؟\nسيتم تعديل أرصدة المخزن في (${selectedSession.branch?.name}) تلقائياً حسب الكميات الفعلية المعدودة!`
                : `هل تريد رفض جلسة الجرد #${selectedSession.sessionNumber} بدون تعديل الأرصدة؟`
        if (!confirm(msg)) return

        setSavingCounts(true)
        try {
            const res = await fetch(`/api/stocktake/${selectedSession.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            })
            const data = await res.json()
            if (res.ok) {
                openSession(data)
                await loadAll()
                alert(action === 'APPROVE' ? 'تم اعتماد الجرد وتحديث أرصدة المخزن بنجاح!' : 'تم رفض الجلسة')
            } else {
                alert(data.error || 'فشل الإجراء')
            }
        } finally {
            setSavingCounts(false)
        }
    }

    const handleDeleteSession = async (id: number) => {
        if (!confirm('هل تريد حذف مسودة الجرد هذه؟')) return
        const res = await fetch(`/api/stocktake/${id}`, { method: 'DELETE' })
        if (res.ok) {
            if (selectedSession?.id === id) setSelectedSession(null)
            loadAll()
        } else {
            const d = await res.json()
            alert(d.error || 'تعذر الحذف')
        }
    }

    const handleSaveMinStock = async (productId: number) => {
        const val = parseInt(minStockDrafts[productId] ?? '0', 10)
        setSavingMinId(productId)
        try {
            const res = await fetch('/api/inventory/min-stock', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productId, minStock: Math.max(0, isNaN(val) ? 0 : val) })
            })
            if (res.ok) {
                await loadAll()
            } else {
                const d = await res.json()
                alert(d.error || 'فشل الحفظ')
            }
        } finally {
            setSavingMinId(null)
        }
    }

    const canApprove = Boolean(
        currentUser?.role === 'ADMIN' || currentUser?.permissions?.canApproveStocktake
    )

    const sessionLiveStats = useMemo(() => {
        if (!selectedSession) return { varianceItems: 0, totalVarQty: 0, totalVarVal: 0 }
        let varianceItems = 0
        let totalVarQty = 0
        let totalVarVal = 0
        for (const it of selectedSession.items || []) {
            const c = Math.max(0, parseInt(countsMap[it.id] ?? String(it.countedQuantity ?? it.systemQuantity), 10) || 0)
            const diff = c - it.systemQuantity
            if (diff !== 0) {
                varianceItems += 1
                totalVarQty += diff
                totalVarVal += Math.round(diff * (it.unitPrice || 0))
            }
        }
        return { varianceItems, totalVarQty, totalVarVal }
    }, [selectedSession, countsMap])

    const handleExportSessionExcel = () => {
        if (!selectedSession) return
        const headers = ['الصنف', 'رصيد النظام', 'الجرد الفعلي', 'الفرق (كمية)', 'سعر القطعة', 'قيمة الفرق (ج.س)']
        const rows = (selectedSession.items || []).map((it: any) => {
            const c = parseInt(countsMap[it.id] ?? String(it.countedQuantity ?? it.systemQuantity), 10) || 0
            const diff = c - it.systemQuantity
            return [it.productName, it.systemQuantity, c, diff, it.unitPrice, Math.round(diff * (it.unitPrice || 0))]
        })
        downloadExcelCsv(`جرد-مخزني-${selectedSession.sessionNumber}.csv`, headers, rows)
    }

    const filteredLowAlerts = useMemo(() => {
        if (!lowSearch.trim()) return lowStockAlerts
        const q = lowSearch.trim().toLowerCase()
        return lowStockAlerts.filter(
            a => a.name.toLowerCase().includes(q) || a.branchName.toLowerCase().includes(q)
        )
    }, [lowStockAlerts, lowSearch])

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16 font-sans">
            <Navbar />
            <div className="max-w-[1460px] mx-auto px-3 sm:px-4 py-3 space-y-3">
                {/* Unified Compact Header Bar */}
                <section className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                            <ClipboardList className="text-blue-700" size={18} />
                            <span>الجرد المخزني وتنبيهات النواقص</span>
                        </h1>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            جلسات الجرد الدوري وكشف الفروقات، ومراقبة الحد الأدنى للمخزون
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {currentUser?.role === 'ADMIN' && branches.length > 0 && (
                            <select
                                value={newBranchId}
                                onChange={(e) => setNewBranchId(e.target.value)}
                                className="h-8 border border-gray-300 rounded-lg px-2.5 bg-white text-xs font-semibold outline-none focus:border-blue-600"
                            >
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        )}
                        <Button
                            onClick={handleStartSession}
                            disabled={creating}
                            variant="primary"
                            size="sm"
                            className="h-8 text-xs font-bold"
                        >
                            <Plus size={14} />
                            <span>{creating ? 'جاري البدء...' : 'بدء جلسة جرد جديدة'}</span>
                        </Button>
                    </div>
                </section>

                {/* Tabs */}
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveTab('SESSIONS')}
                        className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all ${
                            activeTab === 'SESSIONS' ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                    >
                        جلسات الجرد المخزني ({sessions.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('LOW_STOCK')}
                        className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                            activeTab === 'LOW_STOCK' ? 'bg-amber-600 text-white shadow-md' : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                    >
                        <AlertTriangle size={14} />
                        <span>تنبيهات النواقص والحد الأدنى ({lowStockAlerts.length})</span>
                    </button>
                </div>

                {activeTab === 'SESSIONS' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                        {/* Left: Sessions List */}
                        <div className="lg:col-span-4 space-y-3">
                            {sessions.length === 0 ? (
                                <Card className="p-8 text-center text-slate-400 text-xs font-bold rounded-2xl">
                                    لا توجد جلسات جرد بعد. اضغط &quot;بدء جلسة جرد جديدة&quot; بالأعلى.
                                </Card>
                            ) : (
                                sessions.map(s => (
                                    <div
                                        key={s.id}
                                        onClick={() => openSession(s)}
                                        className={`p-4 rounded-2xl border-2 cursor-pointer transition-all bg-white ${
                                            selectedSession?.id === s.id
                                                ? 'border-indigo-500 shadow-md bg-indigo-50/30'
                                                : 'border-slate-200 hover:border-indigo-200'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                            <span className="font-mono font-black text-indigo-700 text-xs">
                                                جلسة #{s.sessionNumber} — {s.branch?.name}
                                            </span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                                    s.status === 'APPROVED'
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : s.status === 'PENDING_APPROVAL'
                                                        ? 'bg-amber-100 text-amber-800'
                                                        : s.status === 'REJECTED'
                                                        ? 'bg-rose-100 text-rose-800'
                                                        : 'bg-slate-100 text-slate-700'
                                                }`}
                                            >
                                                {s.status === 'APPROVED'
                                                    ? 'معتمدة '
                                                    : s.status === 'PENDING_APPROVAL'
                                                    ? 'بانتظار الاعتماد'
                                                    : s.status === 'REJECTED'
                                                    ? 'مرفوضة'
                                                    : 'مسودة'}
                                            </span>
                                        </div>
                                        <div className="text-xs font-black text-slate-800">{s.title}</div>
                                        <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2 font-bold">
                                            <span>الأصناف: {s.totalItems} | فروقات: {s.varianceItems}</span>
                                            {s.status !== 'APPROVED' && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        handleDeleteSession(s.id)
                                                    }}
                                                    className="text-rose-500 hover:text-rose-700 p-1"
                                                    title="حذف الجلسة"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Right: Active Session Detail */}
                        <div className="lg:col-span-8">
                            {!selectedSession ? (
                                <Card className="p-12 text-center text-slate-400 text-sm font-bold rounded-xl">
                                    اختر جلسة جرد من القائمة أو ابدأ جلسة جديدة لإدخال الكميات الفعلية.
                                </Card>
                            ) : (
                                <Card className="p-5 rounded-xl bg-white border border-slate-200 space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                                        <div>
                                            <h2 className="text-lg font-black text-slate-900">
                                                جلسة جرد #{selectedSession.sessionNumber} — {selectedSession.branch?.name}
                                            </h2>
                                            <p className="text-xs text-slate-500 font-bold">
                                                المنشئ: {selectedSession.createdByName || '-'}
                                                {selectedSession.approvedByName && ` | اعتمدها: ${selectedSession.approvedByName}`}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Button
                                                onClick={handleExportSessionExcel}
                                                variant="outline"
                                                size="sm"
                                                className="text-xs font-black text-emerald-700 border-emerald-300 bg-emerald-50"
                                            >
                                                <Download size={14} className="ml-1" /> Excel
                                            </Button>
                                            {selectedSession.status !== 'APPROVED' && (
                                                <>
                                                    <Button
                                                        onClick={() => handleSaveSession('SAVE_COUNTS')}
                                                        disabled={savingCounts}
                                                        variant="outline"
                                                        size="sm"
                                                        className="text-xs font-black"
                                                    >
                                                        <Save size={14} className="ml-1" /> حفظ مسودة
                                                    </Button>
                                                    <Button
                                                        onClick={() => handleSaveSession('SUBMIT_FOR_APPROVAL')}
                                                        disabled={savingCounts}
                                                        size="sm"
                                                        className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-black"
                                                    >
                                                        <Send size={14} className="ml-1" /> إرسال للاعتماد
                                                    </Button>
                                                </>
                                            )}
                                            {canApprove &&
                                                (selectedSession.status === 'DRAFT' || selectedSession.status === 'PENDING_APPROVAL') && (
                                                    <>
                                                        <Button
                                                            onClick={() => handleApproveOrReject('APPROVE')}
                                                            disabled={savingCounts}
                                                            size="sm"
                                                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                                                        >
                                                            <CheckCircle2 size={14} className="ml-1" /> اعتماد وتعديل المخزن
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            onClick={() => handleApproveOrReject('REJECT')}
                                                            disabled={savingCounts}
                                                            size="sm"
                                                            className="bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-rose-300 text-xs font-bold"
                                                        >
                                                            <XCircle size={14} className="ml-1" /> رفض
                                                        </Button>
                                                    </>
                                                )}
                                        </div>
                                    </div>

                                    {/* Live Variance Summary */}
                                    <div className="grid grid-cols-3 gap-3 text-center">
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                                            <span className="text-[11px] font-bold text-slate-500 block">أصناف بها فروقات</span>
                                            <span className="text-lg font-black font-mono text-slate-900">{sessionLiveStats.varianceItems}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                                            <span className="text-[11px] font-bold text-slate-500 block">صافي فرق الكمية</span>
                                            <span className={`text-lg font-black font-mono ${sessionLiveStats.totalVarQty < 0 ? 'text-rose-700' : sessionLiveStats.totalVarQty > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                                {sessionLiveStats.totalVarQty > 0 ? `+${sessionLiveStats.totalVarQty}` : sessionLiveStats.totalVarQty}
                                            </span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                                            <span className="text-[11px] font-bold text-slate-500 block">القيمة المالية للفرق</span>
                                            <span className={`text-lg font-black font-mono ${sessionLiveStats.totalVarVal < 0 ? 'text-rose-700' : sessionLiveStats.totalVarVal > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                                {sessionLiveStats.totalVarVal.toLocaleString()} ج.س
                                            </span>
                                        </div>
                                    </div>

                                    <Input
                                        value={itemSearch}
                                        onChange={(e) => setItemSearch(e.target.value)}
                                        placeholder="بحث سريع داخل أصناف جلسة الجرد..."
                                        className="h-9 text-xs font-bold"
                                    />

                                    <div className="overflow-x-auto max-h-[55vh] border border-slate-200 rounded-2xl">
                                        <table className="w-full text-right border-collapse text-xs">
                                            <thead className="sticky top-0 bg-slate-100 text-slate-700 font-black border-b">
                                                <tr>
                                                    <th className="p-2.5">الصنف</th>
                                                    <th className="p-2.5 text-center w-24">رصيد النظام</th>
                                                    <th className="p-2.5 text-center w-28">الجرد الفعلي</th>
                                                    <th className="p-2.5 text-center w-24">الفرق</th>
                                                    <th className="p-2.5 text-center w-32">القيمة (ج.س)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 font-bold">
                                                {(selectedSession.items || [])
                                                    .filter((it: any) => !itemSearch.trim() || it.productName.toLowerCase().includes(itemSearch.trim().toLowerCase()))
                                                    .map((it: any) => {
                                                        const counted = Math.max(0, parseInt(countsMap[it.id] ?? String(it.countedQuantity ?? it.systemQuantity), 10) || 0)
                                                        const diff = counted - it.systemQuantity
                                                        const val = Math.round(diff * (it.unitPrice || 0))
                                                        return (
                                                            <tr key={it.id} className={diff < 0 ? 'bg-rose-50/40' : diff > 0 ? 'bg-emerald-50/40' : ''}>
                                                                <td className="p-2.5 font-black text-slate-900">{it.productName}</td>
                                                                <td className="p-2.5 text-center font-mono text-slate-600">{it.systemQuantity}</td>
                                                                <td className="p-2.5 text-center">
                                                                    {selectedSession.status === 'APPROVED' ? (
                                                                        <span className="font-mono font-black text-indigo-800">{counted}</span>
                                                                    ) : (
                                                                        <input
                                                                            type="number"
                                                                            min="0"
                                                                            value={countsMap[it.id] ?? String(it.systemQuantity)}
                                                                            onChange={(e) =>
                                                                                setCountsMap(prev => ({ ...prev, [it.id]: e.target.value }))
                                                                            }
                                                                            className="w-20 h-8 text-center font-mono font-black border border-indigo-300 rounded-lg bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                                                        />
                                                                    )}
                                                                </td>
                                                                <td className={`p-2.5 text-center font-mono font-black ${diff < 0 ? 'text-rose-700' : diff > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                                                    {diff === 0 ? 'مطابق' : diff > 0 ? `+${diff}` : diff}
                                                                </td>
                                                                <td className={`p-2.5 text-center font-mono ${val < 0 ? 'text-rose-700' : val > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                                                    {val === 0 ? '-' : `${val.toLocaleString()}`}
                                                                </td>
                                                            </tr>
                                                        )
                                                    })}
                                            </tbody>
                                        </table>
                                    </div>
                                </Card>
                            )}
                        </div>
                    </div>
                ) : (
                    /* Tab 2: Smart Low-Stock Alerts & Min-Stock Configuration */
                    <div className="space-y-6">
                        <Card className="p-5 rounded-xl bg-white border border-amber-200 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-lg font-black text-amber-900 flex items-center gap-2">
                                        <AlertTriangle className="text-amber-600" size={22} />
                                        أصناف وصلت للحد الأدنى — مع اقتراح التحويل الفوري من الفروع المتوفرة
                                    </h2>
                                    <p className="text-xs font-bold text-slate-500">
                                        إذا نقص صنف في فرع وكان متوفراً في فرع آخر، اضغط زر التحويل ليفتح لك إذن تحويل جاهز ومملوء تلقائياً.
                                    </p>
                                </div>
                                <div className="w-64">
                                    <Input
                                        value={lowSearch}
                                        onChange={(e) => setLowSearch(e.target.value)}
                                        placeholder="بحث باسم الصنف أو الفرع..."
                                        className="h-9 text-xs font-bold"
                                    />
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-amber-50 border-b border-amber-200 text-amber-950 font-black">
                                            <th className="p-3">الصنف</th>
                                            <th className="p-3">الفرع الناقص</th>
                                            <th className="p-3 text-center">المتوفر حالياً</th>
                                            <th className="p-3 text-center">الحد الأدنى (Min)</th>
                                            <th className="p-3">اقتراح التحويل الذكي من الفروع الأخرى</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                        {filteredLowAlerts.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="p-8 text-center text-emerald-700">
                                                    جميع الأصناف فوق الحد الأدنى 
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredLowAlerts.map(a => (
                                                <tr key={a.productId} className="hover:bg-amber-50/30">
                                                    <td className="p-3 font-black text-slate-900">{a.name}</td>
                                                    <td className="p-3 text-rose-700">{a.branchName}</td>
                                                    <td className="p-3 text-center font-mono font-black text-rose-700 text-sm">
                                                        {a.quantity}
                                                    </td>
                                                    <td className="p-3 text-center font-mono">
                                                        {a.effectiveThreshold}
                                                    </td>
                                                    <td className="p-3">
                                                        {a.surplusBranches.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {a.surplusBranches.map((sb: any) => (
                                                                    <Link
                                                                        key={sb.branchId}
                                                                        href={`/transfers?fromBranchId=${sb.branchId}&toBranchId=${a.branchId}&productId=${sb.sourceProductId}&qty=${sb.suggestedTransferQty}`}
                                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black shadow-xs"
                                                                    >
                                                                        <ArrowLeftRight size={12} />
                                                                        <span>
                                                                            تحويل من {sb.branchName} (متاح {sb.availableQuantity})
                                                                        </span>
                                                                    </Link>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <Link
                                                                href="/purchases/new"
                                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 text-[11px] font-black hover:bg-purple-200"
                                                            >
                                                                غير متوفر بفروع أخرى — طلب مشتريات جديد
                                                            </Link>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </Card>

                        {/* Quick MinStock Configuration Table */}
                        <Card className="p-5 rounded-xl bg-white border border-slate-200 space-y-3">
                            <h3 className="text-sm font-black text-slate-800">ضبط الحد الأدنى للتنبيه (Min Stock) لكل صنف:</h3>
                            <div className="overflow-x-auto max-h-80 border border-slate-200 rounded-2xl">
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 bg-slate-100 text-slate-700 font-black border-b">
                                        <tr>
                                            <th className="p-2.5">الصنف</th>
                                            <th className="p-2.5">الفرع</th>
                                            <th className="p-2.5 text-center">الرصيد</th>
                                            <th className="p-2.5 text-center w-36">الحد الأدنى (قطعة)</th>
                                            <th className="p-2.5 text-center w-24">حفظ</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-bold">
                                        {productsForMinStock.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50">
                                                <td className="p-2.5 text-slate-900">{p.name}</td>
                                                <td className="p-2.5 text-slate-500">{p.branchName}</td>
                                                <td className="p-2.5 text-center font-mono">{p.quantity}</td>
                                                <td className="p-2.5 text-center">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={minStockDrafts[p.id] ?? String(p.minStock || 0)}
                                                        onChange={(e) =>
                                                            setMinStockDrafts(prev => ({ ...prev, [p.id]: e.target.value }))
                                                        }
                                                        className="w-20 h-8 text-center font-mono font-black border border-slate-300 rounded-lg"
                                                    />
                                                </td>
                                                <td className="p-2.5 text-center">
                                                    <button
                                                        type="button"
                                                        disabled={savingMinId === p.id}
                                                        onClick={() => handleSaveMinStock(p.id)}
                                                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black disabled:opacity-50"
                                                    >
                                                        {savingMinId === p.id ? '...' : 'حفظ'}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Card>
                    </div>
                )}
            </div>
        </main>
    )
}
