'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { useTenant } from '@/components/TenantProvider'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Users,
    UserPlus,
    Trash2,
    Edit2,
    ShieldAlert,
    History,
    Building2,
    ShieldCheck,
    Download,
    RefreshCw,
    Search,
    Sparkles,
    X,
    CheckCircle2,
    KeyRound
} from 'lucide-react'
import {
    ENTERPRISE_ROLE_PRESETS,
    PERMISSION_DOMAIN_LABELS,
    PERMISSION_LABELS,
    PermissionDomain,
    UserPermissions,
    detectMatchingPreset,
    getDefaultPermissionsForRole,
    resolveUserPermissions
} from '@/lib/permissions'

type UserRow = {
    id: number
    username: string
    fullName?: string | null
    role: string
    permissions?: UserPermissions
    createdAt: string
    branchId?: number | null
    branch?: { id: number; name: string; code: string } | null
}

const DOMAINS: PermissionDomain[] = ['SALES', 'OPS', 'FINANCE', 'GOV']

export default function UsersManagementPage() {
    const router = useRouter()
    const { tenant } = useTenant()
    const maxUsers = tenant?.maxUsers || 10

    const [activeTab, setActiveTab] = useState<'USERS' | 'ACTIVITY'>('USERS')
    const [users, setUsers] = useState<UserRow[]>([])
    const [audits, setAudits] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [searchQuery, setSearchQuery] = useState('')
    const [roleFilter, setRoleFilter] = useState('ALL')
    const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Modal state
    const [isFormOpen, setIsFormOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    const [editingUserId, setEditingUserId] = useState<number | null>(null)
    const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null)
    const [formData, setFormData] = useState<{
        username: string
        fullName: string
        password: string
        role: string
        branchId: string
        permissions: UserPermissions
    }>({
        username: '',
        fullName: '',
        password: '',
        role: 'CASHIER',
        branchId: '',
        permissions: getDefaultPermissionsForRole('CASHIER')
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const [meRes, uRes, bRes] = await Promise.all([
                fetch('/api/auth/me', { cache: 'no-store' }),
                fetch('/api/users', { cache: 'no-store' }),
                fetch('/api/branches', { cache: 'no-store' })
            ])
            const meData = await meRes.json()
            const isAdmin = Boolean(meData?.isAdmin || meData?.role === 'ADMIN' || meData?.role === 'SUPER_ADMIN')
            if (!meRes.ok || meData?.error || !isAdmin) {
                router.push('/')
                return
            }
            setCurrentUser(meData)

            if (uRes.ok) {
                const uData = await uRes.json()
                if (Array.isArray(uData)) {
                    setUsers(uData)
                } else {
                    setUsers(Array.isArray(uData?.users) ? uData.users : [])
                    setAudits(Array.isArray(uData?.recentUserAudits) ? uData.recentUserAudits : [])
                }
            }
            if (bRes.ok) {
                const bData = await bRes.json()
                if (Array.isArray(bData)) setBranches(bData)
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredUsers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return users.filter(u => {
            if (roleFilter !== 'ALL' && u.role !== roleFilter) return false
            if (!q) return true
            return (
                String(u.fullName || '').toLowerCase().includes(q) ||
                String(u.username || '').toLowerCase().includes(q) ||
                String(u.branch?.name || '').toLowerCase().includes(q)
            )
        })
    }, [users, searchQuery, roleFilter])

    const stats = useMemo(() => {
        const nonSuper = users.filter(u => u.role !== 'SUPER_ADMIN')
        return {
            total: nonSuper.length,
            admins: users.filter(u => u.role === 'ADMIN' || u.role === 'SUPER_ADMIN').length,
            cashiers: users.filter(u => u.role === 'CASHIER').length,
            warehouse: users.filter(u => u.role === 'WAREHOUSE').length
        }
    }, [users])

    const openCreateModal = () => {
        setFormData({
            username: '',
            fullName: '',
            password: '',
            role: 'CASHIER',
            branchId: branches[0]?.id ? String(branches[0].id) : '',
            permissions: getDefaultPermissionsForRole('CASHIER')
        })
        setEditingUserId(null)
        setSelectedPresetId(null)
        setIsFormOpen(true)
    }

    const openEditModal = (u: UserRow) => {
        const resolved = resolveUserPermissions(u.role, u.permissions)
        const matched = detectMatchingPreset(u.role, resolved)
        setFormData({
            username: u.username,
            fullName: u.fullName || '',
            password: '',
            role: u.role,
            branchId: u.branchId ? String(u.branchId) : (branches[0]?.id ? String(branches[0].id) : ''),
            permissions: resolved
        })
        setEditingUserId(u.id)
        setSelectedPresetId(matched?.id || null)
        setIsFormOpen(true)
    }

    const applyPreset = (presetId: string) => {
        const preset = ENTERPRISE_ROLE_PRESETS.find(p => p.id === presetId)
        if (!preset) return
        setSelectedPresetId(preset.id)
        setFormData(prev => ({
            ...prev,
            role: preset.baseRole,
            permissions: { ...preset.permissions }
        }))
    }

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setToast(null)
        try {
            const url = editingUserId ? `/api/users/${editingUserId}` : '/api/users'
            const method = editingUserId ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })
            const data = await res.json()
            if (!res.ok) {
                setToast({ type: 'error', text: data.error || 'تعذر حفظ بيانات المستخدم' })
                return
            }
            setIsFormOpen(false)
            setEditingUserId(null)
            setToast({
                type: 'success',
                text: editingUserId
                    ? `تم تحديث مصفوفة صلاحيات (${formData.fullName || formData.username}) وتوثيق الفروقات في سجل التدقيق.`
                    : `تم إنشاء حساب (${formData.fullName || formData.username}) بنجاح.`
            })
            await loadAll()
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async (u: UserRow) => {
        if (!confirm(`حذف حساب الموظف (${u.fullName || u.username}) نهائياً؟`)) return
        setToast(null)
        const res = await fetch(`/api/users/${u.id}`, { method: 'DELETE' })
        const data = await res.json()
        if (!res.ok) {
            setToast({ type: 'error', text: data.error || 'فشل الحذف' })
            return
        }
        setToast({ type: 'success', text: `تم حذف حساب (${u.fullName || u.username}).` })
        await loadAll()
    }

    const handleExportCsv = () => {
        downloadExcelCsv(
            `حوكمة_المستخدمين_والصلاحيات_${new Date().toISOString().slice(0, 10)}.csv`,
            ['الاسم الكامل', 'اسم الدخول', 'الدور الأساسي', 'القالب الوظيفي', 'الفرع', 'عدد الصلاحيات المفعلة', 'الصلاحيات التفصيلية'],
            filteredUsers.map(u => {
                const resolved = resolveUserPermissions(u.role, u.permissions)
                const activeList = PERMISSION_LABELS.filter(p => resolved[p.key]).map(p => p.label)
                const preset = detectMatchingPreset(u.role, resolved)
                return [
                    u.fullName || u.username,
                    u.username,
                    u.role,
                    preset?.name || (u.role === 'ADMIN' || u.role === 'SUPER_ADMIN' ? 'مدير عام كامل' : 'مخصص'),
                    u.role === 'ADMIN' || u.role === 'SUPER_ADMIN' ? 'جميع فروع المنشأة' : (u.branch?.name || '-'),
                    `${activeList.length}/${PERMISSION_LABELS.length}`,
                    activeList.join(' | ')
                ]
            })
        )
    }

    const isCurrentAdmin = Boolean(
        currentUser?.isAdmin || currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN'
    )

    if (!loading && !isCurrentAdmin) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]" dir="rtl">
                <Navbar />
                <div className="container mx-auto p-6 flex flex-col items-center justify-center h-96">
                    <ShieldAlert size={56} className="text-rose-500 mb-3" />
                    <h2 className="text-xl font-black text-slate-900">صلاحية مدير المنشأة مطلوبة</h2>
                    <p className="text-xs text-slate-500 mt-1">هذه الشاشة مخصصة لإدارة حوكمة المستخدمين والصلاحيات فقط.</p>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                            <KeyRound className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                حوكمة المستخدمين ومصفوفة الصلاحيات (Enterprise RBAC)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                6 قوالب أدوار جاهزة + 14 صلاحية دقيقة موزعة على 4 نطاقات SAP مع توثيق تلقائي لكل تعديل في سجل التدقيق
                            </p>
                        </div>
                    </div>

                    {/* Tab Switcher */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                        <button
                            onClick={() => setActiveTab('USERS')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'USERS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Users className="w-3.5 h-3.5 text-indigo-600" />
                            مصفوفة الصلاحيات
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-800 border border-indigo-200">
                                {users.length}
                            </span>
                        </button>
                        <button
                            onClick={() => setActiveTab('ACTIVITY')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'ACTIVITY' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <History className="w-3.5 h-3.5 text-slate-600" />
                            نشاط الموظفين
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-slate-200 text-slate-700">
                                {audits.length}
                            </span>
                        </button>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel
                        </Button>
                        <Button size="sm" variant="secondary" onClick={loadAll} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                        <Button size="sm" onClick={openCreateModal} className="h-8 px-3 text-xs">
                            <UserPlus className="w-3.5 h-3.5 ml-1" />
                            إضافة موظف / دور
                        </Button>
                    </div>
                </div>

                {/* Toast */}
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

                {/* 4 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-4 gap-2">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">استهلاك حصة الباقة</span>
                        <span className="text-base font-black text-slate-900 font-mono">{stats.total} / {maxUsers}</span>
                    </div>
                    <div className="bg-purple-50/70 border border-purple-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-purple-800">المدراء العامون (ADMIN)</span>
                        <span className="text-base font-black text-purple-900 font-mono">{stats.admins}</span>
                    </div>
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">فريق الإدارة والمبيعات</span>
                        <span className="text-base font-black text-blue-900 font-mono">{stats.cashiers}</span>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-800">أمناء المخازن والتسليم</span>
                        <span className="text-base font-black text-amber-900 font-mono">{stats.warehouse}</span>
                    </div>
                </div>

                {/* Main Card (Internal Scroll Only) */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                    {activeTab === 'USERS' ? (
                        <>
                            <div className="shrink-0 px-3 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                                <div className="relative w-72">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        placeholder="بحث باسم الموظف، اسم الدخول، أو الفرع..."
                                        className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                                    />
                                </div>
                                <div className="flex items-center gap-1">
                                    {[
                                        { k: 'ALL', l: 'الكل' },
                                        { k: 'ADMIN', l: 'مدراء' },
                                        { k: 'CASHIER', l: 'مبيعات وإدارة' },
                                        { k: 'WAREHOUSE', l: 'مخازن' }
                                    ].map(f => (
                                        <button
                                            key={f.k}
                                            onClick={() => setRoleFilter(f.k)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all ${
                                                roleFilter === f.k
                                                    ? 'bg-slate-900 text-white border-slate-900'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {f.l}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right text-xs">
                                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                        <tr>
                                            <th className="py-2 px-3 font-bold">الموظف واسم الدخول</th>
                                            <th className="py-2 px-3 font-bold">الدور والقالب الوظيفي</th>
                                            <th className="py-2 px-3 font-bold">الصلاحيات المفعّلة (من 14)</th>
                                            <th className="py-2 px-3 font-bold">الفرع المخصص</th>
                                            <th className="py-2 px-3 font-bold text-center">إجراءات</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {loading ? (
                                            <tr>
                                                <td colSpan={5} className="py-10 text-center text-slate-400">جاري تحميل المستخدمين...</td>
                                            </tr>
                                        ) : filteredUsers.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-10 text-center text-slate-400">لا يوجد مستخدمون مطابقون</td>
                                            </tr>
                                        ) : (
                                            filteredUsers.map(u => {
                                                const resolved = resolveUserPermissions(u.role, u.permissions)
                                                const activePerms = PERMISSION_LABELS.filter(p => resolved[p.key])
                                                const matchedPreset = detectMatchingPreset(u.role, resolved)
                                                const isAdminUser = u.role === 'ADMIN' || u.role === 'SUPER_ADMIN'
                                                return (
                                                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                                                        <td className="py-2 px-3">
                                                            <div className="font-black text-slate-900">{u.fullName || u.username}</div>
                                                            <div className="text-[10.5px] font-mono text-indigo-700">@{u.username}</div>
                                                        </td>
                                                        <td className="py-2 px-3">
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-black border ${
                                                                    isAdminUser
                                                                        ? 'bg-purple-50 text-purple-800 border-purple-200'
                                                                        : u.role === 'WAREHOUSE'
                                                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                        : 'bg-blue-50 text-blue-800 border-blue-200'
                                                                }`}>
                                                                    {u.role === 'SUPER_ADMIN'
                                                                        ? 'مدير المنصة'
                                                                        : u.role === 'ADMIN'
                                                                        ? 'مدير عام'
                                                                        : u.role === 'WAREHOUSE'
                                                                        ? 'أمين مخزن'
                                                                        : 'موظف عمليات/مبيعات'}
                                                                </span>
                                                                {matchedPreset && (
                                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${matchedPreset.badgeColor}`}>
                                                                        {matchedPreset.shortTag}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td className="py-2 px-3">
                                                            {isAdminUser ? (
                                                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700">
                                                                    <ShieldCheck className="w-3.5 h-3.5" />
                                                                    كافة الصلاحيات المؤسسية ({PERMISSION_LABELS.length}/{PERMISSION_LABELS.length})
                                                                </span>
                                                            ) : (
                                                                <div className="flex flex-wrap items-center gap-1">
                                                                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-mono font-black">
                                                                        {activePerms.length}/{PERMISSION_LABELS.length}
                                                                    </span>
                                                                    {activePerms.slice(0, 4).map(p => (
                                                                        <span
                                                                            key={p.key}
                                                                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold"
                                                                        >
                                                                            {p.label}
                                                                        </span>
                                                                    ))}
                                                                    {activePerms.length > 4 && (
                                                                        <span className="text-[10px] font-bold text-indigo-700">
                                                                            +{activePerms.length - 4} أخرى
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-3 text-slate-700 font-bold">
                                                            <span className="inline-flex items-center gap-1">
                                                                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                                                {isAdminUser
                                                                    ? `جميع فروع المنشأة (${branches.length})`
                                                                    : (u.branch?.name || branches.find(b => b.id === u.branchId)?.name || 'غير محدد')}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-3">
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    onClick={() => openEditModal(u)}
                                                                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 flex items-center gap-1"
                                                                >
                                                                    <Edit2 className="w-3 h-3" />
                                                                    الصلاحيات
                                                                </button>
                                                                {currentUser?.id !== u.id && u.role !== 'SUPER_ADMIN' && (
                                                                    <button
                                                                        onClick={() => handleDelete(u)}
                                                                        className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                                                                        title="حذف الحساب"
                                                                    >
                                                                        <Trash2 className="w-3.5 h-3.5" />
                                                                    </button>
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
                        </>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">الموظف والدور</th>
                                        <th className="py-2 px-3 font-bold">الفرع</th>
                                        <th className="py-2 px-3 font-bold">تفاصيل الحركة الموثقة</th>
                                        <th className="py-2 px-3 font-bold">التوقيت</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {audits.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="py-10 text-center text-slate-400">لا توجد حركات مسجلة مؤخراً</td>
                                        </tr>
                                    ) : (
                                        audits.map(a => (
                                            <tr key={a.id} className="hover:bg-slate-50">
                                                <td className="py-2 px-3 font-bold text-slate-900">
                                                    {a.username || 'النظام'}
                                                    <span className="block text-[10px] text-indigo-600">{a.userRole || ''}</span>
                                                </td>
                                                <td className="py-2 px-3 text-slate-700">{a.branch?.name || '-'}</td>
                                                <td className="py-2 px-3 text-slate-800 font-bold">{a.summary}</td>
                                                <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                                    {new Date(a.createdAt).toLocaleString('ar-EG')}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Enterprise RBAC Create/Edit Modal (Zero-overflow internal scroll) */}
            {isFormOpen && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <form
                        onSubmit={handleSave}
                        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
                    >
                        <div className="shrink-0 px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                                {editingUserId ? `تعديل مصفوفة صلاحيات (${formData.username})` : 'إنشاء حساب موظف وتعيين مصفوفة الصلاحيات (RBAC)'}
                            </h2>
                            <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 rounded-lg hover:bg-slate-200">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
                            {/* Row 1: Identity & Branch */}
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الاسم الوظيفي *</label>
                                    <input
                                        type="text"
                                        placeholder="مثال: سارة — المدير المالي"
                                        className="w-full h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-bold focus:border-indigo-500 outline-none"
                                        value={formData.fullName}
                                        onChange={e => setFormData({ ...formData, fullName: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم الدخول *</label>
                                    <input
                                        type="text"
                                        required
                                        disabled={Boolean(editingUserId)}
                                        placeholder="cfo_user"
                                        className="w-full h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-mono font-bold focus:border-indigo-500 outline-none disabled:bg-slate-100"
                                        value={formData.username}
                                        onChange={e => setFormData({ ...formData, username: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        كلمة المرور {editingUserId && <span className="text-[9px] text-amber-600">(اختياري)</span>}
                                    </label>
                                    <input
                                        type="password"
                                        required={!editingUserId}
                                        className="w-full h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-bold focus:border-indigo-500 outline-none"
                                        value={formData.password}
                                        onChange={e => setFormData({ ...formData, password: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الدور الأساسي</label>
                                    <select
                                        className="w-full h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white"
                                        value={formData.role}
                                        onChange={e => {
                                            const r = e.target.value
                                            setSelectedPresetId(null)
                                            setFormData({ ...formData, role: r, permissions: getDefaultPermissionsForRole(r) })
                                        }}
                                    >
                                        <option value="CASHIER">إدارة / مبيعات / مالية</option>
                                        <option value="WAREHOUSE">أمين مخزن وتسليم</option>
                                        <option value="ADMIN">مدير عام (كافة الصلاحيات)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الفرع التابع له</label>
                                    <select
                                        disabled={formData.role === 'ADMIN'}
                                        required={formData.role !== 'ADMIN'}
                                        className="w-full h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white disabled:bg-slate-100"
                                        value={formData.branchId}
                                        onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                                    >
                                        {formData.role === 'ADMIN' ? (
                                            <option value="">جميع فروع المنشأة</option>
                                        ) : (
                                            <>
                                                <option value="">اختر الفرع...</option>
                                                {branches.map(b => (
                                                    <option key={b.id} value={b.id}>{b.name}</option>
                                                ))}
                                            </>
                                        )}
                                    </select>
                                </div>
                            </div>

                            {/* Row 2: 6 One-Click Enterprise Role Presets */}
                            {formData.role !== 'ADMIN' && (
                                <div className="bg-indigo-50/50 border border-indigo-200/80 rounded-xl p-2.5 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="font-black text-indigo-950 flex items-center gap-1.5 text-[11.5px]">
                                            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                            قوالب الأدوار الوظيفية الجاهزة (تطبيق فوري بضغطة زر):
                                        </span>
                                        <span className="text-[10px] font-bold text-indigo-700">
                                            مفعّل حالياً: {PERMISSION_LABELS.filter(p => formData.permissions[p.key]).length} / {PERMISSION_LABELS.length} صلاحية
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                        {ENTERPRISE_ROLE_PRESETS.map(preset => {
                                            const active = selectedPresetId === preset.id
                                            return (
                                                <button
                                                    key={preset.id}
                                                    type="button"
                                                    onClick={() => applyPreset(preset.id)}
                                                    className={`p-2 rounded-lg border text-right transition-all ${
                                                        active
                                                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                                            : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-400'
                                                    }`}
                                                >
                                                    <div className="font-black text-[11px] leading-tight">{preset.name}</div>
                                                    <div className={`text-[9.5px] mt-0.5 line-clamp-1 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                                                        {preset.description}
                                                    </div>
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* Row 3: 14 Granular Capabilities by Domain */}
                            {formData.role !== 'ADMIN' && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    {DOMAINS.map(domain => {
                                        const domainPerms = PERMISSION_LABELS.filter(p => p.domain === domain)
                                        return (
                                            <div key={domain} className="border border-slate-200 rounded-xl p-2.5 bg-slate-50/50 space-y-1.5">
                                                <div className="font-black text-[11px] text-slate-800 border-b border-slate-200 pb-1">
                                                    {PERMISSION_DOMAIN_LABELS[domain]}
                                                </div>
                                                <div className="space-y-1">
                                                    {domainPerms.map(p => (
                                                        <label
                                                            key={p.key}
                                                            className={`flex items-start gap-2 p-1.5 rounded-lg border cursor-pointer transition-all ${
                                                                formData.permissions[p.key]
                                                                    ? 'bg-white border-indigo-300 shadow-2xs'
                                                                    : 'bg-white/60 border-transparent hover:border-slate-200'
                                                            }`}
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(formData.permissions[p.key])}
                                                                onChange={e => {
                                                                    setSelectedPresetId(null)
                                                                    setFormData(prev => ({
                                                                        ...prev,
                                                                        permissions: {
                                                                            ...prev.permissions,
                                                                            [p.key]: e.target.checked
                                                                        }
                                                                    }))
                                                                }}
                                                                className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                                                            />
                                                            <div>
                                                                <div className="font-bold text-[11px] text-slate-900 leading-tight">{p.label}</div>
                                                                <div className="text-[9.5px] text-slate-500 leading-tight">{p.description}</div>
                                                            </div>
                                                        </label>
                                                    ))}
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="shrink-0 px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                            <Button type="button" size="sm" variant="secondary" onClick={() => setIsFormOpen(false)}>إلغاء</Button>
                            <Button type="submit" size="sm" disabled={saving}>
                                {saving ? 'جاري الحفظ...' : 'حفظ الحساب ومصفوفة الصلاحيات'}
                            </Button>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
