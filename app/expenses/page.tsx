'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { Trash2, Plus, Wallet, Receipt, Calendar as CalendarIcon, Filter, Tag, Package, ChevronRight, ChevronLeft, Pencil } from 'lucide-react'
import { useState, useEffect } from 'react'
import Link from 'next/link'

interface Expense {
    id: number
    description: string
    amount: number
    date: string
    category: string
    paymentMethod?: string | null
    employeeId?: number | null
    employee?: {
        name: string
    }
    supplierId?: number | null
    supplier?: {
        name: string
    }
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
    { id: 'سداد موردين', label: '💳 سداد موردين', color: 'bg-indigo-100 text-indigo-800 font-bold border border-indigo-200' },
    { id: 'توريدات', label: 'توريدات', color: 'bg-emerald-100 text-emerald-700' },
    { id: 'مشتريات', label: 'مشتريات', color: 'bg-teal-100 text-teal-700' },
    { id: 'عتالة وترحيل', label: 'عتالة وترحيل', color: 'bg-blue-100 text-blue-700' },
    { id: 'النثريات', label: '🎁 النثريات', color: 'bg-amber-100 text-amber-800 font-bold border border-amber-200' },
    { id: 'عام', label: 'عام', color: 'bg-indigo-100 text-indigo-600' },
    { id: 'الفطور', label: 'الفطور', color: 'bg-rose-100 text-rose-700' },
    { id: 'صدقة', label: 'صدقة', color: 'bg-purple-100 text-purple-700' },
    { id: 'الرواتب', label: 'الرواتب', color: 'bg-indigo-100 text-indigo-700' },
    { id: 'سعر الصرف', label: 'سعر الصرف', color: 'bg-amber-100 text-amber-700' },
]

