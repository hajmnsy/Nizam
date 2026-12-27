'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import EmployeePayslipModal from '@/components/EmployeePayslipModal'
import { useTenant } from '@/components/TenantProvider'
import { COMPANY_BANKS } from '@/lib/companyBanks'
import {
    Users, Plus, Pencil, Trash2, Banknote, Calendar,
    ChevronRight, ChevronLeft, Lock, Unlock,
    CheckCircle, Wallet, X, Search, RefreshCw,
    ClipboardCheck, CalendarDays, HandCoins, ShieldCheck,
    FileText, AlertTriangle, Check, Ban,
    RotateCcw, Pause, Play, Award
} from 'lucide-react'
import { useState, useEffect, useMemo, useCallback } from 'react'

type HrTab = 'PAYROLL' | 'MASTER' | 'ATTENDANCE' | 'LEAVES' | 'LOANS' | 'CUSTODY_EOS'

interface Disbursement {
    id: number
    description: string
    amount: number
    amountUSD: number
    exchangeRateUsed: number
    payrollMonth: string
    paymentMethod: string
    bankName?: string | null
    date: string
}

interface EmployeePayroll {
    id: number
    employeeCode: string
    name: string
    jobTitle?: string | null
    department?: string | null
    phone?: string | null
    nationalId?: string | null
    hireDate?: string | null
    contractType: string
    annualLeaveQuota: number
    usedAnnualLeaveDays: number
    remainingAnnualLeaveDays: number
    bankName?: string | null
    bankAccountNumber?: string | null
    emergencyContact?: string | null
    notes?: string | null
    branchId: number
    branch?: { id: number; name: string; code: string } | null
    isActive: boolean
    monthlySalaryUSD: number
    housingAllowanceUSD: number
    transportAllowanceUSD: number
    otherAllowanceUSD: number
    allowancesUSD: number
    grossSalaryUSD: number
    salarySDG: number
    attendanceSummary: {
        presentDays: number
        lateDays: number
        absentDays: number
        halfDays: number
        leaveDays: number
        overtimeHours: number
        deductionDays: number
        deductionUSD: number
        deductionSDG: number
    }
    activeLoanBalanceSDG: number
    pendingLoanInstallmentSDG: number
    paidLoanInstallmentThisMonthSDG: number
    activeCustodyCount: number
    activeCustodyValueSDG: number
    eos: {
        serviceYears: number
        eosMonths: number
        eosUSD: number
        eosSDG: number
    }
    cashWithdrawnSDG: number
    withdrawnSDG: number
    withdrawnUSD: number
    netAfterAttendanceSDG: number
    remainingBeforeLoanSDG: number
    remainingSDG: number
    remainingUSD: number
    bonusesSDG?: number
    bonusesUSD?: number
    exchangeRateUsed: number
    disbursements: Disbursement[]
    bonuses?: Disbursement[]
}

const DEPARTMENTS = ['الإدارة', 'المبيعات', 'المخازن', 'الحسابات', 'اللوجستيات والسائقين', 'الإنتاج', 'العمليات']
const CONTRACT_LABELS: Record<string, string> = { FULL_TIME: 'دائم', CONTRACT: 'عقد محدد', DAILY: 'يومية' }
const LEAVE_LABELS: Record<string, string> = { ANNUAL: 'سنوية', SICK: 'مرضية', EMERGENCY: 'طارئة', UNPAID: 'بدون راتب' }
const CUSTODY_LABELS: Record<string, string> = { ASSET: 'أصل/جهاز', VEHICLE: 'عربة/مفتاح', PHONE: 'هاتف عمل', KEY: 'مفاتيح مخزن', IMPREST: 'عهدة نقدية', TOOL: 'معدات' }

