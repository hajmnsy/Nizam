'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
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
        <WorkspaceShell>
            {/* Compact Header + Tabs Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        <ClipboardList size={16} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            الجرد المخزني وتنبيهات النواقص الذكية
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            جلسات جرد معتمدة مع كشف العجز والزيادة واقتراح التحويل الفوري بين الفروع
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                        <button
                            type="button"
                            onClick={() => setActiveTab('SESSIONS')}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold ${activeTab === 'SESSIONS' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'}`}
                        >
                            جلسات الجرد ({sessions.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('LOW_STOCK')}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${activeTab === 'LOW_STOCK' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-white'}`}
                        >
                            <AlertTriangle size={12} />
                            <span>النواقص ({lowStockAlerts.length})</span>
                        </button>
                    </div>

                    {currentUser?.role === 'ADMIN' && branches.length > 0 && (
                        <select
                            value={newBranchId}
                            onChange={(e) => setNewBranchId(e.target.value)}
                            className="h-8 border border-slate-300 rounded-lg px-2 bg-slate-50 text-xs font-bold outline-none"
                        >
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    )}
                    <Button
                        onClick={handleStartSession}
                        disabled={creating}
                        className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 shadow-2xs"
                    >
                        <Plus size={14} />
                        <span>{creating ? 'جاري البدء...' : 'جلسة جرد جديدة'}</span>
                    </Button>
                </div>
            </section>

            {/* Main Single-Screen Workspace */}
            {activeTab === 'SESSIONS' ? (
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2">
                    {/* Right: Bounded Sessions List */}
                    <div className="lg:col-span-4 min-h-0 flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                        <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50 text-xs font-bold text-slate-700">
                            سجل جلسات الجرد ({sessions.length})
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 space-y-1.5">
                            {sessions.length === 0 ? (
                                <div className="py-10 text-center text-slate-400 text-xs font-bold">
                                    لا توجد جلسات جرد بعد. اضغط &quot;جلسة جرد جديدة&quot; بالأعلى.
                                </div>
                            ) : (
                                sessions.map(s => (
                                    <div
                                        key={s.id}
                                        onClick={() => openSession(s)}
                                        className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                                            selectedSession?.id === s.id
                                                ? 'border-indigo-500 bg-indigo-50/40 shadow-2xs'
                                                : 'border-slate-200 bg-white hover:border-indigo-200'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-0.5">
                                            <span className="font-mono font-black text-indigo-700 text-xs">
                                                #{s.sessionNumber} — {s.branch?.name}
                                            </span>
                                            <span
                                                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                                                    s.status === 'APPROVED'
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : s.status === 'PENDING_APPROVAL'
                                                        ? 'bg-amber-100 text-amber-800'
                                                        : s.status === 'REJECTED'
                                                        ? 'bg-rose-100 text-rose-800'
                                                        : 'bg-slate-100 text-slate-700'
                                                }`}
                                            >
                                                {s.status === 'APPROVED' ? 'معتمدة' : s.status === 'PENDING_APPROVAL' ? 'بانتظار' : s.status === 'REJECTED' ? 'مرفوضة' : 'مسودة'}
                                            </span>
                                        </div>
                                        <div className="text-xs font-bold text-slate-800 truncate">{s.title}</div>
                                        <div className="flex items-center justify-between text-[10.5px] text-slate-500 mt-1 font-semibold">
                                            <span>الأصناف: {s.totalItems} • فروقات: {s.varianceItems}</span>
                                            {s.status !== 'APPROVED' && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => { e.stopPropagation(); handleDeleteSession(s.id) }}
                                                    className="text-rose-500 hover:text-rose-700 p-0.5"
                                                    title="حذف الجلسة"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Left: Bounded Active Session Detail */}
                    <div className="lg:col-span-8 min-h-0 flex flex-col">
                        {!selectedSession ? (
                            <Card noPadding className="flex-1 flex items-center justify-center p-8 text-center text-slate-400 text-xs font-bold rounded-xl">
                                اختر جلسة جرد من القائمة أو ابدأ جلسة جديدة لإدخال الكميات الفعلية.
                            </Card>
                        ) : (
                            <Card noPadding className="flex-1 min-h-0 p-3 rounded-xl bg-white border border-slate-200 flex flex-col gap-2 overflow-hidden">
                                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                    <div>
                                        <h2 className="text-sm font-black text-slate-900">
                                            جلسة #{selectedSession.sessionNumber} — {selectedSession.branch?.name}
                                        </h2>
                                        <p className="text-[11px] text-slate-500 font-semibold">
                                            المنشئ: {selectedSession.createdByName || '-'}
                                            {selectedSession.approvedByName && ` • اعتمدها: ${selectedSession.approvedByName}`}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Button onClick={handleExportSessionExcel} variant="outline" size="sm" className="h-7 px-2 text-[11px] font-bold text-emerald-700 border-emerald-300 bg-emerald-50">
                                            <Download size={12} className="ml-1" /> Excel
                                        </Button>
                                        {selectedSession.status !== 'APPROVED' && (
                                            <>
                                                <Button onClick={() => handleSaveSession('SAVE_COUNTS')} disabled={savingCounts} variant="outline" size="sm" className="h-7 px-2 text-[11px] font-bold">
                                                    <Save size={12} className="ml-1" /> حفظ
                                                </Button>
                                                <Button onClick={() => handleSaveSession('SUBMIT_FOR_APPROVAL')} disabled={savingCounts} size="sm" className="h-7 px-2.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold">
                                                    <Send size={12} className="ml-1" /> للاعتماد
                                                </Button>
                                            </>
                                        )}
                                        {canApprove && (selectedSession.status === 'DRAFT' || selectedSession.status === 'PENDING_APPROVAL') && (
                                            <>
                                                <Button onClick={() => handleApproveOrReject('APPROVE')} disabled={savingCounts} size="sm" className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">
                                                    <CheckCircle2 size={12} className="ml-1" /> اعتماد
                                                </Button>
                                                <Button onClick={() => handleApproveOrReject('REJECT')} disabled={savingCounts} size="sm" className="h-7 px-2 bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-bold">
                                                    <XCircle size={12} className="ml-1" /> رفض
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <div className="shrink-0 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                    <div className="sm:col-span-7 grid grid-cols-3 gap-1.5 text-center">
                                        <div className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
                                            <span className="text-[10px] font-bold text-slate-500 block">أصناف بفروقات</span>
                                            <span className="text-sm font-black font-mono text-slate-900">{sessionLiveStats.varianceItems}</span>
                                        </div>
                                        <div className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
                                            <span className="text-[10px] font-bold text-slate-500 block">فرق الكمية</span>
                                            <span className={`text-sm font-black font-mono ${sessionLiveStats.totalVarQty < 0 ? 'text-rose-700' : sessionLiveStats.totalVarQty > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                                {sessionLiveStats.totalVarQty > 0 ? `+${sessionLiveStats.totalVarQty}` : sessionLiveStats.totalVarQty}
                                            </span>
                                        </div>
                                        <div className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200">
                                            <span className="text-[10px] font-bold text-slate-500 block">قيمة الفرق</span>
                                            <span className={`text-sm font-black font-mono ${sessionLiveStats.totalVarVal < 0 ? 'text-rose-700' : sessionLiveStats.totalVarVal > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                                {sessionLiveStats.totalVarVal.toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="sm:col-span-5">
                                        <Input
                                            value={itemSearch}
                                            onChange={(e) => setItemSearch(e.target.value)}
                                            placeholder="بحث سريع داخل الأصناف..."
                                            className="h-8 text-xs font-bold"
                                        />
                                    </div>
                                </div>

                                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar border border-slate-200 rounded-xl">
                                    <table className="w-full text-right border-collapse text-xs">
                                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-black border-b text-[11px]">
                                            <tr>
                                                <th className="py-2 px-2.5">الصنف</th>
                                                <th className="py-2 px-2 text-center w-24">النظام</th>
                                                <th className="py-2 px-2 text-center w-24">الفعلي</th>
                                                <th className="py-2 px-2 text-center w-20">الفرق</th>
                                                <th className="py-2 px-2 text-center w-28">القيمة (ج.س)</th>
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
                                                            <td className="py-1.5 px-2.5 font-black text-slate-900">{it.productName}</td>
                                                            <td className="py-1.5 px-2 text-center font-mono text-slate-600">{it.systemQuantity}</td>
                                                            <td className="py-1.5 px-2 text-center">
                                                                {selectedSession.status === 'APPROVED' ? (
                                                                    <span className="font-mono font-black text-indigo-800">{counted}</span>
                                                                ) : (
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        value={countsMap[it.id] ?? String(it.systemQuantity)}
                                                                        onChange={(e) => setCountsMap(prev => ({ ...prev, [it.id]: e.target.value }))}
                                                                        className="w-16 h-7 text-center font-mono font-black border border-indigo-300 rounded-md bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                                                    />
                                                                )}
                                                            </td>
                                                            <td className={`py-1.5 px-2 text-center font-mono font-black ${diff < 0 ? 'text-rose-700' : diff > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                                                {diff === 0 ? 'مطابق' : diff > 0 ? `+${diff}` : diff}
                                                            </td>
                                                            <td className={`py-1.5 px-2 text-center font-mono ${val < 0 ? 'text-rose-700' : val > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                                                                {val === 0 ? '-' : val.toLocaleString()}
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
                /* Tab 2: Split Low-Stock Alerts & Min-Stock Configuration */
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2">
                    <Card noPadding className="lg:col-span-7 min-h-0 p-3 rounded-xl bg-white border border-amber-200 flex flex-col gap-2 overflow-hidden">
                        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                                <AlertTriangle className="text-amber-600" size={15} />
                                <span>أصناف وصلت للحد الأدنى — اقتراح التحويل الفوري</span>
                            </h2>
                            <div className="w-48">
                                <Input value={lowSearch} onChange={(e) => setLowSearch(e.target.value)} placeholder="بحث بالصنف أو الفرع..." className="h-7 text-xs font-bold" />
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar border border-amber-100 rounded-lg">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead className="sticky top-0 z-10 bg-amber-50 border-b border-amber-200 text-amber-950 font-black text-[11px]">
                                    <tr>
                                        <th className="py-1.5 px-2.5">الصنف</th>
                                        <th className="py-1.5 px-2">الفرع</th>
                                        <th className="py-1.5 px-2 text-center">المتوفر</th>
                                        <th className="py-1.5 px-2 text-center">الحد</th>
                                        <th className="py-1.5 px-2.5">اقتراح التحويل</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {filteredLowAlerts.length === 0 ? (
                                        <tr><td colSpan={5} className="p-8 text-center text-emerald-700">جميع الأصناف فوق الحد الأدنى</td></tr>
                                    ) : (
                                        filteredLowAlerts.map(a => (
                                            <tr key={a.productId} className="hover:bg-amber-50/30">
                                                <td className="py-1.5 px-2.5 font-black text-slate-900">{a.name}</td>
                                                <td className="py-1.5 px-2 text-rose-700">{a.branchName}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-black text-rose-700">{a.quantity}</td>
                                                <td className="py-1.5 px-2 text-center font-mono">{a.effectiveThreshold}</td>
                                                <td className="py-1.5 px-2.5">
                                                    {a.surplusBranches.length > 0 ? (
                                                        <div className="flex flex-wrap gap-1">
                                                            {a.surplusBranches.map((sb: any) => (
                                                                <Link key={sb.branchId} href={`/transfers?fromBranchId=${sb.branchId}&toBranchId=${a.branchId}&productId=${sb.sourceProductId}&qty=${sb.suggestedTransferQty}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-bold">
                                                                    <ArrowLeftRight size={10} /><span>من {sb.branchName} ({sb.availableQuantity})</span>
                                                                </Link>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <Link href="/purchases/new" className="inline-flex items-center px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10.5px] font-bold hover:bg-purple-200">طلب مشتريات</Link>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    <Card noPadding className="lg:col-span-5 min-h-0 p-3 rounded-xl bg-white border border-slate-200 flex flex-col gap-2 overflow-hidden">
                        <h3 className="shrink-0 text-xs font-black text-slate-800">ضبط الحد الأدنى للتنبيه (Min Stock):</h3>
                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar border border-slate-200 rounded-lg">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-black border-b text-[11px]">
                                    <tr>
                                        <th className="py-1.5 px-2">الصنف</th>
                                        <th className="py-1.5 px-1.5 text-center">الرصيد</th>
                                        <th className="py-1.5 px-1.5 text-center w-20">الحد</th>
                                        <th className="py-1.5 px-1.5 text-center w-16">حفظ</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold">
                                    {productsForMinStock.map(p => (
                                        <tr key={p.id} className="hover:bg-slate-50">
                                            <td className="py-1.5 px-2">
                                                <div className="text-slate-900 truncate max-w-[170px]">{p.name}</div>
                                                <span className="text-[10px] text-slate-400">{p.branchName}</span>
                                            </td>
                                            <td className="py-1.5 px-1.5 text-center font-mono">{p.quantity}</td>
                                            <td className="py-1.5 px-1.5 text-center">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={minStockDrafts[p.id] ?? String(p.minStock || 0)}
                                                    onChange={(e) => setMinStockDrafts(prev => ({ ...prev, [p.id]: e.target.value }))}
                                                    className="w-16 h-7 text-center font-mono font-black border border-slate-300 rounded-md"
                                                />
                                            </td>
                                            <td className="py-1.5 px-1.5 text-center">
                                                <button type="button" disabled={savingMinId === p.id} onClick={() => handleSaveMinStock(p.id)} className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold disabled:opacity-50">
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
        </WorkspaceShell>
    )
}
