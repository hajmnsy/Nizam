'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Target,
    Plus,
    RefreshCw,
    Search,
    Download,
    Copy,
    Trash2,
    Pencil,
    Loader2,
    AlertTriangle,
    CheckCircle2,
    TrendingUp,
    X
} from 'lucide-react'

export default function BudgetsPage() {
    const { tenant } = useTenant()
    const currencySymbol = tenant?.baseCurrencySymbol || 'ج.س'

    const [loading, setLoading] = useState(true)
    const [periodKey, setPeriodKey] = useState(() => {
        const d = new Date(Date.now() + 2 * 60 * 60 * 1000)
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    })
    const [periodLabel, setPeriodLabel] = useState('')
    const [branchFilter, setBranchFilter] = useState('ALL')
    const [typeFilter, setTypeFilter] = useState<'ALL' | 'REVENUE' | 'EXPENSE' | 'ALERTS'>('ALL')
    const [searchQuery, setSearchQuery] = useState('')

    const [items, setItems] = useState<any[]>([])
    const [accounts, setAccounts] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [banner, setBanner] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    // Add / Edit Budget Modal
    const [showModal, setShowModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [form, setForm] = useState({
        accountCode: '5210',
        branchId: 'ALL',
        plannedAmount: '',
        alertPct: '85',
        notes: ''
    })

    const loadAll = async (pKey = periodKey, bId = branchFilter) => {
        setLoading(true)
        try {
            const params = new URLSearchParams({ periodKey: pKey })
            if (bId !== 'ALL') params.set('branchId', bId)
            const res = await fetch(`/api/budgets?${params.toString()}`, { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) {
                setItems(Array.isArray(data.items) ? data.items : [])
                setAccounts(Array.isArray(data.accounts) ? data.accounts : [])
                setBranches(Array.isArray(data.branches) ? data.branches : [])
                setSummary(data.summary || {})
                setPeriodLabel(data.periodLabel || pKey)
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll(periodKey, branchFilter)
    }, [periodKey, branchFilter])

    const filteredItems = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return items.filter(it => {
            if (typeFilter === 'REVENUE' && it.budgetType !== 'REVENUE') return false
            if (typeFilter === 'EXPENSE' && it.budgetType !== 'EXPENSE') return false
            if (typeFilter === 'ALERTS' && it.healthStatus !== 'EXCEEDED' && it.healthStatus !== 'WARNING') return false
            if (!q) return true
            return (
                (it.accountCode || '').toLowerCase().includes(q) ||
                (it.accountName || '').toLowerCase().includes(q) ||
                (it.branch?.name || 'كل الفروع').toLowerCase().includes(q)
            )
        })
    }, [items, typeFilter, searchQuery])

    const handleSaveBudget = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/budgets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    periodKey,
                    accountCode: form.accountCode,
                    branchId: form.branchId,
                    plannedAmount: parseFloat(form.plannedAmount || '0'),
                    alertPct: parseFloat(form.alertPct || '85'),
                    notes: form.notes
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowModal(false)
                setForm({ accountCode: '5210', branchId: 'ALL', plannedAmount: '', alertPct: '85', notes: '' })
                setBanner({ type: 'success', text: `تم حفظ بند الموازنة (${data.accountCode} — ${data.accountName}) بنجاح.` })
                await loadAll()
            } else {
                alert(data.error || 'فشل حفظ الموازنة')
            }
        } finally {
            setSaving(false)
        }
    }

    const handleCopyPreviousMonth = async () => {
        if (!confirm(`نسخ بنود موازنة الشهر السابق إلى فترة (${periodLabel || periodKey})؟`)) return
        setBanner({ type: '', text: '' })
        const res = await fetch('/api/budgets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'COPY_PREVIOUS', periodKey })
        })
        const data = await res.json()
        if (res.ok) {
            setBanner({ type: 'success', text: `تم نسخ ${data.copiedCount} بند موازنة من فترة ${data.sourcePeriodKey} بنجاح.` })
            await loadAll()
        } else {
            setBanner({ type: 'error', text: data.error || 'لا توجد موازنة سابقة للنسخ' })
        }
    }

    const handleDeleteItem = async (item: any) => {
        if (!confirm(`حذف بند موازنة (${item.accountCode} — ${item.accountName})؟`)) return
        const res = await fetch(`/api/budgets/${item.id}`, { method: 'DELETE' })
        if (res.ok) await loadAll()
    }

    const handleExportExcel = () => {
        downloadExcelCsv(
            `موازنة-مقابل-الفعلي-${periodKey}.csv`,
            ['الفترة', 'رمز الحساب', 'اسم الحساب', 'النوع', 'مركز التكلفة / الفرع', 'الموازنة المخططة', 'الفعلي من دفتر الأستاذ', 'الانحراف', 'نسبة الاستهلاك/التحقق %', 'الحالة'],
            filteredItems.map(it => [
                periodKey,
                it.accountCode,
                it.accountName,
                it.budgetType === 'REVENUE' ? 'إيرادات' : 'مصروفات',
                it.branch?.name || 'كل الفروع',
                it.plannedAmount,
                it.actualAmount,
                it.varianceAmount,
                `${it.utilizationPct}%`,
                it.healthStatus === 'EXCEEDED'
                    ? 'تجاوز السقف'
                    : it.healthStatus === 'WARNING'
                    ? 'قريب من السقف'
                    : it.healthStatus === 'EXCEEDED_TARGET'
                    ? 'تجاوز المستهدف'
                    : it.healthStatus === 'BELOW_TARGET'
                    ? 'أقل من المستهدف'
                    : 'ضمن الخطة'
            ])
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + Period/Branch Selectors + Actions */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Target size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    الموازنات والانحرافات (SAP CO-OM)
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    الموازنة التقديرية مقابل الأداء الفعلي المباشر من دفتر الأستاذ العام ({periodLabel || periodKey})
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        <div className="flex items-center gap-1.5">
                            <input
                                type="month"
                                value={periodKey}
                                onChange={e => setPeriodKey(e.target.value)}
                                className="h-8 px-2 text-xs font-mono font-bold border border-gray-200 rounded-lg bg-slate-50 outline-none"
                            />
                            <select
                                value={branchFilter}
                                onChange={e => setBranchFilter(e.target.value)}
                                className="h-8 px-2 text-xs font-bold border border-gray-200 rounded-lg bg-slate-50 outline-none"
                            >
                                <option value="ALL">جميع الفروع</option>
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button onClick={handleExportExcel} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Download size={13} />
                            <span>تصدير Excel</span>
                        </Button>
                        <Button onClick={handleCopyPreviousMonth} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Copy size={13} />
                            <span>نسخ السابق</span>
                        </Button>
                        <Button onClick={() => loadAll()} variant="secondary" size="sm" className="h-8 px-2 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                        <Button
                            onClick={() => {
                                setForm({ accountCode: '5210', branchId: branchFilter, plannedAmount: '', alertPct: '85', notes: '' })
                                setShowModal(true)
                            }}
                            variant="primary"
                            size="sm"
                            className="h-8 px-3 text-xs"
                        >
                            <Plus size={13} />
                            <span>بند موازنة</span>
                        </Button>
                    </div>
                </div>

                {banner.text && (
                    <div
                        className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                    >
                        <span>{banner.text}</span>
                        <button onClick={() => setBanner({ type: '', text: '' })} className="opacity-60 hover:opacity-100">
                            <X size={14} />
                        </button>
                    </div>
                )}

                {/* Compact 5-Card Budget vs Actual KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-emerald-800">تحقق الإيرادات</div>
                            <div className="text-[10px] font-mono text-emerald-700">
                                {(summary.actualRevenue || 0).toLocaleString()} / {(summary.plannedRevenue || 0).toLocaleString()}
                            </div>
                        </div>
                        <span className="text-base font-black font-mono text-emerald-900">
                            {summary.revenueAchievementPct ?? 0}%
                        </span>
                    </div>

                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-slate-600">استهلاك المصروفات</div>
                            <div className="text-[10px] font-mono text-slate-500">
                                {(summary.actualExpense || 0).toLocaleString()} / {(summary.plannedExpense || 0).toLocaleString()}
                            </div>
                        </div>
                        <span
                            className={`text-base font-black font-mono ${
                                (summary.expenseUtilizationPct || 0) > 100
                                    ? 'text-rose-700'
                                    : (summary.expenseUtilizationPct || 0) >= 85
                                    ? 'text-amber-700'
                                    : 'text-blue-800'
                            }`}
                        >
                            {summary.expenseUtilizationPct ?? 0}%
                        </span>
                    </div>

                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-blue-700">صافي الأداء الفعلي</div>
                            <div className="text-[10px] font-mono text-slate-400">
                                مخطط: {(summary.plannedNetResult || 0).toLocaleString()}
                            </div>
                        </div>
                        <span className="text-sm font-black font-mono text-slate-900">
                            {(summary.actualNetResult || 0).toLocaleString()}
                        </span>
                    </div>

                    <div className="px-3 py-2 bg-amber-50/80 border border-amber-300 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-900">بنود تحذير (≥85%)</span>
                        <span className="text-lg font-black font-mono text-amber-900">{summary.warningExpenseCount || 0}</span>
                    </div>

                    <div className="px-3 py-2 bg-rose-50/80 border border-rose-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">تجاوزت السقف (&gt;100%)</span>
                        <span className="text-lg font-black font-mono text-rose-800">{summary.exceededExpenseCount || 0}</span>
                    </div>
                </div>

                {/* Main Scrollable Table */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="shrink-0 px-3 py-2 border-b border-gray-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[200px] max-w-md">
                            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث برمز الحساب، اسمه، أو مركز التكلفة..."
                                className="w-full h-8 pr-8 pl-3 text-xs font-medium border border-gray-200 rounded-lg bg-white focus:border-blue-600 outline-none"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                            {[
                                { id: 'ALL', label: `الكل (${items.length})` },
                                { id: 'REVENUE', label: 'الإيرادات' },
                                { id: 'EXPENSE', label: 'التكاليف والمصروفات' },
                                { id: 'ALERTS', label: 'تجاوزات وتحذيرات' }
                            ].map(f => (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => setTypeFilter(f.id as any)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                        typeFilter === f.id
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex-1 flex items-center justify-center py-12">
                            <Loader2 className="animate-spin text-blue-700" size={30} />
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="px-3 py-2.5">الحساب المحاسبي (GL)</th>
                                        <th className="px-3 py-2.5 text-center">مركز التكلفة</th>
                                        <th className="px-3 py-2.5 text-center">المخطط ({currencySymbol})</th>
                                        <th className="px-3 py-2.5 text-center">الفعلي من GL ({currencySymbol})</th>
                                        <th className="px-3 py-2.5 text-center">الانحراف (Variance)</th>
                                        <th className="px-3 py-2.5 text-center">نسبة الاستهلاك / التحقق</th>
                                        <th className="px-3 py-2.5 text-center">الحالة وإجراء</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {filteredItems.map(it => {
                                        const isRev = it.budgetType === 'REVENUE'
                                        const pctBar = Math.min(100, Math.max(0, it.utilizationPct || 0))
                                        const barColor = isRev
                                            ? it.utilizationPct >= 100
                                                ? 'bg-emerald-600'
                                                : it.utilizationPct >= 75
                                                ? 'bg-blue-600'
                                                : 'bg-amber-500'
                                            : it.healthStatus === 'EXCEEDED'
                                            ? 'bg-rose-600'
                                            : it.healthStatus === 'WARNING'
                                            ? 'bg-amber-500'
                                            : 'bg-emerald-600'

                                        return (
                                            <tr key={it.id} className="hover:bg-blue-50/25">
                                                <td className="px-3 py-2">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-mono font-black text-blue-800">{it.accountCode}</span>
                                                        <span className="font-bold text-slate-900">{it.accountName}</span>
                                                        <span
                                                            className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                                                                isRev
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                            }`}
                                                        >
                                                            {isRev ? 'إيرادات' : 'مصروفات'}
                                                        </span>
                                                    </div>
                                                    {it.notes && <div className="text-[10px] text-slate-400 mt-0.5">{it.notes}</div>}
                                                </td>
                                                <td className="px-3 py-2 text-center text-[11px] font-semibold text-slate-600">
                                                    {it.branch?.name || 'كل الفروع'}
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono font-bold text-slate-900">
                                                    {Math.round(it.plannedAmount).toLocaleString()}
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono font-black text-blue-800">
                                                    {Math.round(it.actualAmount).toLocaleString()}
                                                </td>
                                                <td
                                                    className={`px-3 py-2 text-center font-mono font-black ${
                                                        it.varianceAmount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                                    }`}
                                                >
                                                    {it.varianceAmount >= 0 ? '+' : ''}
                                                    {Math.round(it.varianceAmount).toLocaleString()}
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <div className="w-24 h-2 bg-gray-200 rounded-full overflow-hidden">
                                                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pctBar}%` }} />
                                                        </div>
                                                        <span className="font-mono font-bold text-[11px] w-11 text-left">
                                                            {it.utilizationPct}%
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                                                it.healthStatus === 'EXCEEDED'
                                                                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                                                                    : it.healthStatus === 'WARNING' || it.healthStatus === 'BELOW_TARGET'
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            }`}
                                                        >
                                                            {it.healthStatus === 'EXCEEDED' ? (
                                                                <>
                                                                    <AlertTriangle size={10} />
                                                                    <span>تجاوز السقف</span>
                                                                </>
                                                            ) : it.healthStatus === 'WARNING' ? (
                                                                <>
                                                                    <AlertTriangle size={10} />
                                                                    <span>قريب من السقف</span>
                                                                </>
                                                            ) : it.healthStatus === 'EXCEEDED_TARGET' ? (
                                                                <>
                                                                    <TrendingUp size={10} />
                                                                    <span>تجاوز المستهدف</span>
                                                                </>
                                                            ) : it.healthStatus === 'BELOW_TARGET' ? (
                                                                <span>أقل من المستهدف</span>
                                                            ) : (
                                                                <>
                                                                    <CheckCircle2 size={10} />
                                                                    <span>ضمن الخطة</span>
                                                                </>
                                                            )}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setForm({
                                                                    accountCode: it.accountCode,
                                                                    branchId: it.branchId ? String(it.branchId) : 'ALL',
                                                                    plannedAmount: String(Math.round(it.plannedAmount)),
                                                                    alertPct: String(it.alertPct || 85),
                                                                    notes: it.notes || ''
                                                                })
                                                                setShowModal(true)
                                                            }}
                                                            className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                            title="تعديل المبلغ"
                                                        >
                                                            <Pencil size={12} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteItem(it)}
                                                            className="p-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600"
                                                            title="حذف البند"
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                    {filteredItems.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد بنود موازنة مسجلة لفترة ({periodLabel || periodKey}). أضف بنود الموازنة لمراقبة الانحرافات الفورية.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Add / Edit Budget Item Modal */}
            {showModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Target className="text-blue-700" size={18} />
                                <span>تحديد بند موازنة ({periodLabel || periodKey})</span>
                            </h3>
                            <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveBudget} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">الحساب المحاسبي (إيرادات أو مصروفات) *</label>
                                <select
                                    required
                                    value={form.accountCode}
                                    onChange={e => setForm(p => ({ ...p, accountCode: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                >
                                    {accounts.map(acc => (
                                        <option key={acc.code} value={acc.code}>
                                            {acc.code} — {acc.name} ({acc.type === 'REVENUE' ? 'إيراد' : 'مصروف'})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">النطاق / مركز التكلفة</label>
                                <select
                                    value={form.branchId}
                                    onChange={e => setForm(p => ({ ...p, branchId: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                >
                                    <option value="ALL">على مستوى المنشأة بالكامل (كل الفروع)</option>
                                    {branches.map(b => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">المبلغ المخطط ({currencySymbol}) *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={form.plannedAmount}
                                        onChange={e => setForm(p => ({ ...p, plannedAmount: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">عتبة التنبيه للمصروفات (%)</label>
                                    <Input
                                        type="number"
                                        min="50"
                                        max="100"
                                        value={form.alertPct}
                                        onChange={e => setForm(p => ({ ...p, alertPct: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
                                <Input
                                    value={form.notes}
                                    onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                                    placeholder="مثال: سقف معتمد للربع الرابع"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={saving} variant="primary">
                                    {saving ? 'جاري الحفظ...' : 'حفظ بند الموازنة'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