function getCurrentMonthKeyLocal(): string {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
function getTodayYMDLocal(): string {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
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
const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US')
const fmtUSD = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export default function MizanSapHcmWorkbenchPage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'

    const [activeTab, setActiveTab] = useState<HrTab>('PAYROLL')
    const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKeyLocal())
    const [employees, setEmployees] = useState<EmployeePayroll[]>([])
    const [payrollRate, setPayrollRate] = useState<any>(null)
    const [summary, setSummary] = useState({
        totalSalaryUSD: 0, totalSalarySDG: 0, totalAttendanceDeductionsSDG: 0,
        totalLoanDeductionsDueSDG: 0, totalActiveLoansSDG: 0, totalWithdrawnSDG: 0,
        totalWithdrawnUSD: 0, totalRemainingSDG: 0, totalRemainingUSD: 0,
        totalBonusesSDG: 0, activeCount: 0, fullyPaidCount: 0, pendingCount: 0
    })
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [showInactive, setShowInactive] = useState(false)

    const [currentUser, setCurrentUser] = useState<any>(null)
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL')
    const [authReady, setAuthReady] = useState(false)

    const [attendanceDate, setAttendanceDate] = useState<string>(getTodayYMDLocal())
    const [attendanceRows, setAttendanceRows] = useState<any[]>([])
    const [attendanceCounts, setAttendanceCounts] = useState<any>({ total: 0, present: 0, late: 0, halfDay: 0, absent: 0, leave: 0, unmarked: 0 })
    const [attendanceLoading, setAttendanceLoading] = useState(false)
    const [attendanceBusyId, setAttendanceBusyId] = useState<number | 'BULK' | null>(null)

    const [leaves, setLeaves] = useState<any[]>([])
    const [leavesLoading, setLeavesLoading] = useState(false)
    const [loans, setLoans] = useState<any[]>([])
    const [loansLoading, setLoansLoading] = useState(false)
    const [custodies, setCustodies] = useState<any[]>([])
    const [custodiesLoading, setCustodiesLoading] = useState(false)
    const [eosEmployeeId, setEosEmployeeId] = useState<string>('')
    const [eosCustomMonths, setEosCustomMonths] = useState<string>('')

    const [payslipEmployee, setPayslipEmployee] = useState<EmployeePayroll | null>(null)
    const [empModal, setEmpModal] = useState({
        isOpen: false, mode: 'CREATE' as 'CREATE' | 'EDIT', id: undefined as number | undefined,
        employeeCode: '', name: '', jobTitle: '', department: 'المبيعات', phone: '', nationalId: '',
        hireDate: getTodayYMDLocal(), contractType: 'FULL_TIME', monthlySalaryUSD: '',
        housingAllowanceUSD: '0', transportAllowanceUSD: '0', otherAllowanceUSD: '0',
        annualLeaveQuota: '21', bankName: '', bankAccountNumber: '', emergencyContact: '',
        branchId: '', isActive: true
    })
    const [savingEmp, setSavingEmp] = useState(false)

    const [rateModal, setRateModal] = useState({ isOpen: false, rate: '', notes: '', history: [] as any[] })
    const [savingRate, setSavingRate] = useState(false)

    const [advanceModal, setAdvanceModal] = useState({
        isOpen: false, employee: null as EmployeePayroll | null,
        disbursementType: 'SALARY' as 'SALARY' | 'BONUS', amount: '',
        inputCurrency: 'SDG' as 'SDG' | 'USD', paymentMethod: 'CASH' as 'CASH' | 'BANK',
        bankName: COMPANY_BANKS[0].name, settleLoansForMonth: false, description: 'سلفة'
    })
    const [submittingAdvance, setSubmittingAdvance] = useState(false)

    const [bulkModal, setBulkModal] = useState({
        isOpen: false, paymentMethod: 'CASH' as 'CASH' | 'BANK', bankName: COMPANY_BANKS[0].name, deductScheduledLoans: true
    })
    const [submittingBulk, setSubmittingBulk] = useState(false)

    const [leaveModal, setLeaveModal] = useState({
        isOpen: false, employeeId: '', leaveType: 'ANNUAL', startDate: getTodayYMDLocal(), endDate: getTodayYMDLocal(), reason: '', autoApprove: true
    })
    const [savingLeave, setSavingLeave] = useState(false)

    const [loanModal, setLoanModal] = useState({
        isOpen: false, employeeId: '', principalAmount: '', currency: 'SDG' as 'SDG' | 'USD',
        installmentsCount: '4', startMonth: getCurrentMonthKeyLocal(),
        paymentMethod: 'CASH' as 'CASH' | 'BANK', bankName: COMPANY_BANKS[0].name, reason: ''
    })
    const [savingLoan, setSavingLoan] = useState(false)

    const [repayModal, setRepayModal] = useState({
        isOpen: false, loan: null as any, amount: '',
        source: 'CASH_REPAYMENT' as 'CASH_REPAYMENT' | 'PAYROLL_DEDUCTION',
        paymentMethod: 'CASH' as 'CASH' | 'BANK', bankName: COMPANY_BANKS[0].name, notes: ''
    })
    const [savingRepay, setSavingRepay] = useState(false)

    const [custodyModal, setCustodyModal] = useState({
        isOpen: false, employeeId: '', itemName: '', category: 'ASSET', serialNumber: '', estimatedValue: '', notes: ''
    })
    const [savingCustody, setSavingCustody] = useState(false)

    const isAdmin = Boolean(currentUser?.isAdmin || currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN')

    useEffect(() => {
        Promise.all([
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
        ])
            .then(([userData, branchesData]) => {
                if (userData && !userData.error) {
                    setCurrentUser(userData)
                    const adm = Boolean(userData.isAdmin || userData.role === 'ADMIN' || userData.role === 'SUPER_ADMIN')
                    if (!adm && userData.branchId) setSelectedBranchId(String(userData.branchId))
                    else setSelectedBranchId('ALL')
                }
                if (Array.isArray(branchesData)) setBranches(branchesData)
                setAuthReady(true)
            })
            .catch(() => setAuthReady(true))
    }, [])

    const fetchPayroll = useCallback(() => {
        if (!authReady) return
        setLoading(true)
        const params = new URLSearchParams({ detailed: 'true', month: selectedMonth })
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        if (showInactive) params.set('includeInactive', 'true')
        fetch(`/api/employees?${params.toString()}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data && Array.isArray(data.employees)) {
                    setEmployees(data.employees)
                    setPayrollRate(data.payrollRate || null)
                    if (data.summary) setSummary(data.summary)
                    if (!eosEmployeeId && data.employees.length > 0) setEosEmployeeId(String(data.employees[0].id))
                } else setEmployees([])
            })
            .catch(console.error)
            .finally(() => setLoading(false))
    }, [authReady, selectedMonth, selectedBranchId, showInactive, eosEmployeeId])

    const fetchAttendance = useCallback(() => {
        if (!authReady) return
        setAttendanceLoading(true)
        const params = new URLSearchParams({ date: attendanceDate, month: selectedMonth })
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        fetch(`/api/hr/attendance?${params.toString()}`, { cache: 'no-store' })
            .then(r => r.json())
            .then(data => {
                if (data && Array.isArray(data.rows)) {
                    setAttendanceRows(data.rows)
                    if (data.counts) setAttendanceCounts(data.counts)
                }
            })
            .catch(() => {})
            .finally(() => setAttendanceLoading(false))
    }, [authReady, attendanceDate, selectedMonth, selectedBranchId])

    const fetchLeaves = useCallback(() => {
        if (!authReady) return
        setLeavesLoading(true)
        const params = new URLSearchParams()
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        fetch(`/api/hr/leaves?${params.toString()}`, { cache: 'no-store' })
            .then(r => r.json())
            .then(data => setLeaves(Array.isArray(data?.leaves) ? data.leaves : []))
            .catch(() => {})
            .finally(() => setLeavesLoading(false))
    }, [authReady, selectedBranchId])

    const fetchLoans = useCallback(() => {
        if (!authReady) return
        setLoansLoading(true)
        const params = new URLSearchParams()
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        fetch(`/api/hr/loans?${params.toString()}`, { cache: 'no-store' })
            .then(r => r.json())
            .then(data => setLoans(Array.isArray(data?.loans) ? data.loans : []))
            .catch(() => {})
            .finally(() => setLoansLoading(false))
    }, [authReady, selectedBranchId])

    const fetchCustodies = useCallback(() => {
        if (!authReady) return
        setCustodiesLoading(true)
        const params = new URLSearchParams()
        if (selectedBranchId) params.set('branchId', selectedBranchId)
        fetch(`/api/hr/custody?${params.toString()}`, { cache: 'no-store' })
            .then(r => r.json())
            .then(data => setCustodies(Array.isArray(data?.custodies) ? data.custodies : []))
            .catch(() => {})
            .finally(() => setCustodiesLoading(false))
    }, [authReady, selectedBranchId])

    useEffect(() => { fetchPayroll() }, [fetchPayroll])
    useEffect(() => {
        if (activeTab === 'ATTENDANCE') fetchAttendance()
        else if (activeTab === 'LEAVES') fetchLeaves()
        else if (activeTab === 'LOANS') fetchLoans()
        else if (activeTab === 'CUSTODY_EOS') fetchCustodies()
    }, [activeTab, fetchAttendance, fetchLeaves, fetchLoans, fetchCustodies])

    const activeRate = payrollRate?.rate || 0
    const monthLabel = formatArabicMonthLabel(selectedMonth)

    const filteredEmployees = useMemo(() => {
        if (!searchTerm.trim()) return employees
        const q = searchTerm.trim().toLowerCase()
        return employees.filter(e =>
            e.name.toLowerCase().includes(q) ||
            (e.employeeCode || '').toLowerCase().includes(q) ||
            (e.jobTitle || '').toLowerCase().includes(q) ||
            (e.department || '').toLowerCase().includes(q) ||
            (e.branch?.name || '').toLowerCase().includes(q) ||
            (e.phone || '').includes(q)
        )
    }, [employees, searchTerm])

    const eosEmployee = useMemo(
        () => employees.find(e => String(e.id) === eosEmployeeId) || employees[0] || null,
        [employees, eosEmployeeId]
    )

    const openCreateEmployeeModal = () => {
        const defaultBranch = selectedBranchId !== 'ALL' ? selectedBranchId : currentUser?.activeBranchId ? String(currentUser.activeBranchId) : branches[0]?.id ? String(branches[0].id) : '1'
        setEmpModal({
            isOpen: true, mode: 'CREATE', id: undefined, employeeCode: '', name: '', jobTitle: '', department: 'المبيعات',
            phone: '', nationalId: '', hireDate: getTodayYMDLocal(), contractType: 'FULL_TIME', monthlySalaryUSD: '',
            housingAllowanceUSD: '0', transportAllowanceUSD: '0', otherAllowanceUSD: '0', annualLeaveQuota: '21',
            bankName: '', bankAccountNumber: '', emergencyContact: '', branchId: defaultBranch, isActive: true
        })
    }

    const openEditEmployeeModal = (emp: EmployeePayroll) => {
        setEmpModal({
            isOpen: true, mode: 'EDIT', id: emp.id, employeeCode: emp.employeeCode || '', name: emp.name,
            jobTitle: emp.jobTitle || '', department: emp.department || 'العمليات', phone: emp.phone || '',
            nationalId: emp.nationalId || '', hireDate: emp.hireDate || getTodayYMDLocal(),
            contractType: emp.contractType || 'FULL_TIME', monthlySalaryUSD: String(emp.monthlySalaryUSD || 0),
            housingAllowanceUSD: String(emp.housingAllowanceUSD || 0), transportAllowanceUSD: String(emp.transportAllowanceUSD || 0),
            otherAllowanceUSD: String(emp.otherAllowanceUSD || 0), annualLeaveQuota: String(emp.annualLeaveQuota || 21),
            bankName: emp.bankName || '', bankAccountNumber: emp.bankAccountNumber || '',
            emergencyContact: emp.emergencyContact || '', branchId: String(emp.branchId), isActive: emp.isActive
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
                    employeeCode: empModal.employeeCode.trim() || undefined,
                    name: empModal.name.trim(),
                    jobTitle: empModal.jobTitle.trim() || null,
                    department: empModal.department,
                    phone: empModal.phone.trim() || null,
                    nationalId: empModal.nationalId.trim() || null,
                    hireDate: empModal.hireDate || null,
                    contractType: empModal.contractType,
                    monthlySalaryUSD: parseFloat(empModal.monthlySalaryUSD) || 0,
                    housingAllowanceUSD: parseFloat(empModal.housingAllowanceUSD) || 0,
                    transportAllowanceUSD: parseFloat(empModal.transportAllowanceUSD) || 0,
                    otherAllowanceUSD: parseFloat(empModal.otherAllowanceUSD) || 0,
                    annualLeaveQuota: parseInt(empModal.annualLeaveQuota, 10) || 21,
                    bankName: empModal.bankName.trim() || null,
                    bankAccountNumber: empModal.bankAccountNumber.trim() || null,
                    emergencyContact: empModal.emergencyContact.trim() || null,
                    branchId: empModal.branchId ? parseInt(empModal.branchId, 10) : undefined,
                    isActive: empModal.isActive
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setEmpModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else alert(data.error || 'تعذر حفظ ملف الموظف')
        } finally { setSavingEmp(false) }
    }

    const handleDeleteEmployee = async (emp: EmployeePayroll) => {
        if (!confirm(`هل أنت متأكد من حذف/إيقاف الموظف (${emp.name})؟`)) return
        const res = await fetch(`/api/employees/${emp.id}`, { method: 'DELETE' })
        const data = await res.json().catch(() => ({}))
        if (res.ok) fetchPayroll()
        else alert(data.error || 'تعذر حذف الموظف')
    }

    const openRateModal = async () => {
        setRateModal({ isOpen: true, rate: activeRate > 0 ? String(activeRate) : '', notes: payrollRate?.notes || '', history: [] })
        try {
            const res = await fetch(`/api/payroll/rate?month=${selectedMonth}`, { cache: 'no-store' })
            const data = await res.json()
            if (data && Array.isArray(data.history)) setRateModal(prev => ({ ...prev, history: data.history }))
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
                body: JSON.stringify({ monthKey: selectedMonth, rate: num, notes: rateModal.notes.trim() || null })
            })
            if (res.ok) {
                setRateModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(err.error || 'تعذر حفظ سعر الصرف')
            }
        } finally { setSavingRate(false) }
    }

    const openAdvanceModal = (emp: EmployeePayroll, prefillRemaining = false, disbursementType: 'SALARY' | 'BONUS' = 'SALARY') => {
        setAdvanceModal({
            isOpen: true, employee: emp, disbursementType,
            amount: disbursementType === 'SALARY' && prefillRemaining && emp.remainingSDG > 0 ? String(emp.remainingSDG) : '',
            inputCurrency: 'SDG', paymentMethod: 'CASH', bankName: COMPANY_BANKS[0].name,
            settleLoansForMonth: prefillRemaining && emp.pendingLoanInstallmentSDG > 0,
            description: disbursementType === 'BONUS'
                ? `أوفرتايم / حافز (${selectedMonth}) — ${emp.name}`
                : prefillRemaining ? `تصفية متبقي راتب شهر ${selectedMonth}` : `سلفة على راتب شهر ${selectedMonth}`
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
                    bankName: advanceModal.paymentMethod === 'BANK' ? advanceModal.bankName : null,
                    settleLoansForMonth: advanceModal.settleLoansForMonth,
                    description: advanceModal.description.trim()
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setAdvanceModal(prev => ({ ...prev, isOpen: false }))
                fetchPayroll()
            } else alert(data.error || 'تعذر تسجيل الصرف')
        } finally { setSubmittingAdvance(false) }
    }

    const handleBulkSettle = async () => {
        setSubmittingBulk(true)
        try {
            const res = await fetch('/api/payroll/disburse', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode: 'BULK_SETTLE', monthKey: selectedMonth, branchId: selectedBranchId,
                    paymentMethod: bulkModal.paymentMethod, bankName: bulkModal.paymentMethod === 'BANK' ? bulkModal.bankName : null,
                    deductScheduledLoans: bulkModal.deductScheduledLoans
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                setBulkModal(prev => ({ ...prev, isOpen: false }))
                alert(`تمت تصفية رواتب (${data.count}) موظفين بإجمالي ${fmt(data.totalSDG)} ${cur} وترحيل القيود تلقائياً لدفتر الأستاذ!`)
                fetchPayroll()
            } else alert(data.error || 'تعذر تنفيذ الصرف الجماعي')
        } finally { setSubmittingBulk(false) }
    }

    const handleQuickAttendance = async (employeeId: number, status: string) => {
        setAttendanceBusyId(employeeId)
        const prevRows = attendanceRows
        const ded = status === 'ABSENT' ? 1 : status === 'HALF_DAY' ? 0.5 : 0
        setAttendanceRows(prev => prev.map(r => r.employeeId === employeeId ? { ...r, today: { ...(r.today || {}), employeeId, dateStr: attendanceDate, status, deductionDays: ded } } : r))
        try {
            const res = await fetch('/api/hr/attendance', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ employeeId, dateStr: attendanceDate, status })
            })
            if (res.ok) { fetchAttendance(); fetchPayroll() }
            else setAttendanceRows(prevRows)
        } catch { setAttendanceRows(prevRows) }
        finally { setAttendanceBusyId(null) }
    }

    const handleBulkPresent = async () => {
        setAttendanceBusyId('BULK')
        try {
            const res = await fetch('/api/hr/attendance', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: 'BULK_PRESENT', dateStr: attendanceDate, branchId: selectedBranchId })
            })
            if (res.ok) { fetchAttendance(); fetchPayroll() }
        } finally { setAttendanceBusyId(null) }
    }

    const handleCreateLeave = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!leaveModal.employeeId) return
        setSavingLeave(true)
        try {
            const res = await fetch('/api/hr/leaves', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(leaveModal)
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) { setLeaveModal(prev => ({ ...prev, isOpen: false })); fetchLeaves(); fetchPayroll() }
            else alert(data.error || 'تعذر حفظ طلب الإجازة')
        } finally { setSavingLeave(false) }
    }

    const handleLeaveStatus = async (leaveId: number, status: 'APPROVED' | 'REJECTED') => {
        const res = await fetch(`/api/hr/leaves/${leaveId}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status })
        })
        if (res.ok) { fetchLeaves(); fetchPayroll() }
    }

    const handleGrantLoan = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!loanModal.employeeId || !loanModal.principalAmount) return
        setSavingLoan(true)
        try {
            const res = await fetch('/api/hr/loans', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...loanModal, principalAmount: parseFloat(loanModal.principalAmount),
                    installmentsCount: parseInt(loanModal.installmentsCount, 10) || 1,
                    bankName: loanModal.paymentMethod === 'BANK' ? loanModal.bankName : null
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) { setLoanModal(prev => ({ ...prev, isOpen: false })); fetchLoans(); fetchPayroll() }
            else alert(data.error || 'تعذر تسجيل القرض')
        } finally { setSavingLoan(false) }
    }

    const handleRecordRepayment = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!repayModal.loan || !repayModal.amount) return
        setSavingRepay(true)
        try {
            const res = await fetch(`/api/hr/loans/${repayModal.loan.id}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: parseFloat(repayModal.amount), monthKey: selectedMonth, source: repayModal.source,
                    paymentMethod: repayModal.paymentMethod, bankName: repayModal.paymentMethod === 'BANK' ? repayModal.bankName : null, notes: repayModal.notes
                })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) { setRepayModal(prev => ({ ...prev, isOpen: false })); fetchLoans(); fetchPayroll() }
            else alert(data.error || 'تعذر تسجيل السداد')
        } finally { setSavingRepay(false) }
    }

    const handleToggleLoanPause = async (loan: any) => {
        const res = await fetch(`/api/hr/loans/${loan.id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: loan.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED' })
        })
        if (res.ok) { fetchLoans(); fetchPayroll() }
    }

    const handleAssignCustody = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!custodyModal.employeeId || !custodyModal.itemName.trim()) return
        setSavingCustody(true)
        try {
            const res = await fetch('/api/hr/custody', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...custodyModal, estimatedValue: parseFloat(custodyModal.estimatedValue) || 0 })
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) { setCustodyModal(prev => ({ ...prev, isOpen: false })); fetchCustodies(); fetchPayroll() }
            else alert(data.error || 'تعذر تسجيل العهدة')
        } finally { setSavingCustody(false) }
    }

    const handleCustodyStatus = async (id: number, status: 'RETURNED' | 'LOST' | 'ASSIGNED') => {
        const res = await fetch(`/api/hr/custody/${id}`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status })
        })
        if (res.ok) { fetchCustodies(); fetchPayroll() }
    }

    const tabs: Array<{ id: HrTab; label: string; icon: any }> = [
        { id: 'PAYROLL', label: 'مسير الرواتب', icon: Banknote },
        { id: 'MASTER', label: 'ملفات الموظفين', icon: Users },
        { id: 'ATTENDANCE', label: 'الحضور والانصراف', icon: ClipboardCheck },
        { id: 'LEAVES', label: 'الإجازات', icon: CalendarDays },
        { id: 'LOANS', label: 'القروض والأقساط', icon: HandCoins },
        { id: 'CUSTODY_EOS', label: 'العُهد ونهاية الخدمة', icon: ShieldCheck }
    ]

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0"><Navbar /></div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. COMPACT TOP SAP HCM WORKBENCH BAR */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {tabs.map(t => {
                            const Icon = t.icon
                            const active = activeTab === t.id
                            return (
                                <button key={t.id} type="button" onClick={() => setActiveTab(t.id)}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${active ? 'bg-blue-700 text-white shadow-2xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                                    <Icon size={13} /><span>{t.label}</span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-md h-7 px-1 text-[11px] font-bold">
                            <button type="button" onClick={() => setSelectedMonth(m => shiftMonthKey(m, -1))} className="p-0.5 hover:bg-white rounded text-slate-600"><ChevronRight size={14} /></button>
                            <span className="px-2 text-slate-900 whitespace-nowrap flex items-center gap-1"><Calendar size={12} className="text-blue-700" />{monthLabel}</span>
                            <button type="button" onClick={() => setSelectedMonth(m => shiftMonthKey(m, 1))} className="p-0.5 hover:bg-white rounded text-slate-600"><ChevronLeft size={14} /></button>
                        </div>

                        <button type="button" onClick={openRateModal}
                            className={`h-7 px-2.5 rounded-md border text-[11px] font-extrabold flex items-center gap-1 ${payrollRate?.isLocked ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
                            {payrollRate?.isLocked ? <Lock size={12} /> : <Unlock size={12} />}
                            <span className="font-mono">{fmt(activeRate)}</span>
                            <span className="text-[10px]">{cur}/$</span>
                        </button>

                        {isAdmin && branches.length > 0 && (
                            <select value={selectedBranchId} onChange={e => setSelectedBranchId(e.target.value)}
                                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none">
                                <option value="ALL">كل الفروع</option>
                                {branches.map(b => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
                            </select>
                        )}

                        {(activeTab === 'PAYROLL' || activeTab === 'MASTER') && (
                            <Button size="sm" onClick={openCreateEmployeeModal} className="h-7 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold flex items-center gap-1">
                                <Plus size={13} /><span>موظف جديد</span>
                            </Button>
                        )}
                        {activeTab === 'LEAVES' && (
                            <Button size="sm" onClick={() => setLeaveModal({ isOpen: true, employeeId: employees[0] ? String(employees[0].id) : '', leaveType: 'ANNUAL', startDate: getTodayYMDLocal(), endDate: getTodayYMDLocal(), reason: '', autoApprove: isAdmin })}
                                className="h-7 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold flex items-center gap-1">
                                <Plus size={13} /><span>طلب إجازة</span>
                            </Button>
                        )}
                        {activeTab === 'LOANS' && (
                            <Button size="sm" onClick={() => setLoanModal({ isOpen: true, employeeId: employees[0] ? String(employees[0].id) : '', principalAmount: '', currency: 'SDG', installmentsCount: '4', startMonth: selectedMonth, paymentMethod: 'CASH', bankName: COMPANY_BANKS[0].name, reason: '' })}
                                className="h-7 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold flex items-center gap-1">
                                <Plus size={13} /><span>صرف قرض مجدول</span>
                            </Button>
                        )}
                        {activeTab === 'CUSTODY_EOS' && (
                            <Button size="sm" onClick={() => setCustodyModal({ isOpen: true, employeeId: employees[0] ? String(employees[0].id) : '', itemName: '', category: 'ASSET', serialNumber: '', estimatedValue: '', notes: '' })}
                                className="h-7 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold flex items-center gap-1">
                                <Plus size={13} /><span>تسليم عهدة</span>
                            </Button>
                        )}
                    </div>
                </div>

                {/* 2. COMPACT SINGLE-ROW EXECUTIVE KPI STRIP */}
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-slate-600">النشطون: <strong className="font-mono text-slate-950">{summary.activeCount}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-600">الرواتب: <strong className="font-mono text-blue-800">${fmtUSD(summary.totalSalaryUSD)}</strong> <span className="font-mono text-slate-500">({fmt(summary.totalSalarySDG)} {cur})</span></span>
                        {summary.totalAttendanceDeductionsSDG > 0 && (<><span className="text-slate-300">|</span><span className="font-bold text-rose-700">خصم غياب: <strong className="font-mono">-{fmt(summary.totalAttendanceDeductionsSDG)}</strong></span></>)}
                        {summary.totalActiveLoansSDG > 0 && (<><span className="text-slate-300">|</span><span className="font-bold text-indigo-800">قروض (1170): <strong className="font-mono">{fmt(summary.totalActiveLoansSDG)}</strong></span></>)}
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-emerald-700">المصروف: <strong className="font-mono">{fmt(summary.totalWithdrawnSDG)}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-amber-800">المتبقي: <strong className="font-mono">{fmt(summary.totalRemainingSDG)} {cur}</strong></span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <div className="relative">
                            <Search size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input type="text" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="بحث بالاسم، الكود، القسم..."
                                className="h-6 w-44 pr-7 pl-2 rounded border border-slate-300 bg-slate-50 focus:bg-white text-[11px] font-semibold outline-none focus:border-blue-600" />
                        </div>
                        {activeTab === 'PAYROLL' && summary.totalRemainingSDG > 0 && (
                            <button type="button" onClick={() => setBulkModal(prev => ({ ...prev, isOpen: true }))}
                                className="h-6 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold flex items-center gap-1">
                                <Wallet size={12} /><span>تصفية رواتب الشهر</span>
                            </button>
                        )}
                        <button type="button" onClick={() => { fetchPayroll(); if (activeTab === 'ATTENDANCE') fetchAttendance(); if (activeTab === 'LEAVES') fetchLeaves(); if (activeTab === 'LOANS') fetchLoans(); if (activeTab === 'CUSTODY_EOS') fetchCustodies() }}
                            className="h-6 w-6 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center"><RefreshCw size={12} /></button>
                    </div>
                </div>

                {/* 3. MAIN ZERO-SCROLL WORKSPACE */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    {activeTab === 'PAYROLL' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2 w-16">الكود</th>
                                        <th className="py-1.5 px-2">الموظف والفرع</th>
                                        <th className="py-1.5 px-2 text-left">الراتب + البدلات ($)</th>
                                        <th className="py-1.5 px-2 text-left">الإجمالي ({cur})</th>
                                        <th className="py-1.5 px-2 text-center">خصم غياب</th>
                                        <th className="py-1.5 px-2 text-center">قسط قرض</th>
                                        <th className="py-1.5 px-2 text-left">المسحوب</th>
                                        <th className="py-1.5 px-2 text-left">المتبقي للصرف</th>
                                        <th className="py-1.5 px-2 text-center w-64">إجراءات سريعة</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr><td colSpan={9} className="py-10 text-center text-slate-400 font-bold">جاري تحميل مسير الرواتب...</td></tr>
                                    ) : filteredEmployees.length === 0 ? (
                                        <tr><td colSpan={9} className="py-10 text-center text-slate-500 font-bold">لا يوجد موظفون مسجلون حالياً.</td></tr>
                                    ) : filteredEmployees.map(emp => {
                                        const totalLoanThisMonth = emp.pendingLoanInstallmentSDG + emp.paidLoanInstallmentThisMonthSDG
                                        return (
                                            <tr key={emp.id} className="hover:bg-slate-50/80">
                                                <td className="py-1.5 px-2 font-mono text-[10.5px] font-bold text-blue-700">{emp.employeeCode}</td>
                                                <td className="py-1.5 px-2">
                                                    <div className="font-extrabold text-slate-900 leading-tight">{emp.name}</div>
                                                    <div className="text-[10px] text-slate-500">{emp.jobTitle || 'موظف'} · {emp.branch?.name || ''}</div>
                                                </td>
                                                <td className="py-1.5 px-2 text-left font-mono font-bold text-slate-900">
                                                    <div>${fmtUSD(emp.grossSalaryUSD)}</div>
                                                    {emp.allowancesUSD > 0 && <div className="text-[9.5px] text-slate-400">أساسي ${fmtUSD(emp.monthlySalaryUSD)} + بدلات ${fmtUSD(emp.allowancesUSD)}</div>}
                                                </td>
                                                <td className="py-1.5 px-2 text-left font-mono font-extrabold text-slate-800">{fmt(emp.salarySDG)}</td>
                                                <td className="py-1.5 px-2 text-center font-mono">
                                                    {emp.attendanceSummary.deductionSDG > 0 ? <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[10.5px]">-{fmt(emp.attendanceSummary.deductionSDG)} ({emp.attendanceSummary.deductionDays}ي)</span> : <span className="text-slate-300">—</span>}
                                                </td>
                                                <td className="py-1.5 px-2 text-center font-mono">
                                                    {totalLoanThisMonth > 0 ? <span className={`px-1.5 py-0.5 rounded border font-bold text-[10.5px] ${emp.paidLoanInstallmentThisMonthSDG > 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-indigo-50 text-indigo-800 border-indigo-200'}`}>{fmt(totalLoanThisMonth)}{emp.paidLoanInstallmentThisMonthSDG > 0 ? ' ✓' : ''}</span> : <span className="text-slate-300">—</span>}
                                                </td>
                                                <td className="py-1.5 px-2 text-left font-mono font-bold text-emerald-700">{fmt(emp.cashWithdrawnSDG)}</td>
                                                <td className="py-1.5 px-2 text-left font-mono">
                                                    {emp.remainingSDG <= 0 ? <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 font-extrabold text-[10.5px]"><CheckCircle size={11} /> خالص</span> : <span className="font-black text-amber-800">{fmt(emp.remainingSDG)}</span>}
                                                </td>
                                                <td className="py-1.5 px-2">
                                                    <div className="flex items-center justify-center gap-1 flex-wrap">
                                                        <button type="button" onClick={() => openAdvanceModal(emp, false, 'SALARY')} className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10.5px] font-bold">سلفة</button>
                                                        <button type="button" onClick={() => openAdvanceModal(emp, false, 'BONUS')} className="h-6 px-2 rounded bg-amber-50 hover:bg-amber-600 text-amber-900 hover:text-white border border-amber-300 text-[10.5px] font-bold">حافز</button>
                                                        {emp.remainingSDG > 0 && <button type="button" onClick={() => openAdvanceModal(emp, true, 'SALARY')} className="h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-extrabold">تصفية</button>}
                                                        <button type="button" onClick={() => setPayslipEmployee(emp)} className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-800 text-slate-800 hover:text-white border border-slate-300 text-[10.5px] font-bold flex items-center gap-0.5"><FileText size={11} /><span>قسيمة</span></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {activeTab === 'MASTER' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px]">
                                <span className="font-extrabold text-slate-700">السجل الوظيفي الشامل للموظفين (SAP PA30)</span>
                                <label className="flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                                    <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
                                    <span>عرض الموقوفين</span>
                                </label>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11.5px]">
                                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr>
                                            <th className="py-1.5 px-2">الكود</th>
                                            <th className="py-1.5 px-2">الاسم والوظيفة</th>
                                            <th className="py-1.5 px-2">القسم / الفرع</th>
                                            <th className="py-1.5 px-2">العقد والتعيين</th>
                                            <th className="py-1.5 px-2">الهاتف / البنك</th>
                                            <th className="py-1.5 px-2 text-left">الراتب ($)</th>
                                            <th className="py-1.5 px-2 text-center">الإجازة</th>
                                            <th className="py-1.5 px-2 text-center">العُهد / القروض</th>
                                            <th className="py-1.5 px-2 text-center w-24">إجراء</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredEmployees.map(emp => (
                                            <tr key={emp.id} className="hover:bg-slate-50/80">
                                                <td className="py-1.5 px-2 font-mono font-bold text-blue-700">{emp.employeeCode}</td>
                                                <td className="py-1.5 px-2"><div className="font-extrabold text-slate-900">{emp.name}</div><div className="text-[10px] text-slate-500">{emp.jobTitle || '—'}</div></td>
                                                <td className="py-1.5 px-2"><div className="font-bold text-slate-800">{emp.department || '—'}</div><div className="text-[10px] text-slate-500">{emp.branch?.name || ''}</div></td>
                                                <td className="py-1.5 px-2"><span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold">{CONTRACT_LABELS[emp.contractType] || emp.contractType}</span><div className="text-[10px] font-mono text-slate-500 mt-0.5">{emp.hireDate || '—'} ({emp.eos.serviceYears}س)</div></td>
                                                <td className="py-1.5 px-2 text-[10.5px]"><div className="font-mono font-bold text-slate-800">{emp.phone || '—'}</div><div className="text-slate-500">{emp.bankName || 'نقدي'}</div></td>
                                                <td className="py-1.5 px-2 text-left font-mono font-extrabold text-blue-800">${fmtUSD(emp.grossSalaryUSD)}</td>
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-emerald-700">{emp.remainingAnnualLeaveDays}/{emp.annualLeaveQuota}</td>
                                                <td className="py-1.5 px-2 text-center text-[10.5px]">عُهد: <strong>{emp.activeCustodyCount}</strong> · قرض: <strong>{fmt(emp.activeLoanBalanceSDG)}</strong></td>
                                                <td className="py-1.5 px-2 text-center">
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button type="button" onClick={() => openEditEmployeeModal(emp)} className="h-6 w-6 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-200 flex items-center justify-center"><Pencil size={11} /></button>
                                                        <button type="button" onClick={() => handleDeleteEmployee(emp)} className="h-6 w-6 rounded bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 flex items-center justify-center"><Trash2 size={11} /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'ATTENDANCE' && (
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-extrabold text-slate-800">تحضير يوم:</span>
                                    <input type="date" value={attendanceDate} onChange={e => setAttendanceDate(e.target.value)} className="h-7 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold" />
                                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">حاضر: {attendanceCounts.present}</span>
                                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-bold">متأخر/نصف: {attendanceCounts.late + attendanceCounts.halfDay}</span>
                                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold">غائب: {attendanceCounts.absent}</span>
                                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 font-bold">غير محضّر: {attendanceCounts.unmarked}</span>
                                </div>
                                <Button size="sm" onClick={handleBulkPresent} disabled={attendanceBusyId === 'BULK' || attendanceCounts.unmarked === 0}
                                    className="h-7 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold flex items-center gap-1">
                                    <Check size={13} /><span>تحضير الكل (حاضر)</span>
                                </Button>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto">
                                <table className="w-full text-right border-collapse text-[11.5px]">
                                    <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                        <tr>
                                            <th className="py-1.5 px-2 w-16">الكود</th>
                                            <th className="py-1.5 px-2">الموظف والفرع</th>
                                            <th className="py-1.5 px-2 text-center">تحضير يوم {attendanceDate}</th>
                                            <th className="py-1.5 px-2 text-center">ملخص الشهر ({monthLabel})</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {attendanceLoading ? (
                                            <tr><td colSpan={4} className="py-10 text-center text-slate-400 font-bold">جاري تحميل الحضور...</td></tr>
                                        ) : attendanceRows.map(row => {
                                            const st = row.today?.status || ''
                                            const btns = [
                                                { code: 'PRESENT', label: 'حاضر', cls: 'bg-emerald-600 text-white border-emerald-700' },
                                                { code: 'LATE', label: 'متأخر', cls: 'bg-amber-500 text-white border-amber-600' },
                                                { code: 'HALF_DAY', label: 'نصف يوم', cls: 'bg-orange-600 text-white border-orange-700' },
                                                { code: 'ABSENT', label: 'غائب (-1ي)', cls: 'bg-rose-600 text-white border-rose-700' },
                                                { code: 'LEAVE', label: 'إجازة', cls: 'bg-blue-600 text-white border-blue-700' }
                                            ]
                                            return (
                                                <tr key={row.employeeId} className="hover:bg-slate-50/70">
                                                    <td className="py-1.5 px-2 font-mono font-bold text-blue-700">{row.employeeCode}</td>
                                                    <td className="py-1.5 px-2"><div className="font-extrabold text-slate-900">{row.name}</div><div className="text-[10px] text-slate-500">{row.branchName}</div></td>
                                                    <td className="py-1.5 px-2">
                                                        <div className="flex items-center justify-center gap-1 flex-wrap">
                                                            {btns.map(b => (
                                                                <button key={b.code} type="button" disabled={attendanceBusyId === row.employeeId} onClick={() => handleQuickAttendance(row.employeeId, b.code)}
                                                                    className={`h-6 px-2.5 rounded-md border text-[10.5px] font-bold ${st === b.code ? b.cls : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'}`}>{b.label}</button>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center text-[10.5px] font-bold">
                                                        <span className="text-emerald-700">حضور {row.monthSummary.present}</span> · <span className="text-rose-700">غياب {row.monthSummary.absent}</span> · <span className="text-blue-700">إجازة {row.monthSummary.leave}</span>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'LEAVES' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2">الموظف والفرع</th>
                                        <th className="py-1.5 px-2">النوع</th>
                                        <th className="py-1.5 px-2">الفترة</th>
                                        <th className="py-1.5 px-2 text-center">الأيام</th>
                                        <th className="py-1.5 px-2">السبب</th>
                                        <th className="py-1.5 px-2 text-center">الحالة</th>
                                        <th className="py-1.5 px-2 text-center w-36">إجراء</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {leavesLoading ? (
                                        <tr><td colSpan={7} className="py-10 text-center text-slate-400 font-bold">جاري تحميل الإجازات...</td></tr>
                                    ) : leaves.length === 0 ? (
                                        <tr><td colSpan={7} className="py-10 text-center text-slate-500 font-bold">لا توجد طلبات إجازات مسجلة حتى الآن.</td></tr>
                                    ) : leaves.map(lv => (
                                        <tr key={lv.id} className="hover:bg-slate-50/70">
                                            <td className="py-1.5 px-2"><div className="font-extrabold text-slate-900">{lv.employee?.name}</div><div className="text-[10px] text-slate-500">{lv.branch?.name}</div></td>
                                            <td className="py-1.5 px-2"><span className="px-2 py-0.5 rounded border text-[10.5px] font-bold bg-blue-50 text-blue-800 border-blue-200">{LEAVE_LABELS[lv.leaveType] || lv.leaveType}</span></td>
                                            <td className="py-1.5 px-2 font-mono text-[11px] font-bold">{lv.startDate} ⟵ {lv.endDate}</td>
                                            <td className="py-1.5 px-2 text-center font-mono font-extrabold">{lv.days} يوم</td>
                                            <td className="py-1.5 px-2 text-slate-600">{lv.reason || '—'}</td>
                                            <td className="py-1.5 px-2 text-center">
                                                <span className={`px-2 py-0.5 rounded border text-[10.5px] font-extrabold ${lv.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : lv.status === 'REJECTED' ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-amber-50 text-amber-900 border-amber-300'}`}>
                                                    {lv.status === 'APPROVED' ? 'معتمدة' : lv.status === 'REJECTED' ? 'مرفوضة' : 'معلقة'}
                                                </span>
                                            </td>
                                            <td className="py-1.5 px-2 text-center">
                                                {lv.status === 'PENDING' && isAdmin ? (
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button type="button" onClick={() => handleLeaveStatus(lv.id, 'APPROVED')} className="h-6 px-2 rounded bg-emerald-600 text-white text-[10.5px] font-bold flex items-center gap-0.5"><Check size={11} /> اعتماد</button>
                                                        <button type="button" onClick={() => handleLeaveStatus(lv.id, 'REJECTED')} className="h-6 px-2 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10.5px] font-bold flex items-center gap-0.5"><Ban size={11} /> رفض</button>
                                                    </div>
                                                ) : <span className="text-[10px] text-slate-400">{lv.approvedByName || '—'}</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {activeTab === 'LOANS' && (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2">رقم القرض</th>
                                        <th className="py-1.5 px-2">الموظف والفرع</th>
                                        <th className="py-1.5 px-2 text-left">أصل القرض</th>
                                        <th className="py-1.5 px-2 text-center">الأقساط</th>
                                        <th className="py-1.5 px-2 text-left">المسدد / المتبقي</th>
                                        <th className="py-1.5 px-2 text-center">الحالة</th>
                                        <th className="py-1.5 px-2 text-center w-40">إجراء</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loansLoading ? (
                                        <tr><td colSpan={7} className="py-10 text-center text-slate-400 font-bold">جاري تحميل القروض...</td></tr>
                                    ) : loans.length === 0 ? (
                                        <tr><td colSpan={7} className="py-10 text-center text-slate-500 font-bold">لا توجد قروض مجدولة. كل قرض يُرحّل تلقائياً لحساب 1170 ويُستقطع شهرياً من المسير.</td></tr>
                                    ) : loans.map(ln => (
                                        <tr key={ln.id} className="hover:bg-slate-50/70">
                                            <td className="py-1.5 px-2 font-mono font-extrabold text-indigo-700" dir="ltr">LN-{String(ln.loanNumber).padStart(4, '0')}</td>
                                            <td className="py-1.5 px-2"><div className="font-extrabold text-slate-900">{ln.employee?.name}</div><div className="text-[10px] text-slate-500">{ln.branch?.name} · يبدأ {ln.startMonth}</div></td>
                                            <td className="py-1.5 px-2 text-left font-mono font-extrabold">{ln.currency === 'USD' ? `$${fmtUSD(ln.principalAmount)}` : `${fmt(ln.principalAmount)} ${cur}`}</td>
                                            <td className="py-1.5 px-2 text-center font-mono">{ln.installmentsCount} قسط ({fmt(ln.monthlyInstallment)})</td>
                                            <td className="py-1.5 px-2 text-left font-mono"><div className="text-emerald-700 font-bold">مسدد: {fmt(ln.paidAmount)}</div><div className="text-rose-700 font-extrabold">متبقي: {fmt(ln.remainingAmount)}</div></td>
                                            <td className="py-1.5 px-2 text-center"><span className={`px-2 py-0.5 rounded border text-[10.5px] font-extrabold ${ln.status === 'PAID' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : ln.status === 'PAUSED' ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-indigo-50 text-indigo-800 border-indigo-300'}`}>{ln.status === 'PAID' ? 'مسدد' : ln.status === 'PAUSED' ? 'مؤجل' : 'ساري'}</span></td>
                                            <td className="py-1.5 px-2 text-center">
                                                {ln.status !== 'PAID' ? (
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button type="button" onClick={() => setRepayModal({ isOpen: true, loan: ln, amount: String(Math.min(ln.remainingAmount, ln.monthlyInstallment || ln.remainingAmount)), source: 'CASH_REPAYMENT', paymentMethod: 'CASH', bankName: COMPANY_BANKS[0].name, notes: '' })} className="h-6 px-2 rounded bg-emerald-600 text-white text-[10.5px] font-bold">سداد قسط</button>
                                                        <button type="button" onClick={() => handleToggleLoanPause(ln)} className="h-6 px-2 rounded bg-slate-100 text-slate-800 border border-slate-300 text-[10.5px] font-bold flex items-center gap-0.5">{ln.status === 'PAUSED' ? <Play size={10} /> : <Pause size={10} />}</button>
                                                    </div>
                                                ) : <span className="text-[10px] text-emerald-700 font-bold">مكتمل ✓</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {activeTab === 'CUSTODY_EOS' && (
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 overflow-hidden">
                            <div className="lg:col-span-7 flex flex-col min-h-0 overflow-hidden">
                                <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold text-slate-800">سجل العُهد والأصول ({custodies.length})</div>
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11px]">
                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                            <tr><th className="py-1.5 px-2">الموظف</th><th className="py-1.5 px-2">العهدة</th><th className="py-1.5 px-2 text-left">القيمة</th><th className="py-1.5 px-2 text-center">الحالة</th><th className="py-1.5 px-2 text-center">إجراء</th></tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {custodiesLoading ? <tr><td colSpan={5} className="py-8 text-center text-slate-400">جاري التحميل...</td></tr>
                                            : custodies.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-slate-500 font-bold">لا توجد عُهد مسجلة حالياً.</td></tr>
                                            : custodies.map(c => (
                                                <tr key={c.id}>
                                                    <td className="py-1.5 px-2 font-bold">{c.employee?.name}</td>
                                                    <td className="py-1.5 px-2"><div className="font-bold">{c.itemName}</div><div className="text-[10px] text-slate-500">{CUSTODY_LABELS[c.category] || c.category}</div></td>
                                                    <td className="py-1.5 px-2 text-left font-mono font-bold">{fmt(c.estimatedValue)} {cur}</td>
                                                    <td className="py-1.5 px-2 text-center"><span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${c.status === 'RETURNED' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : c.status === 'LOST' ? 'bg-rose-50 text-rose-800 border-rose-300' : 'bg-amber-50 text-amber-900 border-amber-300'}`}>{c.status === 'RETURNED' ? 'مُرتجعة' : c.status === 'LOST' ? 'مفقودة' : 'بحوزته'}</span></td>
                                                    <td className="py-1.5 px-2 text-center">
                                                        {c.status === 'ASSIGNED' ? (
                                                            <div className="flex justify-center gap-1">
                                                                <button type="button" onClick={() => handleCustodyStatus(c.id, 'RETURNED')} className="h-5 px-2 rounded bg-emerald-600 text-white text-[10px] font-bold">إرجاع</button>
                                                                <button type="button" onClick={() => handleCustodyStatus(c.id, 'LOST')} className="h-5 px-1.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">فقد</button>
                                                            </div>
                                                        ) : <button type="button" onClick={() => handleCustodyStatus(c.id, 'ASSIGNED')} className="h-5 px-2 rounded bg-slate-100 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5"><RotateCcw size={10} /> إعادة</button>}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="lg:col-span-5 flex flex-col min-h-0 overflow-y-auto p-3 bg-slate-50/60 space-y-2.5 text-xs">
                                <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5"><Award size={15} className="text-blue-700" /><span>حاسبة مكافأة نهاية الخدمة وإخلاء الطرف</span></h4>
                                <div className="grid grid-cols-12 gap-1.5">
                                    <select value={eosEmployee ? String(eosEmployee.id) : ''} onChange={e => { setEosEmployeeId(e.target.value); setEosCustomMonths('') }} className="col-span-8 h-7 px-2 rounded-md border border-slate-300 bg-white font-bold text-xs">
                                        {employees.map(emp => <option key={emp.id} value={String(emp.id)}>{emp.employeeCode} — {emp.name}</option>)}
                                    </select>
                                    <input type="number" step="0.5" value={eosCustomMonths} onChange={e => setEosCustomMonths(e.target.value)} placeholder="أشهر مخصصة" className="col-span-4 h-7 px-2 rounded-md border border-slate-300 bg-white font-mono text-xs font-bold" />
                                </div>
                                {eosEmployee && (() => {
                                    const monthsFactor = eosCustomMonths && parseFloat(eosCustomMonths) >= 0 ? parseFloat(eosCustomMonths) : eosEmployee.eos.eosMonths
                                    const indemnityUSD = Number((monthsFactor * eosEmployee.grossSalaryUSD).toFixed(2))
                                    const indemnitySDG = Math.round(indemnityUSD * activeRate)
                                    const leaveEncashSDG = Math.round(((eosEmployee.grossSalaryUSD / 30) * eosEmployee.remainingAnnualLeaveDays) * activeRate)
                                    const netClearanceSDG = Math.max(0, indemnitySDG + leaveEncashSDG - eosEmployee.activeLoanBalanceSDG)
                                    return (
                                        <div className="space-y-2">
                                            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-[11.5px]">
                                                <div className="px-2.5 py-1.5 flex justify-between"><span className="text-slate-600">مدة الخدمة</span><strong className="font-mono">{eosEmployee.hireDate || '—'} ({eosEmployee.eos.serviceYears} سنة)</strong></div>
                                                <div className="px-2.5 py-1.5 flex justify-between"><span className="text-slate-600">المكافأة ({monthsFactor} شهر)</span><strong className="font-mono text-emerald-700">${fmtUSD(indemnityUSD)} ({fmt(indemnitySDG)} {cur})</strong></div>
                                                <div className="px-2.5 py-1.5 flex justify-between"><span className="text-slate-600">بدل إجازات ({eosEmployee.remainingAnnualLeaveDays} يوم)</span><strong className="font-mono text-blue-700">+{fmt(leaveEncashSDG)} {cur}</strong></div>
                                                <div className="px-2.5 py-1.5 flex justify-between"><span className="text-slate-600">خصم قروض قائمة</span><strong className="font-mono text-rose-700">-{fmt(eosEmployee.activeLoanBalanceSDG)} {cur}</strong></div>
                                            </div>
                                            {eosEmployee.activeCustodyCount > 0 && (
                                                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-bold flex items-center gap-1.5"><AlertTriangle size={14} className="text-amber-600 shrink-0" /><span>يوجد ({eosEmployee.activeCustodyCount}) عهدة غير مُرتجعة!</span></div>
                                            )}
                                            <div className="bg-slate-900 text-white rounded-lg p-2.5 flex items-center justify-between">
                                                <span className="font-extrabold">صافي تسوية نهاية الخدمة</span>
                                                <strong className="font-mono text-base text-emerald-400">{fmt(netClearanceSDG)} {cur}</strong>
                                            </div>
                                        </div>
                                    )
                                })()}
                            </div>
                        </div>
                    )}
                </section>
            </div>

            <EmployeePayslipModal isOpen={Boolean(payslipEmployee)} onClose={() => setPayslipEmployee(null)} employee={payslipEmployee} monthKey={selectedMonth} monthLabel={monthLabel} rate={activeRate} />

            {/* CREATE / EDIT EMPLOYEE MODAL */}
            {empModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleSaveEmployee} className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[92dvh] overflow-hidden flex flex-col border border-slate-200 border-t-2 border-t-blue-700">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                            <h3 className="font-extrabold text-slate-900 text-sm">{empModal.mode === 'CREATE' ? 'إضافة ملف موظف جديد (PA30)' : `تعديل ملف — ${empModal.name}`}</h3>
                            <button type="button" onClick={() => setEmpModal(p => ({ ...p, isOpen: false }))} className="text-slate-500"><X size={16} /></button>
                        </div>
                        <div className="p-3 grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs overflow-y-auto">
                            <div className="sm:col-span-3"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">الكود</label><input type="text" value={empModal.employeeCode} onChange={e => setEmpModal(p => ({ ...p, employeeCode: e.target.value }))} placeholder="تلقائي" className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-5"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">اسم الموظف *</label><input type="text" required value={empModal.name} onChange={e => setEmpModal(p => ({ ...p, name: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-bold" /></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">المسمى الوظيفي</label><input type="text" value={empModal.jobTitle} onChange={e => setEmpModal(p => ({ ...p, jobTitle: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300" /></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">القسم</label><select value={empModal.department} onChange={e => setEmpModal(p => ({ ...p, department: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">الفرع</label><select value={empModal.branchId} onChange={e => setEmpModal(p => ({ ...p, branchId: e.target.value }))} disabled={!isAdmin} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{branches.map(b => <option key={b.id} value={String(b.id)}>{b.name}</option>)}</select></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">تاريخ التعيين</label><input type="date" value={empModal.hireDate} onChange={e => setEmpModal(p => ({ ...p, hireDate: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-3"><label className="block text-[10.5px] font-bold text-blue-800 mb-0.5">الأساسي ($) *</label><input type="number" step="0.01" required value={empModal.monthlySalaryUSD} onChange={e => setEmpModal(p => ({ ...p, monthlySalaryUSD: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-blue-300 bg-blue-50/40 font-mono font-extrabold" /></div>
                            <div className="sm:col-span-3"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">بدل سكن ($)</label><input type="number" step="0.01" value={empModal.housingAllowanceUSD} onChange={e => setEmpModal(p => ({ ...p, housingAllowanceUSD: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-3"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">بدل ترحيل ($)</label><input type="number" step="0.01" value={empModal.transportAllowanceUSD} onChange={e => setEmpModal(p => ({ ...p, transportAllowanceUSD: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-3"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">بدلات أخرى ($)</label><input type="number" step="0.01" value={empModal.otherAllowanceUSD} onChange={e => setEmpModal(p => ({ ...p, otherAllowanceUSD: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">الهاتف</label><input type="text" value={empModal.phone} onChange={e => setEmpModal(p => ({ ...p, phone: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono" /></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">نوع العقد</label><select value={empModal.contractType} onChange={e => setEmpModal(p => ({ ...p, contractType: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="FULL_TIME">دائم</option><option value="CONTRACT">عقد محدد</option><option value="DAILY">يومية</option></select></div>
                            <div className="sm:col-span-4"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">رصيد الإجازة/سنة</label><input type="number" value={empModal.annualLeaveQuota} onChange={e => setEmpModal(p => ({ ...p, annualLeaveQuota: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" /></div>
                            <div className="sm:col-span-6"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">بنك الموظف</label><input type="text" value={empModal.bankName} onChange={e => setEmpModal(p => ({ ...p, bankName: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300" /></div>
                            <div className="sm:col-span-6"><label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">رقم الحساب البنكي</label><input type="text" value={empModal.bankAccountNumber} onChange={e => setEmpModal(p => ({ ...p, bankAccountNumber: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 font-mono" /></div>
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setEmpModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingEmp} className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold">{savingEmp ? 'جاري الحفظ...' : 'حفظ ملف الموظف'}</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* RATE MODAL */}
            {rateModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleSavePayrollRate} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-emerald-600 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">تثبيت سعر صرف {monthLabel}</h3><button type="button" onClick={() => setRateModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2.5 text-xs">
                            <input type="number" required value={rateModal.rate} onChange={e => setRateModal(p => ({ ...p, rate: e.target.value }))} placeholder={`سعر الدولار (${cur})`} className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-black text-base" />
                            <input type="text" value={rateModal.notes} onChange={e => setRateModal(p => ({ ...p, notes: e.target.value }))} placeholder="ملاحظة (اختياري)" className="w-full h-8 px-2.5 rounded-lg border border-slate-300" />
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setRateModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingRate} className="h-8 px-4 bg-emerald-600 text-white text-xs font-extrabold">تثبيت السعر</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* ADVANCE / BONUS MODAL */}
            {advanceModal.isOpen && advanceModal.employee && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleAdvanceSubmit} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-blue-700 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">{advanceModal.disbursementType === 'BONUS' ? 'صرف حافز' : 'صرف راتب / سلفة'} — {advanceModal.employee.name}</h3><button type="button" onClick={() => setAdvanceModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2.5 text-xs">
                            <div className="grid grid-cols-12 gap-2">
                                <input type="number" step="0.01" required value={advanceModal.amount} onChange={e => setAdvanceModal(p => ({ ...p, amount: e.target.value }))} placeholder="المبلغ *" className="col-span-8 h-8 px-2.5 rounded-md border border-slate-300 font-mono font-extrabold text-sm" />
                                <select value={advanceModal.inputCurrency} onChange={e => setAdvanceModal(p => ({ ...p, inputCurrency: e.target.value as any }))} className="col-span-4 h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="SDG">{cur}</option><option value="USD">USD ($)</option></select>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <select value={advanceModal.paymentMethod} onChange={e => setAdvanceModal(p => ({ ...p, paymentMethod: e.target.value as any }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="CASH">نقداً (1110)</option><option value="BANK">تحويل بنكي</option></select>
                                {advanceModal.paymentMethod === 'BANK' && <select value={advanceModal.bankName} onChange={e => setAdvanceModal(p => ({ ...p, bankName: e.target.value }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{COMPANY_BANKS.map(b => <option key={b.key} value={b.name}>{b.name}</option>)}</select>}
                            </div>
                            {advanceModal.disbursementType === 'SALARY' && advanceModal.employee.pendingLoanInstallmentSDG > 0 && (
                                <label className="flex items-center gap-2 p-2 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-950 font-bold"><input type="checkbox" checked={advanceModal.settleLoansForMonth} onChange={e => setAdvanceModal(p => ({ ...p, settleLoansForMonth: e.target.checked }))} /><span>استقطاع قسط القرض ({fmt(advanceModal.employee.pendingLoanInstallmentSDG)} {cur})</span></label>
                            )}
                            <input type="text" value={advanceModal.description} onChange={e => setAdvanceModal(p => ({ ...p, description: e.target.value }))} className="w-full h-8 px-2.5 rounded-md border border-slate-300 font-semibold" />
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setAdvanceModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={submittingAdvance} className="h-8 px-4 bg-emerald-600 text-white text-xs font-extrabold">تأكيد الصرف</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* BULK SETTLE MODAL */}
            {bulkModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-emerald-600 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">تصفية رواتب {monthLabel}</h3><button type="button" onClick={() => setBulkModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2.5 text-xs">
                            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-bold">سيتم صرف المتبقي لعدد ({summary.pendingCount}) موظفين بإجمالي <span className="font-mono font-black">{fmt(summary.totalRemainingSDG)} {cur}</span> وترحيل قيود اليومية تلقائياً.</div>
                            <div className="grid grid-cols-2 gap-2">
                                <select value={bulkModal.paymentMethod} onChange={e => setBulkModal(p => ({ ...p, paymentMethod: e.target.value as any }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="CASH">نقداً (الخزينة)</option><option value="BANK">تحويل بنكي</option></select>
                                {bulkModal.paymentMethod === 'BANK' && <select value={bulkModal.bankName} onChange={e => setBulkModal(p => ({ ...p, bankName: e.target.value }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{COMPANY_BANKS.map(b => <option key={b.key} value={b.name}>{b.name}</option>)}</select>}
                            </div>
                            <label className="flex items-center gap-2 font-bold text-indigo-900"><input type="checkbox" checked={bulkModal.deductScheduledLoans} onChange={e => setBulkModal(p => ({ ...p, deductScheduledLoans: e.target.checked }))} /><span>استقطاع أقساط القروض المستحقة تلقائياً</span></label>
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => setBulkModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button size="sm" onClick={handleBulkSettle} disabled={submittingBulk} className="h-8 px-4 bg-emerald-600 text-white text-xs font-extrabold">اعتماد التصفية</Button>
                        </div>
                    </div>
                </div>
            )}

            {/* LEAVE MODAL */}
            {leaveModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleCreateLeave} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-blue-700 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">تسجيل طلب إجازة</h3><button type="button" onClick={() => setLeaveModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2 text-xs">
                            <select required value={leaveModal.employeeId} onChange={e => setLeaveModal(p => ({ ...p, employeeId: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{employees.map(e => <option key={e.id} value={String(e.id)}>{e.name}</option>)}</select>
                            <div className="grid grid-cols-3 gap-2">
                                <select value={leaveModal.leaveType} onChange={e => setLeaveModal(p => ({ ...p, leaveType: e.target.value }))} className="h-8 px-1.5 rounded-md border border-slate-300 bg-white font-bold"><option value="ANNUAL">سنوية</option><option value="SICK">مرضية</option><option value="EMERGENCY">طارئة</option><option value="UNPAID">بدون راتب</option></select>
                                <input type="date" required value={leaveModal.startDate} onChange={e => setLeaveModal(p => ({ ...p, startDate: e.target.value }))} className="h-8 px-1.5 rounded-md border border-slate-300 font-mono font-bold" />
                                <input type="date" required value={leaveModal.endDate} onChange={e => setLeaveModal(p => ({ ...p, endDate: e.target.value }))} className="h-8 px-1.5 rounded-md border border-slate-300 font-mono font-bold" />
                            </div>
                            <input type="text" value={leaveModal.reason} onChange={e => setLeaveModal(p => ({ ...p, reason: e.target.value }))} placeholder="السبب..." className="w-full h-8 px-2.5 rounded-md border border-slate-300" />
                            {isAdmin && <label className="flex items-center gap-1.5 font-bold text-emerald-800"><input type="checkbox" checked={leaveModal.autoApprove} onChange={e => setLeaveModal(p => ({ ...p, autoApprove: e.target.checked }))} /><span>اعتماد فوري وترحيل للحضور</span></label>}
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setLeaveModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingLeave} className="h-8 px-4 bg-blue-700 text-white text-xs font-extrabold">حفظ</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* LOAN MODAL */}
            {loanModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleGrantLoan} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-indigo-700 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">صرف قرض مجدول (حساب 1170)</h3><button type="button" onClick={() => setLoanModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2 text-xs">
                            <select required value={loanModal.employeeId} onChange={e => setLoanModal(p => ({ ...p, employeeId: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{employees.map(e => <option key={e.id} value={String(e.id)}>{e.name}</option>)}</select>
                            <div className="grid grid-cols-12 gap-2">
                                <input type="number" step="0.01" required value={loanModal.principalAmount} onChange={e => setLoanModal(p => ({ ...p, principalAmount: e.target.value }))} placeholder="المبلغ *" className="col-span-5 h-8 px-2 rounded-md border border-slate-300 font-mono font-extrabold" />
                                <select value={loanModal.currency} onChange={e => setLoanModal(p => ({ ...p, currency: e.target.value as any }))} className="col-span-3 h-8 px-1.5 rounded-md border border-slate-300 bg-white font-bold"><option value="SDG">{cur}</option><option value="USD">USD</option></select>
                                <input type="number" min="1" max="48" value={loanModal.installmentsCount} onChange={e => setLoanModal(p => ({ ...p, installmentsCount: e.target.value }))} placeholder="الأقساط" className="col-span-4 h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <input type="month" value={loanModal.startMonth} onChange={e => setLoanModal(p => ({ ...p, startMonth: e.target.value }))} className="h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" />
                                <select value={loanModal.paymentMethod} onChange={e => setLoanModal(p => ({ ...p, paymentMethod: e.target.value as any }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="CASH">نقداً (1110)</option><option value="BANK">بنك</option></select>
                            </div>
                            {loanModal.paymentMethod === 'BANK' && <select value={loanModal.bankName} onChange={e => setLoanModal(p => ({ ...p, bankName: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{COMPANY_BANKS.map(b => <option key={b.key} value={b.name}>{b.name}</option>)}</select>}
                            <input type="text" value={loanModal.reason} onChange={e => setLoanModal(p => ({ ...p, reason: e.target.value }))} placeholder="السبب..." className="w-full h-8 px-2.5 rounded-md border border-slate-300" />
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setLoanModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingLoan} className="h-8 px-4 bg-indigo-700 text-white text-xs font-extrabold">اعتماد وصرف</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* LOAN REPAY MODAL */}
            {repayModal.isOpen && repayModal.loan && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleRecordRepayment} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-emerald-600 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">سداد قسط #LN-{String(repayModal.loan.loanNumber).padStart(4, '0')}</h3><button type="button" onClick={() => setRepayModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                                <input type="number" step="0.01" required value={repayModal.amount} onChange={e => setRepayModal(p => ({ ...p, amount: e.target.value }))} className="h-8 px-2 rounded-md border border-slate-300 font-mono font-extrabold" />
                                <select value={repayModal.source} onChange={e => setRepayModal(p => ({ ...p, source: e.target.value as any }))} className="h-8 px-2 rounded-md border border-slate-300 bg-white font-bold"><option value="CASH_REPAYMENT">سداد مباشر</option><option value="PAYROLL_DEDUCTION">استقطاع راتب</option></select>
                            </div>
                            <input type="text" value={repayModal.notes} onChange={e => setRepayModal(p => ({ ...p, notes: e.target.value }))} placeholder="ملاحظة..." className="w-full h-8 px-2.5 rounded-md border border-slate-300" />
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setRepayModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingRepay} className="h-8 px-4 bg-emerald-600 text-white text-xs font-extrabold">تسجيل</Button>
                        </div>
                    </form>
                </div>
            )}

            {/* CUSTODY MODAL */}
            {custodyModal.isOpen && (
                <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2">
                    <form onSubmit={handleAssignCustody} className="bg-white rounded-xl shadow-2xl w-full max-w-md border border-slate-200 border-t-2 border-t-blue-700 overflow-hidden">
                        <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between"><h3 className="font-extrabold text-sm">تسليم عهدة لموظف</h3><button type="button" onClick={() => setCustodyModal(p => ({ ...p, isOpen: false }))}><X size={16} /></button></div>
                        <div className="p-3 space-y-2 text-xs">
                            <select required value={custodyModal.employeeId} onChange={e => setCustodyModal(p => ({ ...p, employeeId: e.target.value }))} className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white font-bold">{employees.map(e => <option key={e.id} value={String(e.id)}>{e.name}</option>)}</select>
                            <input type="text" required value={custodyModal.itemName} onChange={e => setCustodyModal(p => ({ ...p, itemName: e.target.value }))} placeholder="وصف العهدة *" className="w-full h-8 px-2.5 rounded-md border border-slate-300 font-bold" />
                            <div className="grid grid-cols-3 gap-2">
                                <select value={custodyModal.category} onChange={e => setCustodyModal(p => ({ ...p, category: e.target.value }))} className="h-8 px-1.5 rounded-md border border-slate-300 bg-white font-bold"><option value="ASSET">أصل</option><option value="PHONE">هاتف</option><option value="KEY">مفتاح</option><option value="VEHICLE">عربة</option><option value="IMPREST">نقدية</option></select>
                                <input type="text" value={custodyModal.serialNumber} onChange={e => setCustodyModal(p => ({ ...p, serialNumber: e.target.value }))} placeholder="تسلسلي" className="h-8 px-2 rounded-md border border-slate-300 font-mono" />
                                <input type="number" value={custodyModal.estimatedValue} onChange={e => setCustodyModal(p => ({ ...p, estimatedValue: e.target.value }))} placeholder={`القيمة (${cur})`} className="h-8 px-2 rounded-md border border-slate-300 font-mono font-bold" />
                            </div>
                        </div>
                        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex justify-end gap-1.5">
                            <Button type="button" variant="outline" size="sm" onClick={() => setCustodyModal(p => ({ ...p, isOpen: false }))} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                            <Button type="submit" size="sm" disabled={savingCustody} className="h-8 px-4 bg-blue-700 text-white text-xs font-extrabold">توثيق العهدة</Button>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
