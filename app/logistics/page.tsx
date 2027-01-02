'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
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
import { COMPANY_BANKS, COMMERCIAL_BANKS, type CompanyBankOption } from '@/lib/companyBanks'

const TRUCK_TYPES = ['تريلة (شاحنة كبيرة)', 'دفار', 'قلاب', 'لوري', 'بوكس / دبل كابينة', 'أخرى']

interface TruckExpenseDraft {
    id: string
    category: TruckPaymentCategory
    amount: string
    paymentMethod: 'CASH' | 'BANK'
    accountName: string
    bankName: string
    bankRef: string
    notes: string
    paidAt: string
}

const EXPENSE_CATEGORY_ROTATION: TruckPaymentCategory[] = [
    'FREIGHT',
    'FUEL',
    'WEIGHBRIDGE',
    'ENTRY_PERMIT',
    'UNLOADING',
    'ALLOWANCE',
    'TOLLS',
    'OTHER'
]

function makeExpenseDraft(
    category: TruckPaymentCategory = 'FREIGHT',
    defaultAccount = COMPANY_BANKS[0].name
): TruckExpenseDraft {
    return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        category,
        amount: '',
        paymentMethod: 'CASH',
        accountName: defaultAccount,
        bankName: COMMERCIAL_BANKS[0],
        bankRef: '',
        notes: '',
        paidAt: toLocalDateTimeInput()
    }
}

function pickNextExpenseCategory(existing: TruckExpenseDraft[]): TruckPaymentCategory {
    const used = new Set(existing.map(r => r.category))
    for (const cat of EXPENSE_CATEGORY_ROTATION) {
        if (!used.has(cat)) return cat
    }
    return 'OTHER'
}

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

interface PurchaseOption {
    id: number
    invoiceNumber?: string | null
    supplier?: string | null
    supplierId?: number | null
    supplierRel?: { id: number; name: string; company?: string | null; address?: string | null } | null
    total: number
    currency?: string | null
    receiptStatus?: string | null
    orderedTotalQty?: number
    receivedTotalQty?: number
    scrapTotalQty?: number
    remainingTotalQty?: number
    truckTrips?: Array<{ id: number; tripNumber: number; plateNumber: string; status: string }>
    branchId?: number | null
    branch?: { id: number; name: string; code?: string } | null
    calculatedWeightTons?: number
    cargoSummary?: string
    items?: Array<{ quantity: number; product?: { name?: string | null } | null }>
    createdAt: string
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
    purchaseId?: number | null
    purchase?: {
        id: number
        invoiceNumber?: string | null
        supplier?: string | null
        supplierId?: number | null
        total?: number
        currency?: string | null
        receiptStatus?: string | null
        supplierRel?: { id: number; name: string; company?: string | null; address?: string | null } | null
    } | null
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
    const [purchasesList, setPurchasesList] = useState<PurchaseOption[]>([])
    const [companyBanks, setCompanyBanks] = useState<CompanyBankOption[]>(COMPANY_BANKS)
    const [loading, setLoading] = useState(true)

    // Filters
    const [statusFilter, setStatusFilter] = useState<'ALL' | TruckTripStatus>('ALL')
    const [branchFilter, setBranchFilter] = useState<string>('ALL')
    const [datePreset, setDatePreset] = useState<'ALL' | 'MONTH' | 'TODAY'>('ALL')
    const [searchTerm, setSearchTerm] = useState('')

    // Add / Edit Trip Modal
    const [showTripModal, setShowTripModal] = useState(false)
    const [editingTrip, setEditingTrip] = useState<TruckTrip | null>(null)
    const [allowSplitShipment, setAllowSplitShipment] = useState(false)
    const [savingTrip, setSavingTrip] = useState(false)
    const [tripForm, setTripForm] = useState({
        plateNumber: '',
        truckType: 'تريلة (شاحنة كبيرة)',
        driverName: '',
        driverPhone: '',
        origin: 'المصنع / المستودع الرئيسي',
        destinationBranchId: '',
        destinationName: '',
        purchaseId: '',
        cargoDetails: '',
        weightTons: '',
        agreedFreightCost: '',
        departedAt: toLocalDateTimeInput(),
        arrivedAt: '',
        unloadedAt: '',
        status: 'IN_TRANSIT' as TruckTripStatus,
        notes: '',
        recordAsExpense: true
    })
    const [initialExpenseRows, setInitialExpenseRows] = useState<TruckExpenseDraft[]>([makeExpenseDraft('FREIGHT')])

