'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Shield,
    Building2,
    Crown,
    Clock,
    CheckCircle2,
    XCircle,
    Plus,
    RefreshCw,
    Search,
    Eye,
    Settings2,
    Trash2,
    Loader2,
    DollarSign,
    AlertTriangle,
    X
} from 'lucide-react'
import { CURRENCY_PRESETS, INDUSTRY_PRESETS, IndustryKey, PlanKey, SAAS_PLANS } from '@/lib/tenant'

export default function SuperAdminPage() {
    const router = useRouter()
    const { refreshTenant } = useTenant()
    const [loading, setLoading] = useState(true)
    const [forbidden, setForbidden] = useState(false)
    const [summary, setSummary] = useState<any>({})
    const [tenants, setTenants] = useState<any[]>([])
    const [payments, setPayments] = useState<any[]>([])
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [busyId, setBusyId] = useState<string | null>(null)

    // Create Tenant Modal
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [creating, setCreating] = useState(false)
    const [createForm, setCreateForm] = useState({
        companyName: '',
        ownerName: '',
        phone: '',
        username: '',
        password: '',
        industryType: 'STEEL_FACTORY' as IndustryKey,
        baseCurrency: 'SDG',
        plan: 'BUSINESS' as PlanKey,
        durationDays: '30',
        mainBranchName: 'الفرع الرئيسي'
    })

    // Manage Tenant Modal
    const [editTenant, setEditTenant] = useState<any | null>(null)
    const [editForm, setEditForm] = useState({
        plan: 'BUSINESS' as PlanKey,
        subscriptionStatus: 'ACTIVE',
        extendDays: '0',
        maxBranches: '5',
        maxUsers: '25'
    })
    const [savingEdit, setSavingEdit] = useState(false)

    const loadAll = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/super-admin/tenants', { cache: 'no-store' })
            if (res.status === 403) {
                setForbidden(true)
                return
            }
            const data = await res.json()
            if (res.ok) {
                setSummary(data.summary || {})
                setTenants(Array.isArray(data.tenants) ? data.tenants : [])
                setPayments(Array.isArray(data.payments) ? data.payments : [])
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredTenants = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return tenants.filter(t => {
            if (statusFilter !== 'ALL' && t.effectiveStatus !== statusFilter) return false
            if (!q) return true
            return (
                (t.name || '').toLowerCase().includes(q) ||
                (t.slug || '').toLowerCase().includes(q) ||
                (t.ownerName || '').toLowerCase().includes(q) ||
                (t.ownerPhone || '').includes(q)
            )
        })
    }, [tenants, searchQuery, statusFilter])

    const pendingPayments = useMemo(() => payments.filter(p => p.status === 'PENDING'), [payments])

    const handleCreateTenant = async (e: React.FormEvent) => {
        e.preventDefault()
        setCreating(true)
        try {
            const res = await fetch('/api/super-admin/tenants', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(createForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowCreateModal(false)
                setCreateForm({
                    companyName: '',
                    ownerName: '',
                    phone: '',
                    username: '',
                    password: '',
                    industryType: 'STEEL_FACTORY',
                    baseCurrency: 'SDG',
                    plan: 'BUSINESS',
                    durationDays: '30',
                    mainBranchName: 'الفرع الرئيسي'
                })
                await loadAll()
                alert(`✅ تم إنشاء حساب منشأة (${data.tenant?.name}) بنجاح! اسم الدخول: ${data.adminUsername}`)
            } else {
                alert(data.error || 'فشل إنشاء المنشأة')
            }
        } finally {
            setCreating(false)
        }
    }

    const openEditTenant = (t: any) => {
        setEditTenant(t)
        setEditForm({
            plan: t.plan || 'BUSINESS',
            subscriptionStatus: t.effectiveStatus || t.subscriptionStatus || 'ACTIVE',
            extendDays: '0',
            maxBranches: String(t.maxBranches || 5),
            maxUsers: String(t.maxUsers || 25)
        })
    }

    const handleSaveEditTenant = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editTenant) return
        setSavingEdit(true)
        try {
            const res = await fetch(`/api/super-admin/tenants/${editTenant.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    plan: editForm.plan,
                    subscriptionStatus: editForm.subscriptionStatus,
                    extendDays: parseInt(editForm.extendDays || '0', 10) || 0,
                    maxBranches: parseInt(editForm.maxBranches || '1', 10) || 1,
                    maxUsers: parseInt(editForm.maxUsers || '5', 10) || 5
                })
            })
            const data = await res.json()
            if (res.ok) {
                setEditTenant(null)
                await loadAll()
            } else {
                alert(data.error || 'فشل التحديث')
            }
        } finally {
            setSavingEdit(false)
        }
    }

    const handleReviewPayment = async (paymentId: number, action: 'APPROVE' | 'REJECT') => {
        const msg =
            action === 'APPROVE'
                ? 'هل تأكدت من وصول المبلغ وتريد اعتماد الطلب وتفعيل/تمديد اشتراك الشركة تلقائياً؟'
                : 'هل أنت متأكد من رفض طلب السداد هذا؟'
        if (!confirm(msg)) return
        setBusyId(`pay-${paymentId}`)
        try {
            const res = await fetch(`/api/super-admin/payments/${paymentId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            })
            const data = await res.json()
            if (res.ok) {
                await loadAll()
            } else {
                alert(data.error || 'تعذر تنفيذ الإجراء')
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleSwitchIntoTenant = async (tenantId: number) => {
        setBusyId(`sw-${tenantId}`)
        try {
            const res = await fetch('/api/super-admin/switch-tenant', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tenantId })
            })
            if (res.ok) {
                await refreshTenant()
                router.push('/')
                router.refresh()
            } else {
                alert('فشل الدخول إلى حساب المنشأة')
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteTenant = async (t: any) => {
        if (
            !confirm(
                `⚠️ تحذير نهائي: هل أنت متأكد من حذف المنشأة (${t.name}) وكل فروعها وبياناتها بالكامل؟ هذا الإجراء لا يمكن التراجع عنه.`
            )
        ) {
            return
        }
        setBusyId(`del-${t.id}`)
        try {
            const res = await fetch(`/api/super-admin/tenants/${t.id}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) {
                await loadAll()
            } else {
                alert(data.error || 'تعذر حذف المنشأة')
            }
        } finally {
            setBusyId(null)
        }
    }

    if (forbidden) {
        return (
            <main className="min-h-screen bg-slate-50 font-sans">
                <Navbar />
                <div className="container mx-auto max-w-xl p-8 text-center space-y-4 mt-16">
                    <Shield size={54} className="mx-auto text-rose-500" />
                    <h1 className="text-2xl font-black text-slate-900">منطقة مخصصة لمالك المنصة فقط</h1>
                    <p className="text-sm text-slate-500 font-bold">
                        تتطلب هذه الصفحة صلاحية Super Admin لإدارة الشركات المشتركة والاشتراكات.
                    </p>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen bg-slate-50 font-sans pb-16">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                {/* Hero Header */}
                <div className="rounded-3xl bg-slate-950 text-white p-6 shadow-xl border border-indigo-900/60 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-black mb-2">
                            <Shield size={14} />
                            <span>لوحة مالك المنصة — Super Admin Control Center</span>
                        </div>
                        <h1 className="text-2xl md:text-3xl font-black">إدارة الشركات المشتركة والباقات والمدفوعات</h1>
                        <p className="text-xs text-slate-400 font-bold mt-1">
                            أنشئ حسابات شركات جديدة، اعتمد إشعارات بنكك والتحويلات، تحكم بالباقات وحدود الفروع، وتابع الإيرادات الشهرية.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            onClick={loadAll}
                            variant="outline"
                            className="bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-black"
                        >
                            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </Button>
                        <Button
                            onClick={() => setShowCreateModal(true)}
                            className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-5 py-2.5 rounded-xl flex items-center gap-1.5 shadow-lg"
                        >
                            <Plus size={16} />
                            <span>إنشاء شركة مشترك جديدة</span>
                        </Button>
                    </div>
                </div>

                {/* 6 SaaS KPI Cards */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                    <Card className="p-4 bg-white border border-slate-200 rounded-2xl">
                        <div className="text-[11px] font-bold text-slate-500">إجمالي الشركات</div>
                        <div className="text-2xl font-black font-mono text-slate-900 mt-1">{summary.totalTenants || 0}</div>
                    </Card>
                    <Card className="p-4 bg-emerald-50/50 border border-emerald-200 rounded-2xl">
                        <div className="text-[11px] font-bold text-emerald-800">اشتراكات نشطة</div>
                        <div className="text-2xl font-black font-mono text-emerald-800 mt-1">{summary.activePaidCount || 0}</div>
                    </Card>
                    <Card className="p-4 bg-sky-50/50 border border-sky-200 rounded-2xl">
                        <div className="text-[11px] font-bold text-sky-800">فترة تجريبية</div>
                        <div className="text-2xl font-black font-mono text-sky-800 mt-1">{summary.trialCount || 0}</div>
                    </Card>
                    <Card className="p-4 bg-rose-50/50 border border-rose-200 rounded-2xl">
                        <div className="text-[11px] font-bold text-rose-800">قراءة فقط / معلّق</div>
                        <div className="text-2xl font-black font-mono text-rose-800 mt-1">
                            {(summary.readOnlyCount || 0) + (summary.suspendedCount || 0)}
                        </div>
                    </Card>
                    <Card className="p-4 bg-amber-50/80 border border-amber-300 rounded-2xl">
                        <div className="text-[11px] font-bold text-amber-900">إشعارات بانتظار الاعتماد</div>
                        <div className="text-2xl font-black font-mono text-amber-900 mt-1">{summary.pendingPaymentsCount || 0}</div>
                    </Card>
                    <Card className="p-4 bg-indigo-950 text-white border border-indigo-800 rounded-2xl">
                        <div className="text-[11px] font-bold text-indigo-200 flex items-center gap-1">
                            <DollarSign size={13} />
                            <span>إيراد شهري (MRR)</span>
                        </div>
                        <div className="text-2xl font-black font-mono text-amber-300 mt-1">
                            {(summary.estimatedMRRUSD || 0).toLocaleString()} <span className="text-xs font-sans">دولار</span>
                        </div>
                    </Card>
                </div>

                {/* Pending Subscription Payments Queue */}
                {pendingPayments.length > 0 && (
                    <Card className="p-5 bg-amber-50/60 border-2 border-amber-300 rounded-2xl space-y-3">
                        <h2 className="text-sm font-black text-amber-950 flex items-center gap-2">
                            <AlertTriangle size={18} className="text-amber-600" />
                            <span>طلبات تجديد / ترقية بانتظار المراجعة والاعتماد ({pendingPayments.length})</span>
                        </h2>
                        <div className="space-y-2.5">
                            {pendingPayments.map(p => (
                                <div
                                    key={p.id}
                                    className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                                >
                                    <div className="space-y-1">
                                        <div className="font-black text-sm text-slate-900 flex flex-wrap items-center gap-2">
                                            <span>🏢 {p.tenant?.name}</span>
                                            <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px]">
                                                {p.plan} ({p.billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'})
                                            </span>
                                            <span className="font-mono text-emerald-700 font-black">{p.amountUSD} دولار</span>
                                        </div>
                                        <div className="text-[11px] font-bold text-slate-600">
                                            الوسيلة: <strong>{p.paymentMethod}</strong>
                                            {p.bankRef ? ` • رقم الإشعار: #${p.bankRef}` : ''}
                                            {p.senderName ? ` • المحوّل: ${p.senderName}` : ''}
                                            {p.amountLocal > 0 ? ` • المبلغ المحلي: ${Number(p.amountLocal).toLocaleString()} ${p.currency}` : ''}
                                            {p.notes ? ` • ملاحظة: ${p.notes}` : ''}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={busyId === `pay-${p.id}`}
                                            onClick={() => handleReviewPayment(p.id, 'APPROVE')}
                                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-3.5"
                                        >
                                            <CheckCircle2 size={14} />
                                            <span>اعتماد وتفعيل فوري</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={busyId === `pay-${p.id}`}
                                            onClick={() => handleReviewPayment(p.id, 'REJECT')}
                                            className="border-rose-300 text-rose-700 hover:bg-rose-50 font-black text-xs px-3"
                                        >
                                            <XCircle size={14} />
                                            <span>رفض</span>
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* Tenants Filter & Directory */}
                <Card className="bg-white border border-slate-200 rounded-2xl overflow-hidden p-0">
                    <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="relative flex-1 min-w-[220px]">
                            <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث باسم الشركة، الرمز، اسم المالك أو رقم الهاتف..."
                                className="w-full pr-9 pl-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                            />
                        </div>
                        <select
                            value={statusFilter}
                            onChange={e => setStatusFilter(e.target.value)}
                            className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                        >
                            <option value="ALL">كل الحالات</option>
                            <option value="ACTIVE">نشط (مدفوع)</option>
                            <option value="TRIAL">فترة تجريبية</option>
                            <option value="READ_ONLY">وضع القراءة فقط</option>
                            <option value="SUSPENDED">معلّق</option>
                        </select>
                    </div>

                    {loading ? (
                        <div className="py-20 flex justify-center">
                            <Loader2 className="animate-spin text-indigo-600" size={38} />
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-black">
                                        <th className="p-3.5">المنشأة / النشاط</th>
                                        <th className="p-3.5">المالك والهاتف</th>
                                        <th className="p-3.5 text-center">الباقة</th>
                                        <th className="p-3.5 text-center">الحالة والمدة</th>
                                        <th className="p-3.5 text-center">الاستخدام</th>
                                        <th className="p-3.5 text-center">إجراءات الإدارة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {filteredTenants.map(t => (
                                        <tr key={t.id} className="hover:bg-slate-50/80">
                                            <td className="p-3.5">
                                                <div className="flex items-center gap-2.5">
                                                    {t.logoUrl ? (
                                                        <img src={t.logoUrl} alt="" className="w-9 h-9 rounded-lg object-contain border bg-white p-0.5" />
                                                    ) : (
                                                        <div
                                                            className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-black text-sm shrink-0"
                                                            style={{ backgroundColor: t.primaryColor || '#0f172a' }}
                                                        >
                                                            {(t.name || 'ن').trim()[0]}
                                                        </div>
                                                    )}
                                                    <div>
                                                        <div className="font-black text-slate-900">{t.name}</div>
                                                        <div className="text-[10px] font-mono text-slate-400">
                                                            #{t.id} • {t.slug} • {t.baseCurrency}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-3.5 text-[11px]">
                                                <div>{t.ownerName || '-'}</div>
                                                <div className="font-mono text-slate-500">{t.ownerPhone || '-'}</div>
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-black">
                                                    {t.planNameAr}
                                                </span>
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <div className="flex flex-col items-center gap-0.5">
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                                                            t.effectiveStatus === 'ACTIVE'
                                                                ? 'bg-emerald-100 text-emerald-800'
                                                                : t.effectiveStatus === 'TRIAL'
                                                                ? 'bg-sky-100 text-sky-800'
                                                                : t.effectiveStatus === 'READ_ONLY'
                                                                ? 'bg-amber-100 text-amber-900'
                                                                : 'bg-rose-100 text-rose-800'
                                                        }`}
                                                    >
                                                        {t.effectiveStatus === 'ACTIVE'
                                                            ? '✓ نشط'
                                                            : t.effectiveStatus === 'TRIAL'
                                                            ? '⏳ تجريبي'
                                                            : t.effectiveStatus === 'READ_ONLY'
                                                            ? '🔒 قراءة فقط'
                                                            : '⛔ معلّق'}
                                                    </span>
                                                    <span className="text-[10px] text-slate-500 font-mono">
                                                        {t.daysLeft > 0 ? `متبقي ${t.daysLeft} يوم` : 'منتهي'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-3.5 text-center font-mono text-[11px]">
                                                <div>فروع: {t.branchesCount}/{t.maxBranches}</div>
                                                <div>مستخدمين: {t.usersCount}/{t.maxUsers}</div>
                                                <div className="text-[10px] text-slate-400">فواتير: {t.totalSalesCount}</div>
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={busyId === `sw-${t.id}`}
                                                        onClick={() => handleSwitchIntoTenant(t.id)}
                                                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-black flex items-center gap-1"
                                                        title="الدخول لحساب هذه الشركة بوضع الدعم الفني"
                                                    >
                                                        <Eye size={13} />
                                                        <span>دخول</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditTenant(t)}
                                                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-black flex items-center gap-1"
                                                        title="تعديل الباقة والتمديد"
                                                    >
                                                        <Settings2 size={13} />
                                                        <span>اشتراك</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={busyId === `del-${t.id}`}
                                                        onClick={() => handleDeleteTenant(t)}
                                                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                                                        title="حذف المنشأة"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>

            {/* Create Tenant Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                                <Building2 className="text-indigo-600" size={20} />
                                <span>إنشاء حساب شركة مشترك جديدة</span>
                            </h3>
                            <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateTenant} className="space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم الشركة / المنشأة *</label>
                                    <Input
                                        required
                                        value={createForm.companyName}
                                        onChange={e => setCreateForm(p => ({ ...p, companyName: e.target.value }))}
                                        placeholder="مثال: شركة الفتح لمواد البناء"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم الفرع الرئيسي</label>
                                    <Input
                                        value={createForm.mainBranchName}
                                        onChange={e => setCreateForm(p => ({ ...p, mainBranchName: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم المالك / المدير</label>
                                    <Input
                                        value={createForm.ownerName}
                                        onChange={e => setCreateForm(p => ({ ...p, ownerName: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رقم الهاتف</label>
                                    <Input
                                        value={createForm.phone}
                                        onChange={e => setCreateForm(p => ({ ...p, phone: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم مستخدم الدخول (Admin) *</label>
                                    <Input
                                        required
                                        dir="ltr"
                                        value={createForm.username}
                                        onChange={e => setCreateForm(p => ({ ...p, username: e.target.value }))}
                                        placeholder="alfath_admin"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">كلمة المرور *</label>
                                    <Input
                                        required
                                        type="password"
                                        minLength={6}
                                        value={createForm.password}
                                        onChange={e => setCreateForm(p => ({ ...p, password: e.target.value }))}
                                        placeholder="••••••"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الباقة</label>
                                    <select
                                        value={createForm.plan}
                                        onChange={e => setCreateForm(p => ({ ...p, plan: e.target.value as PlanKey }))}
                                        className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                                    >
                                        {Object.values(SAAS_PLANS).map(pl => (
                                            <option key={pl.key} value={pl.key}>{pl.nameAr}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">المدة بالأيام</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        value={createForm.durationDays}
                                        onChange={e => setCreateForm(p => ({ ...p, durationDays: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">النشاط</label>
                                    <select
                                        value={createForm.industryType}
                                        onChange={e => setCreateForm(p => ({ ...p, industryType: e.target.value as IndustryKey }))}
                                        className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                                    >
                                        {Object.values(INDUSTRY_PRESETS).map(ind => (
                                            <option key={ind.key} value={ind.key}>{ind.emoji} {ind.labelAr}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">العملة الأساسية</label>
                                    <select
                                        value={createForm.baseCurrency}
                                        onChange={e => setCreateForm(p => ({ ...p, baseCurrency: e.target.value }))}
                                        className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                                    >
                                        {CURRENCY_PRESETS.map(c => (
                                            <option key={c.code} value={c.code}>{c.nameAr}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creating} className="bg-slate-900 text-white font-black">
                                    {creating ? 'جاري الإنشاء...' : '✓ إنشاء وتفعيل المنشأة'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Manage Tenant Subscription Modal */}
            {editTenant && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between border-b pb-3">
                            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                                <Crown className="text-amber-500" size={18} />
                                <span>إدارة اشتراك: {editTenant.name}</span>
                            </h3>
                            <button onClick={() => setEditTenant(null)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEditTenant} className="space-y-3.5 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">الباقة</label>
                                <select
                                    value={editForm.plan}
                                    onChange={e => {
                                        const pl = e.target.value as PlanKey
                                        const cfg = SAAS_PLANS[pl]
                                        setEditForm(p => ({
                                            ...p,
                                            plan: pl,
                                            maxBranches: String(cfg.maxBranches),
                                            maxUsers: String(cfg.maxUsers)
                                        }))
                                    }}
                                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                                >
                                    {Object.values(SAAS_PLANS).map(pl => (
                                        <option key={pl.key} value={pl.key}>{pl.nameAr} ({pl.monthlyUSD} دولار/شهر)</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">حالة الحساب</label>
                                <select
                                    value={editForm.subscriptionStatus}
                                    onChange={e => setEditForm(p => ({ ...p, subscriptionStatus: e.target.value }))}
                                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white font-bold"
                                >
                                    <option value="ACTIVE">✓ نشط بالكامل (ACTIVE)</option>
                                    <option value="TRIAL">⏳ فترة تجريبية (TRIAL)</option>
                                    <option value="READ_ONLY">🔒 وضع القراءة والطباعة فقط (READ_ONLY)</option>
                                    <option value="SUSPENDED">⛔ تعليق الحساب (SUSPENDED)</option>
                                </select>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">تمديد الصلاحية (إضافة أيام)</label>
                                <div className="grid grid-cols-4 gap-1.5 mb-2">
                                    {[
                                        { label: 'بدون', val: '0' },
                                        { label: '+30 يوم', val: '30' },
                                        { label: '+90 يوم', val: '90' },
                                        { label: '+365 يوم', val: '365' }
                                    ].map(btn => (
                                        <button
                                            key={btn.val}
                                            type="button"
                                            onClick={() => setEditForm(p => ({ ...p, extendDays: btn.val }))}
                                            className={`py-1.5 rounded-lg font-black border text-[11px] ${
                                                editForm.extendDays === btn.val
                                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                                            }`}
                                        >
                                            {btn.label}
                                        </button>
                                    ))}
                                </div>
                                <Input
                                    type="number"
                                    value={editForm.extendDays}
                                    onChange={e => setEditForm(p => ({ ...p, extendDays: e.target.value }))}
                                    placeholder="عدد الأيام المضافة"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الحد الأقصى للفروع</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        value={editForm.maxBranches}
                                        onChange={e => setEditForm(p => ({ ...p, maxBranches: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الحد الأقصى للمستخدمين</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        value={editForm.maxUsers}
                                        onChange={e => setEditForm(p => ({ ...p, maxUsers: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <Button type="button" variant="outline" onClick={() => setEditTenant(null)}>إلغاء</Button>
                                <Button type="submit" disabled={savingEdit} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black">
                                    {savingEdit ? 'جاري الحفظ...' : '✓ حفظ التعديلات'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
