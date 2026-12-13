'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    Truck,
    Plus,
    Search,
    RefreshCw,
    MapPin,
    Phone,
    User,
    Calendar,
    Clock,
    CheckCircle2,
    PackageCheck,
    Wallet,
    Printer,
    Edit,
    Trash2,
    X,
    Loader2,
    AlertCircle,
    Banknote,
    Building2,
    FileText,
    Scale,
    Fuel,
    ArrowLeft
} from 'lucide-react'
import {
    TRUCK_PAYMENT_CATEGORIES,
    TRUCK_STATUS_META,
    getCategoryMeta,
    type TruckPaymentCategory,
    type TruckTripStatus
} from '@/lib/logistics'

const TRUCK_TYPES = ['تريلة (شاحنة كبيرة)', 'دفار', 'قلاب', 'لوري', 'بوكس / دبل كابينة', 'أخرى']

const POPULAR_BANKS = [
    'بنك الخرطوم (بنكك)',
    'بنك فيصل الإسلامي (فوري)',
    'بنك أم درمان الوطني (أوكاش)',
    'بنك النيل',
    'البنك الأهلي السوداني',
    'أخرى'
]

interface TruckPayment {
    id: number
    tripId: number
    category: TruckPaymentCategory
    amount: number
    currency: string
    currencyRate: number
    paymentMethod: string
    bankName?: string | null
    bankRef?: string | null
    recipientName?: string | null
    notes?: string | null
    paidAt: string
    recordAsExpense: boolean
    expenseId?: number | null
    paidByUserName?: string | null
}

interface TruckTrip {
    id: number
    tripNumber: number
    plateNumber: string
    truckType?: string | null
    driverName: string
    driverPhone?: string | null
    origin: string
    destinationBranchId?: number | null
    destinationBranch?: { id: number; name: string; code: string } | null
    destinationName?: string | null
    cargoDetails?: string | null
    weightTons: number
    agreedFreightCost: number
    status: TruckTripStatus
    departedAt: string
    arrivedAt?: string | null
    unloadedAt?: string | null
    notes?: string | null
    branchId: number
    branch?: { id: number; name: string } | null
    createdByName?: string | null
    payments: TruckPayment[]
    financials: {
        agreedFreightSDG: number
        paidFreightSDG: number
        deductedFromFreightSDG?: number
        remainingFreightSDG: number
        weighbridgeSDG: number
        fuelSDG: number
        tollsSDG: number
        unloadingSDG: number
        entryPermitSDG?: number
        maintenanceSDG: number
        allowanceSDG: number
        otherSDG: number
        extrasTotalSDG: number
        totalPaidToDriverSDG: number
        totalTripCostSDG: number
        paymentsCount: number
    }
}