    // Driver Payment Modal (supports adding multiple truck expenses in a single session)
    const [paymentTrip, setPaymentTrip] = useState<TruckTrip | null>(null)
    const [savingPayment, setSavingPayment] = useState(false)
    const [payRows, setPayRows] = useState<TruckExpenseDraft[]>([makeExpenseDraft('FREIGHT')])
    const [payRecipientName, setPayRecipientName] = useState('')
    const [payRecordAsExpense, setPayRecordAsExpense] = useState(true)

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
            const [res, brRes, purRes, banksRes] = await Promise.all([
                fetch(`/api/logistics${qs ? `?${qs}` : ''}`, { cache: 'no-store' }),
                branches.length === 0 ? fetch('/api/branches', { cache: 'no-store' }) : Promise.resolve(null),
                fetch('/api/purchases?allBranches=true', { cache: 'no-store' }).catch(() => null),
                fetch('/api/banks', { cache: 'no-store' }).catch(() => null)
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
            if (purRes && purRes.ok) {
                const purJson = await purRes.json()
                if (Array.isArray(purJson)) setPurchasesList(purJson)
            }
            if (banksRes && banksRes.ok) {
                const banksJson = await banksRes.json()
                if (banksJson && Array.isArray(banksJson.companyBanks) && banksJson.companyBanks.length > 0) {
                    setCompanyBanks(banksJson.companyBanks)
                }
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

    const buildTripFieldsFromPurchase = (p: PurchaseOption) => {
        const supName = p.supplierRel?.name || p.supplier || 'المصنع / المورد'
        const companyPart =
            p.supplierRel?.company && p.supplierRel.company.trim() && p.supplierRel.company.trim() !== supName.trim()
                ? ` — ${p.supplierRel.company.trim()}`
                : ''
        const addrPart = p.supplierRel?.address ? ` (${p.supplierRel.address.trim()})` : ''
        const originText = `${supName}${companyPart}${addrPart}`

        const invLabel = p.invoiceNumber || String(p.id)
        const itemsSummary =
            p.cargoSummary ||
            (p.items || [])
                .map(it => `${Number(it.quantity || 0).toLocaleString('en-US')} × ${it.product?.name || 'صنف'}`)
                .join(' + ')
        const cargoText = itemsSummary ? `فاتورة #${invLabel}: ${itemsSummary}` : `فاتورة مشتريات #${invLabel}`
        const tonsStr = p.calculatedWeightTons && p.calculatedWeightTons > 0 ? String(p.calculatedWeightTons) : ''
        const targetBranchId = p.branchId ? String(p.branchId) : ''
        const targetBranchObj = branches.find(b => String(b.id) === targetBranchId)
        const targetBranchName = p.branch?.name || targetBranchObj?.name || ''

        return {
            purchaseId: String(p.id),
            origin: originText,
            cargoDetails: cargoText,
            weightTons: tonsStr,
            destinationBranchId: targetBranchId,
            destinationName: targetBranchName
        }
    }

    const handleSelectPurchase = (pid: string) => {
        if (!pid) {
            setTripForm(prev => ({ ...prev, purchaseId: '' }))
            return
        }
        const found = purchasesList.find(p => String(p.id) === pid)
        if (!found) {
            setTripForm(prev => ({ ...prev, purchaseId: pid }))
            return
        }
        const auto = buildTripFieldsFromPurchase(found)
        setTripForm(prev => ({
            ...prev,
            purchaseId: auto.purchaseId,
            origin: auto.origin,
            cargoDetails: auto.cargoDetails,
            weightTons: auto.weightTons || prev.weightTons,
            destinationBranchId: auto.destinationBranchId || prev.destinationBranchId,
            destinationName: auto.destinationName || prev.destinationName
        }))
    }

    // Auto-open New Truck Trip modal if navigated from /purchases?purchaseId=...
    useEffect(() => {
        if (loading || purchasesList.length === 0) return
        const params = new URLSearchParams(window.location.search)
        const pid = params.get('purchaseId')
        if (!pid) return
        const match = purchasesList.find(p => String(p.id) === pid)
        if (!match) return
        const auto = buildTripFieldsFromPurchase(match)
        setEditingTrip(null)
        setAllowSplitShipment(false)
        setTripForm({
            plateNumber: '',
            truckType: 'تريلة (شاحنة كبيرة)',
            driverName: '',
            driverPhone: '',
            origin: auto.origin,
            destinationBranchId: auto.destinationBranchId || (branches[0]?.id ? String(branches[0].id) : ''),
            destinationName: auto.destinationName,
            purchaseId: auto.purchaseId,
            cargoDetails: auto.cargoDetails,
            weightTons: auto.weightTons,
            agreedFreightCost: '',
            departedAt: toLocalDateTimeInput(),
            arrivedAt: '',
            unloadedAt: '',
            status: 'IN_TRANSIT',
            notes: '',
            recordAsExpense: true
        })
        setInitialExpenseRows([makeExpenseDraft('FREIGHT', companyBanks[0]?.name || COMPANY_BANKS[0].name)])
        setShowTripModal(true)
        window.history.replaceState({}, '', '/logistics')
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, purchasesList])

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
                    t.purchase?.invoiceNumber || '',
                    t.purchase?.supplier || '',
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
        setAllowSplitShipment(false)
        setTripForm({
            plateNumber: '',
            truckType: 'تريلة (شاحنة كبيرة)',
            driverName: '',
            driverPhone: '',
            origin: 'المصنع / المستودع الرئيسي',
            destinationBranchId: branches[0]?.id ? String(branches[0].id) : '',
            destinationName: '',
            purchaseId: '',
            cargoDetails: '',
            weightTons: '',
            agreedFreightCost: '',
            departedAt: toLocalDateTimeInput(),
            arrivedAt: '',
            unloadedAt: '',
            status: 'IN_TRANSIT',
            notes: '',
            recordAsExpense: true
        })
        setInitialExpenseRows([makeExpenseDraft('FREIGHT', companyBanks[0]?.name || COMPANY_BANKS[0].name)])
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
            purchaseId: trip.purchaseId ? String(trip.purchaseId) : '',
            cargoDetails: trip.cargoDetails || '',
            weightTons: trip.weightTons ? String(trip.weightTons) : '',
            agreedFreightCost: trip.agreedFreightCost ? String(trip.agreedFreightCost) : '',
            departedAt: toLocalDateTimeInput(trip.departedAt),
            arrivedAt: trip.arrivedAt ? toLocalDateTimeInput(trip.arrivedAt) : '',
            unloadedAt: trip.unloadedAt ? toLocalDateTimeInput(trip.unloadedAt) : '',
            status: trip.status,
            notes: trip.notes || '',
            recordAsExpense: true
        })
        setInitialExpenseRows([makeExpenseDraft('FREIGHT', companyBanks[0]?.name || COMPANY_BANKS[0].name)])
        setShowTripModal(true)
    }

    const addInitialExpenseRow = (cat?: TruckPaymentCategory) => {
        const nextCat = cat || pickNextExpenseCategory(initialExpenseRows)
        setInitialExpenseRows(prev => [...prev, makeExpenseDraft(nextCat, companyBanks[0]?.name || COMPANY_BANKS[0].name)])
    }

    const updateInitialExpenseRow = (id: string, patch: Partial<TruckExpenseDraft>) => {
        setInitialExpenseRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
    }

    const removeInitialExpenseRow = (id: string) => {
        setInitialExpenseRows(prev => (prev.length <= 1 ? prev : prev.filter(r => r.id !== id)))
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
                purchaseId: tripForm.purchaseId ? parseInt(tripForm.purchaseId, 10) : null,
                allowSplitShipment,
                cargoDetails: tripForm.cargoDetails.trim() || null,
                weightTons: parseFloat(tripForm.weightTons || '0') || 0,
                agreedFreightCost: parseFloat(tripForm.agreedFreightCost || '0') || 0,
                departedAt: tripForm.departedAt || undefined,
                arrivedAt: tripForm.arrivedAt || null,
                unloadedAt: tripForm.unloadedAt || null,
                status: tripForm.status,
                notes: tripForm.notes.trim() || null
            }

