'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Users, Plus, Pencil, Trash2, Banknote, HelpCircle, Calendar,
    ChevronRight, ChevronLeft, Lock, Unlock, Building2, Printer,
    CheckCircle, Clock, DollarSign, Wallet, History, X, Search,
    RefreshCw, AlertTriangle
} from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'

interface Disbursement {
    id: number
    description: string
    amount: number
    amountUSD: number
    exchangeRateUsed: number
    payrollMonth: string
    paymentMethod: string
    date: string
}

interface EmployeePayroll {
    id: number
    name: string
    jobTitle?: string | null
    phone?: string | null
    branchId: number
    branch?: { id: number; name: string; code: string } | null
    isActive: boolean
    monthlySalaryUSD: number
    salarySDG: number
    withdrawnSDG: number
    withdrawnUSD: number
    remainingSDG: number
    remainingUSD: number
    bonusesSDG?: number
    bonusesUSD?: number
    exchangeRateUsed: number
    disbursements: Disbursement[]
    bonuses?: Disbursement[]
}

interface PayrollRateInfo {
    monthKey: string
    effectiveDate: string
    rate: number
    source: string
    isLocked: boolean
    notes?: string | null
    setByName?: string | null
    updatedAt?: string | null
}

interface PayrollSummary {
    totalSalaryUSD: number
    totalSalarySDG: number
    totalWithdrawnSDG: number
    totalWithdrawnUSD: number
    totalRemainingSDG: number
    totalRemainingUSD: number
    activeCount: number
    fullyPaidCount: number
    pendingCount: number
}

function getCurrentMonthKeyLocal(): string {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
    const [y, m] = monthKey.split('-').map(Number)
    const dt = new Date(y, (m || 1) - 1 + deltaMonths, 1)
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
}

function formatArabicMonthLabel(monthKey: string): string {
    const [y, m] = monthKey.split('-').map(Number)
    const dt = new Date(y, (m || 1) - 1, 1)
    return dt.toLocaleString('ar-EG', { month: 'long', year: 'numeric' })
}