export default function ExpensesPage() {
    const getTodayLocal = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [date, setDate] = useState(getTodayLocal())
    const [expenses, setExpenses] = useState<Expense[]>([])
    const [loading, setLoading] = useState(true)

    const changeDateByDays = (days: number) => {
        if (!date) {
            setDate(getTodayLocal());
            return;
        }
        const currentDate = new Date(date);
        currentDate.setDate(currentDate.getDate() + days);
        const newDateStr = currentDate.toISOString().split('T')[0];
        setDate(newDateStr);
    }
    const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null)
    const [newExpense, setNewExpense] = useState({
        description: '',
        amount: '',
        date: getTodayLocal(),
        category: 'سداد موردين',
        paymentMethod: 'CASH',
        employeeId: '',
        supplierId: ''
    })
    const [submitting, setSubmitting] = useState(false)
    const [selectedCategory, setSelectedCategory] = useState<string>('all')
    const [employees, setEmployees] = useState<Employee[]>([])
    const [suppliers, setSuppliers] = useState<Supplier[]>([])

    const startEdit = (expense: Expense) => {
        setEditingExpenseId(expense.id)
        setNewExpense({
            description: expense.description,
            amount: expense.amount.toString(),
            date: new Date(expense.date).toISOString().split('T')[0],
            category: expense.category,
            paymentMethod: expense.paymentMethod === 'BANK' ? 'BANK' : 'CASH',
            employeeId: expense.employeeId ? expense.employeeId.toString() : '',
            supplierId: expense.supplierId ? expense.supplierId.toString() : ''
        })
    }

    useEffect(() => {
        fetchExpenses(date)
        fetchEmployees()
        fetchSuppliers()
    }, [date])

    const fetchEmployees = () => {
        fetch('/api/employees', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setEmployees(Array.isArray(data) ? data : [])
            })
            .catch(console.error)
    }

    const fetchSuppliers = () => {
        fetch('/api/suppliers', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setSuppliers(Array.isArray(data) ? data : [])
            })
            .catch(console.error)
    }

    const fetchExpenses = (selectedDate: string) => {
        setLoading(true)
        fetch(`/api/expenses?date=${selectedDate}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setExpenses(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newExpense.description || !newExpense.amount) return

        setSubmitting(true)
        try {
            const url = editingExpenseId ? `/api/expenses/${editingExpenseId}` : '/api/expenses'
            const method = editingExpenseId ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    description: newExpense.description,
                    amount: newExpense.amount,
                    date: newExpense.date,
                    category: newExpense.category,
                    paymentMethod: newExpense.paymentMethod,
                    employeeId: newExpense.employeeId || null,
                    supplierId: newExpense.supplierId || null
                })
            })

            if (res.ok) {
                const savedExpense = await res.json()
                if (editingExpenseId) {
                    setExpenses(prev => prev.map(e => e.id === editingExpenseId ? savedExpense : e))
                    setEditingExpenseId(null)
                } else {
                    if (newExpense.date === date) {
                        setExpenses(prev => [...prev, savedExpense])
                    }
                }
                setNewExpense({
                    description: '',
                    amount: '',
                    date: getTodayLocal(),
                    category: 'سداد موردين',
                    paymentMethod: 'CASH',
                    employeeId: '',
                    supplierId: ''
                })
                fetchSuppliers()
            }
        } catch (error) {
            console.error(error)
        } finally {
            setSubmitting(false)
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا المصروف؟')) return
        try {
            await fetch(`/api/expenses/${id}`, { method: 'DELETE' })
            setExpenses(prev => prev.filter(e => e.id !== id))
        } catch (error) {
            console.error(error)
        }
    }

    const filteredExpenses = selectedCategory === 'all'
        ? expenses
        : expenses.filter(e => e.category === selectedCategory)

    // Exclude Exchange Rate from total expenses sum so it doesn't inflate the budget
    const totalExpenses = filteredExpenses
        .filter(e => e.category !== 'سعر الصرف')
        .reduce((sum, e) => sum + e.amount, 0)

    const getCategoryColor = (cat: string) => {
        return CATEGORIES.find(c => c.id === cat)?.color || 'bg-gray-100 text-gray-600'
    }

    if (loading) return <div className="p-8 text-center text-gray-500">جاري التحميل...</div>

    return (
        <main className="min-h-screen bg-slate-50">
            <Navbar />
            <div className="container mx-auto p-4 max-w-6xl animate-fade-in-up">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                    <div>
                        <h1 className="text-3xl font-black text-slate-800 flex items-center gap-2">
                            <Wallet className="text-red-500" />
                            إدارة المصروفات
                        </h1>
                        <p className="text-gray-500 mt-1">تتبع النفقات حسب التاريخ والتصنيف لمراقبة الميزانية</p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 items-end sm:items-center">
                        <div className="flex items-center bg-white rounded-lg border shadow-sm overflow-hidden">
                            <button
                                onClick={() => changeDateByDays(1)}
                                className="p-2 text-gray-500 hover:bg-gray-100 transition-colors border-l"
                                title="اليوم التالى"
                            >
                                <ChevronRight size={18} />
                            </button>
                            
                            <div className="flex items-center gap-2 px-3 py-2">
                                <CalendarIcon size={18} className="text-gray-400" />
                                <input
                                    type="date"
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                    className="bg-transparent border-none outline-none font-bold text-slate-700 w-32"
                                />
                            </div>

                            <button
                                onClick={() => changeDateByDays(-1)}
                                className="p-2 text-gray-500 hover:bg-gray-100 transition-colors border-r"
                                title="اليوم السابق"
                            >
                                <ChevronLeft size={18} />
                            </button>
                        </div>
                        <Link href="/expenses/report">
                            <Button className="bg-slate-800 hover:bg-slate-900 text-white flex items-center gap-2 h-full py-2">
                                <Receipt size={18} />
                                استخراج تقرير مفصل
                            </Button>
                        </Link>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Add Form */}
                    <Card className="lg:col-span-1 h-fit sticky top-4">
                        <h2 className="font-bold mb-4 flex items-center gap-2">
                            <Plus className="text-blue-500" size={20} />
                            {editingExpenseId ? 'تعديل المصروف' : 'تسجيل مصروف جديد'}
                        </h2>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="text-sm font-bold text-gray-700 block mb-1">الوصف</label>
                                <input
                                    type="text"
                                    className="w-full border p-2 rounded-lg"
                                    placeholder="مثال: فاتورة كهرباء"
                                    value={newExpense.description}
                                    onChange={e => setNewExpense({ ...newExpense, description: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label className="text-sm font-bold text-gray-700 block mb-1">المبلغ</label>
                                <input
                                    type="number"
                                    className="w-full border p-2 rounded-lg"
                                    placeholder="0.00"
                                    value={newExpense.amount}
                                    onChange={e => setNewExpense({ ...newExpense, amount: e.target.value })}
                                    required
                                />
                            </div>
                            <div>
                                <label className="text-sm font-bold text-gray-700 block mb-1">التصنيف</label>
                                <select
                                    className="w-full border p-2 rounded-lg bg-white"
                                    value={newExpense.category}
                                    onChange={e => {
                                        const nextCat = e.target.value
                                        setNewExpense({ 
                                            ...newExpense, 
                                            category: nextCat,
                                            employeeId: (nextCat !== 'الرواتب' && nextCat !== 'النثريات') ? '' : newExpense.employeeId,
                                            supplierId: nextCat !== 'سداد موردين' ? '' : newExpense.supplierId
                                        })
                                    }}
                                >
                                    {CATEGORIES.map(cat => (
                                        <option key={cat.id} value={cat.id}>{cat.label}</option>
                                    ))}
                                </select>
                            </div>

                            {newExpense.category === 'النثريات' && (
                                <div className="animate-fade-in-up bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2.5">
                                    <div className="text-[11px] font-bold text-amber-900">
                                        🎁 نثريات سائقي العربات أو أوفرتايم وحوافز الموظفين (لا تُخصم من الراتب الشهري):
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {[
                                            { label: '⏱️ أوفرتايم موظف', prefix: 'أوفرتايم (عمل إضافي)' },
                                            { label: '🏆 حافز / مكافأة موظف', prefix: 'حافز / مكافأة' },
                                            { label: '🚚 نثرية سائق عربة', prefix: 'نثرية سائق عربة' }
                                        ].map(preset => (
                                            <button
                                                key={preset.prefix}
                                                type="button"
                                                onClick={() => {
                                                    const emp = employees.find(em => em.id.toString() === newExpense.employeeId)
                                                    const isDriver = preset.prefix.includes('سائق')
                                                    setNewExpense(prev => ({
                                                        ...prev,
                                                        employeeId: isDriver ? '' : prev.employeeId,
                                                        description: !isDriver && emp ? `${preset.prefix} — ${emp.name}` : preset.prefix
                                                    }))
                                                }}
                                                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-[11px] font-bold transition-colors"
                                            >
                                                {preset.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div>
                                        <label className="text-xs font-bold text-amber-900 block mb-1">
                                            ربط بموظف (اختياري — للأوفرتايم والحوافز)
                                        </label>
                                        <select
                                            className="w-full border border-amber-300 p-2 rounded-lg bg-white focus:border-amber-500 outline-none font-bold text-xs"
                                            value={newExpense.employeeId}
                                            onChange={e => {
                                                const empId = e.target.value
                                                const emp = employees.find(em => em.id.toString() === empId)
                                                setNewExpense(prev => ({
                                                    ...prev,
                                                    employeeId: empId,
                                                    description: emp && (!prev.description.trim() || prev.description.startsWith('أوفرتايم') || prev.description.startsWith('حافز'))
                                                        ? `${prev.description.split(' — ')[0] || 'أوفرتايم / حافز'} — ${emp.name}`
                                                        : prev.description
                                                }))
                                            }}
                                        >
                                            <option value="">-- بدون موظف (مثال: نثرية سائق عربة) --</option>
                                            {employees.map(emp => (
                                                <option key={emp.id} value={emp.id}>{emp.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            )}

                            {newExpense.category === 'الرواتب' && (
                                <div className="animate-fade-in-up">
                                    <label className="text-sm font-bold text-indigo-700 block mb-1">صرف للموظف (سلفة/راتب)</label>
                                    <select
                                        className="w-full border-2 border-indigo-200 p-2 rounded-lg bg-indigo-50 focus:border-indigo-500 outline-none font-bold text-xs"
                                        value={newExpense.employeeId}
                                        onChange={e => setNewExpense({ ...newExpense, employeeId: e.target.value })}
                                        required
                                    >
                                        <option value="">-- اختر الموظف --</option>
                                        {employees.map(emp => (
                                            <option key={emp.id} value={emp.id}>{emp.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {newExpense.category === 'سداد موردين' && (
                                <div className="animate-fade-in-up">
                                    <label className="text-sm font-bold text-indigo-700 block mb-1">اختر المورد (خصم وتصفية حساب)</label>
                                    <select
                                        className="w-full border-2 border-indigo-200 p-2 rounded-lg bg-indigo-50 focus:border-indigo-500 outline-none font-bold text-xs"
                                        value={newExpense.supplierId}
                                        onChange={e => {
                                            const id = e.target.value;
                                            const found = suppliers.find(s => s.id.toString() === id);
                                            setNewExpense({
                                                ...newExpense,
                                                supplierId: id,
                                                description: found ? `دفعة سداد حساب المورد: ${found.name}` : newExpense.description
                                            });
                                        }}
                                        required
                                    >
                                        <option value="">-- اختر المورد --</option>
                                        {suppliers.map(sup => (
                                            <option key={sup.id} value={sup.id}>
                                                🏢 {sup.name} {sup.company ? `(${sup.company})` : ''} - مستحق: {sup.remainingBalance?.toLocaleString()} ج.س
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <div>
                                <label className="text-sm font-bold text-gray-700 block mb-1">وسيلة الصرف</label>
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'CASH' })}
                                        className={`py-2 rounded-lg text-xs font-bold border transition-colors ${newExpense.paymentMethod === 'CASH' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        💵 نقداً (كاش)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'BANK' })}
                                        className={`py-2 rounded-lg text-xs font-bold border transition-colors ${newExpense.paymentMethod === 'BANK' ? 'bg-blue-600 text-white border-blue-700' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                                    >
                                        🏦 تحويل بنكي (بنكك)
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className="text-sm font-bold text-gray-700 block mb-1">التاريخ</label>
                                <input
                                    type="date"
                                    className="w-full border p-2 rounded-lg"
                                    value={newExpense.date}
                                    onChange={e => setNewExpense({ ...newExpense, date: e.target.value })}
                                    required
                                />
                            </div>
                            <div className="flex gap-2">
                                <Button type="submit" className="flex-1 bg-slate-900 hover:bg-slate-800" disabled={submitting}>
                                    {submitting ? 'جاري الحفظ...' : (editingExpenseId ? 'تحديث المصروف' : 'حفظ المصروف')}
                                </Button>
                                {editingExpenseId && (
                                    <Button 
                                        type="button" 
                                        onClick={() => {
                                            setEditingExpenseId(null)
                                            setNewExpense({
                                                description: '',
                                                amount: '',
                                                date: date,
                                                category: 'سداد موردين',
                                                paymentMethod: 'CASH',
                                                employeeId: '',
                                                supplierId: ''
                                            })
                                        }} 
                                        className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-4"
                                    >
                                        إلغاء
                                    </Button>
                                )}
                            </div>
                        </form>
                    </Card>

                    {/* List & Filters */}
                    <div className="lg:col-span-2 space-y-6">
                        {/* Summary & Filter */}
                        <div className="flex flex-wrap gap-4 items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                            <div className="flex items-center gap-2">
                                <div className="bg-red-50 p-2 rounded-lg text-red-600">
                                    <Receipt size={24} />
                                </div>
                                <div>
                                    <p className="text-xs text-gray-500 font-bold">إجمالي المصروفات</p>
                                    <p className="text-xl font-black text-slate-800">{totalExpenses.toLocaleString()} ج.س</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                                <Filter size={16} className="text-gray-400 shrink-0" />
                                <div className="flex flex-wrap gap-1">
                                    <button
                                        onClick={() => setSelectedCategory('all')}
                                        className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${selectedCategory === 'all' ? 'bg-slate-800 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                                    >
                                        الكل
                                    </button>
                                    {CATEGORIES.map(cat => (
                                        <button
                                            key={cat.id}
                                            onClick={() => setSelectedCategory(cat.id)}
                                            className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${selectedCategory === cat.id ? 'bg-slate-800 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                                        >
                                            {cat.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* List */}
                        {loading ? (
                            <div className="p-12 text-center text-gray-500 font-bold">جاري تحميل مصروفات اليوم...</div>
                        ) : (
                            <div className="space-y-3">
                                {filteredExpenses.map(expense => (
                                    <div key={expense.id} className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow flex justify-between items-center group">
                                        <div className="flex items-center gap-4">
                                            <div className={`p-3 rounded-full ${getCategoryColor(expense.category)}`}>
                                                <Tag size={18} />
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-slate-800">{expense.description}</h3>
                                                <div className="flex items-center gap-2 text-xs text-gray-500 mt-1">
                                                    <span>{CATEGORIES.find(c => c.id === expense.category)?.label || expense.category}</span>
                                                    {expense.employee && (
                                                        <>
                                                            <span>•</span>
                                                            <span className="font-bold text-indigo-600">الموظف: {expense.employee.name}</span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <span className="font-bold text-lg text-slate-800">
                                                {expense.amount.toLocaleString()}
                                            </span>
                                            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button
                                                    onClick={() => startEdit(expense)}
                                                    className="text-gray-400 hover:text-blue-500 transition-colors"
                                                    title="تعديل"
                                                >
                                                    <Pencil size={18} />
                                                </button>
                                                <button
                                                    onClick={() => handleDelete(expense.id)}
                                                    className="text-gray-400 hover:text-red-500 transition-colors"
                                                    title="حذف"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                                {filteredExpenses.length === 0 && (
                                    <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-dashed border-gray-300">
                                        <Package size={48} className="mx-auto mb-2 opacity-50" />
                                        <p className="font-bold">لا توجد مصروفات مسجلة في هذا اليوم</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </main>
    )
}