            if (!editingTrip) {
                const validInit = initialExpenseRows
                    .filter(r => (parseFloat(r.amount) || 0) > 0)
                    .map(r => ({
                        category: r.category,
                        amount: parseFloat(r.amount),
                        paymentMethod: r.paymentMethod,
                        accountName: r.paymentMethod === 'BANK' ? r.accountName : null,
                        transferBank: r.paymentMethod === 'BANK' ? r.bankName : null,
                        bankName: r.paymentMethod === 'BANK' ? `${r.accountName} — عبر ${r.bankName}` : null,
                        bankRef: r.paymentMethod === 'BANK' ? r.bankRef.trim() || null : null,
                        paidAt: r.paidAt || undefined,
                        notes: r.notes.trim() || 'دفعة عند التحرك من المصنع',
                        recordAsExpense: tripForm.recordAsExpense
                    }))
                if (validInit.length > 0) {
                    payload.initialPayments = validInit
                }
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
        setPayRecipientName(trip.driverName)
        setPayRecordAsExpense(true)
        setPayRows([makeExpenseDraft(defaultCat, companyBanks[0]?.name || COMPANY_BANKS[0].name)])
    }

    const addPayRow = (cat?: TruckPaymentCategory) => {
        const nextCat = cat || pickNextExpenseCategory(payRows)
        setPayRows(prev => [...prev, makeExpenseDraft(nextCat, companyBanks[0]?.name || COMPANY_BANKS[0].name)])
    }

