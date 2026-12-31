'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Button from '@/components/ui/Button'
import { useTenant } from '@/components/TenantProvider'
import { COMPANY_BANKS, type CompanyBankOption } from '@/lib/companyBanks'
import {
    Trash2, Plus, Receipt, Calendar as CalendarIcon, ChevronRight,
    ChevronLeft, Pencil, Banknote, Landmark, X, Loader2
} from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'

interface Expense {
    id: number
    description: string
    amount: number
    date: string
    category: string
    paymentMethod?: string | null
    bankName?: string | null
    employeeId?: number | null
    employee?: { name: string }
    supplierId?: number | null
    supplier?: { name: string }
}

const CATEGORIES = [
    { id: 'سداد موردين', label: 'سداد موردين', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    { id: 'توريدات', label: 'توريدات', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { id: 'مشتريات', label: 'مشتريات', color: 'bg-teal-50 text-teal-700 border-teal-200' },
    { id: 'عتالة وترحيل', label: 'عتالة وترحيل', color: 'bg-blue-50 text-blue-700 border-blue-200' },
    { id: 'النثريات', label: 'النثريات', color: 'bg-amber-50 text-amber-800 border-amber-200' },
    { id: 'تشغيلية', label: 'تشغيلية', color: 'bg-slate-100 text-slate-700 border-slate-200' },
    { id: 'الفطور', label: 'الفطور', color: 'bg-rose-50 text-rose-700 border-rose-200' },
    { id: 'صدقة', label: 'صدقة', color: 'bg-purple-50 text-purple-700 border-purple-200' },
    { id: 'الرواتب', label: 'الرواتب', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
]

function getTodaySudanStr() {
    return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function MizanExpensesPage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'
    const defaultBank = COMPANY_BANKS[0].name

    const [date, setDate] = useState(getTodaySudanStr())
    const [expenses, setExpenses] = useState<Expense[]>([])
    const [loading, setLoading] = useState(true)
    const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null)
    const [newExpense, setNewExpense] = useState({
        description: '', amount: '', date: getTodaySudanStr(), category: 'تشغيلية',
        paymentMethod: 'CASH' as 'CASH' | 'BANK', bankName: defaultBank, employeeId: '', supplierId: ''
    })
    const [submitting, setSubmitting] = useState(false)
    const [selectedCategory, setSelectedCategory] = useState<string>('all')
    const [employees, setEmployees] = useState<any[]>([])
    const [suppliers, setSuppliers] = useState<any[]>([])
    const [companyBanks, setCompanyBanks] = useState<CompanyBankOption[]>(COMPANY_BANKS)

    const changeDateByDays = (days: number) => {
        const base = date ? new Date(date) : new Date()
        base.setDate(base.getDate() + days)
        setDate(base.toISOString().split('T')[0])
    }

    const startEdit = (expense: Expense) => {
        setEditingExpenseId(expense.id)
        setNewExpense({
            description: expense.description, amount: String(expense.amount),
            date: new Date(expense.date).toISOString().split('T')[0], category: expense.category,
            paymentMethod: expense.paymentMethod === 'BANK' ? 'BANK' : 'CASH',
            bankName: expense.bankName || defaultBank,
            employeeId: expense.employeeId ? String(expense.employeeId) : '',
            supplierId: expense.supplierId ? String(expense.supplierId) : ''
        })
    }

    const resetForm = (targetDate = date) => {
        setEditingExpenseId(null)
        setNewExpense({ description: '', amount: '', date: targetDate, category: 'تشغيلية', paymentMethod: 'CASH', bankName: defaultBank, employeeId: '', supplierId: '' })
    }

    const fetchExpenses = (selectedDate: string) => {
        setLoading(true)
        fetch(`/api/expenses?date=${selectedDate}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => setExpenses(Array.isArray(data) ? data : []))
            .catch(() => {})
            .finally(() => setLoading(false))
    }

    useEffect(() => {
        Promise.all([
            fetch('/api/employees', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/banks', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
        ]).then(([empData, supData, bankData]) => {
            if (Array.isArray(empData)) setEmployees(empData)
            if (Array.isArray(supData)) setSuppliers(supData)
            if (bankData && Array.isArray(bankData.companyBanks) && bankData.companyBanks.length > 0) {
                setCompanyBanks(bankData.companyBanks)
            }
        })
    }, [])

    useEffect(() => { fetchExpenses(date) }, [date])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newExpense.description.trim() || !newExpense.amount) return
        setSubmitting(true)
        try {
            const url = editingExpenseId ? `/api/expenses/${editingExpenseId}` : '/api/expenses'
            const method = editingExpenseId ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method, headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    description: newExpense.description.trim(), amount: newExpense.amount, date: newExpense.date,
                    category: newExpense.category, paymentMethod: newExpense.paymentMethod,
                    bankName: newExpense.paymentMethod === 'BANK' ? newExpense.bankName : null,
                    employeeId: newExpense.employeeId || null, supplierId: newExpense.supplierId || null
                })
            })
            if (res.ok) {
                const savedExpense = await res.json()
                if (editingExpenseId) setExpenses(prev => prev.map(ex => (ex.id === editingExpenseId ? savedExpense : ex)))
                else if (newExpense.date === date) setExpenses(prev => [...prev, savedExpense])
                resetForm(date)
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حفظ المنصرف')
            }
        } finally { setSubmitting(false) }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا المصروف؟')) return
        const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' })
        if (res.ok) setExpenses(prev => prev.filter(e => e.id !== id))
    }

    const filteredExpenses = useMemo(() => selectedCategory === 'all' ? expenses : expenses.filter(e => e.category === selectedCategory), [expenses, selectedCategory])
    const { totalExpenses, cashExpenses, bankExpenses } = useMemo(() => {
        const clean = filteredExpenses.filter(e => e.category !== 'سعر الصرف')
        const cash = clean.filter(e => e.paymentMethod !== 'BANK').reduce((s, e) => s + Number(e.amount || 0), 0)
        const bank = clean.filter(e => e.paymentMethod === 'BANK').reduce((s, e) => s + Number(e.amount || 0), 0)
        return { totalExpenses: cash + bank, cashExpenses: cash, bankExpenses: bank }
    }, [filteredExpenses])

    const getCategoryStyle = (cat: string) => CATEGORIES.find(c => c.id === cat)?.color || 'bg-slate-100 text-slate-700 border-slate-200'

    return (
        <WorkspaceShell>
                <section className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                        <div>
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">المنصرفات اليومية</h1>
                            <p className="text-[11px] text-slate-500">ترحيل فوري تلقائي لدفتر الأستاذ العام (SAP FI)</p>
                        </div>
                        <div className="hidden md:flex items-center gap-2 pr-3 border-r border-slate-200 text-xs">
                            <div className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200"><span className="text-[10px] text-slate-500 ml-1">الإجمالي:</span><span className="font-mono font-bold text-slate-900">{totalExpenses.toLocaleString('en-US')} {cur}</span></div>
                            <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200"><span className="text-[10px] text-emerald-800 ml-1">كاش:</span><span className="font-mono font-bold text-emerald-700">{cashExpenses.toLocaleString('en-US')}</span></div>
                            <div className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200"><span className="text-[10px] text-blue-800 ml-1">بنوك:</span><span className="font-mono font-bold text-blue-700">{bankExpenses.toLocaleString('en-US')}</span></div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <div className="flex items-center bg-white rounded-lg border border-slate-300 overflow-hidden h-8">
                            <button type="button" onClick={() => changeDateByDays(1)} className="px-2 h-full text-slate-500 hover:bg-slate-100 border-l border-slate-200"><ChevronRight size={15} /></button>
                            <div className="flex items-center gap-1.5 px-2"><CalendarIcon size={13} className="text-slate-400" /><input type="date" value={date} onChange={e => setDate(e.target.value)} className="bg-transparent border-none outline-none font-mono font-bold text-xs text-slate-800 w-28" /></div>
                            <button type="button" onClick={() => changeDateByDays(-1)} className="px-2 h-full text-slate-500 hover:bg-slate-100 border-r border-slate-200"><ChevronLeft size={15} /></button>
                        </div>
                        <Link href="/expenses/report" className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"><Receipt size={13} /><span>تقرير مفصل</span></Link>
                    </div>
                </section>

                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5">
                    <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs flex flex-col overflow-y-auto">
                        <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100">
                            <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><Plus size={14} className="text-blue-700" /><span>{editingExpenseId ? 'تعديل منصرف' : 'قيد منصرف جديد'}</span></h2>
                            {editingExpenseId && <button type="button" onClick={() => resetForm(date)} className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-0.5"><X size={13} /> إلغاء</button>}
                        </div>
                        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs flex-1 flex flex-col justify-between">
                            <div className="space-y-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">التصنيف</label>
                                        <select className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-semibold" value={newExpense.category} onChange={e => setNewExpense({ ...newExpense, category: e.target.value })}>
                                            {CATEGORIES.map(cat => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">التاريخ</label>
                                        <input type="date" className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-mono text-[11px] font-semibold" value={newExpense.date} onChange={e => setNewExpense({ ...newExpense, date: e.target.value })} required />
                                    </div>
                                </div>
                                {newExpense.category === 'الرواتب' && (
                                    <select className="w-full h-8 px-2 rounded-lg border border-indigo-300 bg-indigo-50/40 font-semibold" value={newExpense.employeeId} onChange={e => setNewExpense({ ...newExpense, employeeId: e.target.value })} required>
                                        <option value="">-- اختر الموظف --</option>{employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
                                    </select>
                                )}
                                {newExpense.category === 'سداد موردين' && (
                                    <select className="w-full h-8 px-2 rounded-lg border border-indigo-300 bg-indigo-50/40 font-semibold" value={newExpense.supplierId} onChange={e => { const id = e.target.value; const f = suppliers.find(s => String(s.id) === id); setNewExpense({ ...newExpense, supplierId: id, description: f ? `دفعة سداد المورد: ${f.name}` : newExpense.description }) }} required>
                                        <option value="">-- اختر المورد --</option>{suppliers.map(sup => <option key={sup.id} value={sup.id}>{sup.name}</option>)}
                                    </select>
                                )}
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">البيان / الوصف</label>
                                    <input type="text" className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white" placeholder="مثال: عتالة، كهرباء، سداد مورد..." value={newExpense.description} onChange={e => setNewExpense({ ...newExpense, description: e.target.value })} required />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">المبلغ ({cur})</label>
                                    <input type="number" min="1" dir="ltr" className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold text-sm text-right" placeholder="0" value={newExpense.amount} onChange={e => setNewExpense({ ...newExpense, amount: e.target.value })} required />
                                </div>
                                <div className="space-y-2 pt-1 border-t border-slate-100">
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <button type="button" onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'CASH' })} className={`h-8 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1 ${newExpense.paymentMethod === 'CASH' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'}`}><Banknote size={13} /> نقداً</button>
                                        <button type="button" onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'BANK', bankName: newExpense.bankName || defaultBank })} className={`h-8 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1 ${newExpense.paymentMethod === 'BANK' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-200'}`}><Landmark size={13} /> بنك</button>
                                    </div>
                                    {newExpense.paymentMethod === 'BANK' && (
                                        <select value={newExpense.bankName} onChange={e => setNewExpense({ ...newExpense, bankName: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-blue-300 bg-blue-50/40 text-xs font-semibold">
                                            {companyBanks.map(b => <option key={b.key} value={b.name}>{b.name}</option>)}
                                        </select>
                                    )}
                                </div>
                            </div>
                            <Button type="submit" variant="primary" disabled={submitting} className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1.5">
                                {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
                                <span>{editingExpenseId ? 'حفظ تعديل المصروف' : 'اعتماد وحفظ المصروف'}</span>
                            </Button>
                        </form>
                    </section>

                    <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                        <div className="shrink-0 px-3 py-1.5 border-b border-slate-100 bg-slate-50/40 flex items-center gap-1.5 overflow-x-auto">
                            <button type="button" onClick={() => setSelectedCategory('all')} className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 border ${selectedCategory === 'all' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-200'}`}>الكل ({expenses.length})</button>
                            {CATEGORIES.map(cat => <button key={cat.id} type="button" onClick={() => setSelectedCategory(cat.id)} className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 border ${selectedCategory === cat.id ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-200'}`}>{cat.label}</button>)}
                        </div>
                        <div className="flex-1 min-h-0 overflow-auto">
                            {loading ? <div className="h-full flex items-center justify-center p-10 text-slate-400 text-xs gap-2"><Loader2 size={16} className="animate-spin text-blue-600" /><span>جاري تحميل منصرفات اليوم...</span></div>
                            : filteredExpenses.length === 0 ? <div className="h-full flex flex-col items-center justify-center p-10 text-slate-400 text-xs gap-2"><Receipt size={32} className="opacity-40" /><span>لا توجد مصروفات في {date}</span></div>
                            : (
                                <table className="w-full text-right border-collapse min-w-[580px] text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                                        <tr><th className="py-2 px-3">البيان / الوصف</th><th className="py-2 px-2.5 w-28">التصنيف</th><th className="py-2 px-2.5 w-36">وسيلة الصرف</th><th className="py-2 px-3 text-left w-28">المبلغ</th><th className="py-2 px-2 text-center w-20">إجراء</th></tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredExpenses.map(expense => (
                                            <tr key={expense.id} className="hover:bg-slate-50/70">
                                                <td className="py-1.5 px-3"><div className="font-semibold text-slate-900">{expense.description}</div>{(expense.employee || expense.supplier) && <div className="text-[10.5px] text-slate-500">{expense.employee?.name || expense.supplier?.name}</div>}</td>
                                                <td className="py-1.5 px-2.5"><span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${getCategoryStyle(expense.category)}`}>{expense.category}</span></td>
                                                <td className="py-1.5 px-2.5">{expense.paymentMethod === 'BANK' ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10.5px] font-semibold"><Landmark size={11} /> {expense.bankName || 'بنك'}</span> : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-semibold"><Banknote size={11} /> كاش</span>}</td>
                                                <td className="py-1.5 px-3 text-left font-mono font-bold text-slate-900">{Number(expense.amount || 0).toLocaleString('en-US')}</td>
                                                <td className="py-1.5 px-2 text-center"><div className="inline-flex items-center gap-1"><button type="button" onClick={() => startEdit(expense)} className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50"><Pencil size={13} /></button><button type="button" onClick={() => handleDelete(expense.id)} className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 size={13} /></button></div></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </section>
                </div>
        </WorkspaceShell>
    )
}
