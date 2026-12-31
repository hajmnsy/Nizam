'use client'

import { useState, useEffect, useMemo } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    CreditCard,
    Plus,
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Clock,
    Download,
    RefreshCw,
    Trash2,
    X,
    ArrowDownLeft,
    ArrowUpRight
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

function getTodayStr() {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function ChequesPage() {
    const [loading, setLoading] = useState(true)
    const [cheques, setCheques] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [suppliers, setSuppliers] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [currentUser, setCurrentUser] = useState<any>(null)

    const [directionFilter, setDirectionFilter] = useState('ALL')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [searchQuery, setSearchQuery] = useState('')

    const [showModal, setShowModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [form, setForm] = useState({
        chequeNumber: '',
        bankName: 'بنك الخرطوم',
        direction: 'INCOMING',
        partyName: '',
        customerId: '',
        supplierId: '',
        amount: '',
        currency: 'SDG',
        currencyRate: '1',
        issueDate: getTodayStr(),
        dueDate: getTodayStr(),
        branchId: '',
        notes: ''
    })

    const loadData = async () => {
        setLoading(true)
        try {
            const params = new URLSearchParams()
            if (directionFilter !== 'ALL') params.set('direction', directionFilter)
            if (statusFilter !== 'ALL') params.set('status', statusFilter)
            const [resData, meData] = await Promise.all([
                fetch(`/api/cheques?${params.toString()}`, { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])
            if (meData && !meData.error) setCurrentUser(meData)
            if (resData && !resData.error) {
                setCheques(Array.isArray(resData.cheques) ? resData.cheques : [])
                setBranches(Array.isArray(resData.branches) ? resData.branches : [])
                setCustomers(Array.isArray(resData.customers) ? resData.customers : [])
                setSuppliers(Array.isArray(resData.suppliers) ? resData.suppliers : [])
                setSummary(resData.summary || {})
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData()
    }, [directionFilter, statusFilter])

    const filteredCheques = useMemo(() => {
        if (!searchQuery.trim()) return cheques
        const q = searchQuery.trim().toLowerCase()
        return cheques.filter(
            c =>
                String(c.chequeNumber || '').toLowerCase().includes(q) ||
                String(c.partyName || '').toLowerCase().includes(q) ||
                String(c.bankName || '').toLowerCase().includes(q)
        )
    }, [cheques, searchQuery])

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const res = await fetch('/api/cheques', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...form,
                    amount: parseFloat(form.amount),
                    currencyRate: parseFloat(form.currencyRate || '1') || 1,
                    customerId: form.customerId ? parseInt(form.customerId, 10) : null,
                    supplierId: form.supplierId ? parseInt(form.supplierId, 10) : null,
                    branchId: form.branchId ? parseInt(form.branchId, 10) : undefined
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowModal(false)
                setForm({
                    chequeNumber: '',
                    bankName: 'بنك الخرطوم',
                    direction: 'INCOMING',
                    partyName: '',
                    customerId: '',
                    supplierId: '',
                    amount: '',
                    currency: 'SDG',
                    currencyRate: '1',
                    issueDate: getTodayStr(),
                    dueDate: getTodayStr(),
                    branchId: '',
                    notes: ''
                })
                loadData()
            } else {
                alert(data.error || 'فشل تسجيل الشيك')
            }
        } finally {
            setSaving(false)
        }
    }

    const handleStatusChange = async (cheque: any, status: string) => {
        const label = status === 'COLLECTED' ? 'تحصيل' : status === 'BOUNCED' ? 'تسجيل ارتداد' : 'إلغاء'
        if (!confirm(`هل تريد ${label} الشيك #${cheque.chequeNumber} (${cheque.partyName})؟`)) return
        const res = await fetch(`/api/cheques/${cheque.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status })
        })
        if (res.ok) loadData()
        else {
            const d = await res.json()
            alert(d.error || 'فشل تحديث الحالة')
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا الشيك من السجل؟')) return
        const res = await fetch(`/api/cheques/${id}`, { method: 'DELETE' })
        if (res.ok) loadData()
    }

    const handleExportExcel = () => {
        const headers = ['رقم الشيك', 'النوع', 'البنك', 'الجهة', 'المبلغ', 'العملة', 'تاريخ الاستحقاق', 'الحالة', 'الفرع']
        const rows = filteredCheques.map(c => [
            c.chequeNumber,
            c.direction === 'INCOMING' ? 'وارد (من عميل)' : 'صادر (لمورد)',
            c.bankName,
            c.partyName,
            c.amount,
            c.currency,
            new Date(c.dueDate).toLocaleDateString('ar-EG'),
            c.status,
            c.branch?.name || '-'
        ])
        downloadExcelCsv(`سجل-الشيكات-${getTodayStr()}.csv`, headers, rows)
    }

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
                        <CreditCard size={16} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            إدارة الشيكات وتواريخ الاستحقاق
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            الشيكات الواردة من العملاء والصادرة للموردين وتنبيهات الاستحقاق والتحصيل
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button onClick={handleExportExcel} variant="outline" className="h-8 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 font-bold text-xs px-2.5 rounded-lg flex items-center gap-1">
                        <Download size={13} /><span>Excel</span>
                    </Button>
                    <Button onClick={() => setShowModal(true)} className="h-8 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs px-3 rounded-lg flex items-center gap-1 shadow-2xs">
                        <Plus size={14} /><span>تسجيل شيك</span>
                    </Button>
                </div>
            </section>

            {/* Compact Overdue Alert (only when needed) */}
            {((summary.overdueCount || 0) > 0 || (summary.dueSoonCount || 0) > 0) && (
                <div className="shrink-0 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-950">
                    <span className="flex items-center gap-1.5">
                        <AlertTriangle className="text-amber-600 shrink-0" size={14} />
                        تنبيه: ({summary.overdueCount || 0}) متأخر و({summary.dueSoonCount || 0}) يستحق خلال 7 أيام
                    </span>
                    <button type="button" onClick={() => setStatusFilter('PENDING')} className="px-2.5 py-0.5 rounded bg-amber-600 text-white text-[11px]">عرض تحت التحصيل</button>
                </div>
            )}

            {/* Compact 4-Card KPI Strip */}
            <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="px-3 py-2 rounded-xl border border-emerald-200 bg-white">
                    <span className="text-[11px] font-bold text-emerald-700 block">واردة تحت التحصيل</span>
                    <span className="text-base font-black font-mono text-emerald-950">{(summary.pendingIncomingSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span></span>
                </div>
                <div className="px-3 py-2 rounded-xl border border-amber-200 bg-white">
                    <span className="text-[11px] font-bold text-amber-800 block">صادرة تحت التحصيل</span>
                    <span className="text-base font-black font-mono text-amber-950">{(summary.pendingOutgoingSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span></span>
                </div>
                <div className="px-3 py-2 rounded-xl border border-blue-200 bg-white">
                    <span className="text-[11px] font-bold text-blue-700 block">الشيكات المحصّلة</span>
                    <span className="text-base font-black font-mono text-blue-950">{(summary.collectedSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-slate-400">ج.س</span></span>
                </div>
                <div className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/40">
                    <span className="text-[11px] font-bold text-rose-700 block">مرتدة / متأخرة</span>
                    <span className="text-base font-black font-mono text-rose-900">{summary.bouncedCount || 0} مرتد • {summary.overdueCount || 0} متأخر</span>
                </div>
            </section>

            {/* Compact Filters Bar */}
            <section className="shrink-0 flex flex-wrap items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
                <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value)} className="h-8 border border-slate-300 rounded-lg px-2 text-xs font-bold bg-slate-50 outline-none">
                    <option value="ALL">الوارد والصادر</option>
                    <option value="INCOMING">شيكات واردة</option>
                    <option value="OUTGOING">شيكات صادرة</option>
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 border border-slate-300 rounded-lg px-2 text-xs font-bold bg-slate-50 outline-none">
                    <option value="ALL">كل الحالات</option>
                    <option value="PENDING">تحت التحصيل</option>
                    <option value="COLLECTED">محصّل</option>
                    <option value="BOUNCED">مرتد</option>
                    <option value="CANCELLED">ملغي</option>
                </select>
                <div className="flex-1 min-w-[180px]">
                    <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="بحث برقم الشيك، البنك، أو الجهة..." className="h-8 text-xs font-bold" />
                </div>
                <Button onClick={loadData} variant="outline" className="h-8 px-2.5 rounded-lg"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /></Button>
            </section>

            {/* Bounded Scrollable Cheques Table */}
            <Card noPadding className="flex-1 min-h-0 rounded-xl overflow-hidden border border-slate-200 bg-white flex flex-col">
                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                    <table className="w-full text-right border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 font-black text-[11px]">
                            <tr>
                                <th className="py-2 px-3">رقم الشيك والبنك</th>
                                <th className="py-2 px-2.5 text-center">النوع</th>
                                <th className="py-2 px-2.5">الجهة / المستفيد</th>
                                <th className="py-2 px-2.5 text-center">المبلغ</th>
                                <th className="py-2 px-2.5 text-center">الاستحقاق</th>
                                <th className="py-2 px-2.5 text-center">الحالة</th>
                                <th className="py-2 px-2.5 text-center">إجراءات</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                            {loading ? (
                                <tr><td colSpan={7} className="p-8 text-center text-slate-400">جاري التحميل...</td></tr>
                            ) : filteredCheques.length === 0 ? (
                                <tr><td colSpan={7} className="p-8 text-center text-slate-400">لا توجد شيكات مسجلة حالياً</td></tr>
                            ) : (
                                filteredCheques.map(c => (
                                    <tr key={c.id} className={c.isOverdue ? 'bg-rose-50/50' : c.isDueSoon ? 'bg-amber-50/40' : 'hover:bg-slate-50'}>
                                        <td className="py-1.5 px-3">
                                            <div className="font-mono font-black text-slate-900">#{c.chequeNumber}</div>
                                            <div className="text-[10px] text-slate-500">{c.bankName} • {c.branch?.name}</div>
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                            {c.direction === 'INCOMING' ? (
                                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800"><ArrowDownLeft size={10} /> وارد</span>
                                            ) : (
                                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900"><ArrowUpRight size={10} /> صادر</span>
                                            )}
                                        </td>
                                        <td className="py-1.5 px-2.5">
                                            <div className="font-black text-slate-900">{c.partyName}</div>
                                            {c.notes && <div className="text-[10px] text-slate-400 truncate max-w-[180px]">{c.notes}</div>}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center font-mono font-black text-indigo-900 whitespace-nowrap">
                                            {Number(c.amount).toLocaleString()} {c.currency === 'SDG' ? 'ج.س' : c.currency}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                            <div className="font-mono text-slate-800">{new Date(c.dueDate).toLocaleDateString('ar-EG')}</div>
                                            {c.status === 'PENDING' && (
                                                <span className={`text-[10px] font-bold ${c.isOverdue ? 'text-rose-700' : c.isDueSoon ? 'text-amber-700' : 'text-slate-500'}`}>
                                                    {c.isOverdue ? `متأخر ${Math.abs(c.daysUntilDue)} يوم` : c.daysUntilDue === 0 ? 'اليوم!' : `بعد ${c.daysUntilDue} يوم`}
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${c.status === 'COLLECTED' ? 'bg-emerald-100 text-emerald-800' : c.status === 'BOUNCED' ? 'bg-rose-100 text-rose-800' : c.status === 'CANCELLED' ? 'bg-slate-200 text-slate-600' : 'bg-amber-100 text-amber-800'}`}>
                                                {c.status === 'COLLECTED' ? 'محصّل' : c.status === 'BOUNCED' ? 'مرتد' : c.status === 'CANCELLED' ? 'ملغي' : 'تحت التحصيل'}
                                            </span>
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                            <div className="flex items-center justify-center gap-1">
                                                {c.status === 'PENDING' && (
                                                    <>
                                                        <button type="button" onClick={() => handleStatusChange(c, 'COLLECTED')} className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold">تحصيل</button>
                                                        <button type="button" onClick={() => handleStatusChange(c, 'BOUNCED')} className="px-2 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-800 text-[10px] font-bold">ارتداد</button>
                                                    </>
                                                )}
                                                {currentUser?.role === 'ADMIN' && (
                                                    <button type="button" onClick={() => handleDelete(c.id)} className="p-1 rounded bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600"><Trash2 size={12} /></button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>

            {/* Add Cheque Modal */}
            {showModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <Card className="w-full max-w-lg bg-white rounded-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center border-b pb-3">
                            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                                <CreditCard className="text-purple-600" size={22} />
                                تسجيل شيك جديد تحت التحصيل
                            </h3>
                            <button onClick={() => setShowModal(false)} className="p-1 text-slate-400 hover:text-slate-800">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleCreate} className="space-y-3">
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setForm(prev => ({ ...prev, direction: 'INCOMING' }))}
                                    className={`py-2 rounded-lg text-xs font-black ${
                                        form.direction === 'INCOMING' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                                    }`}
                                >
                                    شيك وارد (من عميل)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setForm(prev => ({ ...prev, direction: 'OUTGOING' }))}
                                    className={`py-2 rounded-lg text-xs font-black ${
                                        form.direction === 'OUTGOING' ? 'bg-amber-600 text-white' : 'text-slate-600'
                                    }`}
                                >
                                    شيك صادر (لمورد)
                                </button>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">رقم الشيك *</label>
                                    <Input
                                        value={form.chequeNumber}
                                        onChange={(e) => setForm(prev => ({ ...prev, chequeNumber: e.target.value }))}
                                        required
                                        placeholder="CHQ-10293"
                                        className="h-10 text-xs font-mono font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">البنك المسحوب عليه *</label>
                                    <Input
                                        value={form.bankName}
                                        onChange={(e) => setForm(prev => ({ ...prev, bankName: e.target.value }))}
                                        required
                                        placeholder="بنك الخرطوم"
                                        className="h-10 text-xs font-bold"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        {form.direction === 'INCOMING' ? 'اختر العميل (اختياري)' : 'اختر المورد (اختياري)'}
                                    </label>
                                    {form.direction === 'INCOMING' ? (
                                        <select
                                            value={form.customerId}
                                            onChange={(e) => {
                                                const c = customers.find(x => String(x.id) === e.target.value)
                                                setForm(prev => ({ ...prev, customerId: e.target.value, partyName: c?.name || prev.partyName }))
                                            }}
                                            className="w-full h-10 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white"
                                        >
                                            <option value="">-- تحديد يدوي --</option>
                                            {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                        </select>
                                    ) : (
                                        <select
                                            value={form.supplierId}
                                            onChange={(e) => {
                                                const s = suppliers.find(x => String(x.id) === e.target.value)
                                                setForm(prev => ({ ...prev, supplierId: e.target.value, partyName: s?.name || prev.partyName }))
                                            }}
                                            className="w-full h-10 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white"
                                        >
                                            <option value="">-- تحديد يدوي --</option>
                                            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                        </select>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم الساحب / المستفيد *</label>
                                    <Input
                                        value={form.partyName}
                                        onChange={(e) => setForm(prev => ({ ...prev, partyName: e.target.value }))}
                                        required
                                        className="h-10 text-xs font-bold"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ (ج.س) *</label>
                                    <Input
                                        type="number"
                                        step="any"
                                        min="1"
                                        value={form.amount}
                                        onChange={(e) => setForm(prev => ({ ...prev, amount: e.target.value }))}
                                        required
                                        className="h-10 text-sm font-mono font-black"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-rose-700 mb-1">تاريخ الاستحقاق *</label>
                                    <Input
                                        type="date"
                                        value={form.dueDate}
                                        onChange={(e) => setForm(prev => ({ ...prev, dueDate: e.target.value }))}
                                        required
                                        className="h-10 text-xs font-mono font-bold"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
                                <Input
                                    value={form.notes}
                                    onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
                                    placeholder="رقم فاتورة أو تفاصيل الشيك..."
                                    className="h-10 text-xs font-bold"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="outline" onClick={() => setShowModal(false)} className="text-xs font-bold">
                                    إلغاء
                                </Button>
                                <Button type="submit" disabled={saving} className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-black px-6">
                                    {saving ? 'جاري الحفظ...' : 'حفظ الشيك'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </WorkspaceShell>
    )
}
