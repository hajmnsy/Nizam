'use client'

import { useCallback, useEffect, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Award,
    Plus,
    RefreshCw,
    Download,
    Target,
    TrendingUp,
    CheckCircle2,
    AlertTriangle,
    Trophy,
    Building2,
    User,
    X,
    Loader2,
    Trash2,
    Zap,
    BookOpen
} from 'lucide-react'

function getCurrentMonthKey() {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function CommissionsPage() {
    const [loading, setLoading] = useState(true)
    const [monthKey, setMonthKey] = useState(getCurrentMonthKey())
    const [data, setData] = useState<any | null>(null)
    const [busyId, setBusyId] = useState<number | null>(null)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const [showModal, setShowModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [form, setForm] = useState({
        scopeType: 'USER' as 'USER' | 'BRANCH',
        userId: '',
        branchId: '',
        targetAmount: '50000000',
        baseRatePct: '0.75',
        acceleratorRatePct: '1.5',
        basis: 'COLLECTED' as 'COLLECTED' | 'INVOICED'
    })

    const loadData = useCallback(async (mKey = monthKey) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/commissions?monthKey=${encodeURIComponent(mKey)}`, { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) {
                setData(json)
                if (!form.branchId && json.branches?.[0]?.id) {
                    setForm(prev => ({ ...prev, branchId: String(json.branches[0].id) }))
                }
                if (!form.userId && json.users?.[0]?.id) {
                    setForm(prev => ({ ...prev, userId: String(json.users[0].id) }))
                }
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }, [monthKey, form.branchId, form.userId])

    useEffect(() => {
        loadData(monthKey)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [monthKey])

    const handleSaveTarget = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setBanner(null)
        try {
            const res = await fetch('/api/commissions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'UPSERT_TARGET',
                    monthKey,
                    ...form
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل حفظ الهدف')
            setShowModal(false)
            setBanner({ type: 'success', text: `تم اعتماد هدف المبيعات (${json.targetName}) لشهر ${monthKey} بنجاح.` })
            await loadData(monthKey)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setSaving(false)
        }
    }

    const handlePostCommission = async (target: any) => {
        setBusyId(target.id)
        setBanner(null)
        try {
            const res = await fetch('/api/commissions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'POST_COMMISSION_GL',
                    targetId: target.id,
                    paymentChannel: 'ACCRUED'
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل ترحيل العمولة')
            setBanner({
                type: 'success',
                text: `تم ترحيل عمولة (${target.targetName}) بمبلغ ${Math.round(target.totalCommission).toLocaleString()} ${data?.currencySymbol || 'ج.س'} إلى الأستاذ العام (#JV-${String(json.entry?.entryNumber || 0).padStart(5, '0')}) — حساب 5230 / 2140!`
            })
            await loadData(monthKey)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteTarget = async (target: any) => {
        if (!confirm(`حذف هدف المبيعات (${target.targetName})؟`)) return
        setBusyId(target.id)
        try {
            const res = await fetch(`/api/commissions?id=${target.id}`, { method: 'DELETE' })
            if (res.ok) await loadData(monthKey)
        } finally {
            setBusyId(null)
        }
    }

    const handleExportCsv = () => {
        if (!data?.targets) return
        downloadExcelCsv(
            `mizan-sd-commissions-${monthKey}`,
            ['المندوب / الفرع', 'النوع', 'أساس الاحتساب', 'المستهدف', 'المبيعات المحصّلة', 'نسبة الإنجاز %', 'العمولة الأساسية', 'مكافأة المضاعف', 'إجمالي العمولة', 'الحالة'],
            data.targets.map((t: any) => [
                t.targetName,
                t.scopeType === 'BRANCH' ? 'فرع' : 'مندوب',
                t.basis === 'COLLECTED' ? 'التحصيل الفعلي' : 'الفوترة',
                t.targetAmount,
                t.collectedSales,
                t.achievementPct,
                t.baseCommission,
                t.acceleratorBonus,
                t.totalCommission,
                t.status === 'PAID' ? `مرحّل #JV-${t.postedJournalNumber}` : 'مستحق'
            ])
        )
    }

    const cur = data?.currencySymbol || 'ج.س'
    const summary = data?.summary || {}

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-amber-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                            <Award size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مستهدفات المبيعات والعمولات التحفيزية (SAP SD Commissions)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                عمولات شرائحية مرتبطة بالتحصيل النقدي والبنكي الفعلي مع مضاعف تجاوز الهدف (Accelerator) وترحيل آلي لحساب 5230.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <input
                            type="month"
                            value={monthKey}
                            onChange={e => setMonthKey(e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-slate-800 outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => setShowModal(true)}
                            className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1 shadow-xs"
                        >
                            <Plus size={14} />
                            <span>هدف جديد</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                        >
                            <Download size={13} />
                            <span>Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => loadData(monthKey)}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                        >
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </button>
                    </div>
                </div>

                {banner && (
                    <div
                        className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            {banner.type === 'success' ? (
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                            إغلاق
                        </button>
                    </div>
                )}

                {/* 4 Compact Executive KPI Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>إجمالي المستهدف ({monthKey})</span>
                            <Target size={13} className="text-indigo-600" />
                        </div>
                        <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                            {(summary.totalTargetAmount || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-500">{summary.targetsCount || 0} خطط مستهدفات نشطة</div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>المبيعات المحصّلة فعلياً</span>
                            <TrendingUp size={13} className="text-emerald-600" />
                        </div>
                        <div className="text-base font-black font-mono text-emerald-800 mt-0.5 leading-tight">
                            {(summary.totalCollectedAll || 0).toLocaleString()} <span className="text-[10px] font-sans text-emerald-600">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-500 truncate">
                            كفاءة التحصيل: <strong className="font-mono text-emerald-700">{summary.collectionEfficiencyPct || 0}%</strong> من {(summary.totalInvoicedAll || 0).toLocaleString()}
                        </div>
                    </div>

                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                            <span>إجمالي العمولات المستحقة</span>
                            <Zap size={13} className="text-amber-600" />
                        </div>
                        <div className="text-base font-black font-mono text-amber-950 mt-0.5 leading-tight">
                            {(summary.totalAccruedCommission || 0).toLocaleString()} <span className="text-[10px] font-sans text-amber-700">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-amber-800 truncate">شاملة مكافآت تجاوز الهدف (Accelerator)</div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>المرحّل للأستاذ العام (5230)</span>
                            <BookOpen size={13} className="text-blue-600" />
                        </div>
                        <div className="text-base font-black font-mono text-blue-900 mt-0.5 leading-tight">
                            {(summary.totalPostedCommission || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">{cur}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-500">قيد مزدوج آلي (5230 / 2140)</div>
                    </div>
                </div>

                {/* Split 12-Col Workbench: Targets Table + Sales Leaderboard */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                    {/* Right: Tiered Targets & Commission Posting Table */}
                    <div className="lg:col-span-8 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                        <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
                            <h2 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                <Target size={14} className="text-amber-600" />
                                <span>جدول المستهدفات واحتساب العمولات الشرائحية ({data?.targets?.length || 0})</span>
                            </h2>
                            <span className="text-[10px] font-bold text-slate-500">الشهر: {monthKey}</span>
                        </div>

                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0">
                                    <tr>
                                        <th className="p-2.5">المندوب / الفرع</th>
                                        <th className="p-2.5 text-center">الإنجاز (محصّل / هدف)</th>
                                        <th className="p-2.5 text-center">الشرائح</th>
                                        <th className="p-2.5 text-center">العمولة المستحقة</th>
                                        <th className="p-2.5 text-center">ترحيل المحاسبة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {loading && !data ? (
                                        <tr>
                                            <td colSpan={5} className="py-12 text-center text-slate-400">جاري التحميل...</td>
                                        </tr>
                                    ) : (data?.targets || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="py-12 text-center text-slate-400">
                                                لا توجد مستهدفات مسجلة لشهر {monthKey}. اضغط «هدف جديد» لإضافة خطة عمولات.
                                            </td>
                                        </tr>
                                    ) : (
                                        data.targets.map((t: any) => {
                                            const hit100 = t.achievementPct >= 100
                                            return (
                                                <tr key={t.id} className="hover:bg-slate-50/80">
                                                    <td className="p-2.5">
                                                        <div className="font-black text-slate-900 flex items-center gap-1.5">
                                                            {t.scopeType === 'BRANCH' ? (
                                                                <Building2 size={13} className="text-indigo-600 shrink-0" />
                                                            ) : (
                                                                <User size={13} className="text-amber-600 shrink-0" />
                                                            )}
                                                            <span>{t.targetName}</span>
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                                                            {t.basis === 'COLLECTED' ? 'أساس التحصيل الفعلي' : 'أساس الفوترة'} • {t.invoicesCount} فاتورة
                                                        </div>
                                                    </td>
                                                    <td className="p-2.5 w-48">
                                                        <div className="flex items-center justify-between text-[10px] font-mono font-bold mb-1">
                                                            <span className={hit100 ? 'text-emerald-700 font-black' : 'text-slate-700'}>
                                                                {t.achievementPct}%
                                                            </span>
                                                            <span className="text-slate-500">
                                                                {t.eligibleAmount.toLocaleString()} / {t.targetAmount.toLocaleString()}
                                                            </span>
                                                        </div>
                                                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                                            <div
                                                                className={`h-full transition-all ${hit100 ? 'bg-emerald-600' : 'bg-amber-500'}`}
                                                                style={{ width: `${Math.min(100, t.achievementPct)}%` }}
                                                            />
                                                        </div>
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono text-[10px]">
                                                        <div className="font-bold text-slate-700">أساسي: {t.baseRatePct}%</div>
                                                        <div className="text-emerald-700 font-black">فائض: {t.acceleratorRatePct}%</div>
                                                    </td>
                                                    <td className="p-2.5 text-center font-mono">
                                                        <div className="text-sm font-black text-amber-900">
                                                            {t.totalCommission.toLocaleString()} {cur}
                                                        </div>
                                                        {t.acceleratorBonus > 0 && (
                                                            <div className="text-[10px] font-bold text-emerald-700">
                                                                +{t.acceleratorBonus.toLocaleString()} مكافأة تجاوز
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="p-2.5 text-center">
                                                        {t.status === 'PAID' ? (
                                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10.5px] font-mono font-black">
                                                                <CheckCircle2 size={12} />
                                                                <span>#JV-{String(t.postedJournalNumber || 0).padStart(5, '0')}</span>
                                                            </span>
                                                        ) : (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    disabled={busyId === t.id || t.totalCommission <= 0}
                                                                    onClick={() => handlePostCommission(t)}
                                                                    className="px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-[10.5px] font-black flex items-center gap-1"
                                                                >
                                                                    {busyId === t.id ? (
                                                                        <Loader2 size={11} className="animate-spin" />
                                                                    ) : (
                                                                        <BookOpen size={11} />
                                                                    )}
                                                                    <span>ترحيل 5230</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteTarget(t)}
                                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                                                    title="حذف الهدف"
                                                                >
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Left: Sales Leaderboard */}
                    <div className="lg:col-span-4 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                        <div className="shrink-0 px-3.5 py-2 bg-amber-50/60 border-b border-amber-200 flex items-center justify-between">
                            <h2 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                                <Trophy size={14} className="text-amber-600" />
                                <span>لوحة شرف المبيعات والتحصيل</span>
                            </h2>
                            <span className="text-[10px] font-bold text-amber-800">ترتيب التحصيل النقدي</span>
                        </div>
                        <div className="flex-1 min-h-0 divide-y divide-gray-100 overflow-y-auto custom-scrollbar">
                            {(data?.leaderboard || []).map((row: any, idx: number) => (
                                <div key={row.key} className="p-3 flex items-center justify-between gap-2 hover:bg-slate-50">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                                                idx === 0
                                                    ? 'bg-amber-400 text-amber-950'
                                                    : idx === 1
                                                    ? 'bg-slate-300 text-slate-900'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {idx + 1}
                                        </span>
                                        <div className="min-w-0">
                                            <div className="text-xs font-black text-slate-900 truncate">{row.name}</div>
                                            <div className="text-[10px] text-slate-500 font-bold">
                                                {row.scopeType === 'BRANCH' ? 'فرع' : 'مندوب مبيعات'} • {row.invoicesCount} فاتورة ({row.collectionPct}% تحصيل)
                                            </div>
                                        </div>
                                    </div>
                                    <div className="text-left font-mono shrink-0">
                                        <div className="text-xs font-black text-emerald-800">{row.collected.toLocaleString()}</div>
                                        <div className="text-[10px] text-slate-400">{cur}</div>
                                    </div>
                                </div>
                            ))}
                            {(data?.leaderboard || []).length === 0 && (
                                <div className="py-12 text-center text-xs text-slate-400">لا توجد مبيعات مسجلة لهذا الشهر.</div>
                            )}
                        </div>
                    </div>
                </div>

            {/* New Target Modal */}
            {showModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <form
                        onSubmit={handleSaveTarget}
                        className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-5 shadow-2xl space-y-3.5"
                    >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                            <h3 className="text-sm font-black text-slate-900">إضافة مستهدف مبيعات وعمولة ({monthKey})</h3>
                            <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">نطاق الهدف</label>
                                <select
                                    value={form.scopeType}
                                    onChange={e => setForm(p => ({ ...p, scopeType: e.target.value as any }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-bold bg-white"
                                >
                                    <option value="USER">مندوب مبيعات / موظف</option>
                                    <option value="BRANCH">فرع كامل</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">أساس الاستحقاق</label>
                                <select
                                    value={form.basis}
                                    onChange={e => setForm(p => ({ ...p, basis: e.target.value as any }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-bold bg-white"
                                >
                                    <option value="COLLECTED">التحصيل الفعلي (موصى به)</option>
                                    <option value="INVOICED">إجمالي الفواتير</option>
                                </select>
                            </div>
                        </div>

                        {form.scopeType === 'USER' ? (
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">المندوب / المستخدم *</label>
                                <select
                                    value={form.userId}
                                    onChange={e => setForm(p => ({ ...p, userId: e.target.value }))}
                                    required
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-bold bg-white"
                                >
                                    {(data?.users || []).map((u: any) => (
                                        <option key={u.id} value={u.id}>
                                            {u.fullName || u.username} (@{u.username})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : (
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">الفرع المستهدف *</label>
                                <select
                                    value={form.branchId}
                                    onChange={e => setForm(p => ({ ...p, branchId: e.target.value }))}
                                    required
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-bold bg-white"
                                >
                                    {(data?.branches || []).map((b: any) => (
                                        <option key={b.id} value={b.id}>
                                            {b.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-1">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">الهدف ({cur})</label>
                                <input
                                    type="number"
                                    required
                                    value={form.targetAmount}
                                    onChange={e => setForm(p => ({ ...p, targetAmount: e.target.value }))}
                                    className="w-full h-9 px-2 rounded-xl border border-gray-300 text-xs font-mono font-bold"
                                />
                            </div>
                            <div className="col-span-1">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">العمولة %</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={form.baseRatePct}
                                    onChange={e => setForm(p => ({ ...p, baseRatePct: e.target.value }))}
                                    className="w-full h-9 px-2 rounded-xl border border-gray-300 text-xs font-mono font-bold"
                                />
                            </div>
                            <div className="col-span-1">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">المضاعف %</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={form.acceleratorRatePct}
                                    onChange={e => setForm(p => ({ ...p, acceleratorRatePct: e.target.value }))}
                                    className="w-full h-9 px-2 rounded-xl border border-gray-300 text-xs font-mono font-bold text-emerald-700"
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setShowModal(false)}
                                className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-slate-700"
                            >
                                إلغاء
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5"
                            >
                                {saving && <Loader2 size={13} className="animate-spin" />}
                                <span>حفظ الهدف</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </WorkspaceShell>
    )
}
