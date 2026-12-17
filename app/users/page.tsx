'use client'

import { useState, useEffect } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import { Users, UserPlus, Trash2, Edit2, ShieldAlert, History, Building2, ShieldCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import {
    PERMISSION_LABELS,
    UserPermissions,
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

export default function UsersManagement() {
    const router = useRouter()
    const [users, setUsers] = useState<UserRow[]>([])
    const [audits, setAudits] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [currentUser, setCurrentUser] = useState<any>(null)

    const [isFormOpen, setIsFormOpen] = useState(false)
    const [editingUserId, setEditingUserId] = useState<number | null>(null)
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

    const [branches, setBranches] = useState<any[]>([])

    useEffect(() => {
        fetchCurrentUser()
        fetchUsers()
        fetchBranches()
    }, [])

    const fetchBranches = async () => {
        try {
            const res = await fetch('/api/branches', { cache: 'no-store' })
            const data = await res.json()
            if (Array.isArray(data)) setBranches(data)
        } catch (error) {
            console.error('Failed to fetch branches')
        }
    }

    const fetchCurrentUser = async () => {
        try {
            const res = await fetch('/api/auth/me', { cache: 'no-store' })
            const data = await res.json()
            if (data.error || data.role !== 'ADMIN') {
                router.push('/')
            } else {
                setCurrentUser(data)
            }
        } catch {
            router.push('/')
        }
    }

    const fetchUsers = async () => {
        try {
            const res = await fetch('/api/users', { cache: 'no-store' })
            const data = await res.json()
            if (Array.isArray(data)) {
                setUsers(data)
            } else if (data && Array.isArray(data.users)) {
                setUsers(data.users)
                setAudits(Array.isArray(data.recentUserAudits) ? data.recentUserAudits : [])
            }
            setLoading(false)
        } catch {
            setLoading(false)
        }
    }

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault()
        try {
            const url = editingUserId ? `/api/users/${editingUserId}` : '/api/users'
            const method = editingUserId ? 'PUT' : 'POST'

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })

            if (!res.ok) {
                const data = await res.json()
                alert(data.error || 'حدث خطأ')
                return
            }

            setIsFormOpen(false)
            setFormData({
                username: '',
                fullName: '',
                password: '',
                role: 'CASHIER',
                branchId: '',
                permissions: getDefaultPermissionsForRole('CASHIER')
            })
            setEditingUserId(null)
            fetchUsers()
        } catch {
            alert('تعذر الحفظ')
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف حساب هذا الموظف؟')) return
        try {
            const res = await fetch(`/api/users/${id}`, { method: 'DELETE' })
            if (!res.ok) {
                const data = await res.json()
                alert(data.error || 'فشل الحذف')
                return
            }
            fetchUsers()
        } catch {
            alert('تعذر الحذف')
        }
    }

    const openEdit = (u: UserRow) => {
        setFormData({
            username: u.username,
            fullName: u.fullName || '',
            password: '',
            role: u.role,
            branchId: u.branchId ? u.branchId.toString() : '',
            permissions: resolveUserPermissions(u.role, u.permissions)
        })
        setEditingUserId(u.id)
        setIsFormOpen(true)
    }

    if (loading) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="flex justify-center items-center h-64">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
                </div>
            </main>
        )
    }

    if (currentUser?.role !== 'ADMIN') {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="container mx-auto p-4 flex flex-col items-center justify-center h-96">
                    <ShieldAlert size={64} className="text-red-500 mb-4" />
                    <h2 className="text-2xl font-bold text-gray-800">عذراً، غير مسموح لك بالوصول</h2>
                    <p className="text-gray-500 mt-2">هذه الصفحة مخصصة للمدراء فقط</p>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-12">
            <Navbar />

            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-6xl space-y-3 animate-fade-in-up">
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                            <Users className="text-blue-700" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                إدارة حسابات الموظفين والفروع
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                توزيع صلاحيات الكاشير والمخازن عبر الفروع ومتابعة حركات كل مستخدم
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => {
                            setFormData({
                                username: '',
                                fullName: '',
                                password: '',
                                role: 'CASHIER',
                                branchId: branches[0]?.id?.toString() || '',
                                permissions: getDefaultPermissionsForRole('CASHIER')
                            })
                            setEditingUserId(null)
                            setIsFormOpen(true)
                        }}
                        className="h-8 bg-blue-700 hover:bg-blue-800 text-white px-3.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs"
                    >
                        <UserPlus size={14} />
                        إضافة موظف جديد
                    </button>
                </div>

                {isFormOpen && (
                    <Card className="p-4 border-t-2 border-t-blue-700 bg-white rounded-xl shadow-2xs">
                        <h2 className="text-lg font-black mb-4 text-slate-900">
                            {editingUserId ? 'تعديل حساب وصلاحية الموظف' : 'إضافة حساب موظف جديد'}
                        </h2>
                        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                            <div>
                                <label className="block text-xs font-black text-slate-700 mb-1">الاسم الكامل / الوظيفي للموظف</label>
                                <input
                                    type="text"
                                    placeholder="مثال: أحمد - كاشير السوق"
                                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold focus:border-indigo-500 outline-none"
                                    value={formData.fullName}
                                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-black text-slate-700 mb-1">اسم الدخول (Username)</label>
                                <input
                                    type="text"
                                    required
                                    disabled={!!editingUserId}
                                    placeholder="مثال: cashier_souq2"
                                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono font-bold focus:border-indigo-500 outline-none disabled:bg-slate-100"
                                    value={formData.username}
                                    onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-black text-slate-700 mb-1">
                                    كلمة المرور {editingUserId && <span className="text-[10px] font-normal text-amber-600">(اتركه فارغاً لعدم التغيير)</span>}
                                </label>
                                <input
                                    type="password"
                                    required={!editingUserId}
                                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold focus:border-indigo-500 outline-none"
                                    value={formData.password}
                                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-black text-slate-700 mb-1">الدور الوظيفي والصلاحية</label>
                                <select
                                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-black focus:border-indigo-500 outline-none"
                                    value={formData.role}
                                    onChange={(e) => {
                                        const newRole = e.target.value
                                        setFormData({
                                            ...formData,
                                            role: newRole,
                                            permissions: getDefaultPermissionsForRole(newRole)
                                        })
                                    }}
                                >
                                    <option value="CASHIER">موظف كاشير ومبيعات (Cashier)</option>
                                    <option value="WAREHOUSE">موظف / أمين مخزن وتسليم (Warehouse)</option>
                                    <option value="ADMIN">مدير النظام العام (Admin)</option>
                                </select>
                            </div>
                            {formData.role !== 'ADMIN' && (
                                <div className="md:col-span-2">
                                    <label className="block text-xs font-black text-slate-700 mb-1">الفرع التابع له الموظف</label>
                                    <select
                                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-black focus:border-indigo-500 outline-none"
                                        value={formData.branchId}
                                        onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                                        required
                                    >
                                        <option value="">اختر الفرع...</option>
                                        {branches.map(b => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {formData.role !== 'ADMIN' && (
                                <div className="md:col-span-4 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                            <ShieldCheck size={16} className="text-indigo-600" />
                                            الصلاحيات التفصيلية لهذا الموظف:
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setFormData(prev => ({
                                                    ...prev,
                                                    permissions: getDefaultPermissionsForRole(prev.role)
                                                }))
                                            }
                                            className="text-[11px] font-bold text-indigo-600 hover:underline"
                                        >
                                            استعادة الافتراضي للدور
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                                        {PERMISSION_LABELS.map(p => (
                                            <label
                                                key={p.key}
                                                className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition-all ${
                                                    formData.permissions[p.key]
                                                        ? 'bg-indigo-50/70 border-indigo-300'
                                                        : 'bg-white border-slate-200 hover:bg-slate-50'
                                                }`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(formData.permissions[p.key])}
                                                    onChange={(e) =>
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            permissions: {
                                                                ...prev.permissions,
                                                                [p.key]: e.target.checked
                                                            }
                                                        }))
                                                    }
                                                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500"
                                                />
                                                <div className="text-right">
                                                    <div className="text-[11px] font-black text-slate-900">{p.label}</div>
                                                    <div className="text-[10px] text-slate-500 leading-tight mt-0.5">{p.description}</div>
                                                </div>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="md:col-span-4 flex justify-end gap-2 mt-2">
                                <button
                                    type="button"
                                    onClick={() => setIsFormOpen(false)}
                                    className="px-5 py-2 border border-slate-300 rounded-xl text-xs text-slate-700 hover:bg-slate-50 font-bold"
                                >
                                    إلغاء
                                </button>
                                <button
                                    type="submit"
                                    className="px-6 py-2 bg-indigo-600 rounded-xl text-xs text-white hover:bg-indigo-700 font-black"
                                >
                                    حفظ بيانات الموظف
                                </button>
                            </div>
                        </form>
                    </Card>
                )}

                {/* Users Table */}
                <Card className="overflow-hidden p-0 border border-slate-200 rounded-2xl bg-white">
                    <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs" dir="rtl">
                            <thead className="bg-slate-900 text-white font-black">
                                <tr>
                                    <th className="p-3.5">اسم الموظف</th>
                                    <th className="p-3.5">اسم الدخول</th>
                                    <th className="p-3.5">الدور والصلاحيات المتاحة</th>
                                    <th className="p-3.5">الفرع المخصص</th>
                                    <th className="p-3.5 text-center">تعديل / حذف</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-bold">
                                {users.map((u) => (
                                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="p-3.5 font-black text-slate-900">{u.fullName || u.username}</td>
                                        <td className="p-3.5 font-mono text-indigo-700">{u.username}</td>
                                        <td className="p-3.5">
                                            <span className={`px-3 py-1 rounded-full text-[11px] font-black inline-flex ${
                                                u.role === 'ADMIN'
                                                    ? 'bg-purple-100 text-purple-800'
                                                    : u.role === 'WAREHOUSE'
                                                    ? 'bg-amber-100 text-amber-900'
                                                    : 'bg-blue-100 text-blue-800'
                                            }`}>
                                                {u.role === 'ADMIN'
                                                    ? 'مدير عام (كافة الصلاحيات)'
                                                    : u.role === 'WAREHOUSE'
                                                    ? 'موظف مخزن'
                                                    : 'موظف كاشير'}
                                            </span>
                                            {u.role !== 'ADMIN' && u.permissions && (
                                                <div className="flex flex-wrap gap-1 mt-1.5">
                                                    {PERMISSION_LABELS.filter(p => u.permissions?.[p.key]).map(p => (
                                                        <span
                                                            key={p.key}
                                                            className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-bold"
                                                        >
                                                            {p.label}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-3.5 text-slate-800">
                                            <span className="inline-flex items-center gap-1">
                                                <Building2 size={14} className="text-slate-400" />
                                                {u.role === 'ADMIN'
                                                    ? 'جميع الفروع (السوق، الإشلاق، الغابات)'
                                                    : (u.branch?.name || branches.find(b => b.id === u.branchId)?.name || 'غير محدد')}
                                            </span>
                                        </td>
                                        <td className="p-3.5">
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => openEdit(u)}
                                                    className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                                    title="تعديل بيانات الموظف"
                                                >
                                                    <Edit2 size={16} />
                                                </button>
                                                {currentUser?.id !== u.id && (
                                                    <button
                                                        onClick={() => handleDelete(u.id)}
                                                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                                        title="حذف"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Card>

                {/* Live Staff Edits & Actions Log across All 3 Branches */}
                <Card className="p-6 bg-white border border-slate-200 rounded-2xl space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                            <History size={18} className="text-indigo-600" />
                            <span>سجل التعديلات والعمليات التي قام بها موظفو الكاشير والمخازن</span>
                        </h2>
                        <span className="text-xs font-bold text-slate-500">آخر {audits.length} عملية موثقة</span>
                    </div>

                    {audits.length === 0 ? (
                        <p className="text-xs text-slate-400 font-bold text-center py-6">
                            ستظهر هنا تلقائياً جميع تعديلات الفواتير وتسليمات المخازن وتعديلات الجرد باسم كل موظف وفرعه
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-black">
                                        <th className="p-3">الموظف والرتبة</th>
                                        <th className="p-3">الفرع</th>
                                        <th className="p-3">تفاصيل التعديل أو العملية</th>
                                        <th className="p-3">التوقيت</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold">
                                    {audits.map((a: any) => (
                                        <tr key={a.id} className="hover:bg-slate-50">
                                            <td className="p-3">
                                                <span className="text-slate-900 block font-black">{a.username || 'النظام'}</span>
                                                <span className="text-[10px] text-indigo-600">
                                                    {a.userRole === 'WAREHOUSE' ? 'موظف مخزن' : a.userRole === 'CASHIER' ? 'موظف كاشير' : a.userRole === 'ADMIN' ? 'مدير عام' : ''}
                                                </span>
                                            </td>
                                            <td className="p-3 text-slate-700">{a.branch?.name || '-'}</td>
                                            <td className="p-3 text-slate-800">{a.summary}</td>
                                            <td className="p-3 text-slate-500 font-mono">
                                                {new Date(a.createdAt).toLocaleString('ar-SD')}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>
        </main>
    )
}
