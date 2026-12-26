'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Plus,
    Eye,
    FileText,
    CheckCircle,
    Clock,
    CreditCard,
    Printer,
    Edit,
    Search,
    Download,
    Building2,
    RefreshCw,
    PackageCheck,
    RotateCcw,
    Layers,
    Trash2,
    Banknote,
    Landmark,
    Wallet,
    X,
    FileSpreadsheet
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useMemo, useCallback } from 'react'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'
import CreditPaymentModal from '@/components/CreditPaymentModal'

interface BankTransferRow {
    bank: string
    ref: string
    amount: number
    date?: string
    sender?: string
    recipient?: string
    destinationType?: string
    supplierName?: string
}

interface Sale {
    id: number
    invoiceNumber?: number
    customer: string
    customerId?: number | null
    total: number
    paidAmount?: number
    remainingAmount?: number
    surplusAmount?: number
    discount?: number
    currency?: string
    currencyRate?: number
    cashAmount?: number
    bankAmount?: number
    supplierTransferAmount?: number
    balanceAmount?: number
    creditPricingMode?: string
    remainingUSD?: number
    remainingAED?: number
    saleAedRate?: number
    liveValuation?: {
        mode: string
        isFloating: boolean
        liveRemainingSDG: number
        revaluationDiffSDG: number
        remainingUSD: number
        remainingAED?: number
    }
    status: string
    deliveryStatus?: string
    deliveredAt?: string
    deliveredBy?: string
    deliveryNotes?: string
    createdAt: string
    paymentMethod?: string
    bankName?: string | null
    bankRef?: string | null
    bankTransfers?: string | null
    bankSender?: string | null
    bankRecipient?: string | null
    branchId?: number
    branch?: { id: number; name: string }
    dispatchBranch?: { id: number; name: string }
    items: Array<{
        id: number
        productId: number
        quantity: number
        deliveredQuantity?: number
        price: number
        dispatchBranchId?: number | null
        dispatchBranch?: { id: number; name: string } | null
        product?: { id: number; name: string; thickness?: number; type?: string }
    }>
}

type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'ALL' | 'CUSTOM_RANGE'

function formatLocalYMD(d: Date): string {
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

function shiftLocalYMD(ymd: string, deltaDays: number): string {
    const [y, m, d] = ymd.split('-').map(Number)
    const dt = new Date(y, (m || 1) - 1, d || 1)
    dt.setDate(dt.getDate() + deltaDays)
    return formatLocalYMD(dt)
}

function normalizeSearchDigits(val: string): string {
    const arabic = '٠١٢٣٤٥٦٧٨٩'
    const eastern = '۰۱۲۳۴۵۶۷۸۹'
    let out = val || ''
    for (let i = 0; i < 10; i++) {
        out = out.replace(new RegExp(arabic[i], 'g'), String(i)).replace(new RegExp(eastern[i], 'g'), String(i))
    }
    return out
}

function extractBankRows(sale: Sale): BankTransferRow[] {
    if (sale.bankTransfers) {
        try {
            const parsed = JSON.parse(sale.bankTransfers)
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed
                    .filter((t: any) => t && (Number(t.amount) > 0 || t.ref || t.bank || t.bankName))
                    .map((t: any) => ({
                        bank: String(t.bank || t.bankName || sale.bankName || 'تحويل بنكي'),
                        ref: String(t.ref || t.bankRef || '-'),
                        amount: Number(t.amount) || 0,
                        date: t.date || t.receiptDate || sale.createdAt,
                        sender: t.sender || sale.bankSender || '',
                        recipient:
                            t.destinationType === 'SUPPLIER' && t.supplierName
                                ? `المورد: ${t.supplierName}`
                                : t.recipient || sale.bankRecipient || '',
                        destinationType: t.destinationType,
                        supplierName: t.supplierName
                    }))
            }
        } catch {}
    }
    if ((sale.bankAmount || 0) > 0 || sale.bankRef) {
        return [
            {
                bank: sale.bankName || 'تحويل بنكي',
                ref: sale.bankRef || '-',
                amount: Number(sale.bankAmount || 0),
                date: sale.createdAt,
                sender: sale.bankSender || '',
                recipient: sale.bankRecipient || ''
            }
        ]
    }
    return []
}

function formatPaymentLabel(sale: Sale): string {
    if (sale.status === 'QUOTATION') return 'عرض سعر'
    const pm = sale.paymentMethod || 'CASH'
    if (pm === 'CASH') return 'نقداً'
    if (pm === 'BANK') return 'بنكك'
    if (pm === 'CUSTOMER_BALANCE') return 'من الرصيد'
    if (pm === 'CREDIT') return 'آجل'
    if (pm === 'MULTIPLE') {
        const parts: string[] = []
        if ((sale.balanceAmount || 0) > 0) parts.push('رصيد')
        if ((sale.cashAmount || 0) > 0) parts.push('كاش')
        if ((sale.bankAmount || 0) > 0) parts.push('بنكك')
        return parts.length > 0 ? parts.join(' + ') : 'مجزأ'
    }
    return pm
}