    const updatePayRow = (id: string, patch: Partial<TruckExpenseDraft>) => {
        setPayRows(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)))
    }

    const removePayRow = (id: string) => {
        setPayRows(prev => (prev.length <= 1 ? prev : prev.filter(r => r.id !== id)))
    }

    const handleSavePayment = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!paymentTrip) return
        const validRows = payRows
            .filter(r => (parseFloat(r.amount) || 0) > 0)
            .map(r => ({
                category: r.category,
                amount: parseFloat(r.amount),
                paymentMethod: r.paymentMethod,
                accountName: r.paymentMethod === 'BANK' ? r.accountName : null,
                transferBank: r.paymentMethod === 'BANK' ? r.bankName : null,
                bankName: r.paymentMethod === 'BANK' ? `${r.accountName} — عبر ${r.bankName}` : null,
                bankRef: r.paymentMethod === 'BANK' ? r.bankRef.trim() || null : null,
                recipientName: payRecipientName.trim() || paymentTrip.driverName,
                paidAt: r.paidAt || undefined,
                notes: r.notes.trim() || null,
                recordAsExpense: payRecordAsExpense
            }))

        if (validRows.length === 0) return alert('يرجى إدخال مبلغ صحيح أكبر من صفر لبند واحد على الأقل')

        setSavingPayment(true)
        try {
            const res = await fetch(`/api/logistics/${paymentTrip.id}/payments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    payments: validRows,
                    recipientName: payRecipientName.trim() || paymentTrip.driverName,
                    recordAsExpense: payRecordAsExpense
                })
            })
            const data = await res.json()
            if (res.ok) {
                setPaymentTrip(null)
                if (statementTrip?.id === data.id) setStatementTrip(data)
                await loadData()
            } else {
                alert(data.error || 'فشل تسجيل المصروفات')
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
        <WorkspaceShell printable>
            <div className="flex-1 min-h-0 flex flex-col gap-2 print:hidden">
                {/* Compact Logistics Header Bar */}
                <section className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                            <Truck size={16} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                                إدارة العربات، الترحيل، ومستحقات السائقين
                            </h1>
                            <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                                متابعة حركة العربات من المصنع حتى الوصول والتفريغ، ودفعات السائقين (ترحيل، ميزان، وقود، إذن دخول، نثرية)
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button onClick={loadData} variant="secondary" size="sm" className="h-8 text-xs px-2.5">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </Button>
                        <Button onClick={openNewTripModal} variant="primary" size="sm" className="h-8 text-xs px-3">
                            <Plus size={13} />
                            <span>تسجيل تحرك عربة</span>
                        </Button>
                    </div>
                </section>

                {/* Compact 4-Card Logistics KPI Strip */}
                <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="bg-amber-50/40 px-3 py-2 rounded-xl border border-amber-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-amber-800 block">عربات في الطريق / التحميل</span>
                            <div className="flex items-baseline gap-2">
                                <span className="text-base font-black font-mono text-amber-900">{((summary?.inTransitCount || 0) + (summary?.loadingCount || 0)).toLocaleString()}</span>
                                <span className="text-[10px] font-bold text-blue-700">وصلت: {summary?.arrivedCount || 0}</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-amber-100 text-amber-700 rounded-lg shrink-0"><Truck size={15} /></div>
                    </div>

                    <div className="bg-emerald-50/40 px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-emerald-800 block">استلمه السائقون</span>
                            <div className="text-base font-black font-mono text-emerald-800 truncate">
                                {(summary?.totalPaidToDriversSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-emerald-600">ج.س</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg shrink-0"><Wallet size={15} /></div>
                    </div>

                    <div className="bg-rose-50/40 px-3 py-2 rounded-xl border border-rose-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-rose-700 block">متبقي للسائقين</span>
                            <div className="text-base font-black font-mono text-rose-700 truncate">
                                {(summary?.totalRemainingFreightSDG || 0).toLocaleString()} <span className="text-[10px] font-sans text-rose-400">ج.س</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-rose-100 text-rose-600 rounded-lg shrink-0"><AlertCircle size={15} /></div>
                    </div>

                    <div className="bg-purple-50/40 px-3 py-2 rounded-xl border border-purple-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-purple-800 block">وقود وميزان</span>
                            <div className="flex items-center gap-2 text-[11px] font-mono font-black mt-0.5">
                                <span className="text-amber-800">وقود: {(summary?.totalFuelSDG || 0).toLocaleString()}</span>
                                <span className="text-slate-300">•</span>
                                <span className="text-purple-800">ميزان: {(summary?.totalWeighbridgeSDG || 0).toLocaleString()}</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-purple-100 text-purple-700 rounded-lg shrink-0"><Fuel size={15} /></div>
                    </div>
                </section>

                {/* Unified Compact Search + Branch + Date + Status Bar */}
                <section className="shrink-0 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                placeholder="بحث برقم اللوحة، السائق، الهاتف، الحمولة، أو رقم الرحلة..."
                                className="w-full h-8 pr-8 pl-7 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-xs font-bold outline-none focus:border-blue-500"
                            />
                            {searchTerm && (
                                <button type="button" onClick={() => setSearchTerm('')} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                                    <X size={13} />
                                </button>
                            )}
                        </div>

                        <select
                            value={branchFilter}
                            onChange={e => setBranchFilter(e.target.value)}
                            className="h-8 px-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 outline-none"
                        >
                            <option value="ALL">كل الوجهات</option>
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>

                        <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-0.5">
                            {[
                                { id: 'ALL', label: 'الكل' },
                                { id: 'MONTH', label: 'الشهر' },
                                { id: 'TODAY', label: 'اليوم' }
                            ].map(p => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setDatePreset(p.id as any)}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${datePreset === p.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    {p.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                        {statusTabs.map(tab => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all border ${
                                    statusFilter === tab.id ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span className={`px-1 rounded-full text-[10px] font-mono ${statusFilter === tab.id ? 'bg-white/20 text-white' : 'bg-white text-slate-700'}`}>{tab.count}</span>
                            </button>
                        ))}
                    </div>
                </section>

                {/* Bounded Scrollable Truck Trips Feed */}
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2.5 pb-1">
                    {loading ? (
                        <div className="h-full flex flex-col items-center justify-center py-12 gap-2 text-slate-400 font-bold text-xs">
                            <Loader2 size={28} className="animate-spin text-indigo-600" />
                            <span>جاري تحميل حركة العربات والدعم اللوجستي...</span>
                        </div>
                    ) : filteredTrips.length === 0 ? (
                        <Card noPadding className="p-10 text-center bg-white border border-slate-200 rounded-xl space-y-2">
                            <Truck size={40} className="mx-auto text-slate-300" />
                            <h3 className="text-sm font-black text-slate-800">لا توجد رحلات عربات مسجلة مطابقة للفلتر</h3>
                            <p className="text-xs text-slate-500">ابدأ بتسجيل أول عربة متحركة من المصنع لتتبع وصولها وتفريغها والمبالغ المستلمة للسائق</p>
                            <Button onClick={openNewTripModal} variant="primary" size="sm" className="mx-auto text-xs mt-1">
                                <Plus size={14} /><span>تسجيل تحرك عربة جديدة</span>
                            </Button>
                        </Card>
                    ) : (
                        filteredTrips.map(trip => {
                            const statusMeta = TRUCK_STATUS_META[trip.status] || TRUCK_STATUS_META.IN_TRANSIT
                            const fin = trip.financials
                            const destLabel = trip.destinationBranch?.name || trip.destinationName || 'غير محدد'
                            const isBusy = busyTripId === trip.id

                            return (
                                <Card key={trip.id} noPadding className="p-3 bg-white border border-slate-200 hover:border-indigo-300 rounded-xl shadow-2xs space-y-2.5">
                                    {/* Top Row */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono font-black text-xs bg-slate-900 text-white px-2 py-0.5 rounded-md">رحلة #{trip.tripNumber}</span>
                                            <span className="font-mono font-black text-xs bg-amber-100 text-amber-950 border border-amber-300 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                                <Truck size={13} className="text-amber-700" /><span>{trip.plateNumber}</span>
                                            </span>
                                            {trip.truckType && <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">{trip.truckType}</span>}
                                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${statusMeta.badgeClass}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} /><span>{statusMeta.label}</span>
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
                                            <span className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md">
                                                <User size={12} className="text-indigo-600" /><span>{trip.driverName}</span>
                                            </span>
                                            {trip.driverPhone && (
                                                <a href={`tel:${trip.driverPhone}`} dir="ltr" className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-mono hover:bg-emerald-100">
                                                    <Phone size={11} /><span>{trip.driverPhone}</span>
                                                </a>
                                            )}
                                        </div>
                                    </div>

                                    {/* Middle Row: Route + 3-Step Timeline */}
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-stretch">
                                        <div className="lg:col-span-5 bg-slate-50 border border-slate-200/80 rounded-lg p-2 space-y-1">
                                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 flex-wrap">
                                                <span className="bg-white border border-slate-200 px-1.5 py-0.2 rounded">{trip.origin}</span>
                                                <ArrowLeft size={12} className="text-indigo-600 shrink-0" />
                                                <span className="bg-indigo-50 text-indigo-900 border border-indigo-200 px-1.5 py-0.2 rounded inline-flex items-center gap-0.5">
                                                    <MapPin size={10} /><span>{destLabel}</span>
                                                </span>
                                                {trip.purchase && (
                                                    <Link href="/purchases" className="bg-purple-100 text-purple-900 border border-purple-300 px-1.5 py-0.2 rounded font-mono text-[10.5px] hover:bg-purple-200">
                                                        فاتورة #{trip.purchase.invoiceNumber || trip.purchase.id}
                                                    </Link>
                                                )}
                                                {trip.weightTons > 0 && <span className="bg-slate-200 text-slate-800 px-1.5 py-0.2 rounded font-mono text-[10.5px]">{trip.weightTons} طن</span>}
                                                {(trip as any).costPerTonSDG > 0 && <span className="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.2 rounded font-mono text-[10.5px]">الطن: {Number((trip as any).costPerTonSDG).toLocaleString()}</span>}
                                                {(trip as any).goodsReceipts?.length > 0 && (
                                                    <Link href="/goods-receipts" className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-1.5 py-0.2 rounded text-[10.5px] hover:bg-emerald-200">
                                                        وارد #{(trip as any).goodsReceipts[0].receiptNumber}
                                                    </Link>
                                                )}
                                            </div>
                                            {trip.cargoDetails && <p className="text-[11px] font-semibold text-slate-700 truncate">الحمولة: {trip.cargoDetails}</p>}
                                        </div>

                                        <div className="lg:col-span-7 grid grid-cols-3 gap-2">
                                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 flex flex-col justify-between">
                                                <span className="text-[10px] font-bold text-emerald-900">1. التحرك من المصنع</span>
                                                <div className="font-mono font-bold text-[11px] text-emerald-950 mt-0.5">{formatDateTimeAr(trip.departedAt)}</div>
                                            </div>

                                            <div className={`rounded-lg border px-2.5 py-1.5 flex flex-col justify-between ${trip.arrivedAt ? 'border-blue-200 bg-blue-50/70' : 'border-dashed border-slate-300 bg-slate-50/70'}`}>
                                                <span className="text-[10px] font-bold text-blue-900">2. الوصول</span>
                                                {trip.arrivedAt ? (
                                                    <div className="font-mono font-bold text-[11px] text-blue-950 mt-0.5">{formatDateTimeAr(trip.arrivedAt)}</div>
                                                ) : (
                                                    <button type="button" disabled={isBusy} onClick={() => handleQuickAction(trip, 'MARK_ARRIVED')} className="mt-0.5 w-full py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10.5px] font-bold disabled:opacity-50">
                                                        تسجيل الوصول
                                                    </button>
                                                )}
                                            </div>

                                            <div className={`rounded-lg border px-2.5 py-1.5 flex flex-col justify-between ${trip.unloadedAt ? 'border-indigo-200 bg-indigo-50/70' : 'border-dashed border-slate-300 bg-slate-50/70'}`}>
                                                <span className="text-[10px] font-bold text-indigo-900">3. التفريغ</span>
                                                {trip.unloadedAt ? (
                                                    <div className="font-mono font-bold text-[11px] text-indigo-950 mt-0.5">{formatDateTimeAr(trip.unloadedAt)}</div>
                                                ) : (
                                                    <button type="button" disabled={isBusy} onClick={() => handleQuickAction(trip, 'MARK_UNLOADED')} className="mt-0.5 w-full py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10.5px] font-bold disabled:opacity-50">
                                                        تسجيل التفريغ
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bottom Row: Financials + Actions */}
                                    <div className="bg-slate-50/90 border border-slate-200 rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                            <span className="bg-white border border-slate-200 rounded px-2 py-0.5 font-mono font-bold">النولون: {fin.agreedFreightSDG.toLocaleString()}</span>
                                            <span className="bg-white border border-blue-200 rounded px-2 py-0.5 font-mono font-bold text-blue-900">مخصوم: {(fin.deductedFromFreightSDG ?? fin.paidFreightSDG).toLocaleString()}</span>
                                            <span className={`border rounded px-2 py-0.5 font-mono font-bold ${fin.remainingFreightSDG > 0 ? 'bg-rose-50 border-rose-300 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                                                متبقي: {fin.remainingFreightSDG > 0 ? fin.remainingFreightSDG.toLocaleString() : '0 (خالص)'}
                                            </span>
                                            <span className="bg-white border border-emerald-300 rounded px-2 py-0.5 font-mono font-bold text-emerald-900">استلم: {fin.totalPaidToDriverSDG.toLocaleString()} ({fin.paymentsCount})</span>
                                            {fin.weighbridgeSDG > 0 && <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-mono text-[10px] font-bold">ميزان: {fin.weighbridgeSDG.toLocaleString()}</span>}
                                            {fin.fuelSDG > 0 && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-bold">وقود: {fin.fuelSDG.toLocaleString()}</span>}
                                            {fin.allowanceSDG > 0 && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono text-[10px] font-bold">نثرية: {fin.allowanceSDG.toLocaleString()}</span>}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1 shrink-0">
                                            {(trip as any).goodsReceipts?.length > 0 ? (
                                                <Link
                                                    href="/goods-receipts"
                                                    className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-black inline-flex items-center gap-1"
                                                    title="تم استلام هذه الرحلة مسبقاً بالمخزن"
                                                >
                                                    <CheckCircle2 size={12} /><span>تم الاستلام (#{(trip as any).goodsReceipts[0]?.receiptNumber})</span>
                                                </Link>
                                            ) : trip.purchase?.receiptStatus === 'RECEIVED' ? (
                                                <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-black inline-flex items-center gap-1">
                                                    <CheckCircle2 size={12} /><span>فاتورة مستلمة</span>
                                                </span>
                                            ) : (
                                                <Link
                                                    href={trip.purchaseId ? `/goods-receipts?truckTripId=${trip.id}&purchaseId=${trip.purchaseId}` : `/goods-receipts?truckTripId=${trip.id}`}
                                                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                                >
                                                    <PackageCheck size={12} /><span>وارد مستلم</span>
                                                </Link>
                                            )}
                                            <button type="button" onClick={() => openPaymentModal(trip, fin.remainingFreightSDG > 0 ? 'FREIGHT' : 'FUEL')} className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1">
                                                <Wallet size={12} /><span>صرف دفعة</span>
                                            </button>
                                            <button type="button" onClick={() => setStatementTrip(trip)} className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1">
                                                <FileText size={12} /><span>كشف</span>
                                            </button>
                                            <button type="button" onClick={() => openEditTripModal(trip)} title="تعديل" className="p-1 text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 bg-white"><Edit size={13} /></button>
                                            <button type="button" onClick={() => handleDeleteTrip(trip)} disabled={isBusy} title="حذف" className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg border border-slate-200 bg-white"><Trash2 size={13} /></button>
                                        </div>
                                    </div>
                                </Card>
                            )
                        })
                    )}
                </div>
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
                            {/* Optional Purchase Invoice Picker (Auto-fills Origin, Weight, Cargo, Destination — blocks already-received & duplicate dispatch!) */}
                            {(() => {
                                const openPurchases = purchasesList.filter(p => {
                                    if (editingTrip && String(editingTrip.purchaseId || '') === String(p.id)) return true
                                    const rem = p.remainingTotalQty ?? ((p.orderedTotalQty ?? 1) - (p.receivedTotalQty ?? 0) - (p.scrapTotalQty ?? 0))
                                    return p.receiptStatus !== 'RECEIVED' && rem > 0
                                })
                                const undispatched = openPurchases.filter(p => !(p.truckTrips && p.truckTrips.length > 0))
                                const alreadyDispatched = openPurchases.filter(p => p.truckTrips && p.truckTrips.length > 0)

                                return (
                                    <div className="bg-purple-50/80 border border-purple-300 rounded-xl p-3 space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <label className="font-black text-purple-950 flex items-center gap-1.5">
                                                <FileText size={14} className="text-purple-700" />
                                                <span>ربط بفاتورة مشتريات (تعبئة تلقائية للحقول)</span>
                                            </label>
                                            {tripForm.purchaseId && (
                                                <span className="text-[10.5px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                                                    ✓ تمت التعبئة التلقائية — يمكنك تعديل أي حقل بحرية
                                                </span>
                                            )}
                                        </div>
                                        <select
                                            value={tripForm.purchaseId}
                                            onChange={e => handleSelectPurchase(e.target.value)}
                                            className="w-full h-9 px-2.5 bg-white border border-purple-300 rounded-lg font-bold text-slate-900 outline-none focus:border-purple-600"
                                        >
                                            <option value="">-- بدون ربط بفاتورة مشتريات (تسجيل يدوي حر) --</option>
                                            {undispatched.length > 0 && (
                                                <optgroup label="فواتير جاهزة للشحن (لم تُشحن بعد)">
                                                    {undispatched.map(p => (
                                                        <option key={p.id} value={p.id}>
                                                            فاتورة #{p.invoiceNumber || p.id} — {p.supplier || 'مورد عام'}
                                                            {p.calculatedWeightTons && p.calculatedWeightTons > 0 ? ` — ${p.calculatedWeightTons} طن` : ''}
                                                            {p.items?.length ? ` (${p.items.length} أصناف)` : ''}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            )}
                                            {alreadyDispatched.length > 0 && (
                                                <optgroup label={allowSplitShipment ? 'فواتير مشحونة جزئياً (تقسيم على أكثر من عربة)' : 'فواتير مشحونة مسبقاً (مقفلة لمنع التكرار)'}>
                                                    {alreadyDispatched.map(p => {
                                                        const isOwn = editingTrip && String(editingTrip.purchaseId || '') === String(p.id)
                                                        return (
                                                            <option key={p.id} value={p.id} disabled={!allowSplitShipment && !isOwn}>
                                                                فاتورة #{p.invoiceNumber || p.id} — {p.supplier || 'مورد عام'} [مشحونة: رحلة #{p.truckTrips?.[0]?.tripNumber}]
                                                            </option>
                                                        )
                                                    })}
                                                </optgroup>
                                            )}
                                        </select>
                                        {alreadyDispatched.length > 0 && !editingTrip && (
                                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-purple-900 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={allowSplitShipment}
                                                    onChange={e => setAllowSplitShipment(e.target.checked)}
                                                    className="rounded text-purple-600"
                                                />
                                                <span>السماح بتقسيم فاتورة واحدة على أكثر من عربة (لشحنات الفواتير الكبيرة فقط)</span>
                                            </label>
                                        )}
                                    </div>
                                )
                            })()}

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
                                            placeholder="مثال: الفرع 1 أو اسم العميل..."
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

                            {/* Optional Initial Multi-Expense Payments on Departure (Creation only) */}
                            {!editingTrip && (() => {
                                const initValid = initialExpenseRows.filter(r => (parseFloat(r.amount) || 0) > 0)
                                const initTotalSDG = Math.round(initValid.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0))
                                const initAllowanceSDG = Math.round(initValid.filter(r => r.category === 'ALLOWANCE').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0))
                                const initDeductedSDG = initTotalSDG - initAllowanceSDG
                                const agreedNum = Math.round(parseFloat(tripForm.agreedFreightCost || '0') || 0)
                                const projectedRem = agreedNum > 0 ? Math.max(0, agreedNum - initDeductedSDG) : 0

                                return (
                                    <div className="bg-emerald-50/70 border border-emerald-300 p-3.5 rounded-xl space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="font-black text-emerald-950 block">
                                                    دفعات ومصروفات السائق عند التحرك ({initialExpenseRows.length}) — اختياري
                                                </span>
                                                <span className="text-[10px] font-bold text-emerald-800">
                                                    يمكنك تسجيل أكثر من بند معاً (نولون + وقود + ميزان + إذن دخول + نثرية...) في نفس الجلسة
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => addInitialExpenseRow()}
                                                className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-2xs"
                                            >
                                                <Plus size={13} />
                                                <span>إضافة منصرف آخر</span>
                                            </button>
                                        </div>

                                        <div className="space-y-2">
                                            {initialExpenseRows.map((row, idx) => (
                                                <div key={row.id} className="bg-white border border-emerald-200 rounded-xl p-2.5 space-y-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-mono text-[10px] font-bold">
                                                            بند #{idx + 1}
                                                        </span>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${row.category === 'ALLOWANCE' ? 'bg-amber-100 text-amber-900' : 'bg-blue-50 text-blue-800'}`}>
                                                                {row.category === 'ALLOWANCE' ? 'خارج النولون (نثريات)' : 'يُخصم من النولون'}
                                                            </span>
                                                            {initialExpenseRows.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeInitialExpenseRow(row.id)}
                                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                                                    title="حذف البند"
                                                                >
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                        <div className="sm:col-span-4">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">البند</label>
                                                            <select
                                                                value={row.category}
                                                                onChange={e => updateInitialExpenseRow(row.id, { category: e.target.value as TruckPaymentCategory })}
                                                                className="w-full h-9 px-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg font-bold outline-none"
                                                            >
                                                                {TRUCK_PAYMENT_CATEGORIES.map(c => (
                                                                    <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <div className="sm:col-span-3">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">المبلغ (ج.س)</label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={row.amount}
                                                                onChange={e => updateInitialExpenseRow(row.id, { amount: e.target.value })}
                                                                placeholder="0"
                                                                className="w-full h-9 px-2.5 bg-white border border-emerald-300 rounded-lg font-mono font-black text-emerald-800 outline-none"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-2">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">الوسيلة</label>
                                                            <select
                                                                value={row.paymentMethod}
                                                                onChange={e => updateInitialExpenseRow(row.id, { paymentMethod: e.target.value as 'CASH' | 'BANK' })}
                                                                className="w-full h-9 px-1.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg font-bold outline-none"
                                                            >
                                                                <option value="CASH">كاش</option>
                                                                <option value="BANK">بنكك</option>
                                                            </select>
                                                        </div>
                                                        <div className="sm:col-span-3">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">ملاحظة (اختياري)</label>
                                                            <input
                                                                type="text"
                                                                value={row.notes}
                                                                onChange={e => updateInitialExpenseRow(row.id, { notes: e.target.value })}
                                                                placeholder="بيان مختصر..."
                                                                className="w-full h-9 px-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg font-bold outline-none"
                                                            />
                                                        </div>
                                                    </div>

                                                    {row.paymentMethod === 'BANK' && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-blue-50 border border-blue-200 p-2 rounded-lg">
                                                            <div>
                                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">خصماً من حسابنا</label>
                                                                <select
                                                                    value={row.accountName}
                                                                    onChange={e => updateInitialExpenseRow(row.id, { accountName: e.target.value })}
                                                                    className="w-full h-8 px-2 bg-white border border-blue-300 rounded-lg font-extrabold text-blue-950 outline-none"
                                                                >
                                                                    {companyBanks.map(b => (
                                                                        <option key={b.key} value={b.name}>{b.name}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">عبر البنك / التطبيق</label>
                                                                <select
                                                                    value={row.bankName}
                                                                    onChange={e => updateInitialExpenseRow(row.id, { bankName: e.target.value })}
                                                                    className="w-full h-8 px-2 bg-white border border-blue-200 rounded-lg font-bold outline-none"
                                                                >
                                                                    {COMMERCIAL_BANKS.map(b => (
                                                                        <option key={b} value={b}>{b}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">رقم الإشعار</label>
                                                                <input
                                                                    type="text"
                                                                    value={row.bankRef}
                                                                    onChange={e => updateInitialExpenseRow(row.id, { bankRef: e.target.value })}
                                                                    placeholder="04821"
                                                                    className="w-full h-8 px-2 bg-white border border-blue-200 rounded-lg font-mono font-black outline-none"
                                                                />
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>

                                        {initTotalSDG > 0 && (
                                            <div className="bg-white border border-emerald-300 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-black">
                                                <span className="text-slate-800">
                                                    إجمالي الصرف ({initValid.length} {initValid.length > 1 ? 'بنود' : 'بند'}): <span className="font-mono text-emerald-700">{initTotalSDG.toLocaleString()} ج.س</span>
                                                </span>
                                                <span className="text-blue-900">
                                                    مخصوم من النولون: <span className="font-mono">{initDeductedSDG.toLocaleString()}</span>
                                                </span>
                                                {agreedNum > 0 && (
                                                    <span className="text-rose-700">
                                                        المتبقي للسائق: <span className="font-mono">{projectedRem.toLocaleString()} ج.س</span>
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        <label className="flex items-center gap-2 text-[11px] font-bold text-emerald-900 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={tripForm.recordAsExpense}
                                                onChange={e => setTripForm(p => ({ ...p, recordAsExpense: e.target.checked }))}
                                                className="rounded text-emerald-600"
                                            />
                                            <span>قيد جميع البنود تلقائياً في منصرفات الفرع ودفتر الأستاذ (عتالة وترحيل / النثريات)</span>
                                        </label>
                                    </div>
                                )
                            })()}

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

            {/* 2. DRIVER MULTI-EXPENSE PAYMENT MODAL (Batch 1..N expenses in ONE session!) */}
            {paymentTrip && (() => {
                const validPayRows = payRows.filter(r => (parseFloat(r.amount) || 0) > 0)
                const totalSessionSDG = Math.round(validPayRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0))
                const sessionAllowanceSDG = Math.round(
                    validPayRows.filter(r => r.category === 'ALLOWANCE').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0)
                )
                const sessionDeductedSDG = totalSessionSDG - sessionAllowanceSDG
                const remainingAfterSessionSDG = Math.max(0, paymentTrip.financials.remainingFreightSDG - sessionDeductedSDG)

                return (
                    <div
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-[70] flex items-center justify-center p-2 sm:p-4 print:hidden animate-fade-in"
                        onClick={() => { if (!savingPayment) setPaymentTrip(null) }}
                    >
                        <div
                            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col border border-slate-200"
                            onClick={e => e.stopPropagation()}
                        >
                            <div className="bg-emerald-900 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-emerald-400 shrink-0">
                                <div>
                                    <h3 className="font-black text-sm sm:text-base">
                                        صرف دفعات ومصروفات للسائق — رحلة #{paymentTrip.tripNumber} ({paymentTrip.plateNumber})
                                    </h3>
                                    <p className="text-[11px] text-emerald-200 font-bold">
                                        السائق: {paymentTrip.driverName} • النولون: {paymentTrip.financials.agreedFreightSDG.toLocaleString()} • المتبقي الحالي: {paymentTrip.financials.remainingFreightSDG.toLocaleString()} ج.س
                                    </p>
                                </div>
                                <button onClick={() => setPaymentTrip(null)} className="text-emerald-200 hover:text-white p-1">
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleSavePayment} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
                                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
                                    {/* Quick-add bar for multiple expenses in one session */}
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[11px] font-black text-slate-700 ml-1">إضافة سريعة:</span>
                                            {([
                                                { key: 'FREIGHT', label: '+ نولون' },
                                                { key: 'FUEL', label: '+ وقود' },
                                                { key: 'WEIGHBRIDGE', label: '+ ميزان' },
                                                { key: 'ENTRY_PERMIT', label: '+ إذن دخول' },
                                                { key: 'UNLOADING', label: '+ عتالة' },
                                                { key: 'ALLOWANCE', label: '+ نثرية' }
                                            ] as Array<{ key: TruckPaymentCategory; label: string }>).map(chip => (
                                                <button
                                                    key={chip.key}
                                                    type="button"
                                                    onClick={() => addPayRow(chip.key)}
                                                    className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-600 hover:text-white text-slate-800 border border-slate-300 text-[10.5px] font-extrabold transition-colors"
                                                >
                                                    {chip.label}
                                                </button>
                                            ))}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => addPayRow()}
                                            className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                                        >
                                            <Plus size={13} />
                                            <span>إضافة منصرف آخر</span>
                                        </button>
                                    </div>

                                    {/* Multi-Expense Rows */}
                                    <div className="space-y-2.5">
                                        {payRows.map((row, idx) => {
                                            const otherDeducted = Math.round(
                                                payRows
                                                    .filter(r => r.id !== row.id && r.category !== 'ALLOWANCE')
                                                    .reduce((s, r) => s + (parseFloat(r.amount) || 0), 0)
                                            )
                                            const remForThisRow = Math.max(0, paymentTrip.financials.remainingFreightSDG - otherDeducted)

                                            return (
                                                <div
                                                    key={row.id}
                                                    className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-3 space-y-2"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="px-2 py-0.5 rounded-md bg-emerald-800 text-white font-mono text-[10.5px] font-bold">
                                                                منصرف #{idx + 1}
                                                            </span>
                                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${row.category === 'ALLOWANCE' ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'bg-blue-50 text-blue-900 border border-blue-200'}`}>
                                                                {row.category === 'ALLOWANCE' ? 'خارج النولون (بند النثريات)' : 'يُخصم من متبقي السائق'}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5">
                                                            {row.category !== 'ALLOWANCE' && remForThisRow > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updatePayRow(row.id, { amount: String(remForThisRow) })}
                                                                    className="text-[10.5px] font-black text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md"
                                                                >
                                                                    تصفية المتبقي ({remForThisRow.toLocaleString()})
                                                                </button>
                                                            )}
                                                            {payRows.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removePayRow(row.id)}
                                                                    className="p-1 text-rose-600 hover:bg-rose-100 rounded-md"
                                                                    title="حذف هذا البند"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                        <div className="sm:col-span-4">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">نوع المصروف *</label>
                                                            <select
                                                                value={row.category}
                                                                onChange={e => updatePayRow(row.id, { category: e.target.value as TruckPaymentCategory })}
                                                                className="w-full h-9 px-2 bg-white border border-slate-300 rounded-lg font-bold outline-none focus:border-emerald-600"
                                                            >
                                                                {TRUCK_PAYMENT_CATEGORIES.map(c => (
                                                                    <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <div className="sm:col-span-4">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">المبلغ (ج.س) *</label>
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                required
                                                                autoFocus={idx === 0}
                                                                value={row.amount}
                                                                onChange={e => updatePayRow(row.id, { amount: e.target.value })}
                                                                placeholder="0"
                                                                className="w-full h-9 px-3 bg-white border-2 border-emerald-300 focus:border-emerald-600 rounded-lg font-mono font-black text-sm text-emerald-800 outline-none"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-4">
                                                            <label className="text-[10px] font-bold text-slate-600 block mb-0.5">وسيلة الصرف</label>
                                                            <div className="grid grid-cols-2 gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updatePayRow(row.id, { paymentMethod: 'CASH' })}
                                                                    className={`h-9 rounded-lg font-black border flex items-center justify-center gap-1 ${
                                                                        row.paymentMethod === 'CASH'
                                                                            ? 'bg-emerald-600 text-white border-emerald-700'
                                                                            : 'bg-white text-slate-700 border-slate-300'
                                                                    }`}
                                                                >
                                                                    <Banknote size={13} />
                                                                    <span>كاش</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updatePayRow(row.id, { paymentMethod: 'BANK' })}
                                                                    className={`h-9 rounded-lg font-black border flex items-center justify-center gap-1 ${
                                                                        row.paymentMethod === 'BANK'
                                                                            ? 'bg-blue-600 text-white border-blue-700'
                                                                            : 'bg-white text-slate-700 border-slate-300'
                                                                    }`}
                                                                >
                                                                    <Building2 size={13} />
                                                                    <span>بنك</span>
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {row.paymentMethod === 'BANK' && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-blue-50 border border-blue-200 p-2 rounded-lg">
                                                            <div>
                                                                <label className="text-[10px] font-bold text-blue-900 block mb-0.5">خصماً من حسابنا</label>
                                                                <select
                                                                    value={row.accountName}
                                                                    onChange={e => updatePayRow(row.id, { accountName: e.target.value })}
                                                                    className="w-full h-8 px-2 bg-white border border-blue-300 rounded-lg font-extrabold text-blue-950 outline-none"
                                                                >
                                                                    {companyBanks.map(b => (
                                                                        <option key={b.key} value={b.name}>{b.name}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">عبر البنك / التطبيق</label>
                                                                <select
                                                                    value={row.bankName}
                                                                    onChange={e => updatePayRow(row.id, { bankName: e.target.value })}
                                                                    className="w-full h-8 px-2 bg-white border border-blue-200 rounded-lg font-bold outline-none"
                                                                >
                                                                    {COMMERCIAL_BANKS.map(b => (
                                                                        <option key={b} value={b}>{b}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div>
                                                                <label className="text-[10px] font-bold text-slate-600 block mb-0.5">رقم الإشعار</label>
                                                                <input
                                                                    type="text"
                                                                    value={row.bankRef}
                                                                    onChange={e => updatePayRow(row.id, { bankRef: e.target.value })}
                                                                    placeholder="آخر 5 أرقام"
                                                                    className="w-full h-8 px-2 bg-white border border-blue-200 rounded-lg font-mono font-black outline-none"
                                                                />
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                        <div className="sm:col-span-7">
                                                            <input
                                                                type="text"
                                                                value={row.notes}
                                                                onChange={e => updatePayRow(row.id, { notes: e.target.value })}
                                                                placeholder="ملاحظة / بيان مختصر لهذا البند (اختياري)..."
                                                                className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg font-bold outline-none focus:border-emerald-500"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-5">
                                                            <input
                                                                type="datetime-local"
                                                                value={row.paidAt}
                                                                onChange={e => updatePayRow(row.id, { paidAt: e.target.value })}
                                                                className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg font-mono font-bold outline-none"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {/* Shared Recipient + Live Summary + Auto-Expense Checkbox */}
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-1">
                                        <div className="sm:col-span-5">
                                            <label className="font-bold text-slate-700 block mb-1">اسم المستلم (السائق / المساعد)</label>
                                            <input
                                                type="text"
                                                value={payRecipientName}
                                                onChange={e => setPayRecipientName(e.target.value)}
                                                className="w-full h-9 px-3 bg-slate-50 border border-slate-300 rounded-lg font-bold outline-none"
                                            />
                                        </div>
                                        <div className="sm:col-span-7">
                                            <label className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 h-9 rounded-lg font-bold text-amber-950 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={payRecordAsExpense}
                                                    onChange={e => setPayRecordAsExpense(e.target.checked)}
                                                />
                                                <span className="truncate">قيد جميع البنود تلقائياً في المنصرفات ودفتر الأستاذ</span>
                                            </label>
                                        </div>
                                    </div>

                                    {/* Live Running Totals Bar */}
                                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <span className="text-[10.5px] font-bold text-emerald-900 block">
                                                إجمالي الجلسة ({validPayRows.length} {validPayRows.length > 1 ? 'بنود' : 'بند'})
                                            </span>
                                            <span className="text-base font-black font-mono text-slate-900">
                                                {totalSessionSDG.toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-600">ج.س</span>
                                            </span>
                                        </div>
                                        <div className="text-center">
                                            <span className="text-[10.5px] font-bold text-blue-900 block">مخصوم من النولون</span>
                                            <span className="text-sm font-black font-mono text-blue-800">{sessionDeductedSDG.toLocaleString()} ج.س</span>
                                            {sessionAllowanceSDG > 0 && (
                                                <span className="block text-[10px] font-bold text-amber-800">+ نثرية: {sessionAllowanceSDG.toLocaleString()}</span>
                                            )}
                                        </div>
                                        <div className="text-left">
                                            <span className="text-[10.5px] font-bold text-slate-600 block">المتبقي للسائق بعد الحفظ</span>
                                            <span className={`text-base font-black font-mono ${remainingAfterSessionSDG === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                {remainingAfterSessionSDG === 0 ? '0 (خالص)' : `${remainingAfterSessionSDG.toLocaleString()} ج.س`}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="shrink-0 px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex justify-end gap-2">
                                    <Button type="button" variant="outline" onClick={() => setPaymentTrip(null)} className="px-4 h-9 font-bold">
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={savingPayment || validPayRows.length === 0}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 h-9 font-black"
                                    >
                                        {savingPayment
                                            ? 'جاري التسجيل...'
                                            : validPayRows.length > 1
                                            ? `اعتماد صرف (${validPayRows.length} بنود) — ${totalSessionSDG.toLocaleString()} ج.س`
                                            : 'اعتماد صرف الدفعة للسائق'}
                                    </Button>
                                </div>
                            </form>
                        </div>
                    </div>
                )
            })()}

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
                                    تفاصيل الحمولة: {statementTrip.cargoDetails}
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
        </WorkspaceShell>
    )
}
