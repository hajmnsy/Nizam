'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Trash2,
    Plus,
    Receipt,
    Calendar as CalendarIcon,
    ChevronRight,
    ChevronLeft,
    Pencil,
    Banknote,
    Landmark,
    X,
    Loader2
} from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { COMPANY_BANKS, getDefaultCompanyBankFromCookie } from '@/lib/companyBanks'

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

interface Employee {
    id: number
    name: string
    monthlySalary: number
}

interface Supplier {
    id: number
    name: string
    company?: string | null
    remainingBalance?: number
}

const CATEGORIES = [
    { id: 'سداد موردين', label: 'سداد موردين', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    { id: 'توريدات', label: 'توريدات', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { id: 'مشتريات', label: 'مشتريات', color: 'bg-teal-50 text-teal-700 border-teal-200' },
    { id: 'عتالة وترحيل', label: 'عتالة وترحيل', color: 'bg-blue-50 text-blue-700 border-blue-200' },
    { id: 'النثريات', label: 'النثريات', color: 'bg-amber-50 text-amber-800 border-amber-200' },
    { id: 'عام', label: 'عام', color: 'bg-slate-100 text-slate-700 border-slate-200' },
    { id: 'الفطور', label: 'الفطور', color: 'bg-rose-50 text-rose-700 border-rose-200' },
    { id: 'صدقة', label: 'صدقة', color: 'bg-purple-50 text-purple-700 border-purple-200' },
    { id: 'الرواتب', label: 'الرواتب', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
]

function getTodaySudanStr() {
    return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function ExpensesPage() {
    const [date, setDate] = useState(getTodaySudanStr())
    const [expenses, setExpenses] = useState<Expense[]>([])
    const [loading, setLoading] = useState(true)
    const [defaultBranchBank, setDefaultBranchBank] = useState<string>('بنك السوق')

    const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null)
    const [newExpense, setNewExpense] = useState({
        description: '',
        amount: '',
        date: getTodaySudanStr(),
        category: 'سداد موردين',
        paymentMethod: 'CASH' as 'CASH' | 'BANK',
        bankName: 'بنك السوق',
        employeeId: '',
        supplierId: ''
    })
    const [submitting, setSubmitting] = useState(false)
    const [selectedCategory, setSelectedCategory] = useState<string>('all')
    const [employees, setEmployees] = useState<Employee[]>([])
    const [suppliers, setSuppliers] = useState<Supplier[]>([])

    const changeDateByDays = (days: number) => {
        const base = date ? new Date(date) : new Date()
        base.setDate(base.getDate() + days)
        setDate(base.toISOString().split('T')[0])
    }

    const startEdit = (expense: Expense) => {
        setEditingExpenseId(expense.id)
        setNewExpense({
            description: expense.description,
            amount: String(expense.amount),
            date: new Date(expense.date).toISOString().split('T')[0],
            category: expense.category,
            paymentMethod: expense.paymentMethod === 'BANK' ? 'BANK' : 'CASH',
            bankName: expense.bankName || defaultBranchBank,
            employeeId: expense.employeeId ? String(expense.employeeId) : '',
            supplierId: expense.supplierId ? String(expense.supplierId) : ''
        })
    }

    const resetForm = (targetDate = date) => {
        setEditingExpenseId(null)
        setNewExpense({
            description: '',
            amount: '',
            date: targetDate,
            category: 'سداد موردين',
            paymentMethod: 'CASH',
            bankName: defaultBranchBank,
            employeeId: '',
            supplierId: ''
        })
    }

    const fetchExpenses = (selectedDate: string) => {
        setLoading(true)
        fetch(`/api/expenses?date=${selectedDate}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setExpenses(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(() => setLoading(false))
    }

    useEffect(() => {
        Promise.all([
            fetch('/api/employees', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
        ]).then(([empData, supData, brData]) => {
            if (Array.isArray(empData)) setEmployees(empData)
            if (Array.isArray(supData)) setSuppliers(supData)
            const resolved = getDefaultCompanyBankFromCookie(Array.isArray(brData) ? brData : [])
            setDefaultBranchBank(resolved)
            setNewExpense(prev => ({ ...prev, bankName: resolved }))
        })
    }, [])

    useEffect(() => {
        fetchExpenses(date)
    }, [date])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newExpense.description.trim() || !newExpense.amount) return

        setSubmitting(true)
        try {
            const url = editingExpenseId ? `/api/expenses/${editingExpenseId}` : '/api/expenses'
            const method = editingExpenseId ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    description: newExpense.description.trim(),
                    amount: newExpense.amount,
                    date: newExpense.date,
                    category: newExpense.category,
                    paymentMethod: newExpense.paymentMethod,
                    bankName: newExpense.paymentMethod === 'BANK' ? newExpense.bankName : null,
                    employeeId: newExpense.employeeId || null,
                    supplierId: newExpense.supplierId || null
                })
            })

            if (res.ok) {
                const savedExpense = await res.json()
                if (editingExpenseId) {
                    setExpenses(prev => prev.map(ex => (ex.id === editingExpenseId ? savedExpense : ex)))
                } else if (newExpense.date === date) {
                    setExpenses(prev => [...prev, savedExpense])
                }
                resetForm(date)
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حفظ المنصرف')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSubmitting(false)
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا المصروف؟')) return
        try {
            const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' })
            if (res.ok) setExpenses(prev => prev.filter(e => e.id !== id))
        } catch (error) {
            console.error(error)
        }
    }

    const filteredExpenses = useMemo(
        () =>
            selectedCategory === 'all'
                ? expenses
                : expenses.filter(e => e.category === selectedCategory),
        [expenses, selectedCategory]
    )

    const { totalExpenses, cashExpenses, bankExpenses } = useMemo(() => {
        const clean = filteredExpenses.filter(e => e.category !== 'سعر الصرف')
        const cash = clean
            .filter(e => e.paymentMethod !== 'BANK')
            .reduce((s, e) => s + Number(e.amount || 0), 0)
        const bank = clean
            .filter(e => e.paymentMethod === 'BANK')
            .reduce((s, e) => s + Number(e.amount || 0), 0)
        return { totalExpenses: cash + bank, cashExpenses: cash, bankExpenses: bank }
    }, [filteredExpenses])

    const getCategoryStyle = (cat: string) =>
        CATEGORIES.find(c => c.id === cat)?.color || 'bg-slate-100 text-slate-700 border-slate-200'

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden bg-[#f6f8fa] flex flex-col font-sans">
            <div className="shrink-0">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. ULTRA-SLIM TOP HEADER BAR */}
                <section className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                        <div>
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                المنصرفات اليومية
                            </h1>
                            <p className="text-[11px] text-slate-500">
                                تسجيل مباشر ومرتبط بالخزينة والبنوك الخمسة
                            </p>
                        </div>

                        {/* Compact Live Totals Strip */}
                        <div className="hidden md:flex items-center gap-2 pr-3 border-r border-gray-200 text-xs">
                            <div className="px-2.5 py-1 rounded-lg bg-slate-50 border border-gray-200">
                                <span className="text-[10px] text-slate-500 ml-1">الإجمالي:</span>
                                <span className="font-mono font-bold text-slate-900 tabular-nums">
                                    {totalExpenses.toLocaleString('en-US')} ج.س
                                </span>
                            </div>
                            <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
                                <span className="text-[10px] text-emerald-800 ml-1">كاش:</span>
                                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                    {cashExpenses.toLocaleString('en-US')}
                                </span>
                            </div>
                            <div className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200">
                                <span className="text-[10px] text-blue-800 ml-1">بنوك:</span>
                                <span className="font-mono font-bold text-blue-700 tabular-nums">
                                    {bankExpenses.toLocaleString('en-US')}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <div className="flex items-center bg-white rounded-lg border border-gray-300 overflow-hidden h-8">
                            <button
                                type="button"
                                onClick={() => changeDateByDays(1)}
                                className="px-2 h-full text-slate-500 hover:bg-slate-100 border-l border-gray-200 transition-colors"
                                title="اليوم التالي"
                            >
                                <ChevronRight size={15} />
                            </button>
                            <div className="flex items-center gap-1.5 px-2.5">
                                <CalendarIcon size={13} className="text-slate-400" />
                                <input
                                    type="date"
                                    value={date}
                                    onChange={e => setDate(e.target.value)}
                                    className="bg-transparent border-none outline-none font-mono font-bold text-xs text-slate-800 w-28"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => changeDateByDays(-1)}
                                className="px-2 h-full text-slate-500 hover:bg-slate-100 border-r border-gray-200 transition-colors"
                                title="اليوم السابق"
                            >
                                <ChevronLeft size={15} />
                            </button>
                        </div>

                        <Link
                            href="/expenses/report"
                            className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                            <Receipt size={13} />
                            <span>تقرير مفصل</span>
                        </Link>
                    </div>
                </section>

                {/* 2. MAIN WORKSPACE: Compact Entry Voucher (Right) + Clean Accounting Table (Left) */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5">
                    {/* Entry Form Card (4 cols) */}
                    <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs flex flex-col overflow-y-auto">
                        <div className="flex items-center justify-between pb-2 mb-3 border-b border-gray-100">
                            <h2 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                <Plus size={14} className="text-blue-700" />
                                <span>{editingExpenseId ? 'تعديل منصرف' : 'قيد منصرف جديد'}</span>
                            </h2>
                            {editingExpenseId && (
                                <button
                                    type="button"
                                    onClick={() => resetForm(date)}
                                    className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 flex items-center gap-0.5"
                                >
                                    <X size={13} />
                                    <span>إلغاء التعديل</span>
                                </button>
                            )}
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-2.5 text-xs flex-1 flex flex-col justify-between">
                            <div className="space-y-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            التصنيف
                                        </label>
                                        <select
                                            className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white font-semibold text-slate-800 outline-none focus:border-blue-600"
                                            value={newExpense.category}
                                            onChange={e => {
                                                const nextCat = e.target.value
                                                setNewExpense({
                                                    ...newExpense,
                                                    category: nextCat,
                                                    employeeId:
                                                        nextCat !== 'الرواتب' && nextCat !== 'النثريات'
                                                            ? ''
                                                            : newExpense.employeeId,
                                                    supplierId:
                                                        nextCat !== 'سداد موردين' ? '' : newExpense.supplierId
                                                })
                                            }}
                                        >
                                            {CATEGORIES.map(cat => (
                                                <option key={cat.id} value={cat.id}>
                                                    {cat.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            التاريخ
                                        </label>
                                        <input
                                            type="date"
                                            className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white font-mono text-[11px] font-semibold outline-none focus:border-blue-600"
                                            value={newExpense.date}
                                            onChange={e => setNewExpense({ ...newExpense, date: e.target.value })}
                                            required
                                        />
                                    </div>
                                </div>

                                {newExpense.category === 'النثريات' && (
                                    <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-2 space-y-1.5">
                                        <div className="flex flex-wrap gap-1">
                                            {[
                                                { label: 'أوفرتايم موظف', prefix: 'أوفرتايم (عمل إضافي)' },
                                                { label: 'حافز موظف', prefix: 'حافز / مكافأة' },
                                                { label: 'نثرية سائق', prefix: 'نثرية سائق عربة' }
                                            ].map(preset => (
                                                <button
                                                    key={preset.prefix}
                                                    type="button"
                                                    onClick={() => {
                                                        const emp = employees.find(
                                                            em => String(em.id) === newExpense.employeeId
                                                        )
                                                        const isDriver = preset.prefix.includes('سائق')
                                                        setNewExpense(prev => ({
                                                            ...prev,
                                                            employeeId: isDriver ? '' : prev.employeeId,
                                                            description:
                                                                !isDriver && emp
                                                                    ? `${preset.prefix} — ${emp.name}`
                                                                    : preset.prefix
                                                        }))
                                                    }}
                                                    className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-[10.5px] font-semibold"
                                                >
                                                    {preset.label}
                                                </button>
                                            ))}
                                        </div>
                                        <select
                                            className="w-full h-8 px-2 rounded-md border border-amber-300 bg-white text-[11px] font-semibold outline-none"
                                            value={newExpense.employeeId}
                                            onChange={e => {
                                                const empId = e.target.value
                                                const emp = employees.find(em => String(em.id) === empId)
                                                setNewExpense(prev => ({
                                                    ...prev,
                                                    employeeId: empId,
                                                    description:
                                                        emp &&
                                                        (!prev.description.trim() ||
                                                            prev.description.startsWith('أوفرتايم') ||
                                                            prev.description.startsWith('حافز'))
                                                            ? `${prev.description.split(' — ')[0] || 'أوفرتايم / حافز'} — ${emp.name}`
                                                            : prev.description
                                                }))
                                            }}
                                        >
                                            <option value="">-- ربط بموظف (اختياري) --</option>
                                            {employees.map(emp => (
                                                <option key={emp.id} value={emp.id}>
                                                    {emp.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                {newExpense.category === 'الرواتب' && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-indigo-800 mb-1">
                                            الموظف (سلفة / راتب)
                                        </label>
                                        <select
                                            className="w-full h-8 px-2 rounded-lg border border-indigo-300 bg-indigo-50/40 font-semibold text-xs outline-none"
                                            value={newExpense.employeeId}
                                            onChange={e =>
                                                setNewExpense({ ...newExpense, employeeId: e.target.value })
                                            }
                                            required
                                        >
                                            <option value="">-- اختر الموظف --</option>
                                            {employees.map(emp => (
                                                <option key={emp.id} value={emp.id}>
                                                    {emp.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                {newExpense.category === 'سداد موردين' && (
                                    <div>
                                        <label className="block text-[11px] font-semibold text-indigo-800 mb-1">
                                            المورد المستفيد
                                        </label>
                                        <select
                                            className="w-full h-8 px-2 rounded-lg border border-indigo-300 bg-indigo-50/40 font-semibold text-xs outline-none"
                                            value={newExpense.supplierId}
                                            onChange={e => {
                                                const id = e.target.value
                                                const found = suppliers.find(s => String(s.id) === id)
                                                setNewExpense({
                                                    ...newExpense,
                                                    supplierId: id,
                                                    description: found
                                                        ? `دفعة سداد حساب المورد: ${found.name}`
                                                        : newExpense.description
                                                })
                                            }}
                                            required
                                        >
                                            <option value="">-- اختر المورد --</option>
                                            {suppliers.map(sup => (
                                                <option key={sup.id} value={sup.id}>
                                                    {sup.name} {sup.company ? `(${sup.company})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        البيان / الوصف
                                    </label>
                                    <input
                                        type="text"
                                        className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white outline-none focus:border-blue-600"
                                        placeholder="مثال: عتالة، كهرباء، سداد مورد..."
                                        value={newExpense.description}
                                        onChange={e =>
                                            setNewExpense({ ...newExpense, description: e.target.value })
                                        }
                                        required
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        المبلغ (ج.س)
                                    </label>
                                    <input
                                        type="number"
                                        min="1"
                                        dir="ltr"
                                        className="w-full h-9 px-3 rounded-lg border border-gray-300 bg-white font-mono font-bold text-sm text-right text-slate-900 tabular-nums outline-none focus:border-blue-600"
                                        placeholder="0"
                                        value={newExpense.amount}
                                        onChange={e => setNewExpense({ ...newExpense, amount: e.target.value })}
                                        required
                                    />
                                </div>

                                {/* Payment Channel + 5 Company Banks Selector */}
                                <div className="space-y-2 pt-1 border-t border-gray-100">
                                    <label className="block text-[11px] font-semibold text-slate-600">
                                        وسيلة الصرف
                                    </label>
                                    <div className="grid grid-cols-2 gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setNewExpense({ ...newExpense, paymentMethod: 'CASH' })
                                            }
                                            className={`h-8 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1 transition-colors ${
                                                newExpense.paymentMethod === 'CASH'
                                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-emerald-50'
                                            }`}
                                        >
                                            <Banknote size={13} />
                                            <span>نقداً (كاش)</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setNewExpense({
                                                    ...newExpense,
                                                    paymentMethod: 'BANK',
                                                    bankName: newExpense.bankName || defaultBranchBank
                                                })
                                            }
                                            className={`h-8 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1 transition-colors ${
                                                newExpense.paymentMethod === 'BANK'
                                                    ? 'bg-blue-700 text-white border-blue-700'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-blue-50'
                                            }`}
                                        >
                                            <Landmark size={13} />
                                            <span>تحويل بنكي</span>
                                        </button>
                                    </div>

                                    {newExpense.paymentMethod === 'BANK' && (
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-blue-900 mb-1">
                                                البنك المصروف منه (بنوك الشركة الخمسة)
                                            </label>
                                            <select
                                                value={newExpense.bankName}
                                                onChange={e =>
                                                    setNewExpense({ ...newExpense, bankName: e.target.value })
                                                }
                                                className="w-full h-8 px-2 rounded-lg border border-blue-300 bg-blue-50/40 text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                                            >
                                                {COMPANY_BANKS.map(b => (
                                                    <option key={b.key} value={b.name}>
                                                        {b.name}
                                                        {b.name === defaultBranchBank ? ' (بنك الفرع)' : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="pt-2">
                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={submitting}
                                    className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                    {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
                                    <span>{editingExpenseId ? 'حفظ تعديل المصروف' : 'اعتماد وحفظ المصروف'}</span>
                                </Button>
                            </div>
                        </form>
                    </section>

                    {/* Clean Architectural Expenses Table (8 cols) */}
                    <section className="lg:col-span-8 bg-white border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col overflow-hidden">
                        {/* Category Filter Bar */}
                        <div className="shrink-0 px-3 py-2 border-b border-gray-100 bg-slate-50/40 flex items-center gap-1.5 overflow-x-auto">
                            <button
                                type="button"
                                onClick={() => setSelectedCategory('all')}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 border transition-colors ${
                                    selectedCategory === 'all'
                                        ? 'bg-blue-700 text-white border-blue-700'
                                        : 'bg-white text-slate-600 border-gray-200 hover:bg-slate-50'
                                }`}
                            >
                                الكل ({expenses.length})
                            </button>
                            {CATEGORIES.map(cat => (
                                <button
                                    key={cat.id}
                                    type="button"
                                    onClick={() => setSelectedCategory(cat.id)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 border transition-colors ${
                                        selectedCategory === cat.id
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white text-slate-600 border-gray-200 hover:bg-slate-50'
                                    }`}
                                >
                                    {cat.label}
                                </button>
                            ))}
                        </div>

                        {/* Table */}
                        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                            {loading ? (
                                <div className="h-full flex items-center justify-center p-10 text-slate-400 text-xs gap-2">
                                    <Loader2 size={16} className="animate-spin text-blue-600" />
                                    <span>جاري تحميل منصرفات اليوم...</span>
                                </div>
                            ) : filteredExpenses.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center p-10 text-slate-400 text-xs gap-2">
                                    <Receipt size={32} className="opacity-40" />
                                    <span className="font-semibold">لا توجد مصروفات مسجلة في تاريخ {date}</span>
                                </div>
                            ) : (
                                <table className="w-full text-right border-collapse min-w-[600px] text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-50 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                        <tr>
                                            <th className="py-2 px-3">البيان / الوصف</th>
                                            <th className="py-2 px-2.5 w-28">التصنيف</th>
                                            <th className="py-2 px-2.5 w-36">وسيلة الصرف</th>
                                            <th className="py-2 px-3 text-left w-32">المبلغ (ج.س)</th>
                                            <th className="py-2 px-2 text-center w-20">إجراء</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {filteredExpenses.map(expense => (
                                            <tr key={expense.id} className="hover:bg-slate-50/70">
                                                <td className="py-2 px-3">
                                                    <div className="font-semibold text-slate-900">
                                                        {expense.description}
                                                    </div>
                                                    {(expense.employee || expense.supplier) && (
                                                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                                                            {expense.employee ? `الموظف: ${expense.employee.name}` : ''}
                                                            {expense.supplier ? `المورد: ${expense.supplier.name}` : ''}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2.5">
                                                    <span
                                                        className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-semibold ${getCategoryStyle(
                                                            expense.category
                                                        )}`}
                                                    >
                                                        {expense.category}
                                                    </span>
                                                </td>
                                                <td className="py-2 px-2.5">
                                                    {expense.paymentMethod === 'BANK' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10.5px] font-semibold">
                                                            <Landmark size={11} />
                                                            <span>{expense.bankName || 'تحويل بنكي'}</span>
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-semibold">
                                                            <Banknote size={11} />
                                                            <span>نقداً (كاش)</span>
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3 text-left font-mono font-bold text-slate-900 tabular-nums">
                                                    {Number(expense.amount || 0).toLocaleString('en-US')}
                                                </td>
                                                <td className="py-2 px-2 text-center">
                                                    <div className="inline-flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => startEdit(expense)}
                                                            className="p-1.5 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                                                            title="تعديل"
                                                        >
                                                            <Pencil size={13} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDelete(expense.id)}
                                                            className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                            title="حذف"
                                                        >
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </main>
    )
}