export default function SalesMasterDetailWorkbench() {
    const getTodayLocal = () => formatLocalYMD(new Date())
    const getMonthStartLocal = () => {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
    }

    const [sales, setSales] = useState<Sale[]>([])
    const [loading, setLoading] = useState(true)
    const [activeSaleId, setActiveSaleId] = useState<number | null>(null)

    // Filter state (matching Oracle Forms Master-Detail Search Panel)
    const [tab, setTab] = useState<'ALL' | 'PAID' | 'CREDIT' | 'QUOTATION'>('ALL')
    const [deliveryTab, setDeliveryTab] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'DELIVERED'>('ALL')
    const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH')
    const [startDate, setStartDate] = useState<string>(getMonthStartLocal())
    const [endDate, setEndDate] = useState<string>(getTodayLocal())

    const [invoiceNumQuery, setInvoiceNumQuery] = useState('')
    const [searchTerm, setSearchTerm] = useState('')
    const [minAmount, setMinAmount] = useState('')
    const [maxAmount, setMaxAmount] = useState('')
    const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('ALL')
    const [customerFilter, setCustomerFilter] = useState<string>('')

    // Auth & Branch State
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL')
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [authReady, setAuthReady] = useState<boolean>(false)

    // Modals & Delete State
    const [paymentModalOpen, setPaymentModalOpen] = useState(false)
    const [paymentTargetSale, setPaymentTargetSale] = useState<Sale | null>(null)
    const [deliveryModalOpen, setDeliveryModalOpen] = useState(false)
    const [deliveryTargetSale, setDeliveryTargetSale] = useState<Sale | null>(null)
    const [deletingId, setDeletingId] = useState<number | null>(null)
    const [quickDeliverBusy, setQuickDeliverBusy] = useState<string | null>(null)

    useEffect(() => {
        Promise.all([
            fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
        ])
            .then(([userData, branchesData]) => {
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
            })
            .catch(() => setAuthReady(true))

        const params = new URLSearchParams(window.location.search)
        const cust = params.get('customer')
        if (cust) {
            setCustomerFilter(cust)
            setSearchTerm(cust)
            setDatePreset('ALL')
            setStartDate('')
            setEndDate('')
            setTab('ALL')
        }
    }, [])

    const setTodayPreset = () => {
        const t = getTodayLocal()
        setDatePreset('TODAY')
        setStartDate(t)
        setEndDate(t)
    }

    const setYesterdayPreset = () => {
        const y = shiftLocalYMD(getTodayLocal(), -1)
        setDatePreset('YESTERDAY')
        setStartDate(y)
        setEndDate(y)
    }

    const setThisWeekPreset = () => {
        const now = new Date()
        const diff = (now.getDay() + 1) % 7
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff)
        setDatePreset('THIS_WEEK')
        setStartDate(formatLocalYMD(start))
        setEndDate(getTodayLocal())
    }

    const setThisMonthPreset = () => {
        setDatePreset('THIS_MONTH')
        setStartDate(getMonthStartLocal())
        setEndDate(getTodayLocal())
    }

    const setAllTimePreset = () => {
        setDatePreset('ALL')
        setStartDate('')
        setEndDate('')
    }

    const resetAllFilters = () => {
        setInvoiceNumQuery('')
        setSearchTerm('')
        setMinAmount('')
        setMaxAmount('')
        setPaymentMethodFilter('ALL')
        setCustomerFilter('')
        setTab('ALL')
        setDeliveryTab('ALL')
        setThisMonthPreset()
        if (currentUser?.role === 'ADMIN') setSelectedBranchId('ALL')
    }

    const refreshSales = useCallback(() => {
        if (!authReady) return
        setLoading(true)
        const params = new URLSearchParams()
        params.set('status', 'ALL')
        if (datePreset !== 'ALL') {
            if (startDate) params.set('startDate', startDate)
            if (endDate) params.set('endDate', endDate)
        }
        if (customerFilter) params.set('customer', customerFilter)
        if (selectedBranchId) params.set('branchId', selectedBranchId)

        fetch(`/api/sales?${params.toString()}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                const list: Sale[] = Array.isArray(data) ? data : []
                setSales(list)
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }, [authReady, datePreset, startDate, endDate, customerFilter, selectedBranchId])

    useEffect(() => {
        refreshSales()
    }, [refreshSales])

    // Multi-criteria instant client filter (invoice #, customer/item/receipt, amount range, payment method)
    const criteriaMatchedSales = useMemo(() => {
        const invNumNorm = normalizeSearchDigits(invoiceNumQuery).replace(/^#/, '').trim()
        const rawTerm = normalizeSearchDigits(searchTerm).trim().toLowerCase()
        const minVal = minAmount.trim() !== '' ? parseFloat(minAmount) : null
        const maxVal = maxAmount.trim() !== '' ? parseFloat(maxAmount) : null

        return sales.filter(s => {
            if (invNumNorm) {
                const invStr = String(s.invoiceNumber || s.id)
                if (!invStr.includes(invNumNorm) && !String(s.id).includes(invNumNorm)) return false
            }

            if (rawTerm) {
                const custMatch = (s.customer || '').toLowerCase().includes(rawTerm)
                const branchMatch = (s.branch?.name || '').toLowerCase().includes(rawTerm)
                const itemMatch = s.items?.some(
                    it =>
                        (it.product?.name || '').toLowerCase().includes(rawTerm) ||
                        (it.dispatchBranch?.name || '').toLowerCase().includes(rawTerm)
                )
                const bankRefMatch = normalizeSearchDigits(s.bankRef || '').toLowerCase().includes(rawTerm)
                const bankJsonMatch = normalizeSearchDigits(s.bankTransfers || '').toLowerCase().includes(rawTerm)
                const bankNameMatch = (s.bankName || '').toLowerCase().includes(rawTerm)
                if (!custMatch && !branchMatch && !itemMatch && !bankRefMatch && !bankJsonMatch && !bankNameMatch) {
                    return false
                }
            }

            if (minVal !== null && !isNaN(minVal) && (s.total || 0) < minVal) return false
            if (maxVal !== null && !isNaN(maxVal) && (s.total || 0) > maxVal) return false

            if (paymentMethodFilter !== 'ALL') {
                if (paymentMethodFilter === 'CREDIT') {
                    if (s.status !== 'CREDIT') return false
                } else if (paymentMethodFilter === 'BANK') {
                    if (s.paymentMethod !== 'BANK' && (s.bankAmount || 0) <= 0) return false
                } else if (paymentMethodFilter === 'CASH') {
                    if (s.paymentMethod !== 'CASH' && (s.cashAmount || 0) <= 0) return false
                } else if (s.paymentMethod !== paymentMethodFilter) {
                    return false
                }
            }

            return true
        })
    }, [sales, invoiceNumQuery, searchTerm, minAmount, maxAmount, paymentMethodFilter])

    const tabCounts = useMemo(() => {
        let paid = 0
        let credit = 0
        let quotation = 0
        for (const s of criteriaMatchedSales) {
            if (s.status === 'PAID') paid++
            else if (s.status === 'CREDIT') credit++
            else if (s.status === 'QUOTATION') quotation++
        }
        return { all: criteriaMatchedSales.length, paid, credit, quotation }
    }, [criteriaMatchedSales])

    const filteredSales = useMemo(() => {
        return criteriaMatchedSales.filter(s => {
            if (tab !== 'ALL' && s.status !== tab) return false
            if (deliveryTab === 'PENDING') {
                if (s.status === 'QUOTATION' || s.deliveryStatus === 'DELIVERED' || s.deliveryStatus === 'PARTIAL') return false
            } else if (deliveryTab === 'PARTIAL') {
                if (s.deliveryStatus !== 'PARTIAL') return false
            } else if (deliveryTab === 'DELIVERED') {
                if (s.deliveryStatus !== 'DELIVERED') return false
            }
            return true
        })
    }, [criteriaMatchedSales, tab, deliveryTab])

    // Keep an active selected invoice cleanly synchronized
    useEffect(() => {
        if (filteredSales.length === 0) {
            setActiveSaleId(null)
            return
        }
        if (!activeSaleId || !filteredSales.some(s => s.id === activeSaleId)) {
            setActiveSaleId(filteredSales[0].id)
        }
    }, [filteredSales, activeSaleId])

    const activeSale = useMemo(
        () => filteredSales.find(s => s.id === activeSaleId) || filteredSales[0] || null,
        [filteredSales, activeSaleId]
    )

    // Keyboard Up/Down navigation across Master Invoice rows
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return
            if (filteredSales.length === 0) return
            const idx = filteredSales.findIndex(s => s.id === activeSale?.id)
            if (e.key === 'ArrowDown') {
                e.preventDefault()
                const next = filteredSales[Math.min(filteredSales.length - 1, idx + 1)]
                if (next) setActiveSaleId(next.id)
            } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                const prev = filteredSales[Math.max(0, idx - 1)]
                if (prev) setActiveSaleId(prev.id)
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [filteredSales, activeSale])

    const kpi = useMemo(() => {
        let totalSales = 0
        let totalPaid = 0
        let totalRemaining = 0
        for (const s of filteredSales) {
            if (s.status === 'QUOTATION') continue
            totalSales += s.total || 0
            if (s.status === 'PAID') {
                totalPaid += s.total || 0
            } else if (s.status === 'CREDIT') {
                totalPaid += s.paidAmount || 0
                totalRemaining += s.liveValuation?.liveRemainingSDG ?? s.remainingAmount ?? 0
            }
        }
        return { totalSales, totalPaid, totalRemaining, count: filteredSales.length }
    }, [filteredSales])

    const activeBankRows = useMemo(() => (activeSale ? extractBankRows(activeSale) : []), [activeSale])
    const activeBankSum = useMemo(() => activeBankRows.reduce((s, r) => s + (r.amount || 0), 0), [activeBankRows])
    const activeCashAmount = useMemo(() => {
        if (!activeSale || activeSale.status === 'QUOTATION') return 0
        if ((activeSale.cashAmount || 0) > 0) return activeSale.cashAmount || 0
        if (activeSale.paymentMethod === 'CASH') return activeSale.paidAmount ?? activeSale.total
        return 0
    }, [activeSale])
    const activeRemaining = useMemo(() => {
        if (!activeSale || activeSale.status !== 'CREDIT') return 0
        return activeSale.liveValuation?.liveRemainingSDG ?? activeSale.remainingAmount ?? Math.max(0, activeSale.total - (activeSale.paidAmount || 0))
    }, [activeSale])
    const activePaid = useMemo(() => {
        if (!activeSale || activeSale.status === 'QUOTATION') return 0
        return activeSale.status === 'PAID' ? activeSale.total : activeSale.paidAmount || 0
    }, [activeSale])

    const handleQuickDeliveryAll = async (sale: Sale, markDelivered: boolean) => {
        if (!sale || sale.status === 'QUOTATION' || !sale.items?.length) return
        setQuickDeliverBusy(`all-${sale.id}`)

        // Optimistic instant UI update so status flips immediately without waiting for refresh
        const prevSnapshot = sale
        const optimisticItems = sale.items.map(it => ({
            ...it,
            deliveredQuantity: markDelivered ? it.quantity : 0
        }))
        const optimisticStatus = markDelivered ? 'DELIVERED' : 'PENDING'
        setSales(prev =>
            prev.map(s =>
                s.id === sale.id
                    ? { ...s, deliveryStatus: optimisticStatus, items: optimisticItems }
                    : s
            )
        )

        try {
            const res = await fetch(`/api/sales/${sale.id}/delivery`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: sale.items.map(it => ({
                        id: it.id,
                        deliveredQuantity: markDelivered ? it.quantity : 0
                    }))
                })
            })
            const data = await res.json().catch(() => null)
            const updatedSale = data?.sale || (data?.id ? data : null)
            if (res.ok && updatedSale) {
                setSales(prev => prev.map(s => (s.id === sale.id ? { ...s, ...updatedSale } : s)))
            } else {
                setSales(prev => prev.map(s => (s.id === sale.id ? prevSnapshot : s)))
                alert(data?.error || 'تعذر تحديث حالة الاستلام')
            }
        } catch {
            setSales(prev => prev.map(s => (s.id === sale.id ? prevSnapshot : s)))
            alert('تعذر الاتصال بالخادم لتحديث الاستلام')
        } finally {
            setQuickDeliverBusy(null)
        }
    }

    const handleQuickToggleItemDelivery = async (sale: Sale, itemId: number, markDelivered: boolean) => {
        if (!sale || sale.status === 'QUOTATION' || !sale.items?.length) return
        setQuickDeliverBusy(`item-${itemId}`)

        // Optimistic instant UI update (recomputes item + overall PENDING/PARTIAL/DELIVERED status in 0ms)
        const prevSnapshot = sale
        const optimisticItems = sale.items.map(it => {
            const currentDelivered =
                it.deliveredQuantity !== undefined && it.deliveredQuantity !== null
                    ? it.deliveredQuantity
                    : sale.deliveryStatus === 'DELIVERED'
                    ? it.quantity
                    : 0
            return {
                ...it,
                deliveredQuantity: it.id === itemId ? (markDelivered ? it.quantity : 0) : currentDelivered
            }
        })
        const totalOrd = optimisticItems.reduce((sum, it) => sum + (it.quantity || 0), 0)
        const totalDel = optimisticItems.reduce((sum, it) => sum + (it.deliveredQuantity || 0), 0)
        const optimisticStatus =
            totalDel <= 0 ? 'PENDING' : totalDel >= totalOrd ? 'DELIVERED' : 'PARTIAL'

        setSales(prev =>
            prev.map(s =>
                s.id === sale.id
                    ? { ...s, deliveryStatus: optimisticStatus, items: optimisticItems }
                    : s
            )
        )

        try {
            const res = await fetch(`/api/sales/${sale.id}/delivery`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: optimisticItems.map(it => ({
                        id: it.id,
                        deliveredQuantity: it.deliveredQuantity
                    }))
                })
            })
            const data = await res.json().catch(() => null)
            const updatedSale = data?.sale || (data?.id ? data : null)
            if (res.ok && updatedSale) {
                setSales(prev => prev.map(s => (s.id === sale.id ? { ...s, ...updatedSale } : s)))
            } else {
                setSales(prev => prev.map(s => (s.id === sale.id ? prevSnapshot : s)))
                alert(data?.error || 'تعذر تحديث استلام الصنف')
            }
        } catch {
            setSales(prev => prev.map(s => (s.id === sale.id ? prevSnapshot : s)))
            alert('تعذر الاتصال بالخادم لتحديث استلام الصنف')
        } finally {
            setQuickDeliverBusy(null)
        }
    }

    const handleDeleteSale = async (sale: Sale) => {
        if (!confirm(`هل أنت متأكد من حذف الفاتورة #${sale.invoiceNumber || sale.id} للعميل (${sale.customer}) وإعادة كمياتها للمخزن؟`)) {
            return
        }
        setDeletingId(sale.id)
        try {
            const res = await fetch(`/api/sales/${sale.id}`, { method: 'DELETE' })
            const data = await res.json().catch(() => ({}))
            if (res.ok) {
                refreshSales()
            } else {
                alert(data.error || 'تعذر حذف الفاتورة')
            }
        } finally {
            setDeletingId(null)
        }
    }

    const exportToExcel = () => {
        if (filteredSales.length === 0) {
            alert('لا توجد بيانات متاحة للتصدير')
            return
        }
        const headers = [
            'رقم الفاتورة',
            'العميل',
            'الفرع',
            'التاريخ',
            'الإجمالي (ج.س)',
            'المدفوع',
            'المتبقي',
            'طريقة السداد',
            'المرجع البنكي',
            'حالة الاستلام',
            'الأصناف'
        ]
        const csvRows = [headers.join(',')]
        for (const sale of filteredSales) {
            const row = [
                `"${sale.invoiceNumber || sale.id}"`,
                `"${(sale.customer || 'عميل نقدي').replace(/"/g, '""')}"`,
                `"${(sale.branch?.name || '').replace(/"/g, '""')}"`,
                `"${new Date(sale.createdAt).toLocaleDateString('en-GB')}"`,
                `"${sale.total}"`,
                `"${sale.paidAmount || (sale.status === 'PAID' ? sale.total : 0)}"`,
                `"${sale.liveValuation?.liveRemainingSDG ?? sale.remainingAmount ?? 0}"`,
                `"${formatPaymentLabel(sale)}"`,
                `"${(sale.bankRef || '').replace(/"/g, '""')}"`,
                `"${sale.status === 'QUOTATION' ? 'عرض سعر' : sale.deliveryStatus === 'DELIVERED' ? 'تم الاستلام' : sale.deliveryStatus === 'PARTIAL' ? 'جزئي' : 'بانتظار الاستلام'}"`,
                `"${(sale.items || []).map(it => `${it.quantity}x ${it.product?.name || ''}`).join(' | ').replace(/"/g, '""')}"`
            ]
            csvRows.push(row.join(','))
        }
        const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `sales_list_${startDate || 'all'}.csv`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
    }

    const canDelete = currentUser?.role === 'ADMIN' || Boolean(currentUser?.permissions?.canDeleteSales)
    const canEdit = currentUser?.role === 'ADMIN' || Boolean(currentUser?.permissions?.canEditSales)

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. ULTRA-COMPACT TOP WORKBENCH BAR (إدخال / القائمة + KPIs + Quick Tools) */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {/* Oracle-style Entry / List Switcher */}
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                            <Link
                                href="/sales/new"
                                className="h-6 px-2.5 rounded text-[11px] font-bold text-slate-700 hover:bg-white hover:text-blue-700 flex items-center gap-1 transition-all"
                            >
                                <Plus size={12} />
                                <span>إدخال</span>
                            </Link>
                            <span className="h-6 px-2.5 rounded bg-blue-700 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-2xs">
                                <FileText size={12} />
                                <span>القائمة ({kpi.count})</span>
                            </span>
                        </div>

                        {/* Status Tabs */}
                        <div className="flex items-center gap-1 flex-wrap">
                            {(
                                [
                                    { id: 'ALL', label: 'الكل', count: tabCounts.all, activeCls: 'bg-slate-900 text-white' },
                                    { id: 'PAID', label: 'مسدد', count: tabCounts.paid, activeCls: 'bg-emerald-700 text-white' },
                                    { id: 'CREDIT', label: 'آجل', count: tabCounts.credit, activeCls: 'bg-rose-700 text-white' },
                                    { id: 'QUOTATION', label: 'عروض', count: tabCounts.quotation, activeCls: 'bg-indigo-700 text-white' }
                                ] as const
                            ).map(t => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setTab(t.id)}
                                    className={`h-6 px-2 rounded-md text-[10.5px] font-bold transition-all flex items-center gap-1 ${
                                        tab === t.id
                                            ? t.activeCls
                                            : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    <span>{t.label}</span>
                                    <span className={`font-mono text-[10px] ${tab === t.id ? 'opacity-90' : 'text-slate-500'}`}>
                                        ({t.count})
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Inline Executive Totals + Actions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <div className="hidden lg:flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 h-6 text-[10.5px] font-bold">
                            <span className="text-slate-500">المبيعات:</span>
                            <span className="font-mono font-black text-slate-900 tabular-nums">{kpi.totalSales.toLocaleString()}</span>
                            <span className="text-slate-300">|</span>
                            <span className="text-emerald-700">المحصل:</span>
                            <span className="font-mono font-black text-emerald-700 tabular-nums">{kpi.totalPaid.toLocaleString()}</span>
                            <span className="text-slate-300">|</span>
                            <span className="text-rose-700">الآجل:</span>
                            <span className="font-mono font-black text-rose-700 tabular-nums">{kpi.totalRemaining.toLocaleString()}</span>
                        </div>

                        {currentUser?.role === 'ADMIN' && branches.length > 1 && (
                            <div className="flex items-center gap-1 h-6 bg-white border border-slate-300 rounded-md px-1.5">
                                <Building2 size={12} className="text-blue-700 shrink-0" />
                                <select
                                    value={selectedBranchId}
                                    onChange={e => setSelectedBranchId(e.target.value)}
                                    className="bg-transparent text-[10.5px] font-bold text-slate-800 outline-none cursor-pointer"
                                >
                                    <option value="ALL">كل الفروع</option>
                                    {branches.map(b => (
                                        <option key={b.id} value={String(b.id)}>
                                            {b.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <Link href="/sales/daily">
                            <Button variant="secondary" size="sm" className="h-6 px-2 rounded-md text-[10.5px] font-bold">
                                <FileText size={12} className="text-blue-700" />
                                <span>اليومية</span>
                            </Button>
                        </Link>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={exportToExcel}
                            className="h-6 px-2 rounded-md text-[10.5px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300"
                        >
                            <Download size={12} />
                            <span>Excel</span>
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={refreshSales}
                            className="h-6 px-1.5 rounded-md text-[10.5px] font-bold"
                            title="تحديث القائمة"
                        >
                            <RefreshCw size={12} className={loading ? 'animate-spin text-blue-700' : ''} />
                        </Button>
                    </div>
                </div>

                {/* 2. MASTER ZONE: Invoice Table (Right 9 cols) + Selected Invoice Action Box (Left 3 cols) */}
                <div className="flex-[1.2] min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5">
                    {/* Right: Master Invoice Table (بيانات الفاتورة) */}
                    <section className="lg:col-span-9 min-h-[150px] lg:min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                        <div className="shrink-0 px-2.5 py-1 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between text-[10.5px]">
                            <span className="font-extrabold text-slate-800 flex items-center gap-1">
                                <FileText size={12} className="text-blue-700" />
                                بيانات الفاتورة — اختر صفاً لعرض تفاصيله أدناه (↑ ↓)
                            </span>
                            <span className="font-mono font-bold text-slate-500">{filteredSales.length} فاتورة</span>
                        </div>

                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right border-collapse text-[11px]">
                                <thead className="sticky top-0 z-10 bg-slate-100/95 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1 px-2 w-14">الرقم</th>
                                        <th className="py-1 px-2 w-20">التاريخ</th>
                                        <th className="py-1 px-2">الزبون</th>
                                        <th className="py-1 px-2 w-24">نوع السداد</th>
                                        <th className="py-1 px-2 text-left w-24">الإجمالي</th>
                                        <th className="py-1 px-2 text-left w-20">المتبقي</th>
                                        <th className="py-1 px-2 text-center w-20">الاستلام</th>
                                        <th className="py-1 px-1.5 text-center w-16">إجراء</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={8} className="py-6 text-center text-slate-400 font-bold">
                                                جاري تحميل سجل الفواتير...
                                            </td>
                                        </tr>
                                    ) : filteredSales.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-6 text-center text-slate-400 font-bold">
                                                لا توجد فواتير مطابقة لمعايير البحث الحالية.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredSales.map(sale => {
                                            const isSelected = activeSale?.id === sale.id
                                            const rem =
                                                sale.status === 'CREDIT'
                                                    ? sale.liveValuation?.liveRemainingSDG ?? sale.remainingAmount ?? 0
                                                    : 0
                                            const isFX =
                                                (sale.currency === 'USD' || sale.currency === 'AED') &&
                                                (sale.currencyRate || 0) > 1
                                            const fxTotal = isFX ? sale.total / (sale.currencyRate || 1) : 0

                                            return (
                                                <tr
                                                    key={sale.id}
                                                    onClick={() => setActiveSaleId(sale.id)}
                                                    className={`cursor-pointer transition-colors ${
                                                        isSelected
                                                            ? 'bg-blue-50/90 ring-1 ring-inset ring-blue-300'
                                                            : 'hover:bg-slate-50/80'
                                                    }`}
                                                >
                                                    <td className="py-1 px-2 font-mono font-black text-blue-800 whitespace-nowrap">
                                                        {sale.status === 'QUOTATION'
                                                            ? `Q-${sale.id}`
                                                            : `#${sale.invoiceNumber || sale.id}`}
                                                    </td>
                                                    <td className="py-1 px-2 font-mono text-[10.5px] text-slate-600 whitespace-nowrap">
                                                        {new Date(sale.createdAt).toLocaleDateString('en-GB')}
                                                    </td>
                                                    <td className="py-1 px-2">
                                                        <span className="font-bold text-slate-900">
                                                            {sale.customer || 'عميل نقدي'}
                                                        </span>
                                                        {selectedBranchId === 'ALL' && sale.branch?.name && (
                                                            <span className="text-[10px] font-semibold text-slate-400 mr-1.5">
                                                                ({sale.branch.name})
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-1 px-2 whitespace-nowrap">
                                                        <span
                                                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                                                sale.status === 'QUOTATION'
                                                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                                                    : sale.paymentMethod === 'BANK'
                                                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                                                    : sale.paymentMethod === 'MULTIPLE'
                                                                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                                                                    : sale.paymentMethod === 'CUSTOMER_BALANCE'
                                                                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                                                                    : sale.paymentMethod === 'CREDIT'
                                                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                            }`}
                                                        >
                                                            {formatPaymentLabel(sale)}
                                                        </span>
                                                    </td>
                                                    <td className="py-1 px-2 text-left font-mono tabular-nums whitespace-nowrap">
                                                        {isFX ? (
                                                            <div className="leading-tight">
                                                                <span className="font-black text-blue-900" dir="ltr">
                                                                    {sale.currency === 'USD'
                                                                        ? `$${fxTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                                                                        : `${fxTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })} د.إ`}
                                                                </span>
                                                                <span className="text-[9.5px] text-slate-500 mr-1">
                                                                    ({sale.total.toLocaleString('en-US')})
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="font-black text-slate-900">
                                                                {sale.total.toLocaleString('en-US')}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-1 px-2 text-left font-mono tabular-nums whitespace-nowrap">
                                                        {sale.status === 'QUOTATION' ? (
                                                            <span className="text-slate-400">—</span>
                                                        ) : rem > 0 ? (
                                                            <span className="font-black text-rose-700">{rem.toLocaleString('en-US')}</span>
                                                        ) : (
                                                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                                                                خالص
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-1 px-2 text-center whitespace-nowrap">
                                                        {sale.status === 'QUOTATION' ? (
                                                            <span className="text-slate-400">—</span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={e => {
                                                                    e.stopPropagation()
                                                                    setDeliveryTargetSale(sale)
                                                                    setDeliveryModalOpen(true)
                                                                }}
                                                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold transition-colors ${
                                                                    sale.deliveryStatus === 'DELIVERED'
                                                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                                                        : sale.deliveryStatus === 'PARTIAL'
                                                                        ? 'bg-blue-50 text-blue-800 border-blue-300 hover:bg-blue-100'
                                                                        : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                                                                }`}
                                                                title="تأكيد أو تصحيح استلام البضاعة"
                                                            >
                                                                {sale.deliveryStatus === 'DELIVERED'
                                                                    ? 'مستلم'
                                                                    : sale.deliveryStatus === 'PARTIAL'
                                                                    ? 'جزئي'
                                                                    : 'بانتظار'}
                                                            </button>
                                                        )}
                                                    </td>
                                                    <td className="py-1 px-1.5 text-center whitespace-nowrap">
                                                        <div
                                                            className="inline-flex items-center gap-1"
                                                            onClick={e => e.stopPropagation()}
                                                        >
                                                            {canEdit && (
                                                                <Link
                                                                    href={`/sales/${sale.id}/edit`}
                                                                    className="p-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-800 transition-colors"
                                                                    title="تعديل الفاتورة"
                                                                >
                                                                    <Edit size={12} />
                                                                </Link>
                                                            )}
                                                            {canDelete && (
                                                                <button
                                                                    type="button"
                                                                    disabled={deletingId === sale.id}
                                                                    onClick={() => handleDeleteSale(sale)}
                                                                    className="p-0.5 rounded bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white transition-colors"
                                                                    title="حذف الفاتورة"
                                                                >
                                                                    <Trash2 size={12} />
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
                    </section>

                    {/* Left: Selected Invoice Summary & 1-Click Print/Action Box (إجمالي السداد) */}
                    <aside className="lg:col-span-3 min-h-0 bg-white border border-slate-200 rounded-lg p-2 shadow-2xs flex flex-col justify-between gap-1.5 overflow-hidden">
                        {activeSale ? (
                            <>
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[10.5px]">
                                        <span className="font-extrabold text-slate-800 truncate">
                                            {activeSale.status === 'QUOTATION'
                                                ? `عرض #${activeSale.id}`
                                                : `فاتورة #${activeSale.invoiceNumber || activeSale.id}`}{' '}
                                            — {activeSale.customer || 'عميل نقدي'}
                                        </span>
                                        <Link
                                            href={`/sales/${activeSale.id}`}
                                            className="text-blue-700 hover:underline font-bold shrink-0 flex items-center gap-0.5"
                                        >
                                            <Eye size={11} />
                                            <span>عرض</span>
                                        </Link>
                                    </div>

                                    {/* Prominent Compact Total Paid Box */}
                                    <div className="bg-slate-900 text-white rounded-md px-2.5 py-1 flex items-center justify-between">
                                        <span className="text-[10.5px] font-bold text-slate-300">إجمالي السداد</span>
                                        <span className="font-mono font-black text-sm tabular-nums">
                                            {activePaid.toLocaleString('en-US')}{' '}
                                            <span className="text-[9.5px] font-sans font-semibold text-slate-400">ج.س</span>
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                                        <div className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 flex items-center justify-between">
                                            <span className="text-slate-500 font-bold">المطلوب</span>
                                            <span className="font-mono font-extrabold text-slate-900">
                                                {activeSale.total.toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div
                                            className={`border rounded px-1.5 py-0.5 flex items-center justify-between ${
                                                activeRemaining > 0
                                                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                                                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                            }`}
                                        >
                                            <span className="font-bold">المتبقي</span>
                                            <span className="font-mono font-extrabold">
                                                {activeRemaining > 0 ? activeRemaining.toLocaleString('en-US') : 'خالص'}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* Compact Quick Action Buttons Grid (No Half-A4; Easy Delivery Correction right here!) */}
                                <div className="grid grid-cols-2 gap-1">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => window.open(`/sales/${activeSale.id}?print=1`, '_blank')}
                                        className="h-6 px-1.5 rounded bg-blue-700 hover:bg-blue-800 text-white text-[10.5px] font-bold flex items-center justify-center gap-1"
                                    >
                                        <Printer size={11} />
                                        <span>طباعة A4</span>
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => window.open(`/sales/${activeSale.id}?mode=delivery&print=1`, '_blank')}
                                        className="h-6 px-1.5 rounded bg-amber-50 hover:bg-amber-600 text-amber-900 hover:text-white border-amber-300 text-[10.5px] font-bold flex items-center justify-center gap-1"
                                    >
                                        <PackageCheck size={11} />
                                        <span>إذن استلام</span>
                                    </Button>

                                    {activeSale.status !== 'QUOTATION' ? (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                setDeliveryTargetSale(activeSale)
                                                setDeliveryModalOpen(true)
                                            }}
                                            className={`h-6 px-1.5 rounded text-[10.5px] font-bold flex items-center justify-center gap-1 ${
                                                activeSale.deliveryStatus === 'DELIVERED'
                                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-300'
                                                    : 'bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border-blue-300'
                                            }`}
                                        >
                                            <CheckCircle size={11} />
                                            <span>تصحيح الاستلام</span>
                                        </Button>
                                    ) : (
                                        <Link
                                            href={`/sales/${activeSale.id}`}
                                            className="h-6 px-1.5 rounded bg-indigo-50 hover:bg-indigo-700 text-indigo-800 hover:text-white border border-indigo-300 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors"
                                        >
                                            <Eye size={11} />
                                            <span>اعتماد العرض</span>
                                        </Link>
                                    )}

                                    <Link
                                        href={
                                            activeSale.customerId
                                                ? `/statements?type=CUSTOMER&id=${activeSale.customerId}`
                                                : '/statements'
                                        }
                                        className="h-6 px-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors"
                                    >
                                        <FileSpreadsheet size={11} />
                                        <span>كشف حساب</span>
                                    </Link>

                                    {activeSale.status === 'CREDIT' ? (
                                        <>
                                            <div className="grid grid-cols-2 gap-1">
                                                <Link
                                                    href={`/sales/${activeSale.id}/edit`}
                                                    className="h-6 px-1 rounded bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors"
                                                    title="تعديل الفاتورة"
                                                >
                                                    <Edit size={11} />
                                                    <span>تعديل</span>
                                                </Link>
                                                <Link
                                                    href="/sales/returns/new"
                                                    className="h-6 px-1 rounded bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors"
                                                    title="راجع بضاعة"
                                                >
                                                    <RotateCcw size={11} />
                                                    <span>مرتجع</span>
                                                </Link>
                                            </div>
                                            <Button
                                                type="button"
                                                size="sm"
                                                onClick={() => {
                                                    setPaymentTargetSale(activeSale)
                                                    setPaymentModalOpen(true)
                                                }}
                                                className="h-6 px-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-extrabold flex items-center justify-center gap-1"
                                            >
                                                <CreditCard size={11} />
                                                <span>تحصيل آجل</span>
                                            </Button>
                                        </>
                                    ) : (
                                        <>
                                            <Link
                                                href={`/sales/${activeSale.id}/edit`}
                                                className="h-6 px-1.5 rounded bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors"
                                            >
                                                <Edit size={11} />
                                                <span>تعديل</span>
                                            </Link>
                                            <Link
                                                href="/sales/returns/new"
                                                className="h-6 px-1.5 rounded bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors"
                                            >
                                                <RotateCcw size={11} />
                                                <span>مرتجع</span>
                                            </Link>
                                        </>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="flex-1 flex items-center justify-center text-xs font-bold text-slate-400">
                                اختر فاتورة من القائمة
                            </div>
                        )}
                    </aside>
                </div>

                {/* 3. MIDDLE DETAIL ZONE: Selected Invoice Items (تفاصيل الفاتورة — NO Tonnage / NO Ton Price!) */}
                <section className="flex-1 min-h-[120px] lg:min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    <div className="shrink-0 px-2.5 py-1 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                        <span className="font-extrabold text-slate-800 flex items-center gap-1">
                            <Layers size={12} className="text-blue-700" />
                            <span>
                                تفاصيل الفاتورة{' '}
                                {activeSale
                                    ? `${activeSale.status === 'QUOTATION' ? `عرض #${activeSale.id}` : `#${activeSale.invoiceNumber || activeSale.id}`} (${activeSale.items?.length || 0} أصناف)`
                                    : ''}
                            </span>
                        </span>
                        {activeSale && activeSale.status !== 'QUOTATION' && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={quickDeliverBusy === `all-${activeSale.id}`}
                                    onClick={() =>
                                        handleQuickDeliveryAll(activeSale, activeSale.deliveryStatus !== 'DELIVERED')
                                    }
                                    className={`h-5 px-2.5 rounded text-[10px] font-extrabold flex items-center gap-1 transition-colors ${
                                        activeSale.deliveryStatus === 'DELIVERED'
                                            ? 'bg-slate-100 hover:bg-amber-100 text-slate-700 hover:text-amber-900 border border-slate-300'
                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    }`}
                                    title={
                                        activeSale.deliveryStatus === 'DELIVERED'
                                            ? 'إعادة تعيين الاستلام إلى معلق بضغطة واحدة'
                                            : 'تأكيد استلام جميع أصناف الفاتورة بضغطة واحدة'
                                    }
                                >
                                    <CheckCircle size={11} />
                                    <span>
                                        {quickDeliverBusy === `all-${activeSale.id}`
                                            ? 'جاري الحفظ...'
                                            : activeSale.deliveryStatus === 'DELIVERED'
                                            ? 'إلغاء تسليم الكل'
                                            : 'تسليم الكل بضغطة'}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDeliveryTargetSale(activeSale)
                                        setDeliveryModalOpen(true)
                                    }}
                                    className="h-5 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10px] font-bold flex items-center gap-1 transition-colors"
                                    title="تصحيح جزئي أو تغيير مخزن الاستلام"
                                >
                                    <PackageCheck size={11} />
                                    <span>تصحيح / تغيير مخزن</span>
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-auto">
                        <table className="w-full text-right border-collapse text-[11px]">
                            <thead className="sticky top-0 bg-slate-100/90 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                <tr>
                                    <th className="py-1 px-2 w-8 text-center">#</th>
                                    <th className="py-1 px-2 w-32">المخزن (الاستلام)</th>
                                    <th className="py-1 px-2">الصنف والمواصفات</th>
                                    <th className="py-1 px-2 text-center w-16">الكمية</th>
                                    <th className="py-1 px-2 text-left w-24">السعر (ج.س)</th>
                                    <th className="py-1 px-2 text-left w-24">الجملة (ج.س)</th>
                                    <th className="py-1 px-2 text-center w-28">الاستلام (ضغطة)</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {!activeSale || !activeSale.items?.length ? (
                                    <tr>
                                        <td colSpan={7} className="py-4 text-center text-slate-400 text-xs font-bold">
                                            لا توجد أصناف معروضة
                                        </td>
                                    </tr>
                                ) : (
                                    activeSale.items.map((item, idx) => {
                                        const pickupBranchName =
                                            item.dispatchBranch?.name ||
                                            activeSale.dispatchBranch?.name ||
                                            activeSale.branch?.name ||
                                            'الفرع'
                                        const pickupBranchId =
                                            item.dispatchBranchId ||
                                            activeSale.dispatchBranch?.id ||
                                            activeSale.branchId ||
                                            1
                                        const isExternal = pickupBranchId !== activeSale.branchId
                                        const deliveredQty =
                                            activeSale.deliveryStatus === 'DELIVERED'
                                                ? item.quantity
                                                : item.deliveredQuantity || 0
                                        const isItemDelivered = deliveredQty >= item.quantity
                                        const itemBusy = quickDeliverBusy === `item-${item.id}`

                                        return (
                                            <tr key={item.id} className="hover:bg-slate-50/70">
                                                <td className="py-1 px-2 text-center font-mono text-slate-500 font-bold">
                                                    {idx + 1}
                                                </td>
                                                <td className="py-1 px-2 whitespace-nowrap">
                                                    <span
                                                        className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                                            isExternal
                                                                ? 'bg-amber-50 text-amber-900 border-amber-300'
                                                                : 'bg-slate-100 text-slate-700 border-slate-200'
                                                        }`}
                                                    >
                                                        {pickupBranchName}
                                                    </span>
                                                </td>
                                                <td className="py-1 px-2 font-bold text-slate-900">
                                                    {item.product?.name || `صنف #${item.productId}`}
                                                </td>
                                                <td className="py-1 px-2 text-center font-mono font-black text-slate-900">
                                                    {item.quantity}
                                                </td>
                                                <td className="py-1 px-2 text-left font-mono font-bold text-slate-700 tabular-nums">
                                                    {item.price.toLocaleString('en-US')}
                                                </td>
                                                <td className="py-1 px-2 text-left font-mono font-black text-slate-950 tabular-nums">
                                                    {(item.price * item.quantity).toLocaleString('en-US')}
                                                </td>
                                                <td className="py-1 px-2 text-center whitespace-nowrap">
                                                    {activeSale.status === 'QUOTATION' ? (
                                                        <span className="text-slate-400">—</span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            disabled={itemBusy}
                                                            onClick={() =>
                                                                handleQuickToggleItemDelivery(
                                                                    activeSale,
                                                                    item.id,
                                                                    !isItemDelivered
                                                                )
                                                            }
                                                            className={`px-2 py-0.5 rounded border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                                                                isItemDelivered
                                                                    ? 'bg-emerald-50 hover:bg-amber-50 text-emerald-800 hover:text-amber-900 border-emerald-300'
                                                                    : deliveredQty > 0
                                                                    ? 'bg-blue-50 hover:bg-emerald-600 text-blue-800 hover:text-white border-blue-300 font-mono'
                                                                    : 'bg-amber-50 hover:bg-emerald-600 text-amber-900 hover:text-white border-amber-300'
                                                            }`}
                                                            title={
                                                                isItemDelivered
                                                                    ? 'اضغط لإعادة الصنف إلى معلق'
                                                                    : 'اضغط لتأكيد استلام الصنف فوراً'
                                                            }
                                                        >
                                                            {isItemDelivered ? (
                                                                <>
                                                                    <CheckCircle size={10} />
                                                                    <span>{itemBusy ? '...' : 'مستلم ✓'}</span>
                                                                </>
                                                            ) : deliveredQty > 0 ? (
                                                                <span>{itemBusy ? '...' : `${deliveredQty}/${item.quantity}`}</span>
                                                            ) : (
                                                                <>
                                                                    <Clock size={10} />
                                                                    <span>{itemBusy ? '...' : 'معلق — اضغط للتسليم'}</span>
                                                                </>
                                                            )}
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* 4. BOTTOM DUAL ZONE: Payment Details (Cash + Bankak ONLY) & Compact Multi-Criteria Search */}
                <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-1.5 items-stretch">
                    {/* Right: Payment Breakdown (تفاصيل النقدية + تفاصيل بنكك) */}
                    <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-2 shadow-2xs flex flex-col gap-1.5">
                        {/* Cash & Balance Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-[11px]">
                            <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 font-extrabold text-emerald-800">
                                    <Banknote size={13} />
                                    النقدية:
                                </span>
                                <span className="font-mono font-black text-slate-900">
                                    {activeCashAmount.toLocaleString('en-US')} ج.س
                                </span>
                                {activeSale?.branch?.name && (
                                    <span className="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded">
                                        خزنة {activeSale.branch.name}
                                    </span>
                                )}
                            </div>

                            {activeSale && (activeSale.balanceAmount || 0) > 0 && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200 px-1.5 py-0.2 rounded">
                                    <Wallet size={11} />
                                    من الرصيد: {(activeSale.balanceAmount || 0).toLocaleString('en-US')} ج.س
                                </span>
                            )}
                        </div>

                        {/* Bank Transfers Details Table (تفاصيل بنكك) */}
                        <div className="border border-slate-200 rounded-md overflow-hidden flex-1 flex flex-col">
                            <div className="px-2 py-0.5 bg-blue-50/70 border-b border-blue-200 flex items-center justify-between text-[10.5px]">
                                <span className="font-extrabold text-blue-900 flex items-center gap-1">
                                    <Landmark size={12} />
                                    تفاصيل بنكك / البنوك
                                </span>
                                <span className="font-mono font-black text-blue-900">
                                    جملة بنكك: {activeBankSum.toLocaleString('en-US')} ج.س
                                </span>
                            </div>

                            <div className="overflow-auto max-h-[82px]">
                                <table className="w-full text-right text-[10.5px]">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                            <th className="py-1 px-2">الإشعار</th>
                                            <th className="py-1 px-2">التاريخ</th>
                                            <th className="py-1 px-2">البنك</th>
                                            <th className="py-1 px-2">المستفيد</th>
                                            <th className="py-1 px-2 text-left">المبلغ</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {activeBankRows.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-2 text-center text-slate-400 font-semibold">
                                                    لا توجد تحويلات بنكية على هذه الفاتورة
                                                </td>
                                            </tr>
                                        ) : (
                                            activeBankRows.map((row, idx) => (
                                                <tr key={idx} className="hover:bg-slate-50">
                                                    <td className="py-1 px-2 font-mono font-bold text-slate-900" dir="ltr">
                                                        {row.ref || '—'}
                                                    </td>
                                                    <td className="py-1 px-2 font-mono text-slate-600">
                                                        {row.date ? new Date(row.date).toLocaleDateString('en-GB') : '—'}
                                                    </td>
                                                    <td className="py-1 px-2 font-bold text-blue-800">{row.bank}</td>
                                                    <td className="py-1 px-2 text-slate-700">{row.recipient || 'حساب الشركة'}</td>
                                                    <td className="py-1 px-2 text-left font-mono font-black text-slate-900 tabular-nums">
                                                        {row.amount.toLocaleString('en-US')}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>

                    {/* Left: Compact Multi-Criteria Search Panel (البحث — Fits in 3 tight rows!) */}
                    <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-2 shadow-2xs space-y-1.5">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                            <span className="text-[10.5px] font-extrabold text-slate-800 flex items-center gap-1">
                                <Search size={12} className="text-blue-700" />
                                البحث والتصفية
                            </span>
                            <div className="flex items-center gap-1">
                                {(
                                    [
                                        { id: 'TODAY', label: 'اليوم', fn: setTodayPreset },
                                        { id: 'YESTERDAY', label: 'أمس', fn: setYesterdayPreset },
                                        { id: 'THIS_WEEK', label: 'أسبوع', fn: setThisWeekPreset },
                                        { id: 'THIS_MONTH', label: 'الشهر', fn: setThisMonthPreset },
                                        { id: 'ALL', label: 'الكل', fn: setAllTimePreset }
                                    ] as const
                                ).map(p => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        onClick={p.fn}
                                        className={`h-5 px-2 rounded text-[10px] font-bold transition-colors ${
                                            datePreset === p.id
                                                ? 'bg-blue-700 text-white'
                                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                        }`}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-12 gap-1.5 text-[11px]">
                            {/* Row 1: Invoice # + Free Search + Clear */}
                            <div className="col-span-3">
                                <input
                                    type="text"
                                    value={invoiceNumQuery}
                                    onChange={e => setInvoiceNumQuery(e.target.value)}
                                    placeholder="رقم الفاتورة"
                                    title="البحث برقم الفاتورة"
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:border-blue-600 font-mono font-bold text-[11px] outline-none"
                                />
                            </div>
                            <div className="col-span-7">
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={e => setSearchTerm(e.target.value)}
                                    placeholder="بحث بالزبون، الصنف، أو آخر 5 أرقام من إشعار بنكك..."
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white focus:border-blue-600 font-bold text-[11px] outline-none"
                                />
                            </div>
                            <div className="col-span-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={resetAllFilters}
                                    className="w-full h-7 rounded-md text-[10.5px] font-bold flex items-center justify-center gap-0.5"
                                >
                                    <X size={12} />
                                    <span>تنظيف</span>
                                </Button>
                            </div>

                            {/* Row 2: Date From / To + Amount Min / Max */}
                            <div className="col-span-3">
                                <input
                                    type="date"
                                    value={startDate}
                                    title="من تاريخ"
                                    onChange={e => {
                                        setStartDate(e.target.value)
                                        setDatePreset(e.target.value || endDate ? 'CUSTOM_RANGE' : 'ALL')
                                    }}
                                    className="w-full h-7 px-1.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white font-mono text-[10.5px] font-bold outline-none"
                                />
                            </div>
                            <div className="col-span-3">
                                <input
                                    type="date"
                                    value={endDate}
                                    title="إلى تاريخ"
                                    onChange={e => {
                                        setEndDate(e.target.value)
                                        setDatePreset(startDate || e.target.value ? 'CUSTOM_RANGE' : 'ALL')
                                    }}
                                    className="w-full h-7 px-1.5 rounded-md border border-slate-300 bg-slate-50 focus:bg-white font-mono text-[10.5px] font-bold outline-none"
                                />
                            </div>
                            <div className="col-span-3">
                                <input
                                    type="number"
                                    value={minAmount}
                                    onChange={e => setMinAmount(e.target.value)}
                                    placeholder="مبلغ من"
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white font-mono text-[10.5px] font-bold outline-none"
                                />
                            </div>
                            <div className="col-span-3">
                                <input
                                    type="number"
                                    value={maxAmount}
                                    onChange={e => setMaxAmount(e.target.value)}
                                    placeholder="إلى مبلغ"
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 focus:bg-white font-mono text-[10.5px] font-bold outline-none"
                                />
                            </div>

                            {/* Row 3: Payment Method + Delivery Filter */}
                            <div className="col-span-6">
                                <select
                                    value={paymentMethodFilter}
                                    onChange={e => setPaymentMethodFilter(e.target.value)}
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 font-bold text-[10.5px] text-slate-800 outline-none"
                                >
                                    <option value="ALL">كل طرق السداد</option>
                                    <option value="CASH">نقداً (كاش)</option>
                                    <option value="BANK">تحويل بنكي (بنكك)</option>
                                    <option value="MULTIPLE">سداد مجزأ</option>
                                    <option value="CUSTOMER_BALANCE">خصم من الرصيد</option>
                                    <option value="CREDIT">آجل / متبقي</option>
                                </select>
                            </div>
                            <div className="col-span-6">
                                <select
                                    value={deliveryTab}
                                    onChange={e => setDeliveryTab(e.target.value as any)}
                                    className="w-full h-7 px-2 rounded-md border border-slate-300 bg-slate-50 font-bold text-[10.5px] text-slate-800 outline-none"
                                >
                                    <option value="ALL">كل حالات الاستلام</option>
                                    <option value="PENDING">بانتظار الاستلام</option>
                                    <option value="PARTIAL">استلام جزئي</option>
                                    <option value="DELIVERED">تم الاستلام</option>
                                </select>
                            </div>
                        </div>
                    </section>
                </div>
            </div>

            {/* Credit Payment Modal */}
            <CreditPaymentModal
                isOpen={paymentModalOpen}
                saleId={paymentTargetSale?.id ?? null}
                onClose={() => {
                    setPaymentModalOpen(false)
                    setPaymentTargetSale(null)
                }}
                onSuccess={() => {
                    refreshSales()
                }}
            />

            {/* Delivery Correction Modal */}
            <DeliveryCorrectionModal
                isOpen={deliveryModalOpen}
                sale={deliveryTargetSale}
                onClose={() => {
                    setDeliveryModalOpen(false)
                    setDeliveryTargetSale(null)
                }}
                onSuccess={updated => {
                    const updatedSale = updated?.sale || updated
                    if (!updatedSale?.id) return
                    setSales(prev => prev.map(s => (s.id === updatedSale.id ? { ...s, ...updatedSale } : s)))
                    setDeliveryTargetSale(prev => (prev && prev.id === updatedSale.id ? { ...prev, ...updatedSale } : prev))
                }}
            />
        </main>
    )
}