function toLocalDateTimeInput(iso?: string | null): string {
    const d = iso ? new Date(iso) : new Date()
    if (isNaN(d.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateTimeAr(iso?: string | null): string {
    if (!iso) return '—'
    const d = new Date(iso)
    if (isNaN(d.getTime())) return '—'
    return `${d.toLocaleDateString('ar-SD')} • ${d.toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}`
}

export default function LogisticsPage() {
    const { tenant } = useTenant()
    const [trips, setTrips] = useState<TruckTrip[]>([])
    const [summary, setSummary] = useState<any>(null)
    const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([])
    const [loading, setLoading] = useState(true)

    // Filters
    const [statusFilter, setStatusFilter] = useState<'ALL' | TruckTripStatus>('ALL')
    const [branchFilter, setBranchFilter] = useState<string>('ALL')
    const [datePreset, setDatePreset] = useState<'ALL' | 'MONTH' | 'TODAY'>('ALL')
    const [searchTerm, setSearchTerm] = useState('')

    // Add / Edit Trip Modal
    const [showTripModal, setShowTripModal] = useState(false)
    const [editingTrip, setEditingTrip] = useState<TruckTrip | null>(null)
    const [savingTrip, setSavingTrip] = useState(false)
    const [tripForm, setTripForm] = useState({
        plateNumber: '',
        truckType: 'تريلة (شاحنة كبيرة)',
        driverName: '',
        driverPhone: '',
        origin: 'المصنع / المستودع الرئيسي',
        destinationBranchId: '',
        destinationName: '',
        cargoDetails: '',
        weightTons: '',
        agreedFreightCost: '',
        departedAt: toLocalDateTimeInput(),
        arrivedAt: '',
        unloadedAt: '',
        status: 'IN_TRANSIT' as TruckTripStatus,
        notes: '',
        // Optional initial payment upon departure
        initialPaymentAmount: '',
        initialPaymentCategory: 'FREIGHT' as TruckPaymentCategory,
        initialPaymentMethod: 'CASH' as 'CASH' | 'BANK',
        initialPaymentBankName: 'بنك الخرطوم (بنكك)',
        initialPaymentBankRef: '',
        initialPaymentPaidAt: toLocalDateTimeInput(),
        initialPaymentNotes: '',
        recordAsExpense: true
    })

    // Driver Payment Modal
    const [paymentTrip, setPaymentTrip] = useState<TruckTrip | null>(null)
    const [savingPayment, setSavingPayment] = useState(false)
    const [payForm, setPayForm] = useState({
        category: 'FREIGHT' as TruckPaymentCategory,
        amount: '',
        paymentMethod: 'CASH' as 'CASH' | 'BANK',
        bankName: 'بنك الخرطوم (بنكك)',
        bankRef: '',
        recipientName: '',
        paidAt: toLocalDateTimeInput(),
        notes: '',
        recordAsExpense: true
    })

    // Statement & Print Modal
    const [statementTrip, setStatementTrip] = useState<TruckTrip | null>(null)
    const [busyTripId, setBusyTripId] = useState<number | null>(null)

    const buildQueryString = () => {
        const params = new URLSearchParams()
        if (branchFilter !== 'ALL') params.set('branchId', branchFilter)
        if (datePreset === 'TODAY') {
            const now = new Date()
            const today = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
            params.set('startDate', today)
            params.set('endDate', today)
        } else if (datePreset === 'MONTH') {
            const now = new Date()
            const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
            const today = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
            params.set('startDate', start)
            params.set('endDate', today)
        }
        return params.toString()
    }

    const loadData = async () => {
        setLoading(true)
        try {
            const qs = buildQueryString()
            const [res, brRes] = await Promise.all([
                fetch(`/api/logistics${qs ? `?${qs}` : ''}`, { cache: 'no-store' }),
                branches.length === 0 ? fetch('/api/branches', { cache: 'no-store' }) : Promise.resolve(null)
            ])
            const json = await res.json()
            if (res.ok && json.trips) {
                setTrips(json.trips)
                setSummary(json.summary)
                if (statementTrip) {
                    const updated = json.trips.find((t: TruckTrip) => t.id === statementTrip.id)
                    if (updated) setStatementTrip(updated)
                }
            }
            if (brRes) {
                const brJson = await brRes.json()
                if (Array.isArray(brJson)) setBranches(brJson)
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [branchFilter, datePreset])

    const filteredTrips = useMemo(() => {
        return trips.filter(t => {
            if (statusFilter !== 'ALL' && t.status !== statusFilter) return false
            if (searchTerm.trim()) {
                const q = searchTerm.trim().toLowerCase()
                const hay = [
                    String(t.tripNumber),
                    t.plateNumber,
                    t.truckType || '',
                    t.driverName,
                    t.driverPhone || '',
                    t.origin,
                    t.destinationBranch?.name || '',
                    t.destinationName || '',
                    t.cargoDetails || '',
                    t.notes || ''
                ]
                    .join(' ')
                    .toLowerCase()
                if (!hay.includes(q)) return false
            }
            return true
        })
    }, [trips, statusFilter, searchTerm])

    const openNewTripModal = () => {
        setEditingTrip(null)
        setTripForm({
            plateNumber: '',
            truckType: 'تريلة (شاحنة كبيرة)',
            driverName: '',
            driverPhone: '',
            origin: 'المصنع / المستودع الرئيسي',
            destinationBranchId: branches[0]?.id ? String(branches[0].id) : '',
            destinationName: '',
            cargoDetails: '',
            weightTons: '',
            agreedFreightCost: '',
            departedAt: toLocalDateTimeInput(),
            arrivedAt: '',
            unloadedAt: '',
            status: 'IN_TRANSIT',
            notes: '',
            initialPaymentAmount: '',
            initialPaymentCategory: 'FREIGHT',
            initialPaymentMethod: 'CASH',
            initialPaymentBankName: 'بنك الخرطوم (بنكك)',
            initialPaymentBankRef: '',
            initialPaymentPaidAt: toLocalDateTimeInput(),
            initialPaymentNotes: '',
            recordAsExpense: true
        })
        setShowTripModal(true)
    }

    const openEditTripModal = (trip: TruckTrip) => {
        setEditingTrip(trip)
        setTripForm({
            plateNumber: trip.plateNumber,
            truckType: trip.truckType || 'تريلة (شاحنة كبيرة)',
            driverName: trip.driverName,
            driverPhone: trip.driverPhone || '',
            origin: trip.origin || tenant?.name || 'المستودع الرئيسي',
            destinationBranchId: trip.destinationBranchId ? String(trip.destinationBranchId) : '',
            destinationName: trip.destinationName || '',
            cargoDetails: trip.cargoDetails || '',
            weightTons: trip.weightTons ? String(trip.weightTons) : '',
            agreedFreightCost: trip.agreedFreightCost ? String(trip.agreedFreightCost) : '',
            departedAt: toLocalDateTimeInput(trip.departedAt),
            arrivedAt: trip.arrivedAt ? toLocalDateTimeInput(trip.arrivedAt) : '',
            unloadedAt: trip.unloadedAt ? toLocalDateTimeInput(trip.unloadedAt) : '',
            status: trip.status,
            notes: trip.notes || '',
            initialPaymentAmount: '',
            initialPaymentCategory: 'FREIGHT',
            initialPaymentMethod: 'CASH',
            initialPaymentBankName: 'بنك الخرطوم (بنكك)',
            initialPaymentBankRef: '',
            initialPaymentPaidAt: toLocalDateTimeInput(),
            initialPaymentNotes: '',
            recordAsExpense: true
        })
        setShowTripModal(true)
    }

    const handleSaveTrip = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!tripForm.plateNumber.trim() || !tripForm.driverName.trim()) {
            return alert('يرجى إدخال رقم لوحة العربة واسم السائق')
        }
        setSavingTrip(true)
        try {
            const payload: any = {
                plateNumber: tripForm.plateNumber.trim(),
                truckType: tripForm.truckType,
                driverName: tripForm.driverName.trim(),
                driverPhone: tripForm.driverPhone.trim() || null,
                origin: tripForm.origin.trim() || tenant?.name || 'المستودع الرئيسي',
                destinationBranchId: tripForm.destinationBranchId ? parseInt(tripForm.destinationBranchId, 10) : null,
                destinationName: tripForm.destinationName.trim() || null,
                cargoDetails: tripForm.cargoDetails.trim() || null,
                weightTons: parseFloat(tripForm.weightTons || '0') || 0,
                agreedFreightCost: parseFloat(tripForm.agreedFreightCost || '0') || 0,
                departedAt: tripForm.departedAt || undefined,
                arrivedAt: tripForm.arrivedAt || null,
                unloadedAt: tripForm.unloadedAt || null,
                status: tripForm.status,
                notes: tripForm.notes.trim() || null
            }

            if (!editingTrip && parseFloat(tripForm.initialPaymentAmount || '0') > 0) {
                payload.initialPaymentAmount = parseFloat(tripForm.initialPaymentAmount)
                payload.initialPaymentCategory = tripForm.initialPaymentCategory
                payload.initialPaymentMethod = tripForm.initialPaymentMethod
                payload.initialPaymentBankName = tripForm.initialPaymentBankName
                payload.initialPaymentBankRef = tripForm.initialPaymentBankRef
                payload.initialPaymentPaidAt = tripForm.initialPaymentPaidAt || undefined
                payload.initialPaymentNotes = tripForm.initialPaymentNotes
                payload.recordAsExpense = tripForm.recordAsExpense
            }

            const url = editingTrip ? `/api/logistics/${editingTrip.id}` : '/api/logistics'
            const method = editingTrip ? 'PUT' : 'POST'

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })
            const data = await res.json()
            if (res.ok) {
                setShowTripModal(false)
                loadData()
            } else {
                alert(data.error || 'حدث خطأ أثناء حفظ بيانات العربة')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSavingTrip(false)
        }
    }

    const handleQuickAction = async (trip: TruckTrip, action: 'MARK_ARRIVED' | 'MARK_UNLOADED' | 'MARK_SETTLED') => {
        setBusyTripId(trip.id)
        try {
            const res = await fetch(`/api/logistics/${trip.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            })
            if (res.ok) {
                await loadData()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل تحديث حالة العربة')
            }
        } finally {
            setBusyTripId(null)
        }
    }

    const handleDeleteTrip = async (trip: TruckTrip) => {
        if (!confirm(`هل أنت متأكد من حذف رحلة العربة #${trip.tripNumber} (${trip.plateNumber}) وجميع الدفعات والمصروفات المرتبطة بها؟`)) {
            return
        }
        setBusyTripId(trip.id)
        try {
            const res = await fetch(`/api/logistics/${trip.id}`, { method: 'DELETE' })
            if (res.ok) {
                if (statementTrip?.id === trip.id) setStatementTrip(null)
                await loadData()
            } else {
                const err = await res.json()
                alert(err.error || 'تعذر حذف الرحلة')
            }
        } finally {
            setBusyTripId(null)
        }
    }

    const openPaymentModal = (trip: TruckTrip, defaultCat: TruckPaymentCategory = 'FREIGHT') => {
        setPaymentTrip(trip)
        setPayForm({
            category: defaultCat,
            amount: '',
            paymentMethod: 'CASH',
            bankName: 'بنك الخرطوم (بنكك)',
            bankRef: '',
            recipientName: trip.driverName,
            paidAt: toLocalDateTimeInput(),
            notes: '',
            recordAsExpense: true
        })
    }

    const handleSavePayment = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!paymentTrip) return
        const amt = parseFloat(payForm.amount)
        if (isNaN(amt) || amt <= 0) return alert('يرجى إدخال مبلغ صحيح')

        setSavingPayment(true)
        try {
            const res = await fetch(`/api/logistics/${paymentTrip.id}/payments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: payForm.category,
                    amount: amt,
                    paymentMethod: payForm.paymentMethod,
                    bankName: payForm.paymentMethod === 'BANK' ? payForm.bankName : null,
                    bankRef: payForm.paymentMethod === 'BANK' ? payForm.bankRef.trim() : null,
                    recipientName: payForm.recipientName.trim() || paymentTrip.driverName,
                    paidAt: payForm.paidAt || undefined,
                    notes: payForm.notes.trim() || null,
                    recordAsExpense: payForm.recordAsExpense
                })
            })
            const data = await res.json()
            if (res.ok) {
                setPaymentTrip(null)
                if (statementTrip?.id === data.id) setStatementTrip(data)
                await loadData()
            } else {
                alert(data.error || 'فشل تسجيل الدفعة')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSavingPayment(false)
        }
    }

    const handleDeletePayment = async (tripId: number, paymentId: number) => {
        if (!confirm('هل تريد حذف هذه الدفعة وحذف المصروف المرتبط بها؟')) return
        try {
            const res = await fetch(`/api/logistics/${tripId}/payments?paymentId=${paymentId}`, {
                method: 'DELETE'
            })
            const data = await res.json()
            if (res.ok) {
                if (statementTrip?.id === tripId) setStatementTrip(data)
                await loadData()
            } else {
                alert(data.error || 'فشل حذف الدفعة')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        }
    }

    const statusTabs: Array<{ id: 'ALL' | TruckTripStatus; label: string; count: number }> = [
        { id: 'ALL', label: 'الكل', count: summary?.totalTrips || 0 },
        { id: 'LOADING', label: 'قيد التحميل', count: summary?.loadingCount || 0 },
        { id: 'IN_TRANSIT', label: 'في الطريق', count: summary?.inTransitCount || 0 },
        { id: 'ARRIVED', label: 'وصلت (بانتظار التفريغ)', count: summary?.arrivedCount || 0 },
        { id: 'UNLOADED', label: 'تم التفريغ', count: summary?.unloadedCount || 0 },
        { id: 'SETTLED', label: 'مكتملة ومصفّاة', count: summary?.settledCount || 0 }
    ]

    return (
        <main className="min-h-screen bg-slate-50 pb-12 print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in print:hidden">
                {/* Hero Header */}
                <div className="rounded-3xl bg-slate-900 text-white p-6 md:p-7 shadow-xl border border-slate-800 relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-80 h-80 bg-amber-500/15 rounded-full blur-3xl pointer-events-none -translate-x-1/3 -translate-y-1/3" />
                    <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-xs font-black">
                                <Truck size={14} />
                                <span>{tenant?.name || 'نظام إدارة الأعمال'} — وحدة الدعم اللوجستي والأسطول</span>
                            </div>
                            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
                                إدارة العربات، الترحيل، ومستحقات السائقين
                            </h1>
                            <p className="text-xs md:text-sm text-slate-300 font-medium">
                                متابعة حركة العربات من المصنع حتى الوصول والتفريغ، وتوثيق كل دفعة يستلمها السائق (ترحيل، ميزان، وقود، عبور، عتالة وغيرها)
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                                onClick={openNewTripModal}
                                variant="gradient"
                                className="font-black text-xs sm:text-sm px-5 py-3 shadow-lg shadow-blue-500/25 flex items-center gap-2"
                            >
                                <Plus size={18} />
                                <span>تسجيل تحرك عربة جديدة</span>
                            </Button>
                            <Button
                                onClick={loadData}
                                variant="glass"
                                className="text-white border-white/20 hover:bg-white/10 text-xs font-bold px-4 py-3"
                            >
                                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                                <span>تحديث</span>
                            </Button>
                        </div>
                    </div>
                </div>

                {/* 4 Executive Logistics KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 bg-white border border-amber-200 rounded-2xl shadow-xs">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-amber-800">عربات في الطريق / التحميل</span>
                            <div className="p-2 bg-amber-50 text-amber-600 rounded-xl">
                                <Truck size={19} />
                            </div>
                        </div>
                        <div className="text-2xl font-black font-mono text-amber-900">
                            {((summary?.inTransitCount || 0) + (summary?.loadingCount || 0)).toLocaleString()}{' '}
                            <span className="text-xs font-sans text-amber-600 font-bold">عربة</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-bold mt-1">
                            وصلت وبانتظار التفريغ: <span className="text-blue-700 font-black">{summary?.arrivedCount || 0}</span>
                        </p>
                    </Card>

                    <Card className="p-5 bg-white border border-emerald-200 rounded-2xl shadow-xs">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-emerald-800">إجمالي ما استلمه السائقون</span>
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                <Wallet size={19} />
                            </div>
                        </div>
                        <div className="text-2xl font-black font-mono text-emerald-800">
                            {(summary?.totalPaidToDriversSDG || 0).toLocaleString()}{' '}
                            <span className="text-xs font-sans text-emerald-600 font-bold">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-bold mt-1">
                            ضمن التكلفة: {(summary?.totalDeductedFromFreightSDG ?? summary?.totalPaidFreightSDG ?? 0).toLocaleString()} • نثرية (إضافية): {(summary?.totalAllowanceSDG || 0).toLocaleString()}
                        </p>
                    </Card>

                    <Card className="p-5 bg-white border border-rose-200 rounded-2xl shadow-xs">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-rose-700">متبقي تكاليف ترحيل (للسائقين)</span>
                            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                                <AlertCircle size={19} />
                            </div>
                        </div>
                        <div className="text-2xl font-black font-mono text-rose-700">
                            {(summary?.totalRemainingFreightSDG || 0).toLocaleString()}{' '}
                            <span className="text-xs font-sans text-rose-400 font-bold">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-bold mt-1">
                            إجمالي النولون المتفق عليه: {(summary?.totalAgreedFreightSDG || 0).toLocaleString()} ج.س
                        </p>
                    </Card>

                    <Card className="p-5 bg-white border border-purple-200 rounded-2xl shadow-xs">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-purple-800">تفصيل الميزان والوقود</span>
                            <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                                <Fuel size={19} />
                            </div>
                        </div>
                        <div className="flex items-center justify-between text-xs font-black mt-2 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                            <span className="text-amber-900">⛽ وقود:</span>
                            <span className="font-mono text-amber-800">{(summary?.totalFuelSDG || 0).toLocaleString()} ج.س</span>
                        </div>
                        <div className="flex items-center justify-between text-xs font-black mt-1.5 bg-purple-50 border border-purple-200 px-2.5 py-1.5 rounded-lg">
                            <span className="text-purple-900">⚖️ ميزان:</span>
                            <span className="font-mono text-purple-800">{(summary?.totalWeighbridgeSDG || 0).toLocaleString()} ج.س</span>
                        </div>
                    </Card>
                </div>

                {/* Search, Branch, Date & Status Filter Bar */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                        <div className="relative flex-1">
                            <Search size={17} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                placeholder="ابحث برقم اللوحة، اسم السائق، رقم الهاتف، تفاصيل الحمولة، الوجهة، أو رقم الرحلة..."
                                className="w-full h-11 pr-10 pl-8 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold outline-none focus:border-blue-500"
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm('')}
                                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                                >
                                    <X size={15} />
                                </button>
                            )}
                        </div>

                        <select
                            value={branchFilter}
                            onChange={e => setBranchFilter(e.target.value)}
                            className="h-11 px-3 bg-slate-50 border border-slate-300 rounded-xl text-xs font-black text-slate-800 outline-none"
                        >
                            <option value="ALL">كل الفروع والوجهات</option>
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>

                        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                            {[
                                { id: 'ALL', label: 'كل التواريخ' },
                                { id: 'MONTH', label: 'هذا الشهر' },
                                { id: 'TODAY', label: 'اليوم' }
                            ].map(p => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setDatePreset(p.id as any)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                        datePreset === p.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Status Tabs */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                        {statusTabs.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all border ${
                                    statusFilter === tab.id
                                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                                        statusFilter === tab.id ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                                    }`}
                                >
                                    {tab.count}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Truck Trips Feed */}
                {loading ? (
                    <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 font-bold">
                        <Loader2 size={34} className="animate-spin text-indigo-600" />
                        <span>جاري تحميل حركة العربات والدعم اللوجستي...</span>
                    </div>
                ) : filteredTrips.length === 0 ? (
                    <Card className="p-14 text-center bg-white border border-slate-200 rounded-3xl space-y-3">
                        <Truck size={48} className="mx-auto text-slate-300" />
                        <h3 className="text-lg font-black text-slate-800">لا توجد رحلات عربات مسجلة مطابقة للفلتر</h3>
                        <p className="text-xs text-slate-500 font-bold">
                            ابدأ بتسجيل أول عربة متحركة من المصنع لتتبع وصولها وتفريغها والمبالغ المستلمة للسائق
                        </p>
                        <Button
                            onClick={openNewTripModal}
                            variant="gradient"
                            className="mx-auto font-black text-xs px-5 py-2.5"
                        >
                            <Plus size={16} />
                            <span>تسجيل تحرك عربة جديدة</span>
                        </Button>
                    </Card>
                ) : (
                    <div className="space-y-4">
                        {filteredTrips.map(trip => {
                            const statusMeta = TRUCK_STATUS_META[trip.status] || TRUCK_STATUS_META.IN_TRANSIT
                            const fin = trip.financials
                            const destLabel = trip.destinationBranch?.name || trip.destinationName || 'غير محدد'
                            const isBusy = busyTripId === trip.id

                            return (
                                <Card
                                    key={trip.id}
                                    className="p-4 sm:p-5 bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl shadow-xs transition-all space-y-4"
                                >
                                    {/* Top Row: Truck Identity + Status + Quick Actions */}
                                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <span className="font-mono font-black text-sm bg-slate-900 text-white px-2.5 py-1 rounded-lg">
                                                رحلة #{trip.tripNumber}
                                            </span>
                                            <span className="font-mono font-black text-sm bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                                                <Truck size={15} className="text-amber-700" />
                                                <span>{trip.plateNumber}</span>
                                            </span>
                                            {trip.truckType && (
                                                <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-lg">
                                                    {trip.truckType}
                                                </span>
                                            )}
                                            <span className={`px-2.5 py-1 rounded-full text-xs font-black border flex items-center gap-1.5 ${statusMeta.badgeClass}`}>
                                                <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                                                <span>{statusMeta.label}</span>
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
                                            <span className="flex items-center gap-1 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">
                                                <User size={13} className="text-indigo-600" />
                                                <span>السائق: <strong className="text-slate-900">{trip.driverName}</strong></span>
                                            </span>
                                            {trip.driverPhone && (
                                                <a
                                                    href={`tel:${trip.driverPhone}`}
                                                    dir="ltr"
                                                    className="flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg font-mono hover:bg-emerald-100"
                                                >
                                                    <Phone size={12} />
                                                    <span>{trip.driverPhone}</span>
                                                </a>
                                            )}
                                        </div>
                                    </div>

                                    {/* Middle Row: Route + Cargo + 3-Step Timeline */}
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
                                        {/* Route & Cargo (5 cols) */}
                                        <div className="lg:col-span-5 bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                                            <div className="flex items-center gap-2 text-xs font-black text-slate-800 flex-wrap">
                                                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded-md">
                                                    🏭 {trip.origin}
                                                </span>
                                                <ArrowLeft size={14} className="text-indigo-600 shrink-0" />
                                                <span className="bg-indigo-50 text-indigo-900 border border-indigo-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                                                    <MapPin size={12} />
                                                    <span>{destLabel}</span>
                                                </span>
                                                {trip.weightTons > 0 && (
                                                    <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded-md font-mono text-[11px]">
                                                        ⚖️ {trip.weightTons} طن
                                                    </span>
                                                )}
                                                {(trip as any).costPerTonSDG > 0 && (
                                                    <span className="bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-md font-mono text-[11px]">
                                                        💰 تكلفة الطن: {Number((trip as any).costPerTonSDG).toLocaleString()} ج.س
                                                    </span>
                                                )}
                                                {(trip as any).goodsReceipts?.length > 0 && (
                                                    <Link
                                                        href="/goods-receipts"
                                                        className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-md text-[11px] hover:bg-emerald-200"
                                                    >
                                                        ✅ وارد مستلم #{(trip as any).goodsReceipts[0].receiptNumber}
                                                    </Link>
                                                )}
                                            </div>
                                            {trip.cargoDetails ? (
                                                <p className="text-xs font-bold text-slate-700 leading-relaxed">
                                                    📦 الحمولة: {trip.cargoDetails}
                                                </p>
                                            ) : (
                                                <p className="text-[11px] text-slate-400 font-bold">لم يتم تدوين تفاصيل الحمولة</p>
                                            )}
                                            {trip.notes && (
                                                <p className="text-[11px] text-slate-500 font-medium border-t border-slate-200/70 pt-1.5">
                                                    📝 {trip.notes}
                                                </p>
                                            )}
                                        </div>

                                        {/* 3-Station Timeline (7 cols) */}
                                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            {/* 1. Departed from Factory */}
                                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex flex-col justify-between">
                                                <div className="flex items-center justify-between text-[11px] font-black text-emerald-900">
                                                    <span>1. التحرك من المصنع</span>
                                                    <Calendar size={13} className="text-emerald-600" />
                                                </div>
                                                <div className="font-mono font-black text-xs text-emerald-950 mt-2">
                                                    {formatDateTimeAr(trip.departedAt)}
                                                </div>
                                            </div>

                                            {/* 2. Arrived */}
                                            <div className={`rounded-xl border p-3 flex flex-col justify-between ${
                                                trip.arrivedAt
                                                    ? 'border-blue-200 bg-blue-50/70'
                                                    : 'border-dashed border-slate-300 bg-slate-50/70'
                                            }`}>
                                                <div className="flex items-center justify-between text-[11px] font-black text-blue-900">
                                                    <span>2. تاريخ الوصول</span>
                                                    <Clock size={13} className="text-blue-600" />
                                                </div>
                                                {trip.arrivedAt ? (
                                                    <div className="font-mono font-black text-xs text-blue-950 mt-2">
                                                        {formatDateTimeAr(trip.arrivedAt)}
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleQuickAction(trip, 'MARK_ARRIVED')}
                                                        className="mt-2 w-full py-1.5 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-black transition-colors disabled:opacity-50"
                                                    >
                                                        ✓ تسجيل الوصول الآن
                                                    </button>
                                                )}
                                            </div>

                                            {/* 3. Unloaded */}
                                            <div className={`rounded-xl border p-3 flex flex-col justify-between ${
                                                trip.unloadedAt
                                                    ? 'border-indigo-200 bg-indigo-50/70'
                                                    : 'border-dashed border-slate-300 bg-slate-50/70'
                                            }`}>
                                                <div className="flex items-center justify-between text-[11px] font-black text-indigo-900">
                                                    <span>3. تاريخ التفريغ</span>
                                                    <PackageCheck size={13} className="text-indigo-600" />
                                                </div>
                                                {trip.unloadedAt ? (
                                                    <div className="font-mono font-black text-xs text-indigo-950 mt-2">
                                                        {formatDateTimeAr(trip.unloadedAt)}
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => handleQuickAction(trip, 'MARK_UNLOADED')}
                                                        className="mt-2 w-full py-1.5 px-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-black transition-colors disabled:opacity-50"
                                                    >
                                                        📦 تسجيل التفريغ الآن
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bottom Row: Driver Financial Breakdown + Action Controls */}
                                    <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
                                            <div className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                                <span className="text-[10px] font-bold text-slate-500 block">النولون (تكلفة الترحيل)</span>
                                                <span className="font-mono font-black text-slate-900">
                                                    {fin.agreedFreightSDG.toLocaleString()} ج.س
                                                </span>
                                            </div>
                                            <div className="bg-white border border-blue-200 rounded-lg px-2.5 py-1.5">
                                                <span className="text-[10px] font-bold text-blue-700 block">المخصوم من التكلفة (عدا النثرية)</span>
                                                <span className="font-mono font-black text-blue-900">
                                                    {(fin.deductedFromFreightSDG ?? fin.paidFreightSDG).toLocaleString()} ج.س
                                                </span>
                                            </div>
                                            <div className={`border rounded-lg px-2.5 py-1.5 ${
                                                fin.remainingFreightSDG > 0
                                                    ? 'bg-rose-50 border-rose-300'
                                                    : 'bg-emerald-50 border-emerald-200'
                                            }`}>
                                                <span className={`text-[10px] font-bold block ${fin.remainingFreightSDG > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                                    المتبقي من الترحيل
                                                </span>
                                                <span className={`font-mono font-black ${fin.remainingFreightSDG > 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                                                    {fin.remainingFreightSDG > 0 ? `${fin.remainingFreightSDG.toLocaleString()} ج.س` : '0 (خالص)'}
                                                </span>
                                            </div>
                                            <div className="bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5">
                                                <span className="text-[10px] font-bold text-emerald-700 block">إجمالي ما استلمه السائق ({fin.paymentsCount})</span>
                                                <span className="font-mono font-black text-emerald-900">
                                                    {fin.totalPaidToDriverSDG.toLocaleString()} ج.س
                                                </span>
                                            </div>

                                            {/* Category Mini Chips (Weighbridge, Fuel, Tolls, Unloading, etc.) */}
                                            <div className="flex flex-wrap items-center gap-1">
                                                {fin.weighbridgeSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-900 border border-purple-200 font-mono">
                                                        ⚖️ ميزان: {fin.weighbridgeSDG.toLocaleString()}
                                                    </span>
                                                )}
                                                {fin.fuelSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-200 font-mono">
                                                        ⛽ وقود: {fin.fuelSDG.toLocaleString()}
                                                    </span>
                                                )}
                                                {fin.tollsSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cyan-100 text-cyan-900 border border-cyan-200 font-mono">
                                                        🛣️ عبور: {fin.tollsSDG.toLocaleString()}
                                                    </span>
                                                )}
                                                {fin.unloadingSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-100 text-teal-900 border border-teal-200 font-mono">
                                                        📦 تفريغ: {fin.unloadingSDG.toLocaleString()}
                                                    </span>
                                                )}
                                                {(fin.entryPermitSDG ?? fin.maintenanceSDG) > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-900 border border-rose-200 font-mono">
                                                        🪪 إذن الدخول: {(fin.entryPermitSDG ?? fin.maintenanceSDG).toLocaleString()}
                                                    </span>
                                                )}
                                                {fin.allowanceSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-200 font-mono">
                                                        🍽️ نثرية (خارج التكلفة): {fin.allowanceSDG.toLocaleString()}
                                                    </span>
                                                )}
                                                {fin.otherSDG > 0 && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200 text-slate-800 font-mono">
                                                        📝 أخرى: {fin.otherSDG.toLocaleString()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Action Buttons */}
                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                            <Link
                                                href={`/goods-receipts?truckTripId=${trip.id}`}
                                                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-colors"
                                                title="إنشاء فاتورة وارد مستلم من هذه العربة وحساب التكلفة الحقيقية للطن"
                                            >
                                                <PackageCheck size={14} />
                                                <span>{(trip as any).goodsReceipts?.length > 0 ? 'وارد إضافي' : 'إنشاء وارد مستلم'}</span>
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => openPaymentModal(trip, fin.remainingFreightSDG > 0 ? 'FREIGHT' : 'FUEL')}
                                                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-colors"
                                            >
                                                <Wallet size={14} />
                                                <span>صرف دفعة للسائق</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setStatementTrip(trip)}
                                                className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors"
                                            >
                                                <FileText size={14} />
                                                <span>كشف العربة والطباعة</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => openEditTripModal(trip)}
                                                title="تعديل بيانات وتواريخ الرحلة"
                                                className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl border border-slate-200 bg-white transition-colors"
                                            >
                                                <Edit size={15} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteTrip(trip)}
                                                disabled={isBusy}
                                                title="حذف الرحلة"
                                                className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl border border-slate-200 bg-white transition-colors"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        </div>
                                    </div>
                                </Card>
                            )
                        })}
                    </div>
                )}
            </div>

            {/* 1. ADD / EDIT TRUCK TRIP MODAL */}
            {showTripModal && (
                <div
                    className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-[60] flex items-center justify-center p-2 sm:p-4 print:hidden animate-fade-in"
                    onClick={() => { if (!savingTrip) setShowTripModal(false) }}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-amber-500">
                            <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-amber-500/20 rounded-xl text-amber-300">
                                    <Truck size={18} />
                                </div>
                                <h3 className="font-black text-sm sm:text-base">
                                    {editingTrip ? `تعديل رحلة العربة #${editingTrip.tripNumber}` : 'تسجيل تحرك عربة جديدة من المصنع'}
                                </h3>
                            </div>
                            <button onClick={() => setShowTripModal(false)} className="text-slate-300 hover:text-white p-1">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveTrip} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
                            {/* Truck & Driver Info */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">رقم لوحة العربة *</label>
                                    <input
                                        type="text"
                                        required
                                        value={tripForm.plateNumber}
                                        onChange={e => setTripForm(p => ({ ...p, plateNumber: e.target.value }))}
                                        placeholder="مثال: خ 54218"
                                        className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl font-black font-mono outline-none focus:border-blue-500"
                                    />
                                </div>
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">نوع العربة</label>
                                    <select
                                        value={tripForm.truckType}
                                        onChange={e => setTripForm(p => ({ ...p, truckType: e.target.value }))}
                                        className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl font-bold outline-none focus:border-blue-500"
                                    >
                                        {TRUCK_TYPES.map(t => (
                                            <option key={t} value={t}>{t}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">اسم السائق *</label>
                                    <input
                                        type="text"
                                        required
                                        value={tripForm.driverName}
                                        onChange={e => setTripForm(p => ({ ...p, driverName: e.target.value }))}
                                        placeholder="الاسم الكامل للسائق"
                                        className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl font-bold outline-none focus:border-blue-500"
                                    />
                                </div>
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">رقم هاتف السائق</label>
                                    <input
                                        type="text"
                                        dir="ltr"
                                        value={tripForm.driverPhone}
                                        onChange={e => setTripForm(p => ({ ...p, driverPhone: e.target.value }))}
                                        placeholder="0912345678"
                                        className="w-full h-10 px-3 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl font-mono font-bold text-left outline-none focus:border-blue-500"
                                    />
                                </div>
                            </div>

                            {/* Route & Cargo */}
                            <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">نقطة التحرك (المصنع)</label>
                                        <input
                                            type="text"
                                            value={tripForm.origin}
                                            onChange={e => setTripForm(p => ({ ...p, origin: e.target.value }))}
                                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-bold outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">الفرع المستلم (إن وُجد)</label>
                                        <select
                                            value={tripForm.destinationBranchId}
                                            onChange={e => {
                                                const val = e.target.value
                                                const br = branches.find(b => String(b.id) === val)
                                                setTripForm(p => ({
                                                    ...p,
                                                    destinationBranchId: val,
                                                    destinationName: br ? br.name : p.destinationName
                                                }))
                                            }}
                                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-bold outline-none focus:border-blue-500"
                                        >
                                            <option value="">-- وجهة خارجية / عميل --</option>
                                            {branches.map(b => (
                                                <option key={b.id} value={b.id}>{b.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">اسم الوجهة / المشروع</label>
                                        <input
                                            type="text"
                                            value={tripForm.destinationName}
                                            onChange={e => setTripForm(p => ({ ...p, destinationName: e.target.value }))}
                                            placeholder="مثال: فرع الغابات أو عميل..."
                                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-bold outline-none focus:border-blue-500"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="sm:col-span-2">
                                        <label className="font-black text-slate-700 block mb-1">تفاصيل الحمولة / البضاعة</label>
                                        <input
                                            type="text"
                                            value={tripForm.cargoDetails}
                                            onChange={e => setTripForm(p => ({ ...p, cargoDetails: e.target.value }))}
                                            placeholder="مثال: 25 طن سيخ 12مم + 100 زاوية حديد 5×5"
                                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-bold outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="font-black text-slate-700 block mb-1">الوزن بالطن (اختياري)</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={tripForm.weightTons}
                                            onChange={e => setTripForm(p => ({ ...p, weightTons: e.target.value }))}
                                            placeholder="مثال: 30"
                                            className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono font-black outline-none focus:border-blue-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Dates & Agreed Freight Cost */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="font-black text-emerald-800 block mb-1">تاريخ ووقت التحرك من المصنع *</label>
                                    <input
                                        type="datetime-local"
                                        required
                                        value={tripForm.departedAt}
                                        onChange={e => setTripForm(p => ({ ...p, departedAt: e.target.value }))}
                                        className="w-full h-10 px-2.5 bg-emerald-50/50 border border-emerald-300 rounded-xl font-mono font-bold outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="font-black text-blue-800 block mb-1">تاريخ الوصول (اختياري الآن)</label>
                                    <input
                                        type="datetime-local"
                                        value={tripForm.arrivedAt}
                                        onChange={e => setTripForm(p => ({ ...p, arrivedAt: e.target.value }))}
                                        className="w-full h-10 px-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="font-black text-indigo-800 block mb-1">تاريخ التفريغ (اختياري الآن)</label>
                                    <input
                                        type="datetime-local"
                                        value={tripForm.unloadedAt}
                                        onChange={e => setTripForm(p => ({ ...p, unloadedAt: e.target.value }))}
                                        className="w-full h-10 px-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold outline-none"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-black text-slate-800 block mb-1">تكلفة الترحيل المتفق عليها (النولون الكلي ج.س)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={tripForm.agreedFreightCost}
                                        onChange={e => setTripForm(p => ({ ...p, agreedFreightCost: e.target.value }))}
                                        placeholder="مثال: 650000"
                                        className="w-full h-10 px-3 bg-white border-2 border-amber-300 focus:border-amber-600 rounded-xl font-mono font-black text-base outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="font-black text-slate-700 block mb-1">حالة الرحلة</label>
                                    <select
                                        value={tripForm.status}
                                        onChange={e => setTripForm(p => ({ ...p, status: e.target.value as TruckTripStatus }))}
                                        className="w-full h-10 px-3 bg-slate-50 border border-slate-300 rounded-xl font-bold outline-none"
                                    >
                                        <option value="LOADING">قيد التحميل بالمصنع</option>
                                        <option value="IN_TRANSIT">في الطريق (تحركت من المصنع)</option>
                                        <option value="ARRIVED">وصلت الوجهة (بانتظار التفريغ)</option>
                                        <option value="UNLOADED">تم التفريغ والاستلام</option>
                                        <option value="SETTLED">مكتملة ومصفّاة مالياً</option>
                                    </select>
                                </div>
                            </div>

                            {/* Optional Initial Payment to Driver on Departure (Creation only) */}
                            {!editingTrip && (
                                <div className="bg-emerald-50/70 border border-emerald-300 p-3.5 rounded-xl space-y-2.5">
                                    <div className="font-black text-emerald-950 flex items-center justify-between">
                                        <span>💵 دفعة أولى استلمها السائق عند التحرك (اختياري):</span>
                                        <span className="text-[10px] font-bold text-emerald-700">يمكنك إضافة المزيد من الدفعات لاحقاً</span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">البند</label>
                                            <select
                                                value={tripForm.initialPaymentCategory}
                                                onChange={e => setTripForm(p => ({ ...p, initialPaymentCategory: e.target.value as TruckPaymentCategory }))}
                                                className="w-full h-9 px-2 bg-white border border-emerald-300 rounded-lg font-bold outline-none"
                                            >
                                                {TRUCK_PAYMENT_CATEGORIES.map(c => (
                                                    <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">المبلغ (ج.س)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                value={tripForm.initialPaymentAmount}
                                                onChange={e => setTripForm(p => ({ ...p, initialPaymentAmount: e.target.value }))}
                                                placeholder="0"
                                                className="w-full h-9 px-2.5 bg-white border border-emerald-300 rounded-lg font-mono font-black outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">الوسيلة</label>
                                            <select
                                                value={tripForm.initialPaymentMethod}
                                                onChange={e => setTripForm(p => ({ ...p, initialPaymentMethod: e.target.value as 'CASH' | 'BANK' }))}
                                                className="w-full h-9 px-2 bg-white border border-emerald-300 rounded-lg font-bold outline-none"
                                            >
                                                <option value="CASH">كاش (خزينة)</option>
                                                <option value="BANK">تحويل بنكي (بنكك)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">تاريخ ووقت صرف الدفعة (للمنصرفات)</label>
                                            <input
                                                type="datetime-local"
                                                value={tripForm.initialPaymentPaidAt}
                                                onChange={e => setTripForm(p => ({ ...p, initialPaymentPaidAt: e.target.value }))}
                                                className="w-full h-9 px-2 bg-white border border-emerald-300 rounded-lg font-mono font-bold outline-none"
                                            />
                                        </div>
                                    </div>
                                    {tripForm.initialPaymentMethod === 'BANK' && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-blue-50 border border-blue-200 p-2.5 rounded-xl">
                                            <div>
                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">البنك</label>
                                                <select
                                                    value={tripForm.initialPaymentBankName}
                                                    onChange={e => setTripForm(p => ({ ...p, initialPaymentBankName: e.target.value }))}
                                                    className="w-full h-9 px-2 bg-white border border-blue-200 rounded-lg font-bold outline-none"
                                                >
                                                    {POPULAR_BANKS.map(b => (
                                                        <option key={b} value={b}>{b}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">رقم إشعار بنكك / المرجع</label>
                                                <input
                                                    type="text"
                                                    value={tripForm.initialPaymentBankRef}
                                                    onChange={e => setTripForm(p => ({ ...p, initialPaymentBankRef: e.target.value }))}
                                                    placeholder="مثال: 04821"
                                                    className="w-full h-9 px-2.5 bg-white border border-blue-200 rounded-lg font-mono font-black outline-none"
                                                />
                                            </div>
                                        </div>
                                    )}
                                    <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-900 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={tripForm.recordAsExpense}
                                            onChange={e => setTripForm(p => ({ ...p, recordAsExpense: e.target.checked }))}
                                            className="rounded text-emerald-600"
                                        />
                                        <span>قيد المبلغ تلقائياً في منصرفات الفرع (بند: {tripForm.initialPaymentCategory === 'ALLOWANCE' ? 'النثريات' : 'عتالة وترحيل'})</span>
                                    </label>
                                </div>
                            )}

                            <div>
                                <label className="font-bold text-slate-600 block mb-1">ملاحظات إضافية:</label>
                                <textarea
                                    rows={2}
                                    value={tripForm.notes}
                                    onChange={e => setTripForm(p => ({ ...p, notes: e.target.value }))}
                                    placeholder="أي ملاحظات حول خط السير، الشحنة، أو الاتفاق مع السائق..."
                                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold outline-none focus:bg-white focus:border-blue-500"
                                />
                            </div>

                            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                                <Button type="button" variant="outline" onClick={() => setShowTripModal(false)} className="px-4 h-10 font-bold">
                                    إلغاء
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={savingTrip}
                                    className="bg-slate-900 hover:bg-indigo-600 text-white px-6 h-10 font-black"
                                >
                                    {savingTrip ? 'جاري الحفظ...' : editingTrip ? 'حفظ التعديلات' : 'اعتماد وتسجيل تحرك العربة'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 2. DRIVER PAYMENT MODAL (Freight / Weighbridge / Fuel / Tolls / Unloading / Entry Permit / Allowance / Other) */}
            {paymentTrip && (
                <div
                    className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-[70] flex items-center justify-center p-2 sm:p-4 print:hidden animate-fade-in"
                    onClick={() => { if (!savingPayment) setPaymentTrip(null) }}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-emerald-900 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-emerald-400">
                            <div>
                                <h3 className="font-black text-sm sm:text-base">
                                    💵 صرف دفعة / مصروف للسائق — رحلة #{paymentTrip.tripNumber} ({paymentTrip.plateNumber})
                                </h3>
                                <p className="text-[11px] text-emerald-200 font-bold">
                                    السائق: {paymentTrip.driverName} • متبقي الترحيل: {paymentTrip.financials.remainingFreightSDG.toLocaleString()} ج.س
                                </p>
                            </div>
                            <button onClick={() => setPaymentTrip(null)} className="text-emerald-200 hover:text-white p-1">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSavePayment} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
                            {/* Category Picker Grid */}
                            <div>
                                <label className="font-black text-slate-800 block mb-2">نوع المبلغ المستلم من قِبل السائق *:</label>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                    {TRUCK_PAYMENT_CATEGORIES.map(cat => (
                                        <button
                                            key={cat.key}
                                            type="button"
                                            onClick={() => setPayForm(p => ({ ...p, category: cat.key }))}
                                            className={`p-2 rounded-xl border text-center transition-all ${
                                                payForm.category === cat.key
                                                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            <div className="text-base">{cat.emoji}</div>
                                            <div className="font-black text-[11px] mt-0.5">{cat.shortLabel}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Amount + Quick Fill Remaining Freight */}
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="font-black text-slate-800">المبلغ بالجنيه السوداني (ج.س) *:</label>
                                    {payForm.category !== 'ALLOWANCE' && paymentTrip.financials.remainingFreightSDG > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setPayForm(p => ({ ...p, amount: String(paymentTrip.financials.remainingFreightSDG) }))}
                                            className="text-[11px] font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-lg"
                                        >
                                            ملء المتبقي للسائق ({paymentTrip.financials.remainingFreightSDG.toLocaleString()} ج.س)
                                        </button>
                                    )}
                                </div>
                                {payForm.category === 'ALLOWANCE' ? (
                                    <p className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 mb-1.5">
                                        ℹ️ النثرية تُحسب كمصروف إضافي خارج التكلفة المتفق عليها ولا تُخصم من متبقي السائق، وتُقيّد في المنصرفات تحت بند «النثريات».
                                    </p>
                                ) : (
                                    <p className="text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1 mb-1.5">
                                        ℹ️ هذا البند يدخل ضمن التكلفة المتفق عليها ويُخصم تلقائياً من المتبقي للسائق.
                                    </p>
                                )}
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    autoFocus
                                    value={payForm.amount}
                                    onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))}
                                    placeholder="أدخل المبلغ..."
                                    className="w-full h-12 px-4 border-2 border-emerald-300 focus:border-emerald-600 rounded-xl font-mono font-black text-xl outline-none"
                                />
                            </div>

                            {/* Cash vs Bank */}
                            <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setPayForm(p => ({ ...p, paymentMethod: 'CASH' }))}
                                        className={`h-10 rounded-xl font-black border flex items-center justify-center gap-1.5 ${
                                            payForm.paymentMethod === 'CASH'
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        <Banknote size={16} />
                                        <span>نقداً (كاش)</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPayForm(p => ({ ...p, paymentMethod: 'BANK' }))}
                                        className={`h-10 rounded-xl font-black border flex items-center justify-center gap-1.5 ${
                                            payForm.paymentMethod === 'BANK'
                                                ? 'bg-blue-600 text-white border-blue-700'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        <Building2 size={16} />
                                        <span>تحويل بنكي (بنكك)</span>
                                    </button>
                                </div>

                                {payForm.paymentMethod === 'BANK' && (
                                    <div className="grid grid-cols-2 gap-2 bg-blue-50 border border-blue-200 p-2.5 rounded-xl">
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">البنك</label>
                                            <select
                                                value={payForm.bankName}
                                                onChange={e => setPayForm(p => ({ ...p, bankName: e.target.value }))}
                                                className="w-full h-9 px-2 bg-white border border-blue-200 rounded-lg font-bold outline-none"
                                            >
                                                {POPULAR_BANKS.map(b => (
                                                    <option key={b} value={b}>{b}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">رقم الإشعار</label>
                                            <input
                                                type="text"
                                                value={payForm.bankRef}
                                                onChange={e => setPayForm(p => ({ ...p, bankRef: e.target.value }))}
                                                placeholder="آخر 5 أرقام"
                                                className="w-full h-9 px-2.5 bg-white border border-blue-200 rounded-lg font-mono font-black outline-none"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="font-bold text-slate-700 block mb-1">اسم المستلم (السائق / المساعد)</label>
                                    <input
                                        type="text"
                                        value={payForm.recipientName}
                                        onChange={e => setPayForm(p => ({ ...p, recipientName: e.target.value }))}
                                        className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg font-bold outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="font-bold text-slate-700 block mb-1">تاريخ ووقت الصرف</label>
                                    <input
                                        type="datetime-local"
                                        value={payForm.paidAt}
                                        onChange={e => setPayForm(p => ({ ...p, paidAt: e.target.value }))}
                                        className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="font-bold text-slate-700 block mb-1">ملاحظة / بيان الصرف</label>
                                <input
                                    type="text"
                                    value={payForm.notes}
                                    onChange={e => setPayForm(p => ({ ...p, notes: e.target.value }))}
                                    placeholder="مثال: دفعة أولى ترحيل، تذكرة ميزان عطبرة، تعبئة جازولين..."
                                    className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg font-bold outline-none"
                                />
                            </div>

                            <label className="flex items-center gap-2 bg-amber-50 border border-amber-200 p-2.5 rounded-xl font-bold text-amber-950 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={payForm.recordAsExpense}
                                    onChange={e => setPayForm(p => ({ ...p, recordAsExpense: e.target.checked }))}
                                />
                                <span>تسجيل هذه الدفعة تلقائياً في مصروفات الفرع والخزنة (بند: {payForm.category === 'ALLOWANCE' ? 'النثريات' : 'عتالة وترحيل'})</span>
                            </label>

                            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                                <Button type="button" variant="outline" onClick={() => setPaymentTrip(null)} className="px-4 h-10 font-bold">
                                    إلغاء
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={savingPayment}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 h-10 font-black"
                                >
                                    {savingPayment ? 'جاري التسجيل...' : '✓ اعتماد صرف الدفعة للسائق'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 3. TRIP STATEMENT & PRINTABLE A4 VOUCHER MODAL */}
            {statementTrip && (
                <div
                    className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0 print:block"
                    onClick={() => setStatementTrip(null)}
                >
                    <div
                        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200 print:max-w-none print:max-h-none print:shadow-none print:border-0"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Screen Header */}
                        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between print:hidden">
                            <h3 className="font-black text-base flex items-center gap-2">
                                <FileText size={18} className="text-amber-400" />
                                <span>كشف حساب العربة — رحلة #{statementTrip.tripNumber} ({statementTrip.plateNumber})</span>
                            </h3>
                            <div className="flex items-center gap-2">
                                <Button
                                    onClick={() => openPaymentModal(statementTrip)}
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-3 py-1.5"
                                >
                                    <Plus size={14} />
                                    <span>إضافة دفعة</span>
                                </Button>
                                <Button
                                    onClick={() => window.print()}
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white font-black text-xs px-3 py-1.5"
                                >
                                    <Printer size={14} />
                                    <span>طباعة الكشف (A4)</span>
                                </Button>
                                <button onClick={() => setStatementTrip(null)} className="text-slate-300 hover:text-white p-1">
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Printable Statement Content */}
                        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 print:p-4 print:overflow-visible">
                            {/* Print Branding Header */}
                            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3">
                                <div className="flex items-center gap-3">
                                    {tenant?.logoUrl && (
                                        <img src={tenant.logoUrl} alt="الشعار" className="w-12 h-12 object-contain" />
                                    )}
                                    <div>
                                        <h2 className="text-lg font-black text-slate-900">{tenant?.name || 'نظام إدارة الأعمال'}</h2>
                                        <p className="text-xs font-bold text-slate-600">كشف حركة العربة والمبالغ المستلمة للسائق (الدعم اللوجستي)</p>
                                    </div>
                                </div>
                                <div className="text-left text-xs font-bold">
                                    <div className="font-mono font-black text-base text-slate-900">رحلة #{statementTrip.tripNumber}</div>
                                    <div className="text-slate-500 font-mono">اللوحة: {statementTrip.plateNumber}</div>
                                </div>
                            </div>

                            {/* Truck & Timeline Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
                                <div>
                                    <span className="text-slate-500 font-bold block">السائق والهاتف:</span>
                                    <span className="font-black text-slate-900 block">{statementTrip.driverName}</span>
                                    {statementTrip.driverPhone && <span className="font-mono text-[11px] text-slate-600">{statementTrip.driverPhone}</span>}
                                </div>
                                <div>
                                    <span className="text-slate-500 font-bold block">خط السير:</span>
                                    <span className="font-black text-slate-900 block">{statementTrip.origin} ⬅️ {statementTrip.destinationBranch?.name || statementTrip.destinationName || '-'}</span>
                                    {statementTrip.weightTons > 0 && <span className="font-mono text-[11px] text-slate-600">الوزن: {statementTrip.weightTons} طن</span>}
                                </div>
                                <div>
                                    <span className="text-slate-500 font-bold block">التحرك من المصنع:</span>
                                    <span className="font-mono font-black text-emerald-800">{formatDateTimeAr(statementTrip.departedAt)}</span>
                                </div>
                                <div>
                                    <span className="text-slate-500 font-bold block">الوصول / التفريغ:</span>
                                    <span className="font-mono font-bold text-blue-800 block">وصول: {formatDateTimeAr(statementTrip.arrivedAt)}</span>
                                    <span className="font-mono font-bold text-indigo-800 block">تفريغ: {formatDateTimeAr(statementTrip.unloadedAt)}</span>
                                </div>
                            </div>

                            {statementTrip.cargoDetails && (
                                <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-950">
                                    📦 تفاصيل الحمولة: {statementTrip.cargoDetails}
                                </div>
                            )}

                            {/* Financial Summary Boxes */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-xs">
                                <div className="bg-slate-100 border border-slate-200 rounded-xl p-3">
                                    <span className="text-slate-500 font-bold block mb-1">تكلفة الترحيل المتفق عليها</span>
                                    <span className="font-mono font-black text-base text-slate-900">
                                        {statementTrip.financials.agreedFreightSDG.toLocaleString()} ج.س
                                    </span>
                                </div>
                                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
                                    <span className="text-blue-700 font-bold block mb-1">المخصوم من التكلفة (عدا النثرية)</span>
                                    <span className="font-mono font-black text-base text-blue-900">
                                        {(statementTrip.financials.deductedFromFreightSDG ?? statementTrip.financials.paidFreightSDG).toLocaleString()} ج.س
                                    </span>
                                </div>
                                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                                    <span className="text-rose-700 font-bold block mb-1">المتبقي للسائق من الترحيل</span>
                                    <span className="font-mono font-black text-base text-rose-700">
                                        {statementTrip.financials.remainingFreightSDG.toLocaleString()} ج.س
                                    </span>
                                </div>
                                <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3">
                                    <span className="text-emerald-800 font-bold block mb-1">إجمالي ما استلمه السائق</span>
                                    <span className="font-mono font-black text-base text-emerald-900">
                                        {statementTrip.financials.totalPaidToDriverSDG.toLocaleString()} ج.س
                                    </span>
                                </div>
                            </div>

                            {/* Payments Table */}
                            <div>
                                <h4 className="font-black text-slate-800 text-sm mb-2">
                                    سجل المبالغ والدفعات المستلمة للسائق ({statementTrip.payments.length}):
                                </h4>
                                <div className="overflow-x-auto border border-slate-300 rounded-xl">
                                    <table className="w-full text-right border-collapse text-xs">
                                        <thead>
                                            <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-300">
                                                <th className="p-2.5 text-center w-8">#</th>
                                                <th className="p-2.5">التاريخ والوقت</th>
                                                <th className="p-2.5">البند</th>
                                                <th className="p-2.5 text-center">المبلغ (ج.س)</th>
                                                <th className="p-2.5 text-center">وسيلة الصرف</th>
                                                <th className="p-2.5">المستلم والبيان</th>
                                                <th className="p-2.5 text-center print:hidden">حذف</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200 font-bold">
                                            {statementTrip.payments.length === 0 ? (
                                                <tr>
                                                    <td colSpan={7} className="p-6 text-center text-slate-400">
                                                        لم يتم صرف أي مبالغ للسائق على هذه الرحلة حتى الآن
                                                    </td>
                                                </tr>
                                            ) : (
                                                statementTrip.payments.map((p, idx) => {
                                                    const cm = getCategoryMeta(p.category)
                                                    return (
                                                        <tr key={p.id}>
                                                            <td className="p-2.5 text-center font-mono text-slate-500">{idx + 1}</td>
                                                            <td className="p-2.5 font-mono text-[11px]">{formatDateTimeAr(p.paidAt)}</td>
                                                            <td className="p-2.5">
                                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-black border ${cm.colorClass}`}>
                                                                    {cm.emoji} {cm.shortLabel}
                                                                </span>
                                                            </td>
                                                            <td className="p-2.5 text-center font-mono font-black text-emerald-800">
                                                                {Math.round(p.amount).toLocaleString()}
                                                            </td>
                                                            <td className="p-2.5 text-center text-[11px]">
                                                                {p.paymentMethod === 'BANK'
                                                                    ? `تحويل (${p.bankName || 'بنكك'}${p.bankRef ? ` #${p.bankRef}` : ''})`
                                                                    : 'كاش'}
                                                            </td>
                                                            <td className="p-2.5 text-slate-700">
                                                                <div>{p.recipientName || statementTrip.driverName}</div>
                                                                {p.notes && <div className="text-[10px] text-slate-500 font-normal">{p.notes}</div>}
                                                            </td>
                                                            <td className="p-2.5 text-center print:hidden">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeletePayment(statementTrip.id, p.id)}
                                                                    className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50"
                                                                    title="حذف هذه الدفعة"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    )
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Signature Footer for Print */}
                            <div className="hidden print:grid grid-cols-3 gap-6 pt-8 text-center text-xs font-black text-slate-700">
                                <div className="border-t border-slate-400 pt-2">توقيع السائق ({statementTrip.driverName})</div>
                                <div className="border-t border-slate-400 pt-2">مسؤول المخزن / التفريغ</div>
                                <div className="border-t border-slate-400 pt-2">إدارة المصنع / المحاسب</div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </main>
    )
}