export default function EmployeesPage() {
    const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKeyLocal())
    const [employees, setEmployees] = useState<EmployeePayroll[]>([])
    const [payrollRate, setPayrollRate] = useState<PayrollRateInfo | null>(null)
    const [summary, setSummary] = useState<PayrollSummary>({
        totalSalaryUSD: 0,
        totalSalarySDG: 0,
        totalWithdrawnSDG: 0,
        totalWithdrawnUSD: 0,
        totalRemainingSDG: 0,
        totalRemainingUSD: 0,
        activeCount: 0,
        fullyPaidCount: 0,
        pendingCount: 0
    })
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [showInactive, setShowInactive] = useState(false)

    // Auth & Branches
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL')
    const [authReady, setAuthReady] = useState(false)

    // Add / Edit Employee Modal
    const [empModal, setEmpModal] = useState<{
        isOpen: boolean
        mode: 'CREATE' | 'EDIT'
        id?: number
        name: string
        jobTitle: string
        phone: string
        monthlySalaryUSD: string
        branchId: string
        isActive: boolean
    }>({
        isOpen: false,
        mode: 'CREATE',
        name: '',
        jobTitle: '',
        phone: '',
        monthlySalaryUSD: '',
        branchId: '',
        isActive: true
    })
    const [savingEmp, setSavingEmp] = useState(false)

    // Lock / Edit 1st-of-Month Rate Modal
    const [rateModal, setRateModal] = useState<{
        isOpen: boolean
        rate: string
        notes: string
        history: any[]
    }>({
        isOpen: false,
        rate: '',
        notes: '',
        history: []
    })
    const [savingRate, setSavingRate] = useState(false)

    // Single Advance / Payout / Bonus Modal
    const [advanceModal, setAdvanceModal] = useState<{
        isOpen: boolean
        employee: EmployeePayroll | null
        disbursementType: 'SALARY' | 'BONUS'
        amount: string
        inputCurrency: 'SDG' | 'USD'
        paymentMethod: 'CASH' | 'BANK'
        description: string
    }>({
        isOpen: false,
        employee: null,
        disbursementType: 'SALARY',
        amount: '',
        inputCurrency: 'SDG',
        paymentMethod: 'CASH',
        description: 'سلفة'
    })
    const [submittingAdvance, setSubmittingAdvance] = useState(false)

    // Bulk Settle Modal
    const [bulkModal, setBulkModal] = useState<{
        isOpen: boolean
        paymentMethod: 'CASH' | 'BANK'
    }>({
        isOpen: false,
        paymentMethod: 'CASH'
    })
    const [submittingBulk, setSubmittingBulk] = useState(false)

    // Employee Disbursements History Modal
    const [ledgerEmployee, setLedgerEmployee] = useState<EmployeePayroll | null>(null)

    useEffect(() => {
        Promise.all([
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
        ]).then(([userData, branchesData]) => {
            if (userData && !userData.error) {
                setCurrentUser(userData)
                if (userData.role !== 'ADMIN' && userData.branchId) {
                    setSelectedBranchId(String(userData.branchId))
                } else {
                    setSelectedBranchId('ALL')
                }
            }
            if (Array.isArray(branchesData)) setBranches(branchesData)
            setAuthReady(true)
        }).catch(() => setAuthReady(true))
    }, [])

    const fetchPayroll = () => {
        if (!authReady) return
        setLoading(true)
        const params = new URLSearchParams()
        params.set('detailed', 'true')
        params.set('month', selectedMonth)
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        if (showInactive) params.set('includeInactive', 'true')

        fetch(`/api/employees?${params.toString()}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data && Array.isArray(data.employees)) {
                    setEmployees(data.employees)
                    setPayrollRate(data.payrollRate || null)
                    if (data.summary) setSummary(data.summary)
                    // Sync open ledger modal if open
                    if (ledgerEmployee) {
                        const refreshed = data.employees.find((e: EmployeePayroll) => e.id === ledgerEmployee.id)
                        setLedgerEmployee(refreshed || null)
                    }
                } else {
                    setEmployees([])
                }
            })
            .catch(err => console.error(err))
            .finally(() => setLoading(false))
    }

    useEffect(() => {
        fetchPayroll()
    }, [authReady, selectedMonth, selectedBranchId, showInactive])

    const activeRate = payrollRate?.rate || 0
    const monthLabel = formatArabicMonthLabel(selectedMonth)

    const filteredEmployees = useMemo(() => {
        if (!searchTerm.trim()) return employees
        const q = searchTerm.trim().toLowerCase()
        return employees.filter(e =>
            e.name.toLowerCase().includes(q) ||
            (e.jobTitle || '').toLowerCase().includes(q) ||
            (e.branch?.name || '').toLowerCase().includes(q) ||
            (e.phone || '').includes(q)
        )
    }, [employees, searchTerm])

    const openCreateModal = () => {
        const defaultBranch =
            selectedBranchId !== 'ALL'
                ? selectedBranchId
                : currentUser?.branchId
                ? String(currentUser.branchId)
                : branches[0]?.id
                ? String(branches[0].id)
                : ''
        setEmpModal({
            isOpen: true,
            mode: 'CREATE',
            name: '',
            jobTitle: '',
            phone: '',
            monthlySalaryUSD: '',
            branchId: defaultBranch,
            isActive: true
        })
    }

    const openEditModal = (emp: EmployeePayroll) => {
        setEmpModal({
            isOpen: true,
            mode: 'EDIT',
            id: emp.id,
            name: emp.name,
            jobTitle: emp.jobTitle || '',
            phone: emp.phone || '',
            monthlySalaryUSD: String(emp.monthlySalaryUSD || 0),
            branchId: String(emp.branchId),
            isActive: emp.isActive
        })
    }

    const handleSaveEmployee = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!empModal.name.trim() || empModal.monthlySalaryUSD === '') return
        setSavingEmp(true)
        try {
            const url = empModal.mode === 'CREATE' ? '/api/employees' : `/api/employees/${empModal.id}`
            const method = empModal.mode === 'CREATE' ? 'POST' : 'PUT'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: empModal.name.trim(),
                    jobTitle: empModal.jobTitle.trim() || null,
                    phone: empModal.phone.trim() || null,
                    monthlySalaryUSD: parseFloat(empModal.monthlySalaryUSD),
                    branchId: empModal.branchId ? parseInt(empModal.branchId, 10) : undefined,
                    isActive: empModal.isActive
                })
            })
            if (res.ok) {
                setEmpModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حفظ بيانات الموظف')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSavingEmp(false)
        }
    }

    const handleDeleteEmployee = async (emp: EmployeePayroll) => {
        if (!confirm(`هل أنت متأكد من حذف/إيقاف الموظف (${emp.name})؟ إذا كان له سلفيات أو رواتب سابقة سيتم إيقافه فقط حفاظاً على السجلات.`)) return
        try {
            const res = await fetch(`/api/employees/${emp.id}`, { method: 'DELETE' })
            if (res.ok) {
                fetchPayroll()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حذف الموظف')
            }
        } catch (err) {
            console.error(err)
        }
    }

    const openRateModal = async () => {
        setRateModal({
            isOpen: true,
            rate: activeRate > 0 ? String(activeRate) : '',
            notes: payrollRate?.notes || '',
            history: []
        })
        try {
            const res = await fetch(`/api/payroll/rate?month=${selectedMonth}`, { cache: 'no-store' })
            const data = await res.json()
            if (data && Array.isArray(data.history)) {
                setRateModal(prev => ({ ...prev, history: data.history }))
            }
        } catch {}
    }

    const handleSavePayrollRate = async (e: React.FormEvent) => {
        e.preventDefault()
        const num = parseFloat(rateModal.rate)
        if (isNaN(num) || num <= 0) return alert('يرجى إدخال سعر صرف صالح')
        setSavingRate(true)
        try {
            const res = await fetch('/api/payroll/rate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    monthKey: selectedMonth,
                    rate: num,
                    notes: rateModal.notes.trim() || null
                })
            })
            if (res.ok) {
                setRateModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حفظ سعر صرف أول الشهر')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSavingRate(false)
        }
    }

    const openAdvanceModal = (
        emp: EmployeePayroll,
        prefillRemaining = false,
        disbursementType: 'SALARY' | 'BONUS' = 'SALARY'
    ) => {
        setAdvanceModal({
            isOpen: true,
            employee: emp,
            disbursementType,
            amount: disbursementType === 'SALARY' && prefillRemaining && emp.remainingSDG > 0 ? String(emp.remainingSDG) : '',
            inputCurrency: 'SDG',
            paymentMethod: 'CASH',
            description:
                disbursementType === 'BONUS'
                    ? `أوفرتايم / حافز (${selectedMonth}) — ${emp.name}`
                    : prefillRemaining
                    ? `تصفية متبقي راتب شهر ${selectedMonth}`
                    : `سلفة على راتب شهر ${selectedMonth}`
        })
    }

    const handleAdvanceSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!advanceModal.employee || !advanceModal.amount) return
        setSubmittingAdvance(true)
        try {
            const res = await fetch('/api/payroll/disburse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode: 'SINGLE',
                    disbursementType: advanceModal.disbursementType,
                    category: advanceModal.disbursementType === 'BONUS' ? 'النثريات' : 'الرواتب',
                    employeeId: advanceModal.employee.id,
                    monthKey: selectedMonth,
                    amount: parseFloat(advanceModal.amount),
                    inputCurrency: advanceModal.inputCurrency,
                    paymentMethod: advanceModal.paymentMethod,
                    description: advanceModal.description.trim()
                })
            })
            if (res.ok) {
                setAdvanceModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر تسجيل السلفة / الدفعة')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSubmittingAdvance(false)
        }
    }

    const handleBulkSettle = async () => {
        setSubmittingBulk(true)
        try {
            const res = await fetch('/api/payroll/disburse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode: 'BULK_SETTLE',
                    monthKey: selectedMonth,
                    branchId: selectedBranchId,
                    paymentMethod: bulkModal.paymentMethod
                })
            })
            const data = await res.json()
            if (res.ok) {
                setBulkModal(prev => ({ ...prev, isOpen: false }))
                alert(`تم صرف متبقي مرتبات (${data.count}) موظفين بإجمالي ${Number(data.totalSDG).toLocaleString()} ج.س ($${data.totalUSD}) بنجاح!`)
                fetchPayroll()
            } else {
                alert(data.error || 'تعذر تنفيذ الصرف الجماعي')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSubmittingBulk(false)
        }
    }

    const handleDeleteDisbursement = async (expenseId: number) => {
        if (!confirm('هل أنت متأكد من حذف هذه السلفة/الدفعة وإعادة رصيدها لمتبقي راتب الموظف؟')) return
        try {
            const res = await fetch(`/api/expenses/${expenseId}`, { method: 'DELETE' })
            if (res.ok) {
                fetchPayroll()
            } else {
                alert('تعذر حذف الحركة')
            }
        } catch (err) {
            console.error(err)
        }
    }

    const rateSourceLabel = (info: PayrollRateInfo | null) => {
        if (!info) return ''
        if (info.isLocked && info.source === 'MANUAL_LOCKED') return 'معتمد ومثبّت لأول الشهر'
        if (info.source === 'AUTO_FIRST_DAY') return 'مأخوذ تلقائياً من يوم 1 في الشهر'
        if (info.source === 'AUTO_CARRIED_OVER') return 'السعر الساري صباح يوم 1 في الشهر'
        if (info.source === 'AUTO_FIRST_IN_MONTH') return 'أول سعر مسجّل خلال الشهر'
        return 'من سعر الصرف الحالي (اضغط لتثبيته)'
    }

    const activeBranchLabel =
        selectedBranchId === 'ALL'
            ? 'جميع الفروع'
            : branches.find(b => String(b.id) === selectedBranchId)?.name || currentUser?.branch?.name || 'الفرع'

    // Preview calculation inside Advance Modal
    const advanceNumeric = parseFloat(advanceModal.amount) || 0
    const advancePreviewSDG =
        advanceModal.inputCurrency === 'USD' ? Math.round(advanceNumeric * activeRate) : Math.round(advanceNumeric)
    const advancePreviewUSD =
        advanceModal.inputCurrency === 'USD'
            ? Number(advanceNumeric.toFixed(2))
            : activeRate > 0
            ? Number((advanceNumeric / activeRate).toFixed(2))
            : 0

    return (
        <>
            <main className="min-h-screen bg-[#f6f8fa] pb-14 print:hidden">
                <Navbar />
                <div className="container mx-auto px-3 sm:px-5 py-3 max-w-7xl animate-fade-in-up space-y-3">

                    {/* Unified Slim Header */}
                    <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-8 w-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                                <Users className="text-blue-700" size={17} />
                            </div>
                            <div className="min-w-0">
                                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                    إدارة الموظفين والمرتبات (بالدولار)
                                </h1>
                                <p className="text-[11px] font-medium text-slate-500">
                                    المرتبات بالدولار وتُحوَّل تلقائياً بسعر صرف أول يوم في الشهر (<span className="font-mono font-bold text-blue-700">{selectedMonth}-01</span>)
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                type="button"
                                onClick={openCreateModal}
                                size="sm"
                                className="h-8 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5"
                            >
                                <Plus size={14} />
                                <span>إضافة موظف</span>
                            </Button>

                            {summary.totalRemainingSDG > 0 && (
                                <Button
                                    type="button"
                                    onClick={() => setBulkModal({ isOpen: true, paymentMethod: 'CASH' })}
                                    size="sm"
                                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5"
                                >
                                    <Banknote size={14} />
                                    <span>صرف متبقي المرتبات</span>
                                </Button>
                            )}

                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => window.print()}
                                disabled={employees.length === 0}
                                className="h-8 px-3 rounded-lg font-bold text-xs flex items-center gap-1.5"
                            >
                                <Printer size={14} className="text-slate-600" />
                                <span>طباعة الكشف</span>
                            </Button>
                        </div>
                    </div>

                    {/* Month Selector + Branch Filter + 1st-of-Month USD Exchange Rate Banner */}
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                        {/* Month & Branch Controls (xl:col-span-6) */}
                        <div className="xl:col-span-6 bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between gap-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-black text-slate-600 flex items-center gap-1.5">
                                    <Calendar size={16} className="text-indigo-600" />
                                    <span>شهر كشف المرتبات:</span>
                                </span>
                                <span className="text-sm font-black text-indigo-900 bg-indigo-50 border border-indigo-200 px-3 py-0.5 rounded-lg">
                                    {monthLabel}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center bg-slate-50 border border-slate-300 rounded-xl overflow-hidden">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, 1))}
                                        className="h-10 px-2.5 text-slate-600 hover:bg-slate-200/70 border-l border-slate-200 transition-colors"
                                        title="الشهر التالي"
                                    >
                                        <ChevronRight size={16} />
                                    </button>
                                    <input
                                        type="month"
                                        value={selectedMonth}
                                        onChange={e => e.target.value && setSelectedMonth(e.target.value)}
                                        className="h-10 px-3 bg-transparent text-xs font-black font-mono text-slate-900 outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, -1))}
                                        className="h-10 px-2.5 text-slate-600 hover:bg-slate-200/70 border-r border-slate-200 transition-colors"
                                        title="الشهر السابق"
                                    >
                                        <ChevronLeft size={16} />
                                    </button>
                                </div>

                                {currentUser?.role === 'ADMIN' && branches.length > 1 ? (
                                    <div className="flex items-center gap-1.5 h-10 bg-slate-50 border border-slate-300 rounded-xl px-3 flex-1 min-w-[150px]">
                                        <Building2 size={15} className="text-indigo-600 shrink-0" />
                                        <select
                                            value={selectedBranchId}
                                            onChange={e => setSelectedBranchId(e.target.value)}
                                            className="w-full bg-transparent text-xs font-black text-slate-800 outline-none cursor-pointer"
                                        >
                                            <option value="ALL">جميع الفروع</option>
                                            {branches.map(b => (
                                                <option key={b.id} value={String(b.id)}>{b.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                ) : currentUser?.branch?.name ? (
                                    <div className="flex items-center gap-1.5 h-10 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs font-black text-slate-700">
                                        <Building2 size={15} className="text-indigo-600" />
                                        <span>{currentUser.branch.name}</span>
                                    </div>
                                ) : null}

                                <button
                                    type="button"
                                    onClick={fetchPayroll}
                                    className="h-10 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl border border-slate-200 flex items-center gap-1 text-xs font-black transition-colors"
                                    title="تحديث"
                                >
                                    <RefreshCw size={14} className={loading ? 'animate-spin text-indigo-600' : ''} />
                                </button>
                            </div>
                        </div>

                        {/* 1st-of-Month USD Exchange Rate Card (xl:col-span-6) */}
                        <div className={`xl:col-span-6 p-4 rounded-2xl border-2 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            payrollRate?.isLocked
                                ? 'bg-emerald-50/70 border-emerald-300'
                                : 'bg-amber-50/80 border-amber-300'
                        }`}>
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-black text-slate-800 flex items-center gap-1">
                                        {payrollRate?.isLocked ? (
                                            <Lock size={14} className="text-emerald-700" />
                                        ) : (
                                            <Unlock size={14} className="text-amber-700" />
                                        )}
                                        <span>سعر صرف أول الشهر ({payrollRate?.effectiveDate || `${selectedMonth}-01`}):</span>
                                    </span>
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                        payrollRate?.isLocked
                                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                            : 'bg-amber-100 text-amber-950 border-amber-300'
                                    }`}>
                                        {rateSourceLabel(payrollRate)}
                                    </span>
                                </div>

                                <div className="flex items-baseline gap-2">
                                    <span className="text-2xl sm:text-3xl font-black font-mono text-slate-950">
                                        {activeRate > 0 ? activeRate.toLocaleString() : 'غير محدد'}
                                    </span>
                                    {activeRate > 0 && (
                                        <span className="text-xs font-black text-slate-600">ج.س / 1 دولار أمريكي</span>
                                    )}
                                </div>

                                {payrollRate?.notes && (
                                    <p className="text-[11px] font-bold text-slate-600">{payrollRate.notes}</p>
                                )}
                            </div>

                            <Button
                                type="button"
                                onClick={openRateModal}
                                className={`shrink-0 h-10 px-4 text-xs font-black shadow-xs ${
                                    payrollRate?.isLocked
                                        ? 'bg-slate-900 hover:bg-slate-800 text-white'
                                        : 'bg-amber-600 hover:bg-amber-700 text-white'
                                }`}
                            >
                                {payrollRate?.isLocked ? 'تعديل سعر أول الشهر' : 'تثبيت سعر أول الشهر'}
                            </Button>
                        </div>
                    </div>

                    {/* 4 Dual-Currency KPI Cards */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-slate-500">إجمالي المرتبات (دولار)</span>
                                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                                    <DollarSign size={18} />
                                </div>
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-indigo-950 mt-2 font-mono">
                                ${summary.totalSalaryUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </div>
                            <div className="text-xs font-black font-mono text-slate-600 mt-1">
                                = {summary.totalSalarySDG.toLocaleString()} ج.س
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-rose-600">المسحوب / السلفيات</span>
                                <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                                    <Wallet size={18} />
                                </div>
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-rose-700 mt-2 font-mono">
                                {summary.totalWithdrawnSDG.toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                            </div>
                            <div className="text-xs font-bold font-mono text-rose-500 mt-1">
                                ≈ ${summary.totalWithdrawnUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-emerald-700">المتبقي للصرف (الالتزامات)</span>
                                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                    <Banknote size={18} />
                                </div>
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-2 font-mono">
                                {summary.totalRemainingSDG.toLocaleString()} <span className="text-xs font-sans">ج.س</span>
                            </div>
                            <div className="text-xs font-bold font-mono text-emerald-600 mt-1">
                                ≈ ${summary.totalRemainingUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </div>
                        </div>

                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-slate-500">الموظفون وحالة الصرف</span>
                                <div className="p-2 bg-slate-100 text-slate-700 rounded-xl">
                                    <Users size={18} />
                                </div>
                            </div>
                            <div className="text-xl sm:text-2xl font-black text-slate-900 mt-2 font-mono">
                                {summary.activeCount} <span className="text-xs font-sans font-bold text-slate-500">موظف نشط</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-xs font-bold">
                                <span className="text-emerald-600">{summary.fullyPaidCount} خالص</span>
                                <span className="text-slate-300">•</span>
                                <span className="text-amber-600">{summary.pendingCount} بانتظار الصرف</span>
                            </div>
                        </div>
                    </div>

                    {/* Search & Table Toolbar */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50/70">
                            <div className="relative flex-1 max-w-md">
                                <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                    placeholder="ابحث باسم الموظف، الوظيفة، أو الفرع..."
                                    className="w-full h-10 pr-9 pl-8 bg-white border border-slate-300 focus:border-indigo-500 rounded-xl text-xs font-bold outline-none"
                                />
                                {searchTerm && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchTerm('')}
                                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                            </div>

                            <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={showInactive}
                                    onChange={e => setShowInactive(e.target.checked)}
                                    className="rounded border-slate-300 text-indigo-600"
                                />
                                <span>إظهار الموظفين الموقوفين</span>
                            </label>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs sm:text-sm">
                                <thead className="bg-slate-100/90 border-b border-slate-200 text-xs font-black text-slate-700">
                                    <tr>
                                        <th className="p-3.5 text-center w-10">#</th>
                                        <th className="p-3.5">الموظف والوظيفة</th>
                                        <th className="p-3.5">الفرع</th>
                                        <th className="p-3.5 text-center">الراتب (دولار)</th>
                                        <th className="p-3.5 text-center">المعادل بالجنيه (بسعر 1 الشهر)</th>
                                        <th className="p-3.5 text-center text-rose-700">المسحوب / السلفيات</th>
                                        <th className="p-3.5 text-center text-emerald-700">المتبقي للصرف</th>
                                        <th className="p-3.5 text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={8} className="p-10 text-center text-slate-400 font-bold">
                                                جاري تحميل كشف المرتبات...
                                            </td>
                                        </tr>
                                    ) : filteredEmployees.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="p-12 text-center">
                                                <div className="flex flex-col items-center justify-center gap-3 text-slate-400">
                                                    <Users size={42} className="opacity-35" />
                                                    <p className="font-black text-sm text-slate-600">لا يوجد موظفون مسجّلون في هذا النطاق بعد</p>
                                                    <Button
                                                        type="button"
                                                        onClick={openCreateModal}
                                                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-4 py-2"
                                                    >
                                                        + إضافة أول موظف براتب بالدولار
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredEmployees.map((emp, idx) => {
                                            const isFullyPaid = emp.remainingSDG <= 0 && emp.monthlySalaryUSD > 0
                                            const isOverdrawn = emp.remainingSDG < 0
                                            return (
                                                <tr key={emp.id} className={`hover:bg-indigo-50/30 transition-colors ${!emp.isActive ? 'opacity-60 bg-slate-50' : ''}`}>
                                                    <td className="p-3.5 text-center font-mono text-xs text-slate-400 font-bold">
                                                        {idx + 1}
                                                    </td>

                                                    <td className="p-3.5">
                                                        <div className="font-black text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                                                            <span>{emp.name}</span>
                                                            {!emp.isActive && (
                                                                <span className="text-[10px] bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full font-black">
                                                                    موقوف
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[11px] text-slate-500 font-bold flex items-center gap-2 mt-0.5">
                                                            {emp.jobTitle && <span>{emp.jobTitle}</span>}
                                                            {emp.phone && <span className="font-mono" dir="ltr">{emp.phone}</span>}
                                                        </div>
                                                    </td>

                                                    <td className="p-3.5">
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-black text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                                                            <Building2 size={12} className="text-indigo-500" />
                                                            <span>{emp.branch?.name || 'الفرع'}</span>
                                                        </span>
                                                    </td>

                                                    <td className="p-3.5 text-center">
                                                        <span className="inline-block bg-indigo-50 text-indigo-900 border border-indigo-200 px-2.5 py-1 rounded-lg font-mono font-black text-sm">
                                                            ${emp.monthlySalaryUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                                        </span>
                                                    </td>

                                                    <td className="p-3.5 text-center">
                                                        <div className="font-mono font-black text-slate-900 text-sm">
                                                            {emp.salarySDG.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                                                        </div>
                                                        <div className="text-[10px] text-slate-400 font-mono">
                                                            بسعر {activeRate.toLocaleString()}
                                                        </div>
                                                    </td>

                                                    <td className="p-3.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => setLedgerEmployee(emp)}
                                                            className="group text-center hover:bg-rose-50 px-2 py-1 rounded-lg transition-colors"
                                                            title="اضغط لعرض تفاصيل السلفيات والدفعات"
                                                        >
                                                            <div className="font-mono font-black text-rose-600 text-sm">
                                                                {emp.withdrawnSDG.toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                            </div>
                                                            <div className="text-[10px] font-mono font-bold text-slate-500 group-hover:text-rose-700">
                                                                (${emp.withdrawnUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}) • {emp.disbursements.length} حركة
                                                            </div>
                                                            {(emp.bonusesSDG || 0) > 0 && (
                                                                <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-black font-mono">
                                                                    نثريات/أوفرتايم: {(emp.bonusesSDG || 0).toLocaleString()} ج.س
                                                                </div>
                                                            )}
                                                        </button>
                                                    </td>

                                                    <td className="p-3.5 text-center">
                                                        {isFullyPaid && !isOverdrawn ? (
                                                            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-1 rounded-lg text-xs font-black">
                                                                <CheckCircle size={13} />
                                                                <span>خالص بالكامل</span>
                                                            </span>
                                                        ) : isOverdrawn ? (
                                                            <div>
                                                                <div className="font-mono font-black text-rose-700 text-sm">
                                                                    {emp.remainingSDG.toLocaleString()} ج.س
                                                                </div>
                                                                <span className="text-[10px] font-black text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                                                                    تجاوز السحب (${Math.abs(emp.remainingUSD)})
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <div>
                                                                <div className="font-mono font-black text-emerald-700 text-sm">
                                                                    {emp.remainingSDG.toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                                </div>
                                                                <div className="text-[10px] font-mono font-bold text-emerald-600/80">
                                                                    ≈ ${emp.remainingUSD.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </td>

                                                    <td className="p-3.5">
                                                        <div className="flex items-center justify-center gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                onClick={() => openAdvanceModal(emp, false, 'SALARY')}
                                                                disabled={!emp.isActive}
                                                                className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black px-2.5 py-1.5 h-8"
                                                            >
                                                                صرف / سلفة
                                                            </Button>

                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => openAdvanceModal(emp, false, 'BONUS')}
                                                                disabled={!emp.isActive}
                                                                className="border-amber-300 text-amber-800 bg-amber-50/70 hover:bg-amber-100 text-[11px] font-black px-2 py-1.5 h-8"
                                                                title="صرف أوفرتايم أو حافز تحت بند النثريات (لا يُخصم من الراتب)"
                                                            >
                                                                أوفرتايم/حافز
                                                            </Button>

                                                            {emp.isActive && emp.remainingSDG > 0 && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() => openAdvanceModal(emp, true, 'SALARY')}
                                                                    className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-[11px] font-black px-2 py-1.5 h-8"
                                                                    title="تصفية كامل المتبقي من الراتب"
                                                                >
                                                                    تصفية
                                                                </Button>
                                                            )}

                                                            <button
                                                                type="button"
                                                                onClick={() => setLedgerEmployee(emp)}
                                                                className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                                                                title="كشف حركات الشهر"
                                                            >
                                                                <History size={16} />
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() => openEditModal(emp)}
                                                                className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                                                                title="تعديل بيانات الموظف والراتب"
                                                            >
                                                                <Pencil size={15} />
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteEmployee(emp)}
                                                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                                                title="حذف / إيقاف الموظف"
                                                            >
                                                                <Trash2 size={15} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                {/* 1. Create / Edit Employee Modal */}
                {empModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
                            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                                <h2 className="text-base font-black flex items-center gap-2">
                                    <Users size={18} className="text-indigo-300" />
                                    <span>{empModal.mode === 'CREATE' ? 'تسجيل موظف جديد (براتب بالدولار)' : 'تعديل بيانات الموظف'}</span>
                                </h2>
                                <button type="button" onClick={() => setEmpModal(prev => ({ ...prev, isOpen: false }))} className="text-slate-300 hover:text-white">
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleSaveEmployee} className="p-5 space-y-3.5 text-xs">
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">اسم الموظف الكامل *</label>
                                    <input
                                        type="text"
                                        required
                                        value={empModal.name}
                                        onChange={e => setEmpModal({ ...empModal, name: e.target.value })}
                                        placeholder="مثال: أحمد محمد علي"
                                        className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-bold"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">المسمى الوظيفي</label>
                                        <input
                                            type="text"
                                            value={empModal.jobTitle}
                                            onChange={e => setEmpModal({ ...empModal, jobTitle: e.target.value })}
                                            placeholder="كاشير / أمين مخزن / سائق..."
                                            className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-bold"
                                        />
                                    </div>
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">رقم الهاتف</label>
                                        <input
                                            type="text"
                                            value={empModal.phone}
                                            onChange={e => setEmpModal({ ...empModal, phone: e.target.value })}
                                            placeholder="012..."
                                            className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-mono font-bold"
                                        />
                                    </div>
                                </div>

                                {currentUser?.role === 'ADMIN' && branches.length > 0 && (
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">الفرع التابع له *</label>
                                        <select
                                            value={empModal.branchId}
                                            onChange={e => setEmpModal({ ...empModal, branchId: e.target.value })}
                                            className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none font-black"
                                        >
                                            {branches.map(b => (
                                                <option key={b.id} value={String(b.id)}>{b.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div>
                                    <label className="font-black text-indigo-900 block mb-1">الراتب الشهري الأساسي (بالدولار الأمريكي USD) *</label>
                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-black text-indigo-600 text-sm">$ USD</span>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            required
                                            value={empModal.monthlySalaryUSD}
                                            onChange={e => setEmpModal({ ...empModal, monthlySalaryUSD: e.target.value })}
                                            placeholder="مثال: 300"
                                            className="w-full h-11 pr-3 pl-16 border-2 border-indigo-200 focus:border-indigo-600 rounded-xl bg-white outline-none font-mono text-base font-black text-indigo-950"
                                        />
                                    </div>
                                    {activeRate > 0 && (parseFloat(empModal.monthlySalaryUSD) || 0) > 0 && (
                                        <div className="mt-1.5 bg-indigo-50 border border-indigo-200 text-indigo-900 px-3 py-1.5 rounded-lg font-bold flex items-center justify-between">
                                            <span>المعادل لشهر {selectedMonth} (بسعر {activeRate.toLocaleString()}):</span>
                                            <span className="font-mono font-black text-sm">
                                                {Math.round((parseFloat(empModal.monthlySalaryUSD) || 0) * activeRate).toLocaleString()} ج.س
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {empModal.mode === 'EDIT' && (
                                    <label className="flex items-center gap-2 font-bold text-slate-700 pt-1 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={empModal.isActive}
                                            onChange={e => setEmpModal({ ...empModal, isActive: e.target.checked })}
                                            className="rounded border-slate-300 text-indigo-600"
                                        />
                                        <span>موظف نشط حالياً</span>
                                    </label>
                                )}

                                <div className="pt-2 flex gap-2">
                                    <Button type="submit" disabled={savingEmp} className="flex-1 h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-black">
                                        {savingEmp ? 'جاري الحفظ...' : empModal.mode === 'CREATE' ? 'حفظ الموظف' : 'حفظ التعديلات'}
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setEmpModal(prev => ({ ...prev, isOpen: false }))} className="h-11 px-4 font-bold">
                                        إلغاء
                                    </Button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* 2. Lock / Edit 1st-of-Month Payroll Exchange Rate Modal */}
                {rateModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
                            <div className="px-5 py-4 bg-amber-500 text-slate-950 flex items-center justify-between">
                                <h2 className="text-base font-black flex items-center gap-2">
                                    <Lock size={18} />
                                    <span>تثبيت سعر صرف أول الشهر ({selectedMonth}-01)</span>
                                </h2>
                                <button type="button" onClick={() => setRateModal(prev => ({ ...prev, isOpen: false }))} className="text-slate-800 hover:text-black">
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleSavePayrollRate} className="p-5 space-y-4 text-xs">
                                <div className="bg-amber-50 border border-amber-200 text-amber-950 p-3 rounded-xl font-bold leading-relaxed">
                                    يُعتمد هذا السعر لحساب مرتبات جميع الموظفين لشهر <strong>{monthLabel}</strong> بناءً على سعر صرف الدولار في اليوم الأول من الشهر، ولن يتأثر بتقلبات سعر الصرف اليومي لباقي الشهر.
                                </div>

                                <div>
                                    <label className="font-black text-slate-700 block mb-1">سعر صرف 1 دولار أمريكي بالجنيه (بتاريخ {selectedMonth}-01) *</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="1"
                                        required
                                        autoFocus
                                        value={rateModal.rate}
                                        onChange={e => setRateModal({ ...rateModal, rate: e.target.value })}
                                        placeholder="مثال: 2650"
                                        className="w-full h-12 px-3 border-2 border-amber-300 focus:border-amber-600 rounded-xl font-mono text-xl font-black text-slate-950 outline-none"
                                    />
                                </div>

                                <div>
                                    <label className="font-black text-slate-700 block mb-1">ملاحظة مرجعية (اختياري)</label>
                                    <input
                                        type="text"
                                        value={rateModal.notes}
                                        onChange={e => setRateModal({ ...rateModal, notes: e.target.value })}
                                        placeholder="مثال: سعر الصرف المعتمد صباح 1 الشهر"
                                        className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-slate-50 focus:bg-white outline-none font-bold"
                                    />
                                </div>

                                {rateModal.history.length > 0 && (
                                    <div className="border-t border-slate-100 pt-3">
                                        <span className="text-[11px] font-black text-slate-500 block mb-1.5">سجل أسعار صرف المرتبات المثبّتة سابقاً:</span>
                                        <div className="max-h-32 overflow-y-auto space-y-1">
                                            {rateModal.history.map((h: any) => (
                                                <div key={h.id} className="flex items-center justify-between bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200/80 text-[11px]">
                                                    <span className="font-mono font-black text-slate-800">{h.monthKey}</span>
                                                    <span className="font-mono font-black text-indigo-700">{Number(h.rate).toLocaleString()} ج.س</span>
                                                    <span className="text-slate-500 truncate max-w-[120px]">{h.setByName || 'النظام'}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                <div className="flex gap-2 pt-1">
                                    <Button type="submit" disabled={savingRate} className="flex-1 h-11 bg-slate-900 hover:bg-slate-800 text-white font-black">
                                        {savingRate ? 'جاري التثبيت...' : 'اعتماد وتثبيت السعر لهذا الشهر'}
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setRateModal(prev => ({ ...prev, isOpen: false }))} className="h-11 px-4 font-bold">
                                        إلغاء
                                    </Button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* 3. Single Advance / Salary Payout Modal (Dual Currency SDG / USD) */}
                {advanceModal.isOpen && advanceModal.employee && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
                            <div className={`px-5 py-4 text-white flex items-center justify-between ${advanceModal.disbursementType === 'BONUS' ? 'bg-amber-600' : 'bg-indigo-600'}`}>
                                <h2 className="text-base font-black flex items-center gap-2">
                                    <Banknote size={20} />
                                    <span>
                                        {advanceModal.disbursementType === 'BONUS'
                                            ? `صرف أوفرتايم / حافز — النثريات (${selectedMonth})`
                                            : `صرف سلفة / دفعة راتب (${selectedMonth})`}
                                    </span>
                                </h2>
                                <button type="button" onClick={() => setAdvanceModal(prev => ({ ...prev, isOpen: false }))} className="text-white/80 hover:text-white">
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleAdvanceSubmit} className="p-5 space-y-4 text-xs">
                                {/* Mode Switcher: Salary Advance vs Overtime/Incentive Bonus (النثريات) */}
                                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                                    <button
                                        type="button"
                                        onClick={() => setAdvanceModal(prev => ({
                                            ...prev,
                                            disbursementType: 'SALARY',
                                            description: `سلفة على راتب شهر ${selectedMonth}`
                                        }))}
                                        className={`py-2 rounded-lg text-[11px] font-black transition-all ${
                                            advanceModal.disbursementType === 'SALARY'
                                                ? 'bg-indigo-600 text-white shadow-xs'
                                                : 'text-slate-600 hover:bg-white'
                                        }`}
                                    >
                                        سلفة / راتب (الرواتب)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAdvanceModal(prev => ({
                                            ...prev,
                                            disbursementType: 'BONUS',
                                            description: `أوفرتايم / حافز (${selectedMonth}) — ${prev.employee?.name || ''}`
                                        }))}
                                        className={`py-2 rounded-lg text-[11px] font-black transition-all ${
                                            advanceModal.disbursementType === 'BONUS'
                                                ? 'bg-amber-600 text-white shadow-xs'
                                                : 'text-slate-600 hover:bg-white'
                                        }`}
                                    >
                                        أوفرتايم / حافز (النثريات)
                                    </button>
                                </div>

                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                                    <div className="flex justify-between items-center">
                                        <span className="font-black text-sm text-slate-900">{advanceModal.employee.name}</span>
                                        <span className="text-[11px] font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                                            {advanceModal.employee.branch?.name}
                                        </span>
                                    </div>
                                    <div className="flex justify-between text-[11px] font-bold text-slate-600 pt-1 border-t border-slate-200">
                                        <span>الراتب: ${advanceModal.employee.monthlySalaryUSD} ({advanceModal.employee.salarySDG.toLocaleString()} ج.س)</span>
                                        <span className="text-emerald-700 font-black">
                                            المتبقي: {advanceModal.employee.remainingSDG.toLocaleString()} ج.س
                                        </span>
                                    </div>
                                </div>

                                {/* Currency Switcher + Quick Fill Remaining */}
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setAdvanceModal(prev => ({ ...prev, inputCurrency: 'SDG' }))}
                                            className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${
                                                advanceModal.inputCurrency === 'SDG' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600'
                                            }`}
                                        >
                                            إدخال بالجنيه (ج.س)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setAdvanceModal(prev => ({ ...prev, inputCurrency: 'USD' }))}
                                            className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${
                                                advanceModal.inputCurrency === 'USD' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600'
                                            }`}
                                        >
                                            إدخال بالدولار ($)
                                        </button>
                                    </div>

                                    {advanceModal.disbursementType === 'SALARY' && advanceModal.employee.remainingSDG > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setAdvanceModal(prev => ({
                                                    ...prev,
                                                    amount:
                                                        prev.inputCurrency === 'USD'
                                                            ? String(prev.employee!.remainingUSD)
                                                            : String(prev.employee!.remainingSDG),
                                                    description: `تصفية متبقي راتب شهر ${selectedMonth}`
                                                }))
                                            }
                                            className="text-[11px] font-black text-emerald-700 hover:underline shrink-0"
                                        >
                                            ملء كامل المتبقي
                                        </button>
                                    )}
                                </div>

                                <div>
                                    <label className="font-black text-slate-700 block mb-1">
                                        المبلغ ({advanceModal.inputCurrency === 'USD' ? 'دولار أمريكي $' : 'جنيه سوداني ج.س'}) *
                                    </label>
                                    <input
                                        type="number"
                                        step={advanceModal.inputCurrency === 'USD' ? '0.01' : '1'}
                                        min="0.01"
                                        required
                                        autoFocus
                                        value={advanceModal.amount}
                                        onChange={e => setAdvanceModal({ ...advanceModal, amount: e.target.value })}
                                        placeholder="0"
                                        className="w-full h-12 px-3 border-2 border-indigo-200 focus:border-indigo-600 rounded-xl font-mono text-xl font-black text-indigo-950 outline-none"
                                    />
                                    {advanceNumeric > 0 && activeRate > 0 && (
                                        <div className="mt-1.5 bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-1.5 rounded-lg font-bold flex justify-between items-center">
                                            <span>بسعر أول الشهر ({activeRate.toLocaleString()}):</span>
                                            <span className="font-mono font-black">
                                                {advancePreviewSDG.toLocaleString()} ج.س (≈ ${advancePreviewUSD})
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setAdvanceModal(prev => ({ ...prev, paymentMethod: 'CASH' }))}
                                        className={`h-10 rounded-xl font-black border transition-all ${
                                            advanceModal.paymentMethod === 'CASH'
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        صرف نقدي (كاش)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAdvanceModal(prev => ({ ...prev, paymentMethod: 'BANK' }))}
                                        className={`h-10 rounded-xl font-black border transition-all ${
                                            advanceModal.paymentMethod === 'BANK'
                                                ? 'bg-blue-600 text-white border-blue-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        تحويل بنكي (بنكك)
                                    </button>
                                </div>

                                <div>
                                    <label className="font-black text-slate-700 block mb-1">البيان / الوصف *</label>
                                    <input
                                        type="text"
                                        required
                                        value={advanceModal.description}
                                        onChange={e => setAdvanceModal({ ...advanceModal, description: e.target.value })}
                                        className="w-full h-10 px-3 border border-slate-300 rounded-xl outline-none focus:border-indigo-500 font-bold"
                                    />
                                </div>

                                <div className="bg-amber-50 p-2.5 rounded-xl flex gap-2 border border-amber-200 text-amber-900 text-[11px] font-bold">
                                    <HelpCircle size={16} className="shrink-0 mt-0.5 text-amber-700" />
                                    <span>
                                        {advanceModal.disbursementType === 'BONUS'
                                            ? `سيُقيّد المبلغ تلقائياً في المنصرفات تحت بند «النثريات» (أوفرتايم / حافز) ولن يُخصم من الراتب الشهري للموظف.`
                                            : `سيُقيّد المبلغ تلقائياً في المنصرفات تحت بند «الرواتب» مرتبطاً بشهر ${selectedMonth} وبسعر صرف أول الشهر.`}
                                    </span>
                                </div>

                                <div className="flex gap-2 pt-1">
                                    <Button
                                        type="submit"
                                        disabled={submittingAdvance}
                                        className={`flex-1 h-11 text-white font-black ${
                                            advanceModal.disbursementType === 'BONUS'
                                                ? 'bg-amber-600 hover:bg-amber-700'
                                                : 'bg-indigo-600 hover:bg-indigo-700'
                                        }`}
                                    >
                                        {submittingAdvance
                                            ? 'جاري التسجيل...'
                                            : advanceModal.disbursementType === 'BONUS'
                                            ? 'اعتماد صرف النثرية / الحافز'
                                            : 'اعتماد الصرف'}
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setAdvanceModal(prev => ({ ...prev, isOpen: false }))} className="h-11 px-4 font-bold">
                                        إلغاء
                                    </Button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* 4. Bulk Settle Modal */}
                {bulkModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
                            <div className="px-5 py-4 bg-emerald-600 text-white flex items-center justify-between">
                                <h2 className="text-base font-black flex items-center gap-2">
                                    <Banknote size={20} />
                                    <span>تصفية وصرف متبقي مرتبات {monthLabel}</span>
                                </h2>
                                <button type="button" onClick={() => setBulkModal(prev => ({ ...prev, isOpen: false }))} className="text-emerald-100 hover:text-white">
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="p-5 space-y-4 text-xs">
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1.5 text-emerald-950">
                                    <div className="flex justify-between font-bold">
                                        <span>النطاق:</span>
                                        <span className="font-black">{activeBranchLabel}</span>
                                    </div>
                                    <div className="flex justify-between font-bold">
                                        <span>عدد الموظفين المستحقين للصرف:</span>
                                        <span className="font-mono font-black">{summary.pendingCount} موظف</span>
                                    </div>
                                    <div className="flex justify-between font-bold">
                                        <span>سعر صرف أول الشهر ({selectedMonth}-01):</span>
                                        <span className="font-mono font-black">{activeRate.toLocaleString()} ج.س/دولار</span>
                                    </div>
                                    <div className="flex justify-between pt-2 border-t border-emerald-200 font-black text-sm">
                                        <span>إجمالي المبلغ المطلوب صرفه:</span>
                                        <span className="font-mono text-emerald-800">
                                            {summary.totalRemainingSDG.toLocaleString()} ج.س (${summary.totalRemainingUSD})
                                        </span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setBulkModal(prev => ({ ...prev, paymentMethod: 'CASH' }))}
                                        className={`h-10 rounded-xl font-black border ${
                                            bulkModal.paymentMethod === 'CASH'
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        صرف نقدي (كاش)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBulkModal(prev => ({ ...prev, paymentMethod: 'BANK' }))}
                                        className={`h-10 rounded-xl font-black border ${
                                            bulkModal.paymentMethod === 'BANK'
                                                ? 'bg-blue-600 text-white border-blue-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        تحويل بنكي (بنكك)
                                    </button>
                                </div>

                                <div className="bg-amber-50 border border-amber-200 text-amber-900 p-2.5 rounded-xl font-bold flex gap-2">
                                    <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-700" />
                                    <span>سيتم تسجيل قيد منصرف «رواتب» تلقائياً لكل موظف بالمتبقي له في شهر {selectedMonth} وتثبيت سعر الصرف.</span>
                                </div>

                                <div className="flex gap-2">
                                    <Button
                                        type="button"
                                        onClick={handleBulkSettle}
                                        disabled={submittingBulk}
                                        className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-black"
                                    >
                                        {submittingBulk ? 'جاري التنفيذ...' : 'تأكيد وصرف المتبقي للجميع'}
                                    </Button>
                                    <Button type="button" variant="outline" onClick={() => setBulkModal(prev => ({ ...prev, isOpen: false }))} className="h-11 px-4 font-bold">
                                        إلغاء
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* 5. Employee Disbursement Ledger Modal */}
                {ledgerEmployee && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-200">
                            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
                                <div>
                                    <h2 className="text-base font-black flex items-center gap-2">
                                        <History size={18} className="text-indigo-300" />
                                        <span>كشف سلفيات ودفعات الموظف — {ledgerEmployee.name}</span>
                                    </h2>
                                    <p className="text-[11px] text-slate-300 font-bold mt-0.5">
                                        شهر {monthLabel} • الراتب: ${ledgerEmployee.monthlySalaryUSD} ({ledgerEmployee.salarySDG.toLocaleString()} ج.س) • المسحوب: {ledgerEmployee.withdrawnSDG.toLocaleString()} ج.س • المتبقي: {ledgerEmployee.remainingSDG.toLocaleString()} ج.س
                                    </p>
                                </div>
                                <button type="button" onClick={() => setLedgerEmployee(null)} className="text-slate-300 hover:text-white">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto p-4">
                                {ledgerEmployee.disbursements.length === 0 ? (
                                    <div className="text-center py-10 text-slate-400 font-bold text-sm">
                                        لا توجد سلفيات أو دفعات مسجلة لهذا الموظف في شهر {monthLabel}.
                                    </div>
                                ) : (
                                    <table className="w-full text-right text-xs border-collapse border border-slate-200">
                                        <thead className="bg-slate-100 text-slate-700 font-black">
                                            <tr>
                                                <th className="p-2.5 border border-slate-200">التاريخ</th>
                                                <th className="p-2.5 border border-slate-200">البيان</th>
                                                <th className="p-2.5 border border-slate-200 text-center">الوسيلة</th>
                                                <th className="p-2.5 border border-slate-200 text-center">المبلغ (ج.س)</th>
                                                <th className="p-2.5 border border-slate-200 text-center">المعادل ($)</th>
                                                <th className="p-2.5 border border-slate-200 text-center w-12">حذف</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200">
                                            {ledgerEmployee.disbursements.map(d => (
                                                <tr key={d.id} className="hover:bg-slate-50">
                                                    <td className="p-2.5 border border-slate-200 font-mono text-slate-600 whitespace-nowrap">
                                                        {new Date(d.date).toLocaleDateString('ar-SD')}
                                                    </td>
                                                    <td className="p-2.5 border border-slate-200 font-bold text-slate-900">
                                                        {d.description}
                                                    </td>
                                                    <td className="p-2.5 border border-slate-200 text-center font-black">
                                                        <span className={`px-2 py-0.5 rounded text-[10px] ${
                                                            d.paymentMethod === 'BANK'
                                                                ? 'bg-blue-100 text-blue-800'
                                                                : 'bg-emerald-100 text-emerald-800'
                                                        }`}>
                                                            {d.paymentMethod === 'BANK' ? 'بنكك' : 'كاش'}
                                                        </span>
                                                    </td>
                                                    <td className="p-2.5 border border-slate-200 text-center font-mono font-black text-rose-700">
                                                        {d.amount.toLocaleString()}
                                                    </td>
                                                    <td className="p-2.5 border border-slate-200 text-center font-mono font-bold text-slate-700">
                                                        ${Number(d.amountUSD || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                                    </td>
                                                    <td className="p-2.5 border border-slate-200 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteDisbursement(d.id)}
                                                            className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50"
                                                            title="حذف هذه الحركة"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}

                                {(ledgerEmployee.bonuses || []).length > 0 && (
                                    <div className="mt-5 space-y-2">
                                        <div className="flex items-center justify-between bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl text-xs font-black text-amber-900">
                                            <span>النثريات — أوفرتايم وحوافز الشهر (إضافية لا تُخصم من الراتب)</span>
                                            <span className="font-mono">{(ledgerEmployee.bonusesSDG || 0).toLocaleString()} ج.س</span>
                                        </div>
                                        <table className="w-full text-right text-xs border-collapse border border-amber-200">
                                            <thead className="bg-amber-50/70 text-amber-900 font-black">
                                                <tr>
                                                    <th className="p-2 border border-amber-200">التاريخ</th>
                                                    <th className="p-2 border border-amber-200">البيان</th>
                                                    <th className="p-2 border border-amber-200 text-center">الوسيلة</th>
                                                    <th className="p-2 border border-amber-200 text-center">المبلغ (ج.س)</th>
                                                    <th className="p-2 border border-amber-200 text-center w-12">حذف</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-amber-100">
                                                {(ledgerEmployee.bonuses || []).map(b => (
                                                    <tr key={b.id} className="hover:bg-amber-50/40">
                                                        <td className="p-2 border border-amber-200 font-mono text-slate-600 whitespace-nowrap">
                                                            {new Date(b.date).toLocaleDateString('ar-SD')}
                                                        </td>
                                                        <td className="p-2 border border-amber-200 font-bold text-slate-900">
                                                            {b.description}
                                                        </td>
                                                        <td className="p-2 border border-amber-200 text-center font-black">
                                                            <span className={`px-2 py-0.5 rounded text-[10px] ${
                                                                b.paymentMethod === 'BANK'
                                                                    ? 'bg-blue-100 text-blue-800'
                                                                    : 'bg-emerald-100 text-emerald-800'
                                                            }`}>
                                                                {b.paymentMethod === 'BANK' ? 'بنكك' : 'كاش'}
                                                            </span>
                                                        </td>
                                                        <td className="p-2 border border-amber-200 text-center font-mono font-black text-amber-800">
                                                            {b.amount.toLocaleString()}
                                                        </td>
                                                        <td className="p-2 border border-amber-200 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteDisbursement(b.id)}
                                                                className="text-slate-400 hover:text-rose-600 p-1 rounded hover:bg-rose-50"
                                                                title="حذف هذه النثرية"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>

                            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-between items-center shrink-0">
                                <Button
                                    type="button"
                                    onClick={() => {
                                        const emp = ledgerEmployee
                                        setLedgerEmployee(null)
                                        openAdvanceModal(emp, false)
                                    }}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black"
                                >
                                    + تسجيل سلفة / دفعة جديدة
                                </Button>
                                <Button type="button" variant="outline" onClick={() => setLedgerEmployee(null)} className="text-xs font-bold">
                                    إغلاق
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </main>

            {/* Official Printable Monthly Payroll Sheet (A4 Print Only) */}
            <div className="hidden print:block p-6 font-sans text-slate-950 bg-white" dir="rtl">
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-4">
                    <div>
                        <h1 className="text-xl font-black">المصنع السوداني الماليزي</h1>
                        <p className="text-xs font-bold text-slate-700 mt-0.5">
                            كشف مرتبات الموظفين — شهر {monthLabel} ({selectedMonth})
                        </p>
                        <p className="text-xs font-bold text-slate-600">النطاق: {activeBranchLabel}</p>
                    </div>
                    <img src="/malaysi_logo_square.png" alt="شعار المصنع" className="h-14 w-auto object-contain" />
                    <div className="text-left text-xs font-bold space-y-0.5 bg-slate-50 border border-slate-300 rounded-lg p-2">
                        <div>سعر صرف أول الشهر ({selectedMonth}-01):</div>
                        <div className="font-mono font-black text-sm">1 دولار = {activeRate.toLocaleString()} ج.س</div>
                        <div className="text-[10px] text-slate-500">تاريخ الطباعة: {new Date().toLocaleDateString('ar-SD')}</div>
                    </div>
                </div>

                <table className="w-full text-right border-collapse border border-slate-800 text-xs mb-5">
                    <thead>
                        <tr className="bg-slate-900 text-white">
                            <th className="p-2 border border-slate-700 text-center w-8">#</th>
                            <th className="p-2 border border-slate-700">اسم الموظف</th>
                            <th className="p-2 border border-slate-700">الفرع</th>
                            <th className="p-2 border border-slate-700 text-center">الراتب ($)</th>
                            <th className="p-2 border border-slate-700 text-center">المعادل (ج.س)</th>
                            <th className="p-2 border border-slate-700 text-center">السلفيات (ج.س)</th>
                            <th className="p-2 border border-slate-700 text-center">الصافي للصرف (ج.س)</th>
                            <th className="p-2 border border-slate-700 text-center w-28">توقيع المستلم</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredEmployees.filter(e => e.isActive).map((emp, idx) => (
                            <tr key={emp.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                                <td className="p-2 border border-slate-400 text-center font-mono">{idx + 1}</td>
                                <td className="p-2 border border-slate-400 font-bold">
                                    {emp.name} {emp.jobTitle ? `(${emp.jobTitle})` : ''}
                                </td>
                                <td className="p-2 border border-slate-400">{emp.branch?.name || '-'}</td>
                                <td className="p-2 border border-slate-400 text-center font-mono font-bold">${emp.monthlySalaryUSD}</td>
                                <td className="p-2 border border-slate-400 text-center font-mono font-bold">{emp.salarySDG.toLocaleString()}</td>
                                <td className="p-2 border border-slate-400 text-center font-mono">{emp.withdrawnSDG.toLocaleString()}</td>
                                <td className="p-2 border border-slate-400 text-center font-mono font-black">{emp.remainingSDG.toLocaleString()}</td>
                                <td className="p-2 border border-slate-400"></td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot>
                        <tr className="bg-slate-100 font-black border-t-2 border-slate-900">
                            <td colSpan={3} className="p-2 border border-slate-500 text-left">الإجمالي العام:</td>
                            <td className="p-2 border border-slate-500 text-center font-mono">${summary.totalSalaryUSD.toLocaleString()}</td>
                            <td className="p-2 border border-slate-500 text-center font-mono">{summary.totalSalarySDG.toLocaleString()}</td>
                            <td className="p-2 border border-slate-500 text-center font-mono">{summary.totalWithdrawnSDG.toLocaleString()}</td>
                            <td className="p-2 border border-slate-500 text-center font-mono">{summary.totalRemainingSDG.toLocaleString()}</td>
                            <td className="p-2 border border-slate-500"></td>
                        </tr>
                    </tfoot>
                </table>

                <div className="grid grid-cols-3 gap-4 text-center text-xs font-bold mt-8">
                    <div className="border-t border-slate-500 pt-2">إعداد المحاسب</div>
                    <div className="border-t border-slate-500 pt-2">مراجعة مدير الفرع</div>
                    <div className="border-t border-slate-500 pt-2">اعتماد المدير العام</div>
                </div>
            </div>
        </>
    )
}
