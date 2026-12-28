'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { useTenant } from '@/components/TenantProvider'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Briefcase,
    Plus,
    RefreshCw,
    Download,
    Search,
    CheckCircle2,
    AlertTriangle,
    Clock,
    Trash2,
    X,
    ArrowLeft,
    Loader2,
    Layers,
    Shield,
    TrendingUp
} from 'lucide-react'

const CONTRACT_STATUS_META: Record<string, { label: string; badge: string }> = {
    DRAFT: { label: 'مسودة', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
    ACTIVE: { label: 'نشط قيد التوريد', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    ON_HOLD: { label: 'موقوف مؤقتاً', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    COMPLETED: { label: 'مكتمل ومقفَل', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    CANCELLED: { label: 'ملغى', badge: 'bg-rose-50 text-rose-700 border-rose-200' }
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
    SUPPLY: 'عقد توريد مواد',
    TENDER: 'مناقصة شركات/حكومية',
    TURNKEY: 'تصنيع وتوريد متكامل'
}

const MS_STATUS_META: Record<string, { label: string; badge: string; next?: { status: string; btn: string } }> = {
    PENDING: { label: 'قيد التجهيز', badge: 'bg-slate-100 text-slate-700 border-slate-200', next: { status: 'DELIVERED', btn: 'تأكيد التوريد' } },
    DELIVERED: { label: 'تم التوريد', badge: 'bg-sky-50 text-sky-800 border-sky-200', next: { status: 'BILLED', btn: 'إصدار مستخلص' } },
    BILLED: { label: 'مفوترة', badge: 'bg-amber-50 text-amber-800 border-amber-200', next: { status: 'COLLECTED', btn: 'تسجيل التحصيل' } },
    COLLECTED: { label: 'محصّلة ✓', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
}

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function ProjectsAndContractsPage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'

    const [loading, setLoading] = useState(true)
    const [contracts, setContracts] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [selectedId, setSelectedId] = useState<number | null>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const [busyMsId, setBusyMsId] = useState<number | null>(null)

    // Create Contract Modal
    const [showNewContract, setShowNewContract] = useState(false)
    const [savingContract, setSavingContract] = useState(false)
    const [contractForm, setContractForm] = useState({
        title: '',
        customerId: '',
        customerName: '',
        contractType: 'SUPPLY',
        contractValue: '',
        budgetedCost: '',
        retentionPct: '5',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
        managerName: '',
        notes: ''
    })

    // Add Milestone Modal
    const [showNewMs, setShowNewMs] = useState(false)
    const [savingMs, setSavingMs] = useState(false)
    const [msForm, setMsForm] = useState({
        title: '',
        weightPct: '25',
        amount: '',
        actualCost: '0',
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
    })

    const loadAll = async (keepSelectedId?: number) => {
        setLoading(true)
        try {
            const res = await fetch('/api/projects', { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                const list = Array.isArray(data.contracts) ? data.contracts : []
                setContracts(list)
                setCustomers(Array.isArray(data.customers) ? data.customers : [])
                setSummary(data.summary || {})
                if (keepSelectedId) {
                    setSelectedId(keepSelectedId)
                } else if (list.length > 0 && !list.some((c: any) => c.id === selectedId)) {
                    setSelectedId(list[0].id)
                }
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredContracts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return contracts.filter(c => {
            if (statusFilter !== 'ALL' && c.status !== statusFilter) return false
            if (!q) return true
            return (
                String(c.title || '').toLowerCase().includes(q) ||
                String(c.customerName || '').toLowerCase().includes(q) ||
                String(c.code || '').toLowerCase().includes(q) ||
                `prj-${String(c.contractNumber).padStart(4, '0')}`.includes(q)
            )
        })
    }, [contracts, searchQuery, statusFilter])

    const selected = useMemo(
        () => contracts.find(c => c.id === selectedId) || filteredContracts[0] || null,
        [contracts, filteredContracts, selectedId]
    )

    const handleCreateContract = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!contractForm.title.trim() || !contractForm.customerName.trim()) return
        setSavingContract(true)
        setToast(null)
        try {
            const res = await fetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...contractForm,
                    customerId: contractForm.customerId ? Number(contractForm.customerId) : null,
                    contractValue: Number(contractForm.contractValue) || 0,
                    budgetedCost: Number(contractForm.budgetedCost) || 0,
                    retentionPct: Number(contractForm.retentionPct) || 5
                })
            })
            const data = await res.json()
            if (res.ok && data.contract) {
                setShowNewContract(false)
                setContractForm({
                    title: '',
                    customerId: '',
                    customerName: '',
                    contractType: 'SUPPLY',
                    contractValue: '',
                    budgetedCost: '',
                    retentionPct: '5',
                    startDate: new Date().toISOString().slice(0, 10),
                    endDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
                    managerName: '',
                    notes: ''
                })
                setToast({ type: 'success', text: `تم تسجيل العقد #PRJ-${String(data.contract.contractNumber).padStart(4, '0')} وتوليد 3 مراحل WBS قياسية.` })
                await loadAll(data.contract.id)
            } else {
                setToast({ type: 'error', text: data.error || 'تعذر إنشاء العقد' })
            }
        } finally {
            setSavingContract(false)
        }
    }

    const handleAdvanceMilestone = async (contract: any, ms: any, nextStatus: string) => {
        setBusyMsId(ms.id)
        setToast(null)
        try {
            const defaultCost = ms.actualCost > 0
                ? ms.actualCost
                : Math.round((contract.budgetedCost || 0) * ((ms.weightPct || 25) / 100))
            const res = await fetch(`/api/projects/${contract.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'UPDATE_MILESTONE',
                    milestoneId: ms.id,
                    status: nextStatus,
                    actualCost: nextStatus === 'DELIVERED' || nextStatus === 'BILLED' || nextStatus === 'COLLECTED' ? defaultCost : ms.actualCost
                })
            })
            const data = await res.json()
            if (res.ok) {
                setToast({
                    type: 'success',
                    text: `تم تحديث مرحلة «${ms.title}» ← ${MS_STATUS_META[nextStatus]?.label || nextStatus} (إنجاز العقد: ${data.contract.progressPct}%).`
                })
                await loadAll(contract.id)
            } else {
                setToast({ type: 'error', text: data.error || 'فشل تحديث المرحلة' })
            }
        } finally {
            setBusyMsId(null)
        }
    }

    const handleAddMilestone = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selected || !msForm.title.trim()) return
        setSavingMs(true)
        try {
            const res = await fetch(`/api/projects/${selected.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'ADD_MILESTONE',
                    title: msForm.title.trim(),
                    weightPct: Number(msForm.weightPct) || 0,
                    amount: Number(msForm.amount) || 0,
                    actualCost: Number(msForm.actualCost) || 0,
                    dueDate: msForm.dueDate || null
                })
            })
            if (res.ok) {
                setShowNewMs(false)
                setMsForm({ title: '', weightPct: '25', amount: '', actualCost: '0', dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10) })
                await loadAll(selected.id)
            }
        } finally {
            setSavingMs(false)
        }
    }

    const handleDeleteContract = async (c: any) => {
        if (!confirm(`حذف العقد #PRJ-${String(c.contractNumber).padStart(4, '0')} (${c.title})؟`)) return
        const res = await fetch(`/api/projects/${c.id}`, { method: 'DELETE' })
        if (res.ok) {
            setSelectedId(null)
            await loadAll()
        }
    }

    const handleExportCsv = () => {
        downloadExcelCsv(
            `العقود_والمشاريع_PS_${new Date().toISOString().slice(0, 10)}.csv`,
            ['رقم العقد', 'الكود', 'اسم المشروع/العقد', 'العميل', 'النوع', 'الحالة', 'قيمة العقد', 'التكلفة التقديرية', 'التكلفة الفعلية', 'المحصّل', 'نسبة الإنجاز %', 'الهامش %'],
            filteredContracts.map(c => [
                `PRJ-${String(c.contractNumber).padStart(4, '0')}`,
                c.code,
                c.title,
                c.customerName,
                CONTRACT_TYPE_LABELS[c.contractType] || c.contractType,
                CONTRACT_STATUS_META[c.status]?.label || c.status,
                c.contractValue,
                c.budgetedCost,
                c.actualCost,
                c.collectedAmount,
                c.progressPct,
                c.marginPct
            ])
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-cyan-50 border border-cyan-200 text-cyan-800 flex items-center justify-center shrink-0">
                            <Briefcase className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                إدارة المشاريع وعقود التوريد الكبرى (SAP PS — Project Costing)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                تتبع مراحل التنفيذ والمستخلصات (WBS)، التكلفة التقديرية مقابل الفعلية، ضمان حسن الأداء، وربحية كل عقد
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => loadAll(selected?.id)} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                        <Button size="sm" onClick={() => setShowNewContract(true)} className="h-8 px-3 text-xs">
                            <Plus className="w-3.5 h-3.5 ml-1" />
                            عقد / مشروع جديد
                        </Button>
                    </div>
                </div>

                {toast && (
                    <div className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                        toast.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}>
                        <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            {toast.text}
                        </span>
                        <button onClick={() => setToast(null)}><X className="w-3.5 h-3.5" /></button>
                    </div>
                )}

                {/* 5 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-5 gap-2">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">العقود النشطة / الكل</span>
                        <span className="text-base font-black text-slate-900 font-mono">{summary.activeCount || 0} / {summary.total || 0}</span>
                    </div>
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">محفظة العقود</span>
                        <span className="text-sm font-black text-blue-900 font-mono">{fmt(summary.totalContractValue)} {cur}</span>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">المحصّل الفعلي</span>
                        <span className="text-sm font-black text-emerald-900 font-mono">{fmt(summary.totalCollected)} {cur}</span>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-800">التكلفة المنفقة</span>
                        <span className="text-sm font-black text-amber-900 font-mono">{fmt(summary.totalActualCost)} {cur}</span>
                    </div>
                    <div className="bg-cyan-50/70 border border-cyan-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-cyan-900">متوسط الإنجاز / الهامش</span>
                        <span className="text-sm font-black text-cyan-950 font-mono">{summary.avgProgressPct || 0}% • {summary.overallMarginPct || 0}%</span>
                    </div>
                </div>

                {/* Split Master-Detail Workbench (Zero Outer Scroll) */}
                <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 overflow-hidden">
                    {/* Right Master Panel (5 cols) */}
                    <div className="col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                        <div className="shrink-0 p-2 border-b border-slate-100 bg-slate-50/60 space-y-1.5">
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    placeholder="بحث برقم العقد، المشروع، أو العميل..."
                                    className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                                />
                            </div>
                            <div className="flex items-center gap-1">
                                {[
                                    { k: 'ALL', l: 'الكل' },
                                    { k: 'ACTIVE', l: 'نشط' },
                                    { k: 'COMPLETED', l: 'مكتمل' }
                                ].map(f => (
                                    <button
                                        key={f.k}
                                        onClick={() => setStatusFilter(f.k)}
                                        className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                                            statusFilter === f.k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                                        }`}
                                    >
                                        {f.l}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
                            {loading ? (
                                <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
                                    <Loader2 className="w-4 h-4 animate-spin" /> جاري التحميل...
                                </div>
                            ) : filteredContracts.length === 0 ? (
                                <div className="p-8 text-center text-xs text-slate-400">لا توجد عقود مطابقة</div>
                            ) : (
                                filteredContracts.map(c => {
                                    const st = CONTRACT_STATUS_META[c.status] || CONTRACT_STATUS_META.ACTIVE
                                    const isSel = selected?.id === c.id
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => setSelectedId(c.id)}
                                            className={`w-full text-right p-2.5 transition-all block ${
                                                isSel ? 'bg-blue-50/70 border-r-4 border-r-blue-700' : 'hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-1.5">
                                                <span className="font-mono text-[11px] font-black text-blue-800">
                                                    #PRJ-{String(c.contractNumber).padStart(4, '0')}
                                                </span>
                                                <span className={`px-1.5 py-0.5 rounded-full border text-[9.5px] font-bold ${st.badge}`}>
                                                    {st.label}
                                                </span>
                                            </div>
                                            <div className="font-black text-xs text-slate-900 mt-0.5 line-clamp-1">{c.title}</div>
                                            <div className="text-[10.5px] text-slate-500 flex items-center justify-between mt-0.5">
                                                <span className="truncate">{c.customerName}</span>
                                                <span className="font-mono font-bold text-slate-800 shrink-0">{fmt(c.contractValue)} {cur}</span>
                                            </div>
                                            <div className="mt-1.5 flex items-center gap-2">
                                                <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${c.progressPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'}`}
                                                        style={{ width: `${Math.min(100, c.progressPct || 0)}%` }}
                                                    />
                                                </div>
                                                <span className="text-[10px] font-mono font-black text-slate-700">{c.progressPct || 0}%</span>
                                                {c.isNearDeadline && (
                                                    <span className="text-[9.5px] font-bold text-amber-700 flex items-center gap-0.5">
                                                        <Clock className="w-3 h-3" /> قريب الانتهاء
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    )
                                })
                            )}
                        </div>
                    </div>

                    {/* Left Detail & WBS Milestones Panel (7 cols) */}
                    <div className="col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                        {!selected ? (
                            <div className="h-full flex items-center justify-center text-xs text-slate-400">
                                اختر عقداً من القائمة لاستعراض تفاصيله ومراحل التسليم والتحصيل (WBS)
                            </div>
                        ) : (
                            <>
                                {/* Contract Header + Scorecard */}
                                <div className="shrink-0 p-3 border-b border-slate-100 bg-slate-50/50 space-y-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-xs font-black text-blue-800">
                                                    #PRJ-{String(selected.contractNumber).padStart(4, '0')} ({selected.code})
                                                </span>
                                                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${(CONTRACT_STATUS_META[selected.status] || CONTRACT_STATUS_META.ACTIVE).badge}`}>
                                                    {(CONTRACT_STATUS_META[selected.status] || CONTRACT_STATUS_META.ACTIVE).label}
                                                </span>
                                                <span className="text-[10px] text-slate-500">{CONTRACT_TYPE_LABELS[selected.contractType] || selected.contractType}</span>
                                            </div>
                                            <h2 className="text-sm font-black text-slate-900 mt-0.5">{selected.title}</h2>
                                            <p className="text-[10.5px] text-slate-500">
                                                العميل: <strong className="text-slate-700">{selected.customerName}</strong> • مدير العقد: {selected.managerName || '-'}
                                                {selected.endDate && ` • التسليم النهائي: ${new Date(selected.endDate).toISOString().slice(0, 10)}`}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <Button size="sm" variant="secondary" onClick={() => setShowNewMs(true)} className="h-7 px-2 text-[11px]">
                                                <Plus className="w-3 h-3 ml-1" /> مرحلة WBS
                                            </Button>
                                            <button
                                                onClick={() => handleDeleteContract(selected)}
                                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                                                title="حذف العقد"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* 4 Mini Financial Metrics */}
                                    <div className="grid grid-cols-4 gap-2 text-[11px]">
                                        <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                            <div className="text-[10px] text-slate-500">قيمة العقد / المتبقي تحصيل</div>
                                            <div className="font-mono font-black text-slate-900">{fmt(selected.contractValue)}</div>
                                            <div className="text-[9.5px] text-amber-700 font-bold">متبقي: {fmt(selected.remainingToCollect)}</div>
                                        </div>
                                        <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                            <div className="text-[10px] text-slate-500">التكلفة التقديرية / الفعلية</div>
                                            <div className="font-mono font-black text-slate-900">{fmt(selected.budgetedCost)}</div>
                                            <div className={`text-[9.5px] font-bold ${selected.isOverBudget ? 'text-rose-600' : 'text-emerald-700'}`}>
                                                فعلي: {fmt(selected.actualCost)}
                                            </div>
                                        </div>
                                        <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                            <div className="text-[10px] text-slate-500 flex items-center gap-1"><TrendingUp className="w-3 h-3 text-emerald-600" /> الربح والهامش</div>
                                            <div className="font-mono font-black text-emerald-800">{fmt(selected.expectedProfit)}</div>
                                            <div className="text-[9.5px] text-emerald-700 font-bold">هامش متوقع: {selected.marginPct}%</div>
                                        </div>
                                        <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                            <div className="text-[10px] text-slate-500 flex items-center gap-1"><Shield className="w-3 h-3 text-indigo-600" /> ضمان حسن الأداء</div>
                                            <div className="font-mono font-black text-indigo-900">{fmt(selected.retentionAmount)}</div>
                                            <div className="text-[9.5px] text-indigo-700 font-bold">نسبة محجوز: {selected.retentionPct}%</div>
                                        </div>
                                    </div>
                                </div>

                                {/* WBS Milestones Table */}
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right text-xs">
                                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                            <tr>
                                                <th className="py-2 px-3 font-bold">المرحلة / المستخلص (WBS)</th>
                                                <th className="py-2 px-2 font-bold text-center">الوزن</th>
                                                <th className="py-2 px-2 font-bold text-center">قيمة المستخلص</th>
                                                <th className="py-2 px-2 font-bold text-center">التكلفة الفعلية</th>
                                                <th className="py-2 px-2 font-bold text-center">الحالة</th>
                                                <th className="py-2 px-3 font-bold text-center">إجراء فوري</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {(selected.milestones || []).map((ms: any) => {
                                                const st = MS_STATUS_META[ms.status] || MS_STATUS_META.PENDING
                                                return (
                                                    <tr key={ms.id} className="hover:bg-slate-50/80">
                                                        <td className="py-2 px-3">
                                                            <div className="font-bold text-slate-900">{ms.title}</div>
                                                            {ms.dueDate && (
                                                                <div className="text-[10px] font-mono text-slate-400">
                                                                    موعد: {new Date(ms.dueDate).toISOString().slice(0, 10)}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">{ms.weightPct}%</td>
                                                        <td className="py-2 px-2 text-center font-mono font-black text-slate-900">{fmt(ms.amount)}</td>
                                                        <td className="py-2 px-2 text-center font-mono text-slate-600">{fmt(ms.actualCost)}</td>
                                                        <td className="py-2 px-2 text-center">
                                                            <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.badge}`}>
                                                                {st.label}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-3 text-center">
                                                            {st.next ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={busyMsId === ms.id}
                                                                    onClick={() => handleAdvanceMilestone(selected, ms, st.next!.status)}
                                                                    className="px-2.5 py-1 rounded-md text-[10.5px] font-bold bg-blue-600 text-white hover:bg-blue-700 inline-flex items-center gap-1 disabled:opacity-50"
                                                                >
                                                                    <span>{st.next.btn}</span>
                                                                    <ArrowLeft className="w-3 h-3" />
                                                                </button>
                                                            ) : (
                                                                <span className="text-[10.5px] font-bold text-emerald-700">مكتمل ✓</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* MODAL 1: New Contract */}
            {showNewContract && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <form onSubmit={handleCreateContract} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <Briefcase className="w-4 h-4 text-cyan-700" />
                                تسجيل عقد توريد / مشروع جديد (SAP PS)
                            </h2>
                            <button type="button" onClick={() => setShowNewContract(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-4 space-y-2.5 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اسم العقد أو المشروع *</label>
                                <Input value={contractForm.title} onChange={e => setContractForm({ ...contractForm, title: e.target.value })} placeholder="مثال: توريد حديد تسليح — برج النيل الإداري" required className="h-8 text-xs" />
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">العميل / الجهة المالكة *</label>
                                    <select
                                        value={contractForm.customerId}
                                        onChange={e => {
                                            const c = customers.find(x => String(x.id) === e.target.value)
                                            setContractForm({ ...contractForm, customerId: e.target.value, customerName: c ? c.name : contractForm.customerName })
                                        }}
                                        className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                    >
                                        <option value="">-- اختيار عميل مسجل --</option>
                                        {customers.map(c => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">أو كتابة اسم الجهة *</label>
                                    <Input value={contractForm.customerName} onChange={e => setContractForm({ ...contractForm, customerName: e.target.value })} required placeholder="اسم العميل / المقاول" className="h-8 text-xs" />
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">قيمة العقد ({cur}) *</label>
                                    <Input type="number" min="0" value={contractForm.contractValue} onChange={e => setContractForm({ ...contractForm, contractValue: e.target.value })} required className="h-8 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التكلفة التقديرية ({cur})</label>
                                    <Input type="number" min="0" value={contractForm.budgetedCost} onChange={e => setContractForm({ ...contractForm, budgetedCost: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ضمان حسن الأداء %</label>
                                    <Input type="number" min="0" max="50" value={contractForm.retentionPct} onChange={e => setContractForm({ ...contractForm, retentionPct: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">نوع العقد</label>
                                    <select value={contractForm.contractType} onChange={e => setContractForm({ ...contractForm, contractType: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                        <option value="SUPPLY">عقد توريد مواد</option>
                                        <option value="TENDER">مناقصة كبرى</option>
                                        <option value="TURNKEY">تصنيع وتوريد</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ البدء</label>
                                    <Input type="date" value={contractForm.startDate} onChange={e => setContractForm({ ...contractForm, startDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التسليم النهائي</label>
                                    <Input type="date" value={contractForm.endDate} onChange={e => setContractForm({ ...contractForm, endDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowNewContract(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingContract}>{savingContract ? 'جاري الحفظ...' : 'حفظ العقد وتوليد المراحل'}</Button>
                            </div>
                        </div>
                    </form>
                </div>
            )}

            {/* MODAL 2: Add WBS Milestone */}
            {showNewMs && selected && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <form onSubmit={handleAddMilestone} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <Layers className="w-4 h-4 text-blue-700" />
                                إضافة مرحلة توريد/مستخلص (WBS)
                            </h2>
                            <button type="button" onClick={() => setShowNewMs(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-4 space-y-2.5 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">وصف المرحلة / الدفعة *</label>
                                <Input value={msForm.title} onChange={e => setMsForm({ ...msForm, title: e.target.value })} required placeholder="مثال: توريد الدفعة الرابعة — مواسير 3×6" className="h-8 text-xs" />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الوزن %</label>
                                    <Input type="number" min="1" max="100" value={msForm.weightPct} onChange={e => setMsForm({ ...msForm, weightPct: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">قيمة المستخلص</label>
                                    <Input type="number" min="0" value={msForm.amount} onChange={e => setMsForm({ ...msForm, amount: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ الاستحقاق</label>
                                    <Input type="date" value={msForm.dueDate} onChange={e => setMsForm({ ...msForm, dueDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowNewMs(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingMs}>{savingMs ? 'جاري الإضافة...' : 'إضافة المرحلة'}</Button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
