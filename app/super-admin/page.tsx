'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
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
    CreditCard,
    Sliders,
    X,
    Lock,
    Layers
} from 'lucide-react'
import {
    CURRENCY_PRESETS,
    INDUSTRY_PRESETS,
    IndustryKey,
    MODULE_CATALOG,
    PlanKey,
    SAAS_PLANS,
    TenantModules
} from '@/lib/tenant'

export default function SuperAdminPage() {
    const router = useRouter()
    const { refreshTenant } = useTenant()
    const [loading, setLoading] = useState(true)
    const [forbidden, setForbidden] = useState(false)
    const [summary, setSummary] = useState<any>({})
    const [tenants, setTenants] = useState<any[]>([])
    const [payments, setPayments] = useState<any[]>([])
    const [activeTab, setActiveTab] = useState<'TENANTS' | 'PAYMENTS'>('TENANTS')
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL')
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

    // Manage Tenant Modal (Subscription + Module Toggles)
    const [editTenant, setEditTenant] = useState<any | null>(null)
    const [editForm, setEditForm] = useState<{
        plan: PlanKey
        subscriptionStatus: string
        extendDays: string
        maxBranches: string
        maxUsers: string
        enabledModules: TenantModules
    }>({
        plan: 'BUSINESS',
        subscriptionStatus: 'ACTIVE',
        extendDays: '0',
        maxBranches: '5',
        maxUsers: '25',
        enabledModules: { ...SAAS_PLANS.BUSINESS.entitledModules }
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

    const filteredPayments = useMemo(() => {
        if (paymentFilter === 'ALL') return payments
        return payments.filter(p => p.status === paymentFilter)
    }, [payments, paymentFilter])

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
                alert(`تم إنشاء حساب منشأة (${data.tenant?.name}) وتجهيز شجرة الحسابات بنجاح! اسم الدخول: ${data.adminUsername}`)
            } else {
                alert(data.error || 'فشل إنشاء المنشأة')
            }
        } finally {
            setCreating(false)
        }
    }

    const openEditTenant = (t: any) => {
        const planKey: PlanKey = (t.plan in SAAS_PLANS ? t.plan : 'BUSINESS') as PlanKey
        setEditTenant(t)
        setEditForm({
            plan: planKey,
            subscriptionStatus: t.effectiveStatus || t.subscriptionStatus || 'ACTIVE',
            extendDays: '0',
            maxBranches: String(t.maxBranches || SAAS_PLANS[planKey].maxBranches),
            maxUsers: String(t.maxUsers || SAAS_PLANS[planKey].maxUsers),
            enabledModules: {
                ...SAAS_PLANS[planKey].entitledModules,
                ...(t.enabledModules || {})
            }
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
                    maxUsers: parseInt(editForm.maxUsers || '5', 10) || 5,
                    enabledModules: editForm.enabledModules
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
                `تحذير نهائي: هل أنت متأكد من حذف المنشأة (${t.name}) وكل فروعها وبياناتها بالكامل؟ هذا الإجراء لا يمكن التراجع عنه.`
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
            <main className="min-h-screen bg-[#f6f8fa] font-sans">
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

    const activeEditPlanEntitled = SAAS_PLANS[editForm.plan].entitledModules

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + Tabs Bar */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Shield size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    مركز التحكم السحابي — Super Admin
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    إدارة المنشآت المشتركة، الباقات، الوحدات المؤسسية، واعتماد إشعارات الدفع
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        {/* View Switcher Tabs */}
                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200/80 gap-0.5">
                            <button
                                type="button"
                                onClick={() => setActiveTab('TENANTS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'TENANTS'
                                        ? 'bg-white text-blue-700 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <Building2 size={13} />
                                <span>المنشآت المشتركة</span>
                                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700">
                                    {tenants.length}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('PAYMENTS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'PAYMENTS'
                                        ? 'bg-white text-blue-700 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <CreditCard size={13} />
                                <span>طلبات السداد والتجديد</span>
                                <span
                                    className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                                        pendingPayments.length > 0
                                            ? 'bg-amber-500 text-white'
                                            : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                    {pendingPayments.length > 0 ? `${pendingPayments.length} جديد` : payments.length}
                                </span>
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Link
                            href="/executive/consolidation?scope=HOLDING"
                            className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-700 text-indigo-800 hover:text-white border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                            <Layers size={13} />
                            <span>توحيد المجموعة</span>
                        </Link>
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </Button>
                        <Button onClick={() => setShowCreateModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                            <Plus size={13} />
                            <span>منشأة جديدة</span>
                        </Button>
                    </div>
                </div>

                {/* Compact 6-Card SaaS KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">إجمالي المنشآت</span>
                        <span className="text-lg font-black font-mono text-slate-900">{summary.totalTenants || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">اشتراكات نشطة</span>
                        <span className="text-lg font-black font-mono text-emerald-800">{summary.activePaidCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-sky-50/70 border border-sky-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-sky-800">فترة تجريبية</span>
                        <span className="text-lg font-black font-mono text-sky-800">{summary.trialCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">قراءة / معلّق</span>
                        <span className="text-lg font-black font-mono text-rose-800">
                            {(summary.readOnlyCount || 0) + (summary.suspendedCount || 0)}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setActiveTab('PAYMENTS')
                            setPaymentFilter('PENDING')
                        }}
                        className="px-3 py-2 bg-amber-50/90 hover:bg-amber-100/80 border border-amber-300 rounded-xl flex items-center justify-between text-right transition-colors"
                    >
                        <span className="text-[11px] font-bold text-amber-900">بانتظار الاعتماد</span>
                        <span className="text-lg font-black font-mono text-amber-900">{summary.pendingPaymentsCount || 0}</span>
                    </button>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-700 flex items-center gap-0.5">
                            <DollarSign size={12} />
                            <span>MRR شهري</span>
                        </span>
                        <span className="text-lg font-black font-mono text-slate-900">
                            ${(summary.estimatedMRRUSD || 0).toLocaleString()}
                        </span>
                    </div>
                </div>

                {/* Main Scrollable Workbench Area */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    {activeTab === 'TENANTS' ? (
                        <>
                            {/* Compact Filter Bar */}
                            <div className="shrink-0 px-3 py-2 border-b border-gray-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                                <div className="relative flex-1 min-w-[220px] max-w-md">
                                    <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        placeholder="بحث باسم المنشأة، المعرف، اسم المالك أو الهاتف..."
                                        className="w-full h-8 pr-8 pl-3 text-xs font-medium border border-gray-200 rounded-lg bg-white focus:border-blue-600 outline-none"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <select
                                        value={statusFilter}
                                        onChange={e => setStatusFilter(e.target.value)}
                                        className="h-8 px-2.5 text-xs font-bold border border-gray-200 rounded-lg bg-white outline-none"
                                    >
                                        <option value="ALL">كل الحالات ({tenants.length})</option>
                                        <option value="ACTIVE">نشط (مدفوع)</option>
                                        <option value="TRIAL">فترة تجريبية</option>
                                        <option value="READ_ONLY">وضع القراءة فقط</option>
                                        <option value="SUSPENDED">معلّق</option>
                                    </select>
                                    <span className="text-[11px] font-semibold text-slate-500 hidden sm:inline">
                                        معروض: {filteredTenants.length}
                                    </span>
                                </div>
                            </div>

                            {/* Inner Scrollable Tenants Table */}
                            {loading ? (
                                <div className="flex-1 flex items-center justify-center py-12">
                                    <Loader2 className="animate-spin text-blue-700" size={30} />
                                </div>
                            ) : (
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                            <tr>
                                                <th className="px-3 py-2.5">المنشأة والهوية</th>
                                                <th className="px-3 py-2.5">المالك والهاتف</th>
                                                <th className="px-3 py-2.5 text-center">الباقة والوحدات المؤسسية</th>
                                                <th className="px-3 py-2.5 text-center">الحالة والمدة</th>
                                                <th className="px-3 py-2.5 text-center">الاستخدام والنشاط</th>
                                                <th className="px-3 py-2.5 text-center">إجراءات الإدارة</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 text-slate-800">
                                            {filteredTenants.map(t => (
                                                <tr key={t.id} className="hover:bg-blue-50/30 transition-colors">
                                                    <td className="px-3 py-2">
                                                        <div className="flex items-center gap-2">
                                                            {t.logoUrl ? (
                                                                <img
                                                                    src={t.logoUrl}
                                                                    alt=""
                                                                    className="w-8 h-8 rounded-lg object-contain border bg-white p-0.5 shrink-0"
                                                                />
                                                            ) : (
                                                                <div
                                                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0"
                                                                    style={{ backgroundColor: t.primaryColor || '#0f172a' }}
                                                                >
                                                                    {(t.name || 'م').trim()[0]}
                                                                </div>
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="font-bold text-slate-900 truncate max-w-[230px]">
                                                                    {t.name}
                                                                </div>
                                                                <div className="text-[10px] font-mono text-slate-400">
                                                                    #{t.id} • {t.slug} • {t.baseCurrency}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-[11px]">
                                                        <div className="font-semibold text-slate-800">{t.ownerName || '-'}</div>
                                                        <div className="font-mono text-slate-500">{t.ownerPhone || '-'}</div>
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <div className="inline-flex flex-col items-center gap-1">
                                                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[10px] font-bold">
                                                                {t.planNameAr}
                                                            </span>
                                                            <div className="flex flex-wrap justify-center gap-1">
                                                                {t.enabledModules?.accounting && (
                                                                    <span dir="ltr" className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[9px] font-mono font-bold">
                                                                        FI/CO
                                                                    </span>
                                                                )}
                                                                {t.enabledModules?.payroll && (
                                                                    <span dir="ltr" className="px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 border border-teal-200/70 text-[9px] font-mono font-bold">
                                                                        HCM
                                                                    </span>
                                                                )}
                                                                {t.enabledModules?.approvals && (
                                                                    <span dir="ltr" className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[9px] font-mono font-bold">
                                                                        FD32
                                                                    </span>
                                                                )}
                                                                {t.enabledModules?.manufacturing && (
                                                                    <span dir="ltr" className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200/70 text-[9px] font-mono font-bold">
                                                                        PP/BOM
                                                                    </span>
                                                                )}
                                                                {t.enabledModules?.logistics && (
                                                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-bold">
                                                                        لوجستيات
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <div className="flex flex-col items-center gap-0.5">
                                                            <span
                                                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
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
                                                                    ? 'نشط'
                                                                    : t.effectiveStatus === 'TRIAL'
                                                                    ? 'تجريبي'
                                                                    : t.effectiveStatus === 'READ_ONLY'
                                                                    ? 'قراءة فقط'
                                                                    : 'معلّق'}
                                                            </span>
                                                            <span className="text-[10px] text-slate-500 font-mono">
                                                                {t.daysLeft > 0 ? `متبقي ${t.daysLeft} يوم` : 'منتهي'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-700">
                                                        <div>
                                                            فروع: <strong>{t.branchesCount}/{t.maxBranches}</strong> • مستخدمين: <strong>{t.usersCount}/{t.maxUsers}</strong>
                                                        </div>
                                                        <div className="text-slate-500 mt-0.5">
                                                            فواتير: {t.totalSalesCount || 0} • قيود GL: {t.journalsCount || 0} • موظفين: {t.employeesCount || 0}
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `sw-${t.id}`}
                                                                onClick={() => handleSwitchIntoTenant(t.id)}
                                                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold flex items-center gap-1 transition-colors"
                                                                title="الدخول لحساب هذه الشركة بوضع الدعم الفني"
                                                            >
                                                                <Eye size={12} />
                                                                <span>دخول</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditTenant(t)}
                                                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-gray-200 text-[11px] font-bold flex items-center gap-1 transition-colors"
                                                                title="إدارة الباقة والوحدات والتمديد"
                                                            >
                                                                <Settings2 size={12} />
                                                                <span>الباقة والوحدات</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `del-${t.id}`}
                                                                onClick={() => handleDeleteTenant(t)}
                                                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/70 transition-colors"
                                                                title="حذف المنشأة نهائياً"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                            {filteredTenants.length === 0 && (
                                                <tr>
                                                    <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                        لا توجد منشآت مطابقة لفلتر البحث الحالي.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </>
                    ) : (
                        <>
                            {/* Payments Filter Toolbar */}
                            <div className="shrink-0 px-3 py-2 border-b border-gray-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {[
                                        { id: 'ALL', label: `الكل (${payments.length})` },
                                        { id: 'PENDING', label: `بانتظار الاعتماد (${pendingPayments.length})` },
                                        { id: 'APPROVED', label: 'معتمد' },
                                        { id: 'REJECTED', label: 'مرفوض' }
                                    ].map(f => (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setPaymentFilter(f.id as any)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                                paymentFilter === f.id
                                                    ? 'bg-blue-700 text-white border-blue-700'
                                                    : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                                <span className="text-[11px] font-semibold text-slate-500">
                                    اعتماد الطلب يقوم بتفعيل/تمديد الباقة آلياً للمنشأة
                                </span>
                            </div>

                            {/* Inner Scrollable Payments Table */}
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right text-xs border-collapse">
                                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                        <tr>
                                            <th className="px-3 py-2.5">المنشأة</th>
                                            <th className="px-3 py-2.5 text-center">الباقة والدورة</th>
                                            <th className="px-3 py-2.5 text-center">المبلغ</th>
                                            <th className="px-3 py-2.5">تفاصيل التحويل والإشعار</th>
                                            <th className="px-3 py-2.5 text-center">الحالة</th>
                                            <th className="px-3 py-2.5 text-center">القرار</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100 text-slate-800">
                                        {filteredPayments.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50/80">
                                                <td className="px-3 py-2.5">
                                                    <div className="font-bold text-slate-900">{p.tenant?.name || `#${p.tenantId}`}</div>
                                                    <div className="text-[10px] text-slate-400 font-mono">
                                                        {new Date(p.createdAt).toLocaleDateString('ar-SD')}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">
                                                        {p.plan} ({p.billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'})
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 text-center font-mono">
                                                    <div className="font-bold text-emerald-700">${p.amountUSD}</div>
                                                    {p.amountLocal > 0 && (
                                                        <div className="text-[10px] text-slate-500">
                                                            {Number(p.amountLocal).toLocaleString()} {p.currency}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5 text-[11px] text-slate-600">
                                                    <div>
                                                        <strong>{p.paymentMethod}</strong>
                                                        {p.bankRef ? ` • إشعار #${p.bankRef}` : ''}
                                                        {p.senderName ? ` • ${p.senderName}` : ''}
                                                    </div>
                                                    {p.notes && <div className="text-[10px] text-slate-400 truncate max-w-xs">{p.notes}</div>}
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            p.status === 'APPROVED'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : p.status === 'REJECTED'
                                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                : 'bg-amber-50 text-amber-800 border-amber-300'
                                                        }`}
                                                    >
                                                        {p.status === 'APPROVED' ? 'معتمد' : p.status === 'REJECTED' ? 'مرفوض' : 'بانتظار الاعتماد'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 text-center">
                                                    {p.status === 'PENDING' ? (
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `pay-${p.id}`}
                                                                onClick={() => handleReviewPayment(p.id, 'APPROVE')}
                                                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
                                                            >
                                                                <CheckCircle2 size={12} />
                                                                <span>اعتماد</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `pay-${p.id}`}
                                                                onClick={() => handleReviewPayment(p.id, 'REJECT')}
                                                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px] flex items-center gap-1"
                                                            >
                                                                <XCircle size={12} />
                                                                <span>رفض</span>
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400">تمت المراجعة</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                        {filteredPayments.length === 0 && (
                                            <tr>
                                                <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                    لا توجد طلبات دفع في هذا القسم حالياً.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Create Tenant Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-xl bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Building2 className="text-blue-700" size={18} />
                                <span>إنشاء حساب منشأة مشترك جديدة</span>
                            </h3>
                            <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="text-[11px] bg-blue-50/70 border border-blue-200/80 text-blue-800 px-3 py-2 rounded-lg font-medium">
                            يتم تلقائياً إنشاء شجرة الحسابات القياسية (28 حساباً) وفتح الفترة المحاسبية الحالية فور إنشاء المنشأة.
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
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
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
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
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
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        {CURRENCY_PRESETS.map(c => (
                                            <option key={c.code} value={c.code}>{c.nameAr}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creating} variant="primary">
                                    {creating ? 'جاري الإنشاء...' : 'إنشاء وتفعيل المنشأة'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Manage Tenant Subscription & Modules Modal */}
            {editTenant && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-2xl bg-white rounded-xl p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Crown className="text-amber-500" size={18} />
                                <span>إدارة الباقة والوحدات: {editTenant.name}</span>
                            </h3>
                            <button onClick={() => setEditTenant(null)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEditTenant} className="space-y-4 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                                                maxUsers: String(cfg.maxUsers),
                                                enabledModules: { ...cfg.entitledModules }
                                            }))
                                        }}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        {Object.values(SAAS_PLANS).map(pl => (
                                            <option key={pl.key} value={pl.key}>{pl.nameAr} (${pl.monthlyUSD}/شهر)</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">حالة الحساب</label>
                                    <select
                                        value={editForm.subscriptionStatus}
                                        onChange={e => setEditForm(p => ({ ...p, subscriptionStatus: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="ACTIVE">نشط بالكامل (ACTIVE)</option>
                                        <option value="TRIAL">فترة تجريبية (TRIAL)</option>
                                        <option value="READ_ONLY">وضع القراءة والطباعة فقط (READ_ONLY)</option>
                                        <option value="SUSPENDED">تعليق الحساب (SUSPENDED)</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تمديد الصلاحية (إضافة أيام)</label>
                                    <div className="grid grid-cols-4 gap-1 mb-1.5">
                                        {[
                                            { label: 'بدون', val: '0' },
                                            { label: '+30', val: '30' },
                                            { label: '+90', val: '90' },
                                            { label: '+365', val: '365' }
                                        ].map(btn => (
                                            <button
                                                key={btn.val}
                                                type="button"
                                                onClick={() => setEditForm(p => ({ ...p, extendDays: btn.val }))}
                                                className={`py-1 rounded-md font-bold border text-[11px] ${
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

                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">حد الفروع</label>
                                        <Input
                                            type="number"
                                            min="1"
                                            value={editForm.maxBranches}
                                            onChange={e => setEditForm(p => ({ ...p, maxBranches: e.target.value }))}
                                        />
                                    </div>
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">حد المستخدمين</label>
                                        <Input
                                            type="number"
                                            min="1"
                                            value={editForm.maxUsers}
                                            onChange={e => setEditForm(p => ({ ...p, maxUsers: e.target.value }))}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Individual Module Controls */}
                            <div className="border-t pt-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                        <Sliders size={14} className="text-blue-700" />
                                        <span>الوحدات المفعّلة للمنشأة (حسب صلاحيات الباقة)</span>
                                    </div>
                                    <span className="text-[10px] text-slate-500">
                                        لفتح وحدات مقفلة قم بترقية الباقة أعلاه
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {MODULE_CATALOG.map(mod => {
                                        const entitled = activeEditPlanEntitled[mod.key]
                                        const checked = entitled && Boolean(editForm.enabledModules[mod.key])
                                        return (
                                            <label
                                                key={mod.key}
                                                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] ${
                                                    entitled
                                                        ? checked
                                                            ? 'bg-blue-50/70 border-blue-200 text-slate-900 cursor-pointer'
                                                            : 'bg-white border-gray-200 text-slate-600 cursor-pointer'
                                                        : 'bg-slate-50 border-gray-200 text-slate-400 cursor-not-allowed'
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <input
                                                        type="checkbox"
                                                        disabled={!entitled}
                                                        checked={checked}
                                                        onChange={e =>
                                                            setEditForm(p => ({
                                                                ...p,
                                                                enabledModules: {
                                                                    ...p.enabledModules,
                                                                    [mod.key]: e.target.checked
                                                                }
                                                            }))
                                                        }
                                                        className="rounded border-gray-300 text-blue-700"
                                                    />
                                                    <span className="font-semibold truncate">{mod.label}</span>
                                                </div>
                                                {!entitled && (
                                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-slate-400 shrink-0">
                                                        <Lock size={10} />
                                                        <span>{SAAS_PLANS[mod.minPlan].nameAr.replace('باقة ', '')}</span>
                                                    </span>
                                                )}
                                            </label>
                                        )
                                    })}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t">
                                <Button type="button" variant="outline" onClick={() => setEditTenant(null)}>إلغاء</Button>
                                <Button type="submit" disabled={savingEdit} variant="primary">
                                    {savingEdit ? 'جاري الحفظ...' : 'حفظ الباقة والوحدات'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
