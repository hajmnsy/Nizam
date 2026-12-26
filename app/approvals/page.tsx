'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import {
    ShieldCheck, CalendarDays, CreditCard, ClipboardCheck,
    Plus, RefreshCw, Check, Ban, Eye, ExternalLink, X,
    AlertTriangle, CheckCircle2, Clock, Save, Sparkles
} from 'lucide-react'
import { useState, useEffect, useCallback, useMemo } from 'react'

type CenterTab = 'REQUESTS' | 'LEAVES' | 'CREDIT_CONTROL' | 'MM_3WAY'

const TYPE_META: Record<string, { label: string; cls: string }> = {
    CREDIT_LIMIT_OVERRIDE: { label: 'تجاوز سقف ائتمان', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
    BELOW_MIN_MARGIN_SALE: { label: 'سعر أقل من الحد', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
    PURCHASE_ORDER: { label: 'أمر شراء', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    LARGE_EXPENSE: { label: 'منصرف كبير', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
    GENERAL: { label: 'طلب إداري', cls: 'bg-slate-100 text-slate-800 border-slate-300' }
}

const STATUS_META: Record<string, { label: string; cls: string }> = {
    PENDING: { label: 'بانتظار الاعتماد', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
    APPROVED: { label: 'معتمد ✓', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
    EXECUTED: { label: 'نُفّذ تلقائياً ✓', cls: 'bg-blue-50 text-blue-800 border-blue-300' },
    REJECTED: { label: 'مرفوض', cls: 'bg-rose-50 text-rose-800 border-rose-300' }
}

const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US')

export default function ApprovalsAndCreditControlPage() {
    const [activeTab, setActiveTab] = useState<CenterTab>('REQUESTS')
    const [loading, setLoading] = useState(true)
    const [isAdmin, setIsAdmin] = useState(false)
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL')
    const [statusFilter, setStatusFilter] = useState<string>('ALL')

    const [requests, setRequests] = useState<any[]>([])
    const [pendingLeaves, setPendingLeaves] = useState<any[]>([])
    const [creditControl, setCreditControl] = useState<any[]>([])
    const [mm3WayMatch, setMm3WayMatch] = useState<any[]>([])
    const [counts, setCounts] = useState({
        pendingApprovals: 0,
        pendingLeaves: 0,
        exceededCreditCount: 0,
        mmVarianceCount: 0,
        totalActionItems: 0
    })

    const [busyId, setBusyId] = useState<string | null>(null)
    const [inspectRequest, setInspectRequest] = useState<any | null>(null)
    const [editingLimits, setEditingLimits] = useState<Record<number, string>>({})

    // Create General Approval Request Modal
    const [newModal, setNewModal] = useState({
        isOpen: false,
        type: 'LARGE_EXPENSE',
        priority: 'HIGH',
        title: '',
        amount: '',
        requesterNotes: ''
    })
    const [creating, setCreating] = useState(false)

    const fetchAll = useCallback(() => {
        setLoading(true)
        const params = new URLSearchParams()
        if (selectedBranchId && selectedBranchId !== 'ALL') params.set('branchId', selectedBranchId)
        if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter)

        fetch(`/api/approvals?${params.toString()}`, { cache: 'no-store' })
            .then(r => r.json())
            .then(data => {
                if (data && !data.error) {
                    setIsAdmin(Boolean(data.isAdmin))
                    setRequests(Array.isArray(data.requests) ? data.requests : [])
                    setPendingLeaves(Array.isArray(data.pendingLeaves) ? data.pendingLeaves : [])
                    setCreditControl(Array.isArray(data.creditControl) ? data.creditControl : [])
                    setMm3WayMatch(Array.isArray(data.mm3WayMatch) ? data.mm3WayMatch : [])
                    if (Array.isArray(data.branches)) setBranches(data.branches)
                    if (data.counts) setCounts(data.counts)
                }
            })
            .catch(err => console.error(err))
            .finally(() => setLoading(false))
    }, [selectedBranchId, statusFilter])

    useEffect(() => {
        fetchAll()
    }, [fetchAll])

    const handleReviewRequest = async (req: any, action: 'APPROVE_AND_EXECUTE' | 'APPROVE' | 'REJECT') => {
        let reviewNotes: string | null = null
        if (action === 'REJECT') {
            reviewNotes = prompt(`سبب رفض الطلب #APR-${String(req.requestNumber).padStart(4, '0')} (اختياري):`) ?? ''
        } else if (action === 'APPROVE_AND_EXECUTE') {
            if (
                !confirm(
                    `هل تؤكد اعتماد وتنفيذ الطلب #APR-${String(req.requestNumber).padStart(4, '0')} وإصدار الفاتورة وترحيلها محاسبياً الآن؟`
                )
            ) {
                return
            }
        }

        setBusyId(`req-${req.id}`)
        try {
            const res = await fetch(`/api/approvals/${req.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, reviewNotes })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setInspectRequest(null)
                fetchAll()
                if (data.createdSale?.id) {
                    alert(
                        `تم الاعتماد وإصدار الفاتورة #${data.createdSale.invoiceNumber || data.createdSale.id} بنجاح وإشعار الفرع!`
                    )
                }
            } else {
                alert(`${data.error || 'تعذر تنفيذ القرار'}${data.details ? `\n${data.details}` : ''}`)
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleLeaveDecision = async (leaveId: number, status: 'APPROVED' | 'REJECTED') => {
        setBusyId(`lv-${leaveId}`)
        try {
            const res = await fetch(`/api/hr/leaves/${leaveId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            })
            if (res.ok) fetchAll()
            else alert('تعذر تحديث طلب الإجازة')
        } finally {
            setBusyId(null)
        }
    }

    const handleSaveCreditLimit = async (cust: any) => {
        const raw = editingLimits[cust.id]
        const nextLimit = raw !== undefined ? parseFloat(raw) || 0 : cust.creditLimit
        setBusyId(`cl-${cust.id}`)
        try {
            const res = await fetch('/api/approvals/credit-limit', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ customerId: cust.id, creditLimit: nextLimit })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setEditingLimits(prev => {
                    const copy = { ...prev }
                    delete copy[cust.id]
                    return copy
                })
                fetchAll()
            } else {
                alert(data.error || 'تعذر تحديث سقف الائتمان')
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleCreateManualRequest = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newModal.title.trim()) return
        setCreating(true)
        try {
            const res = await fetch('/api/approvals', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: newModal.type,
                    priority: newModal.priority,
                    title: newModal.title.trim(),
                    amount: parseFloat(newModal.amount) || 0,
                    requesterNotes: newModal.requesterNotes.trim() || null
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setNewModal({ isOpen: false, type: 'LARGE_EXPENSE', priority: 'HIGH', title: '', amount: '', requesterNotes: '' })
                fetchAll()
            } else {
                alert(data.error || 'تعذر إرسال الطلب')
            }
        } finally {
            setCreating(false)
        }
    }

    const parsedInspectPayload = useMemo(() => {
        if (!inspectRequest?.payloadJson) return null
        try {
            return JSON.parse(inspectRequest.payloadJson)
        } catch {
            return null
        }
    }, [inspectRequest])

    const tabs: Array<{ id: CenterTab; label: string; icon: any; badge?: number; badgeColor?: string }> = [
        {
            id: 'REQUESTS',
            label: 'طلبات الاعتماد',
            icon: ShieldCheck,
            badge: counts.pendingApprovals,
            badgeColor: 'bg-rose-600 text-white'
        },
        {
            id: 'LEAVES',
            label: 'إجازات معلقة (HCM)',
            icon: CalendarDays,
            badge: counts.pendingLeaves,
            badgeColor: 'bg-amber-600 text-white'
        },
        {
            id: 'CREDIT_CONTROL',
            label: 'سقوف ائتمان العملاء (FD32)',
            icon: CreditCard,
            badge: counts.exceededCreditCount,
            badgeColor: 'bg-rose-600 text-white'
        },
        {
            id: 'MM_3WAY',
            label: 'مطابقة المشتريات (3-Way)',
            icon: ClipboardCheck,
            badge: counts.mmVarianceCount,
            badgeColor: 'bg-indigo-600 text-white'
        }
    ]

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. COMPACT TOP SAP WORKPLACE BAR */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {tabs.map(t => {
                            const Icon = t.icon
                            const active = activeTab === t.id
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setActiveTab(t.id)}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                                        active
                                            ? 'bg-blue-700 text-white shadow-2xs'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                >
                                    <Icon size={13} />
                                    <span>{t.label}</span>
                                    {(t.badge || 0) > 0 && (
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-black ${
                                                active ? 'bg-white text-blue-800' : t.badgeColor
                                            }`}
                                        >
                                            {t.badge}
                                        </span>
                                    )}
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        {activeTab === 'REQUESTS' && (
                            <select
                                value={statusFilter}
                                onChange={e => setStatusFilter(e.target.value)}
                                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل الحالات</option>
                                <option value="PENDING">بانتظار الاعتماد</option>
                                <option value="EXECUTED">نُفّذ تلقائياً</option>
                                <option value="APPROVED">معتمد</option>
                                <option value="REJECTED">مرفوض</option>
                            </select>
                        )}

                        {isAdmin && branches.length > 0 && (
                            <select
                                value={selectedBranchId}
                                onChange={e => setSelectedBranchId(e.target.value)}
                                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل الفروع</option>
                                {branches.map(b => (
                                    <option key={b.id} value={String(b.id)}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                        )}

                        <Button
                            size="sm"
                            onClick={() => setNewModal(p => ({ ...p, isOpen: true }))}
                            className="h-7 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold flex items-center gap-1"
                        >
                            <Plus size={13} />
                            <span>طلب اعتماد جديد</span>
                        </Button>

                        <button
                            type="button"
                            onClick={fetchAll}
                            className="h-7 w-7 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center"
                            title="تحديث"
                        >
                            <RefreshCw size={13} />
                        </button>
                    </div>
                </div>

                {/* 2. COMPACT EXECUTIVE STATUS BAR */}
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="font-bold text-slate-700 flex items-center gap-1">
                            <Clock size={13} className="text-amber-600" />
                            طلبات بانتظار القرار: <strong className="font-mono text-amber-800">{counts.pendingApprovals}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            إجازات معلقة: <strong className="font-mono text-blue-800">{counts.pendingLeaves}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            تنبيهات سقف الائتمان: <strong className="font-mono text-rose-700">{counts.exceededCreditCount}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            مشتريات تحت المطابقة: <strong className="font-mono text-indigo-800">{counts.mmVarianceCount}</strong>
                        </span>
                    </div>
                    <span className="text-[10.5px] font-bold text-slate-500 flex items-center gap-1">
                        <Sparkles size={12} className="text-blue-600" />
                        <span>مركز الرقابة التنفيذية الموحّد (SAP Approvals & FD32)</span>
                    </span>
                </div>

                {/* 3. MAIN CONTENT AREA */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    {/* TAB 1: APPROVAL REQUESTS */}
                    {activeTab === 'REQUESTS' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2 w-24">الرقم</th>
                                        <th className="py-1.5 px-2 w-32">النوع</th>
                                        <th className="py-1.5 px-2">العنوان والتفاصيل</th>
                                        <th className="py-1.5 px-2">الفرع / المرسل</th>
                                        <th className="py-1.5 px-2 text-left">المبلغ</th>
                                        <th className="py-1.5 px-2 text-center">الحالة</th>
                                        <th className="py-1.5 px-2 text-center w-52">القرار الإداري</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={7} className="py-10 text-center text-slate-400 font-bold">
                                                جاري تحميل طلبات الاعتماد...
                                            </td>
                                        </tr>
                                    ) : requests.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="py-10 text-center text-slate-500 font-bold">
                                                لا توجد طلبات اعتماد معلقة حالياً. أي فاتورة تتجاوز سقف ائتمان العميل أو الحد الأدنى للربح ستصل هنا فوراً للاعتماد بضغطة واحدة.
                                            </td>
                                        </tr>
                                    ) : (
                                        requests.map(req => {
                                            const tm = TYPE_META[req.type] || TYPE_META.GENERAL
                                            const sm = STATUS_META[req.status] || STATUS_META.PENDING
                                            const isPosSale =
                                                Boolean(req.payloadJson) &&
                                                (req.type === 'CREDIT_LIMIT_OVERRIDE' || req.type === 'BELOW_MIN_MARGIN_SALE')
                                            const isBusy = busyId === `req-${req.id}`
                                            return (
                                                <tr key={req.id} className="hover:bg-slate-50/80">
                                                    <td className="py-1.5 px-2 font-mono font-extrabold text-blue-700" dir="ltr">
                                                        APR-{String(req.requestNumber).padStart(4, '0')}
                                                    </td>
                                                    <td className="py-1.5 px-2 whitespace-nowrap">
                                                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${tm.cls}`}>
                                                            {tm.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-1.5 px-2">
                                                        <div className="font-extrabold text-slate-900">{req.title}</div>
                                                        {req.requesterNotes && (
                                                            <div className="text-[10.5px] text-blue-800 font-semibold mt-0.5">
                                                                ملاحظة المرسل: {req.requesterNotes}
                                                            </div>
                                                        )}
                                                        {req.reviewNotes && (
                                                            <div className="text-[10px] text-slate-500 mt-0.5">
                                                                قرار الإدارة: {req.reviewNotes}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-[10.5px]">
                                                        <div className="font-bold text-slate-800">{req.branch?.name || '—'}</div>
                                                        <div className="text-slate-500">
                                                            {req.requestedByName || 'مستخدم'} · {new Date(req.createdAt).toLocaleDateString('en-GB')}
                                                        </div>
                                                    </td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-black text-slate-900 whitespace-nowrap">
                                                        {req.amount > 0 ? `${fmt(req.amount)} ج.س` : '—'}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                                        <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${sm.cls}`}>
                                                            {sm.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-1.5 px-2">
                                                        <div className="flex items-center justify-center gap-1 flex-wrap">
                                                            {isPosSale && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setInspectRequest(req)}
                                                                    className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10.5px] font-bold flex items-center gap-0.5"
                                                                >
                                                                    <Eye size={11} />
                                                                    <span>معاينة</span>
                                                                </button>
                                                            )}
                                                            {req.status === 'PENDING' && isAdmin && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() =>
                                                                            handleReviewRequest(
                                                                                req,
                                                                                isPosSale ? 'APPROVE_AND_EXECUTE' : 'APPROVE'
                                                                            )
                                                                        }
                                                                        className="h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-extrabold flex items-center gap-0.5"
                                                                    >
                                                                        <Check size={11} />
                                                                        <span>{isPosSale ? 'اعتماد وإصدار' : 'اعتماد'}</span>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() => handleReviewRequest(req, 'REJECT')}
                                                                        className="h-6 px-2 rounded bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10.5px] font-bold flex items-center gap-0.5"
                                                                    >
                                                                        <Ban size={11} />
                                                                        <span>رفض</span>
                                                                    </button>
                                                                </>
                                                            )}
                                                            {req.resultSaleId && (
                                                                <Link
                                                                    href={`/sales/${req.resultSaleId}`}
                                                                    className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10.5px] font-bold flex items-center gap-1"
                                                                >
                                                                    <ExternalLink size={11} />
                                                                    <span>عرض الفاتورة</span>
                                                                </Link>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* TAB 2: PENDING HR LEAVES */}
                    {activeTab === 'LEAVES' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2">الموظف والفرع</th>
                                        <th className="py-1.5 px-2">نوع الإجازة</th>
                                        <th className="py-1.5 px-2">الفترة</th>
                                        <th className="py-1.5 px-2 text-center">المدة</th>
                                        <th className="py-1.5 px-2">السبب</th>
                                        <th className="py-1.5 px-2 text-center w-40">القرار</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {pendingLeaves.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="py-10 text-center text-slate-500 font-bold">
                                                لا توجد طلبات إجازات معلقة بانتظار الاعتماد.
                                            </td>
                                        </tr>
                                    ) : (
                                        pendingLeaves.map(lv => (
                                            <tr key={lv.id} className="hover:bg-slate-50/70">
                                                <td className="py-1.5 px-2">
                                                    <div className="font-extrabold text-slate-900">{lv.employee?.name}</div>
                                                    <div className="text-[10px] text-slate-500">{lv.branch?.name}</div>
                                                </td>
                                                <td className="py-1.5 px-2 font-bold text-blue-800">{lv.leaveType}</td>
                                                <td className="py-1.5 px-2 font-mono font-bold text-slate-700">
                                                    {lv.startDate} ⟵ {lv.endDate}
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono font-black">{lv.days} يوم</td>
                                                <td className="py-1.5 px-2 text-slate-600">{lv.reason || '—'}</td>
                                                <td className="py-1.5 px-2">
                                                    {isAdmin ? (
                                                        <div className="flex items-center justify-center gap-1">
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `lv-${lv.id}`}
                                                                onClick={() => handleLeaveDecision(lv.id, 'APPROVED')}
                                                                className="h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold"
                                                            >
                                                                اعتماد
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `lv-${lv.id}`}
                                                                onClick={() => handleLeaveDecision(lv.id, 'REJECTED')}
                                                                className="h-6 px-2.5 rounded bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[10.5px] font-bold"
                                                            >
                                                                رفض
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400 text-[10.5px]">بانتظار المدير</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* TAB 3: CUSTOMER CREDIT CONTROL (SAP FD32) */}
                    {activeTab === 'CREDIT_CONTROL' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2">العميل والفرع</th>
                                        <th className="py-1.5 px-2 text-left">المديونية الحالية</th>
                                        <th className="py-1.5 px-2 text-center w-52">سقف الائتمان المعتمد (ج.س)</th>
                                        <th className="py-1.5 px-2 text-left">المتاح للآجل</th>
                                        <th className="py-1.5 px-2 w-40">نسبة الاستهلاك</th>
                                        <th className="py-1.5 px-2 text-center">حالة المخاطر</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {creditControl.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="py-10 text-center text-slate-500 font-bold">
                                                لا يوجد عملاء مسجلون حالياً.
                                            </td>
                                        </tr>
                                    ) : (
                                        creditControl.map(c => {
                                            const draftVal = editingLimits[c.id] !== undefined ? editingLimits[c.id] : String(c.creditLimit || 0)
                                            const dirty = editingLimits[c.id] !== undefined && Number(editingLimits[c.id]) !== c.creditLimit
                                            const barPct = Math.min(100, Math.max(0, c.utilizationPct))
                                            return (
                                                <tr key={c.id} className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2">
                                                        <div className="font-extrabold text-slate-900">{c.name}</div>
                                                        <div className="text-[10px] text-slate-500">
                                                            {c.branchName} {c.phone ? `· ${c.phone}` : ''} ({c.openInvoicesCount} فاتورة آجلة)
                                                        </div>
                                                    </td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-black text-rose-700">
                                                        {fmt(c.currentDebtSDG)}
                                                    </td>
                                                    <td className="py-1.5 px-2">
                                                        {isAdmin ? (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    step="50000"
                                                                    value={draftVal}
                                                                    onChange={e =>
                                                                        setEditingLimits(prev => ({
                                                                            ...prev,
                                                                            [c.id]: e.target.value
                                                                        }))
                                                                    }
                                                                    className="w-28 h-7 px-2 rounded border border-slate-300 bg-white font-mono font-bold text-xs text-center outline-none focus:border-blue-600"
                                                                    title="0 = بدون سقف محدد (مفتوح)"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    disabled={!dirty || busyId === `cl-${c.id}`}
                                                                    onClick={() => handleSaveCreditLimit(c)}
                                                                    className={`h-7 px-2 rounded text-[10.5px] font-bold flex items-center gap-0.5 transition-colors ${
                                                                        dirty
                                                                            ? 'bg-blue-700 hover:bg-blue-800 text-white'
                                                                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                                                    }`}
                                                                >
                                                                    <Save size={11} />
                                                                    <span>حفظ</span>
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="text-center font-mono font-bold text-slate-800">
                                                                {c.creditLimit > 0 ? fmt(c.creditLimit) : 'مفتوح'}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-bold">
                                                        {c.availableCreditSDG === null ? (
                                                            <span className="text-slate-400">غير مقيد</span>
                                                        ) : c.availableCreditSDG < 0 ? (
                                                            <span className="text-rose-700 font-black">
                                                                تجاوز {fmt(Math.abs(c.availableCreditSDG))}
                                                            </span>
                                                        ) : (
                                                            <span className="text-emerald-700">{fmt(c.availableCreditSDG)}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-1.5 px-2">
                                                        {c.creditLimit > 0 ? (
                                                            <div className="space-y-0.5">
                                                                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                                                                    <div
                                                                        className={`h-full rounded-full ${
                                                                            c.riskStatus === 'EXCEEDED'
                                                                                ? 'bg-rose-600'
                                                                                : c.riskStatus === 'WARNING'
                                                                                ? 'bg-amber-500'
                                                                                : 'bg-emerald-600'
                                                                        }`}
                                                                        style={{ width: `${barPct}%` }}
                                                                    />
                                                                </div>
                                                                <div className="text-[10px] font-mono font-bold text-slate-600 text-left">
                                                                    {c.utilizationPct}%
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400">—</span>
                                                        )}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center">
                                                        <span
                                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                                                                c.riskStatus === 'EXCEEDED'
                                                                    ? 'bg-rose-50 text-rose-800 border-rose-300'
                                                                    : c.riskStatus === 'WARNING'
                                                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                                                    : c.riskStatus === 'OK'
                                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                                            }`}
                                                        >
                                                            {c.riskStatus === 'EXCEEDED' && <AlertTriangle size={10} />}
                                                            {c.riskStatus === 'OK' && <CheckCircle2 size={10} />}
                                                            {c.riskStatus === 'EXCEEDED'
                                                                ? 'متجاوز للسقف'
                                                                : c.riskStatus === 'WARNING'
                                                                ? 'قرب السقف'
                                                                : c.riskStatus === 'OK'
                                                                ? 'آمن'
                                                                : 'مفتوح (0)'}
                                                        </span>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* TAB 4: SAP MM 3-WAY MATCH MONITOR */}
                    {activeTab === 'MM_3WAY' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2">فاتورة المشتريات</th>
                                        <th className="py-1.5 px-2">المورد والفرع</th>
                                        <th className="py-1.5 px-2 text-center">المطلوب (شراء)</th>
                                        <th className="py-1.5 px-2 text-center">المستلم فعلياً</th>
                                        <th className="py-1.5 px-2 text-center">الإسكراب</th>
                                        <th className="py-1.5 px-2 text-center">الفرق</th>
                                        <th className="py-1.5 px-2 text-center">حالة المطابقة</th>
                                        <th className="py-1.5 px-2 text-center">إجراء</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {mm3WayMatch.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-10 text-center text-emerald-700 font-bold">
                                                ممتاز! جميع فواتير المشتريات مطابقة بالكامل مع فواتير الاستلام الفعلي في المخازن (0 فروقات).
                                            </td>
                                        </tr>
                                    ) : (
                                        mm3WayMatch.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50/70">
                                                <td className="py-1.5 px-2 font-mono font-extrabold text-blue-700">
                                                    #{p.invoiceNumber}
                                                </td>
                                                <td className="py-1.5 px-2">
                                                    <div className="font-bold text-slate-900">{p.supplier}</div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {p.branchName} · {fmt(p.total)} ج.س
                                                    </div>
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold">{p.orderedQty}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-emerald-700">{p.receivedQty}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-amber-700">{p.scrapQty}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-black text-rose-700">
                                                    {p.varianceQty > 0 ? `+${p.varianceQty}` : p.varianceQty}
                                                </td>
                                                <td className="py-1.5 px-2 text-center">
                                                    <span
                                                        className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                                                            p.receiptStatus === 'VARIANCE'
                                                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                                                : p.receiptStatus === 'PARTIAL'
                                                                ? 'bg-blue-50 text-blue-800 border-blue-300'
                                                                : 'bg-amber-50 text-amber-900 border-amber-300'
                                                        }`}
                                                    >
                                                        {p.receiptStatus === 'VARIANCE'
                                                            ? 'فرق استلام'
                                                            : p.receiptStatus === 'PARTIAL'
                                                            ? 'استلام جزئي'
                                                            : 'بانتظار الاستلام'}
                                                    </span>
                                                </td>
                                                <td className="py-1.5 px-2 text-center">
                                                    <Link
                                                        href="/goods-receipts"
                                                        className="inline-flex items-center gap-1 h-6 px-2.5 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10.5px] font-bold"
                                                    >
                                                        <ExternalLink size={11} />
                                                        <span>مراجعة الاستلام</span>
                                                    </Link>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>

            {/* INSPECT POS SALE PAYLOAD MODAL */}
            {inspectRequest && (
                <div
                    className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2"
                    onClick={e => {
                        if (e.target === e.currentTarget) setInspectRequest(null)
                    }}
                >
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col border border-slate-200 border-t-2 border-t-blue-700">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="font-extrabold text-slate-900 text-sm">
                                معاينة تفاصيل طلب الاعتماد #APR-{String(inspectRequest.requestNumber).padStart(4, '0')}
                            </h3>
                            <button type="button" onClick={() => setInspectRequest(null)} className="text-slate-500">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-3 space-y-2.5 overflow-y-auto text-xs">
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 font-semibold whitespace-pre-line">
                                {inspectRequest.summary}
                            </div>
                            {parsedInspectPayload?.items && (
                                <table className="w-full text-right border-collapse border border-slate-200 text-[11px]">
                                    <thead className="bg-slate-100 font-extrabold text-slate-700">
                                        <tr>
                                            <th className="p-1.5 border-b border-slate-200">الصنف</th>
                                            <th className="p-1.5 border-b border-slate-200 text-center">الكمية</th>
                                            <th className="p-1.5 border-b border-slate-200 text-left">السعر</th>
                                            <th className="p-1.5 border-b border-slate-200 text-left">الجملة</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {parsedInspectPayload.items.map((it: any, i: number) => (
                                            <tr key={i}>
                                                <td className="p-1.5 font-bold">{it.name || `صنف #${it.productId}`}</td>
                                                <td className="p-1.5 text-center font-mono font-bold">{it.quantity}</td>
                                                <td className="p-1.5 text-left font-mono">{fmt(it.price)}</td>
                                                <td className="p-1.5 text-left font-mono font-extrabold">{fmt(it.price * it.quantity)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => setInspectRequest(null)} className="h-8 px-3 text-xs font-bold">
                                إغلاق
                            </Button>
                            {inspectRequest.status === 'PENDING' && isAdmin && (
                                <>
                                    <Button
                                        size="sm"
                                        onClick={() => handleReviewRequest(inspectRequest, 'REJECT')}
                                        className="h-8 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold"
                                    >
                                        رفض
                                    </Button>
                                    <Button
                                        size="sm"
                                        onClick={() => handleReviewRequest(inspectRequest, 'APPROVE_AND_EXECUTE')}
                                        className="h-8 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                                    >
                                        اعتماد وإصدار الفاتورة الآن
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* CREATE GENERAL APPROVAL REQUEST MODAL */}
            {newModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleCreateManualRequest} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-blue-700 overflow-hidden">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="font-extrabold text-slate-900 text-sm">إرسال طلب اعتماد إداري جديد</h3>
                            <button type="button" onClick={() => setNewModal(p => ({ ...p, isOpen: false }))} className="text-slate-500">
                                <X size={16} />
                            </button>
                        </div>
                        <div className="p-3 space-y-2 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                                <select
                                    value={newModal.type}
                                    onChange={e => setNewModal(p => ({ ...p, type: e.target.value }))}
                                    className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"
                                >
                                    <option value="LARGE_EXPENSE">منصرف كبير</option>
                                    <option value="PURCHASE_ORDER">أمر شراء</option>
                                    <option value="GENERAL">طلب إداري عام</option>
                                </select>
                                <select
                                    value={newModal.priority}
                                    onChange={e => setNewModal(p => ({ ...p, priority: e.target.value }))}
                                    className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"
                                >
                                    <option value="NORMAL">عادي</option>
                                    <option value="HIGH">مرتفع</option>
                                    <option value="URGENT">عاجل</option>
                                </select>
                            </div>
                            <input
                                type="text"
                                required
                                value={newModal.title}
                                onChange={e => setNewModal(p => ({ ...p, title: e.target.value }))}
                                placeholder="عنوان الطلب (مثال: اعتماد صيانة ونش المخزن) *"
                                className="w-full h-8 px-2.5 rounded-md border border-slate-300 font-bold"
                            />
                            <input
                                type="number"
                                value={newModal.amount}
                                onChange={e => setNewModal(p => ({ ...p, amount: e.target.value }))}
                                placeholder="المبلغ التقديري (ج.س — اختياري)"
                                className="w-full h-8 px-2.5 rounded-md border border-slate-300 font-mono font-bold"
                            />
                            <input
                                type="text"
                                value={newModal.requesterNotes}
                                onChange={e => setNewModal(p => ({ ...p, requesterNotes: e.target.value }))}
                                placeholder="التفاصيل والمبررات..."
                                className="w-full h-8 px-2.5 rounded-md border border-slate-300"
                            />
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setNewModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">
                                إلغاء
                            </Button>
                            <Button type="submit" size="sm" disabled={creating} className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold">
                                {creating ? 'جاري الإرسال...' : 'إرسال للاعتماد'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
