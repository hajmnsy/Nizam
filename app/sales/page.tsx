'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { Plus, Eye, FileText, CheckCircle, Clock, ChevronRight, ChevronLeft, CreditCard, X, Loader2, Printer, Edit, Search, Download, DollarSign, Wallet, AlertCircle, Building2, Calendar, RefreshCw, PackageCheck, Truck, RotateCcw, Layers } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useMemo } from 'react'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'
import CreditPaymentModal from '@/components/CreditPaymentModal'

interface Sale {
    id: number
    invoiceNumber?: number
    customer: string
    total: number
    paidAmount?: number
    remainingAmount?: number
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
    bankName?: string
    bankRef?: string
    branch?: { id: number; name: string }
    dispatchBranch?: { id: number; name: string }
    items: any[]
}

type DatePreset = 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'ALL' | 'SINGLE_DAY' | 'CUSTOM_RANGE'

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

export default function SalesList() {
    const getTodayLocal = () => formatLocalYMD(new Date())
    const getMonthStartLocal = () => {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
    }

    const [sales, setSales] = useState<Sale[]>([])
    const [loading, setLoading] = useState(true)
    const [tab, setTab] = useState<'ALL' | 'PAID' | 'CREDIT' | 'QUOTATION'>('ALL')
    const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH')
    const [date, setDate] = useState<string>('')
    const [startDate, setStartDate] = useState<string>(getMonthStartLocal())
    const [endDate, setEndDate] = useState<string>(getTodayLocal())
    const [customerFilter, setCustomerFilter] = useState<string>('')
    const [searchTerm, setSearchTerm] = useState<string>('')

    // Branch Filter State ('ALL' for Admin default, locked to staff branch for Cashier/Warehouse)
    const [branches, setBranches] = useState<any[]>([])
    const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL')
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [authReady, setAuthReady] = useState<boolean>(false)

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

        const params = new URLSearchParams(window.location.search)
        const cust = params.get('customer')
        if (cust) {
            setCustomerFilter(cust)
            setDatePreset('ALL')
            setDate('')
            setStartDate('')
            setEndDate('')
            setTab('ALL')
        }
    }, [])

    // Quick Payment State
    const [paymentModalOpen, setPaymentModalOpen] = useState(false)
    const [selectedSale, setSelectedSale] = useState<Sale | null>(null)
    const [paymentAmount, setPaymentAmount] = useState<string>('')
    const [submittingPayment, setSubmittingPayment] = useState(false)

    // Delivery Status Tracking & Correction State
    const [deliveryTab, setDeliveryTab] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'DELIVERED'>('ALL')
    const [deliveryModalOpen, setDeliveryModalOpen] = useState(false)
    const [selectedDeliverySale, setSelectedDeliverySale] = useState<Sale | null>(null)

    const changeDateByDays = (days: number) => {
        const base = date || endDate || getTodayLocal()
        const newDateStr = shiftLocalYMD(base, days)
        const todayStr = getTodayLocal()
        const yesterdayStr = shiftLocalYMD(todayStr, -1)
        setDate(newDateStr)
        setStartDate(newDateStr)
        setEndDate(newDateStr)
        if (newDateStr === todayStr) setDatePreset('TODAY')
        else if (newDateStr === yesterdayStr) setDatePreset('YESTERDAY')
        else setDatePreset('SINGLE_DAY')
    }

    // Date Presets (timezone-safe local YYYY-MM-DD)
    const setTodayPreset = () => {
        const todayStr = getTodayLocal()
        setDatePreset('TODAY')
        setDate(todayStr)
        setStartDate(todayStr)
        setEndDate(todayStr)
    }

    const setYesterdayPreset = () => {
        const yStr = shiftLocalYMD(getTodayLocal(), -1)
        setDatePreset('YESTERDAY')
        setDate(yStr)
        setStartDate(yStr)
        setEndDate(yStr)
    }

    const setThisWeekPreset = () => {
        const now = new Date()
        const day = now.getDay() // 0 = Sunday
        const diff = (day + 1) % 7 // Saturday as week start in Sudan
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff)
        setDatePreset('THIS_WEEK')
        setDate('')
        setStartDate(formatLocalYMD(start))
        setEndDate(getTodayLocal())
    }

    const setThisMonthPreset = () => {
        setDatePreset('THIS_MONTH')
        setDate('')
        setStartDate(getMonthStartLocal())
        setEndDate(getTodayLocal())
    }

    const setAllTimePreset = () => {
        setDatePreset('ALL')
        setDate('')
        setStartDate('')
        setEndDate('')
    }

    const handleStartDateChange = (val: string) => {
        setDate('')
        setStartDate(val)
        if (!val && !endDate) {
            setDatePreset('ALL')
        } else if (val && endDate && val === endDate) {
            setDate(val)
            setDatePreset('SINGLE_DAY')
        } else {
            setDatePreset('CUSTOM_RANGE')
        }
    }

    const handleEndDateChange = (val: string) => {
        setDate('')
        setEndDate(val)
        if (!startDate && !val) {
            setDatePreset('ALL')
        } else if (startDate && val && startDate === val) {
            setDate(val)
            setDatePreset('SINGLE_DAY')
        } else {
            setDatePreset('CUSTOM_RANGE')
        }
    }

    const resetAllFilters = () => {
        setSearchTerm('')
        setTab('ALL')
        setDeliveryTab('ALL')
        setCustomerFilter('')
        setThisMonthPreset()
        if (currentUser?.role === 'ADMIN') {
            setSelectedBranchId('ALL')
        }
    }

    const refreshSales = () => {
        if (!authReady) return
        setLoading(true)
        // Always fetch ALL statuses for the selected period & branch so EVERY status tab shows accurate live counts!
        const params = new URLSearchParams()
        params.set('status', 'ALL')
        if (datePreset !== 'ALL') {
            if (startDate && endDate) {
                params.set('startDate', startDate)
                params.set('endDate', endDate)
            } else if (startDate) {
                params.set('startDate', startDate)
            } else if (endDate) {
                params.set('endDate', endDate)
            } else if (date) {
                params.set('date', date)
            }
        }
        if (customerFilter) {
            params.set('customer', customerFilter)
        }
        if (selectedBranchId) {
            params.set('branchId', selectedBranchId)
        }

        fetch(`/api/sales?${params.toString()}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setSales(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        refreshSales()
    }, [authReady, datePreset, date, startDate, endDate, customerFilter, selectedBranchId])

    // Step 1: Client-side Instant Search Filter (Arabic digits normalized, searches invoice #, customer, branch, items, bankRef & bankTransfers JSON, cheque)
    const searchMatchedSales = useMemo(() => {
        const rawTerm = searchTerm.trim()
        if (!rawTerm) return sales
        const normalizedTerm = normalizeSearchDigits(rawTerm).toLowerCase()
        const numericTerm = normalizedTerm.replace(/^#/, '').trim()

        return sales.filter(s => {
            const invStr = (s.invoiceNumber?.toString() || '').toLowerCase()
            const idStr = s.id.toString()
            const invMatch =
                invStr.includes(numericTerm) ||
                idStr.includes(numericTerm) ||
                `#${invStr}`.includes(normalizedTerm)
            const custMatch = (s.customer || '').toLowerCase().includes(normalizedTerm)
            const branchMatch =
                ((s as any).branch?.name || '').toLowerCase().includes(normalizedTerm) ||
                ((s as any).dispatchBranch?.name || '').toLowerCase().includes(normalizedTerm)
            const itemMatch = s.items?.some((it: any) =>
                (it.product?.name || '').toLowerCase().includes(normalizedTerm) ||
                (it.dispatchBranch?.name || '').toLowerCase().includes(normalizedTerm)
            )
            const bankRefStr = normalizeSearchDigits((s as any).bankRef || '').toLowerCase()
            const bankNameStr = ((s as any).bankName || '').toLowerCase()
            const bankTransfersStr = normalizeSearchDigits((s as any).bankTransfers || '').toLowerCase()
            const chequeStr = normalizeSearchDigits((s as any).chequeNumber || '').toLowerCase()
            const totalStr = String(s.total || '')
            const deliveryByMatch = (s.deliveredBy || '').toLowerCase().includes(normalizedTerm)

            return (
                invMatch ||
                custMatch ||
                branchMatch ||
                itemMatch ||
                bankRefStr.includes(numericTerm) ||
                bankNameStr.includes(normalizedTerm) ||
                bankTransfersStr.includes(numericTerm) ||
                chequeStr.includes(numericTerm) ||
                totalStr.includes(numericTerm) ||
                deliveryByMatch
            )
        })
    }, [sales, searchTerm])

    // Accurate Status Tab Counts (reflects ALL statuses in current period + search simultaneously!)
    const tabCounts = useMemo(() => {
        let paid = 0
        let credit = 0
        let quotation = 0
        searchMatchedSales.forEach(s => {
            if (s.status === 'PAID') paid++
            else if (s.status === 'CREDIT') credit++
            else if (s.status === 'QUOTATION') quotation++
        })
        return { all: searchMatchedSales.length, paid, credit, quotation }
    }, [searchMatchedSales])

    // Step 2: Filter by Financial Status Tab
    const statusFilteredSales = useMemo(() => {
        if (tab === 'ALL') return searchMatchedSales
        return searchMatchedSales.filter(s => s.status === tab)
    }, [searchMatchedSales, tab])

    // Delivery KPI Metrics across current active status & search
    const deliveryKPI = useMemo(() => {
        let pending = 0
        let partial = 0
        let delivered = 0
        statusFilteredSales.forEach(s => {
            if (s.status !== 'QUOTATION') {
                if (s.deliveryStatus === 'DELIVERED') delivered++
                else if (s.deliveryStatus === 'PARTIAL') partial++
                else pending++
            }
        })
        return { pending, partial, delivered }
    }, [statusFilteredSales])

    // Step 3: Filter by Delivery Status Sub-Tab
    const filteredSales = useMemo(() => {
        return statusFilteredSales.filter(s => {
            if (deliveryTab === 'PENDING') {
                if (s.status === 'QUOTATION' || s.deliveryStatus === 'DELIVERED' || s.deliveryStatus === 'PARTIAL') return false
            } else if (deliveryTab === 'PARTIAL') {
                if (s.deliveryStatus !== 'PARTIAL') return false
            } else if (deliveryTab === 'DELIVERED') {
                if (s.deliveryStatus !== 'DELIVERED') return false
            }
            return true
        })
    }, [statusFilteredSales, deliveryTab])

    // Live KPI Metrics
    const kpi = useMemo(() => {
        let totalSales = 0
        let totalPaid = 0
        let totalRemaining = 0
        let paidCount = 0
        let creditCount = 0
        let quotationCount = 0

        filteredSales.forEach(s => {
            totalSales += (s.total || 0)
            if (s.status === 'PAID') {
                totalPaid += (s.total || 0)
                paidCount++
            } else if (s.status === 'CREDIT') {
                totalPaid += (s.paidAmount || 0)
                totalRemaining += (s.liveValuation?.liveRemainingSDG ?? s.remainingAmount ?? 0)
                creditCount++
            } else if (s.status === 'QUOTATION') {
                quotationCount++
            }
        })

        return { totalSales, totalPaid, totalRemaining, paidCount, creditCount, quotationCount, totalCount: filteredSales.length }
    }, [filteredSales])

    // Export to Excel / CSV with UTF-8 BOM
    const exportToExcel = () => {
        if (filteredSales.length === 0) {
            alert('لا توجد بيانات متاحة للتصدير')
            return
        }
        const headers = ['رقم الفاتورة', 'العميل', 'الفرع', 'التاريخ', 'الوقت', 'الإجمالي (ج.س)', 'المدفوع', 'المتبقي', 'طريقة الدفع', 'المرجع البنكي', 'الحالة المالية', 'حالة الاستلام والصرف', 'اسم المستلم', 'ملاحظات الاستلام', 'الأصناف']
        const csvRows = [headers.join(',')]

        filteredSales.forEach(sale => {
            const dateStr = new Date(sale.createdAt).toLocaleDateString('ar-SD')
            const timeStr = new Date(sale.createdAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })
            const branchName = (sale as any).branch?.name || 'فرع الشركة'
            const paymentMethodStr = (sale as any).paymentMethod === 'CUSTOMER_BALANCE' ? 'خصم من رصيد العميل' : (sale as any).paymentMethod === 'BANK' ? 'تحويل بنكي' : (sale as any).paymentMethod === 'CHEQUE' ? 'شيك' : (sale as any).paymentMethod === 'MULTIPLE' ? 'دفع مجزأ' : (sale as any).paymentMethod === 'CREDIT' ? 'آجل' : 'نقدي'
            const financialStatusStr = sale.status === 'PAID' ? 'مسددة' : sale.status === 'CREDIT' ? 'آجلة' : 'عرض سعر'
            const deliveryStatusStr = sale.status === 'QUOTATION' ? '-' : (sale.deliveryStatus === 'DELIVERED' ? 'تم الاستلام والصرف' : 'بانتظار الاستلام')
            const deliveredByStr = sale.deliveredBy || '-'
            const deliveryNotesStr = sale.deliveryNotes || '-'
            const itemsStr = (sale.items || []).map((it: any) => `${it.quantity}x ${it.product?.name || 'صنف'}`).join(' | ')

            const row = [
                `"${sale.invoiceNumber || sale.id}"`,
                `"${(sale.customer || 'عميل نقدي').replace(/"/g, '""')}"`,
                `"${branchName.replace(/"/g, '""')}"`,
                `"${dateStr}"`,
                `"${timeStr}"`,
                `"${sale.total}"`,
                `"${sale.paidAmount || (sale.status === 'PAID' ? sale.total : 0)}"`,
                `"${sale.remainingAmount || 0}"`,
                `"${paymentMethodStr}"`,
                `"${((sale as any).bankRef || '').replace(/"/g, '""')}"`,
                `"${financialStatusStr}"`,
                `"${deliveryStatusStr}"`,
                `"${deliveredByStr.replace(/"/g, '""')}"`,
                `"${deliveryNotesStr.replace(/"/g, '""')}"`,
                `"${itemsStr.replace(/"/g, '""')}"`
            ]
            csvRows.push(row.join(','))
        })

        const csvContent = '\uFEFF' + csvRows.join('\n')
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `sales_report_${date || 'all'}.csv`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
    }

    const handleQuickPayment = async () => {
        if (!selectedSale || !paymentAmount || isNaN(parseFloat(paymentAmount))) return
        setSubmittingPayment(true)

        try {
            const res = await fetch(`/api/sales/${selectedSale.id}/pay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ amount: paymentAmount })
            })

            if (res.ok) {
                setPaymentModalOpen(false)
                setPaymentAmount('')
                refreshSales()
            } else {
                alert('حدث خطأ أثناء تسجيل الدفعة')
            }
        } catch (error) {
            console.error(error)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSubmittingPayment(false)
        }
    }

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                        {tab === 'ALL' ? <FileText size={16} /> : tab === 'PAID' ? <CheckCircle className="text-emerald-600" size={16} /> : tab === 'CREDIT' ? <Clock className="text-amber-600" size={16} /> : <FileText size={16} />}
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            {tab === 'ALL' ? 'سجل المبيعات والفواتير' : tab === 'PAID' ? 'فواتير المبيعات المسددة' : tab === 'CREDIT' ? 'المبيعات الآجلة (المتبقيات)' : 'عروض الأسعار والمسودات'}
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            متابعة فواتير البيع اليومية، التحصيل المالي، والذمم المدينة وحالة تسليم المخازن
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={refreshSales}
                        disabled={loading}
                        className="h-8 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                        title="تحديث قائمة المبيعات"
                    >
                        <RefreshCw size={13} className={loading ? 'animate-spin text-blue-600' : ''} />
                        <span className="hidden md:inline">تحديث</span>
                    </button>
                    <Button onClick={exportToExcel} variant="secondary" size="sm" className="h-8 text-xs px-2.5" title="تصدير إلى ملف إكسل">
                        <Download size={13} className="text-emerald-600" />
                        <span>تصدير إكسل</span>
                    </Button>
                    <Link href="/sales/daily">
                        <Button variant="secondary" size="sm" className="h-8 text-xs px-2.5">
                            <FileText size={13} className="text-blue-700" />
                            <span>اليومية</span>
                        </Button>
                    </Link>
                    <Link href="/sales/new">
                        <Button variant="primary" size="sm" className="h-8 text-xs px-3">
                            <Plus size={13} />
                            <span>فاتورة جديدة</span>
                        </Button>
                    </Link>
                </div>
            </section>

            {/* Compact 4-Card KPI Strip */}
            <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">إجمالي المبيعات ({kpi.totalCount})</span>
                        <div className="text-base font-black text-slate-900 font-mono truncate">
                            {kpi.totalSales.toLocaleString()} <span className="text-[10px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg shrink-0"><DollarSign size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-emerald-700 block">المحصل الفعلي (كاش/بنك)</span>
                        <div className="text-base font-black text-emerald-700 font-mono truncate">
                            {kpi.totalPaid.toLocaleString()} <span className="text-[10px] font-sans font-bold text-emerald-500">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg shrink-0"><Wallet size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-rose-700 block">الآجل المتبقي ({kpi.creditCount} فواتير)</span>
                        <div className="text-base font-black text-rose-700 font-mono truncate">
                            {kpi.totalRemaining.toLocaleString()} <span className="text-[10px] font-sans font-bold text-rose-400">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-rose-50 text-rose-600 rounded-lg shrink-0"><AlertCircle size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">توزيع الفواتير</span>
                        <div className="flex items-center gap-1.5 text-xs font-bold mt-0.5 flex-wrap">
                            <span className="text-emerald-700 font-mono">{kpi.paidCount} مسدد</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-amber-700 font-mono">{kpi.creditCount} آجل</span>
                            {kpi.quotationCount > 0 && (
                                <>
                                    <span className="text-slate-300">•</span>
                                    <span className="text-blue-700 font-mono">{kpi.quotationCount} عرض</span>
                                </>
                            )}
                        </div>
                    </div>
                    <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg shrink-0"><FileText size={15} /></div>
                </div>
            </section>

            {/* Unified Compact 2-Row Filter & Tabs Toolbar */}
            <section className="shrink-0 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs space-y-1.5">
                {/* Line 1: Search + Branch + Period Presets + From/To Dates */}
                <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="بحث برقم الفاتورة، العميل، الصنف، أو إشعار بنكك..."
                            className="w-full h-8 pr-8 pl-20 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 placeholder:text-slate-400 outline-none focus:border-blue-500 transition-all"
                        />
                        {searchTerm && (
                            <div className="absolute left-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                <span className="text-[10px] font-black font-mono bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded">
                                    {filteredSales.length}
                                </span>
                                <button type="button" onClick={() => setSearchTerm('')} className="text-slate-400 hover:text-slate-700 p-0.5 rounded" title="مسح البحث">
                                    <X size={12} />
                                </button>
                            </div>
                        )}
                    </div>

                    {currentUser?.role === 'ADMIN' && branches.length > 1 ? (
                        <div className="flex items-center gap-1 h-8 bg-slate-50 border border-slate-300 rounded-lg px-2 shrink-0">
                            <Building2 size={13} className="text-indigo-600 shrink-0" />
                            <select
                                value={selectedBranchId}
                                onChange={(e) => setSelectedBranchId(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer"
                            >
                                <option value="ALL">كل الفروع</option>
                                {branches.map(b => (
                                    <option key={b.id} value={String(b.id)}>{b.name}</option>
                                ))}
                            </select>
                        </div>
                    ) : currentUser?.branch?.name ? (
                        <div className="flex items-center gap-1 h-8 bg-slate-50 border border-slate-200 rounded-lg px-2 shrink-0 text-[11px] font-bold text-slate-700">
                            <Building2 size={13} className="text-indigo-600 shrink-0" />
                            <span>{currentUser.branch.name}</span>
                        </div>
                    ) : null}

                    <div className="flex items-center bg-slate-100 rounded-lg p-0.5 gap-0.5 shrink-0">
                        <button type="button" onClick={setTodayPreset} className={`px-2 py-1 text-[11px] font-bold rounded-md ${datePreset === 'TODAY' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'}`}>اليوم</button>
                        <button type="button" onClick={setYesterdayPreset} className={`px-2 py-1 text-[11px] font-bold rounded-md ${datePreset === 'YESTERDAY' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'}`}>أمس</button>
                        <button type="button" onClick={setThisWeekPreset} className={`px-2 py-1 text-[11px] font-bold rounded-md ${datePreset === 'THIS_WEEK' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'}`}>أسبوع</button>
                        <button type="button" onClick={setThisMonthPreset} className={`px-2 py-1 text-[11px] font-bold rounded-md ${datePreset === 'THIS_MONTH' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'}`}>شهر</button>
                        <button type="button" onClick={setAllTimePreset} className={`px-2 py-1 text-[11px] font-bold rounded-md ${datePreset === 'ALL' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}>الكل</button>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                        <input type="date" value={startDate} onChange={(e) => handleStartDateChange(e.target.value)} className="h-8 px-1.5 w-[118px] bg-white border border-slate-300 focus:border-blue-500 rounded-lg text-[11px] font-bold font-mono text-slate-800 outline-none" />
                        <span className="text-[10px] text-slate-400">←</span>
                        <input type="date" value={endDate} onChange={(e) => handleEndDateChange(e.target.value)} className="h-8 px-1.5 w-[118px] bg-white border border-slate-300 focus:border-blue-500 rounded-lg text-[11px] font-bold font-mono text-slate-800 outline-none" />
                        <div className="flex items-center bg-white rounded-lg border border-slate-300 overflow-hidden h-8">
                            <button type="button" onClick={() => changeDateByDays(1)} className="h-full px-1.5 text-slate-600 hover:bg-slate-100 border-l border-slate-200" title="اليوم التالي"><ChevronRight size={13} /></button>
                            <button type="button" onClick={() => changeDateByDays(-1)} className="h-full px-1.5 text-slate-600 hover:bg-slate-100" title="اليوم السابق"><ChevronLeft size={13} /></button>
                        </div>
                    </div>
                </div>

                {/* Line 2: Financial Status Tabs + Delivery Status Pills */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                    <div className="flex items-center gap-1 overflow-x-auto">
                        <button type="button" onClick={() => setTab('ALL')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${tab === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                            <span>الكل</span><span className={`px-1 rounded-full text-[10px] font-mono ${tab === 'ALL' ? 'bg-white/20' : 'bg-slate-200'}`}>{tabCounts.all}</span>
                        </button>
                        <button type="button" onClick={() => setTab('PAID')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${tab === 'PAID' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                            <CheckCircle size={12} /><span>مسددة</span><span className={`px-1 rounded-full text-[10px] font-mono ${tab === 'PAID' ? 'bg-white/20' : 'bg-emerald-100 text-emerald-800'}`}>{tabCounts.paid}</span>
                        </button>
                        <button type="button" onClick={() => setTab('CREDIT')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${tab === 'CREDIT' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                            <Clock size={12} /><span>آجلة</span><span className={`px-1 rounded-full text-[10px] font-mono ${tab === 'CREDIT' ? 'bg-white/20' : 'bg-amber-100 text-amber-900'}`}>{tabCounts.credit}</span>
                        </button>
                        <button type="button" onClick={() => setTab('QUOTATION')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${tab === 'QUOTATION' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                            <FileText size={12} /><span>عروض أسعار</span><span className={`px-1 rounded-full text-[10px] font-mono ${tab === 'QUOTATION' ? 'bg-white/20' : 'bg-blue-100 text-blue-800'}`}>{tabCounts.quotation}</span>
                        </button>
                    </div>

                    <div className="flex items-center gap-1 overflow-x-auto">
                        <span className="text-[11px] font-bold text-slate-500 ml-1 hidden xl:inline-flex items-center gap-1"><PackageCheck size={13} className="text-blue-600" /> الاستلام:</span>
                        <button type="button" onClick={() => setDeliveryTab('ALL')} className={`px-2 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap ${deliveryTab === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>الكل</button>
                        <button type="button" onClick={() => setDeliveryTab('PENDING')} className={`px-2 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${deliveryTab === 'PENDING' ? 'bg-amber-500 text-slate-950' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
                            <Clock size={11} /><span>بانتظار الاستلام</span><span className="font-mono text-[10px]">({deliveryKPI.pending})</span>
                        </button>
                        <button type="button" onClick={() => setDeliveryTab('PARTIAL')} className={`px-2 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${deliveryTab === 'PARTIAL' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-900 border border-blue-200'}`}>
                            <Layers size={11} /><span>جزئي</span><span className="font-mono text-[10px]">({deliveryKPI.partial})</span>
                        </button>
                        <button type="button" onClick={() => setDeliveryTab('DELIVERED')} className={`px-2 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap flex items-center gap-1 ${deliveryTab === 'DELIVERED' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
                            <CheckCircle size={11} /><span>مستلم</span><span className="font-mono text-[10px]">({deliveryKPI.delivered})</span>
                        </button>

                        {(searchTerm || tab !== 'ALL' || deliveryTab !== 'ALL' || datePreset !== 'THIS_MONTH' || (currentUser?.role === 'ADMIN' && selectedBranchId !== 'ALL')) && (
                            <button type="button" onClick={resetAllFilters} className="text-[11px] font-bold text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg flex items-center gap-1 shrink-0">
                                <RotateCcw size={11} /><span>ضبط</span>
                            </button>
                        )}
                    </div>
                </div>
            </section>

            {customerFilter && (
                <div className="shrink-0 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1.5 rounded-lg flex items-center justify-between text-xs">
                    <span className="font-bold flex items-center gap-1.5">
                        <CheckCircle size={14} className="text-emerald-500" />
                        نتائج العميل: <span className="font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded">{customerFilter}</span>
                    </span>
                    <button
                        onClick={() => {
                            setCustomerFilter('')
                            setThisMonthPreset()
                            window.history.replaceState({}, '', '/sales')
                        }}
                        className="text-emerald-600 hover:bg-emerald-100 p-1 rounded-full"
                        title="إلغاء الفلتر"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            {/* Scrollable Sales Data Table */}
            <Card className="flex-1 min-h-0 overflow-hidden border border-slate-200 shadow-2xs p-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                    <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-black border-b border-slate-200 text-[11px]">
                            <tr>
                                <th className="py-2 px-2.5">{tab === 'QUOTATION' ? 'الرمز' : 'الرقم'}</th>
                                <th className="py-2 px-2.5">العميل</th>
                                <th className="py-2 px-2.5">الفرع</th>
                                <th className="py-2 px-2.5">التاريخ</th>
                                <th className="py-2 px-2.5">الإجمالي والدفع</th>
                                <th className="py-2 px-2.5">الأصناف</th>
                                <th className="py-2 px-2.5">السداد</th>
                                <th className="py-2 px-2.5">الاستلام</th>
                                <th className="py-2 px-2.5 text-center">إجراءات</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={9} className="p-10 text-center text-slate-400">
                                        <div className="flex flex-col items-center justify-center gap-2">
                                            <Loader2 size={24} className="animate-spin text-blue-600" />
                                            <span className="font-bold text-xs">جاري تحميل سجل المبيعات...</span>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredSales.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="p-10 text-center text-slate-400">
                                        <div className="flex flex-col items-center justify-center gap-2.5">
                                            <FileText size={32} className="opacity-40" />
                                            <span className="font-black text-xs text-slate-700">لا توجد فواتير مطابقة للبحث أو الفلتر المختار</span>
                                            <div className="flex flex-wrap items-center justify-center gap-2">
                                                {datePreset !== 'ALL' && (
                                                    <button type="button" onClick={setAllTimePreset} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold">
                                                        عرض كل التواريخ
                                                    </button>
                                                )}
                                                {tab !== 'ALL' && (
                                                    <button type="button" onClick={() => setTab('ALL')} className="px-3 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold">
                                                        عرض كل الحالات
                                                    </button>
                                                )}
                                                {searchTerm && (
                                                    <button type="button" onClick={() => setSearchTerm('')} className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold">
                                                        مسح البحث
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredSales.map(sale => (
                                    <tr key={sale.id} className="hover:bg-blue-50/40 transition-colors">
                                        <td className="py-2 px-2.5 font-mono font-black text-slate-800 whitespace-nowrap">
                                            {sale.status === 'QUOTATION' ? (
                                                <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[11px] font-bold">مسودة</span>
                                            ) : (
                                                <span className="text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100 font-mono font-black text-xs">
                                                    #{sale.invoiceNumber || sale.id}
                                                </span>
                                            )}
                                        </td>

                                        <td className="py-2 px-2.5 font-black text-slate-900 max-w-[140px] truncate" title={sale.customer || 'عميل نقدي'}>
                                            {sale.customer || 'عميل نقدي'}
                                        </td>

                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200/60">
                                                <Building2 size={11} className="text-indigo-500" />
                                                <span>{(sale as any).branch?.name || 'الفرع'}</span>
                                            </span>
                                            {(sale as any).dispatchBranch && (sale as any).dispatchBranchId !== sale.branch?.id && (
                                                <span className="block text-[9.5px] text-amber-700 font-bold mt-0.5">
                                                    صرف: {(sale as any).dispatchBranch?.name}
                                                </span>
                                            )}
                                        </td>

                                        <td className="py-2 px-2.5 text-slate-600 text-[11px] whitespace-nowrap">
                                            <span className="font-bold text-slate-800 font-mono block">{new Date(sale.createdAt).toLocaleDateString('ar-SD')}</span>
                                            <span className="text-[10px] text-slate-400 font-mono">{new Date(sale.createdAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}</span>
                                        </td>

                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                            <div className="font-black text-slate-900 font-mono text-xs">
                                                {sale.total.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                                            </div>
                                            {(sale as any).currency && (sale as any).currency !== 'SDG' && (
                                                <span className="text-[10px] font-mono font-bold text-emerald-700 block">
                                                    {(sale.total / ((sale as any).currencyRate || 1)).toLocaleString(undefined, { maximumFractionDigits: 2 })} {(sale as any).currency}
                                                </span>
                                            )}
                                            <div className="mt-0.5">
                                                {(sale as any).paymentMethod === 'CUSTOMER_BALANCE' ? (
                                                    <span className="text-[9.5px] bg-teal-50 text-teal-800 px-1.5 py-0.2 rounded font-bold border border-teal-200">خصم رصيد</span>
                                                ) : (sale as any).paymentMethod === 'BANK' ? (
                                                    <span className="text-[9.5px] bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded font-bold border border-blue-200">
                                                        {(sale as any).bankName || 'بنك'} {(sale as any).bankRef ? `#${(sale as any).bankRef}` : ''}
                                                    </span>
                                                ) : (sale as any).paymentMethod === 'CHEQUE' ? (
                                                    <span className="text-[9.5px] bg-amber-50 text-amber-800 px-1.5 py-0.2 rounded font-bold border border-amber-200">شيك</span>
                                                ) : (sale as any).paymentMethod === 'MULTIPLE' ? (
                                                    <span className="text-[9.5px] bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded font-bold border border-purple-200">دفع مجزأ</span>
                                                ) : (sale as any).paymentMethod === 'CREDIT' ? (
                                                    <span className="text-[9.5px] bg-rose-50 text-rose-700 px-1.5 py-0.2 rounded font-bold border border-rose-200">بيع آجل</span>
                                                ) : (
                                                    <span className="text-[9.5px] bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded font-bold border border-emerald-200">نقدي</span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="py-2 px-2.5">
                                            <div className="flex flex-col gap-0.5 max-w-[200px]">
                                                {sale.items.slice(0, 2).map((item: any, i: number) => (
                                                    <span key={i} className="text-[10.5px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded border border-slate-200/80 truncate">
                                                        <span className="font-black text-blue-600">{item.quantity}</span> × {item.product?.name || 'صنف'}
                                                    </span>
                                                ))}
                                                {sale.items.length > 2 && (
                                                    <span className="text-[10px] text-slate-500 font-bold">+{sale.items.length - 2} أصناف أخرى</span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                            {sale.status === 'PAID' ? (
                                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1">
                                                    <CheckCircle size={11} /> مسددة
                                                </span>
                                            ) : sale.status === 'CREDIT' ? (
                                                <div className="flex flex-col gap-0.5">
                                                    <div className="flex items-center gap-1">
                                                        <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded text-[10.5px] font-bold inline-flex items-center gap-0.5">
                                                            <Clock size={10} /> آجلة
                                                        </span>
                                                        {sale.creditPricingMode === 'FLOATING_USD' && <span className="bg-blue-50 text-blue-800 border border-blue-200 px-1 rounded text-[9.5px] font-bold">USD</span>}
                                                        {sale.creditPricingMode === 'FLOATING_AED' && <span className="bg-teal-50 text-teal-800 border border-teal-200 px-1 rounded text-[9.5px] font-bold">AED</span>}
                                                    </div>
                                                    <span className="text-[10.5px] text-rose-600 font-black font-mono">
                                                        {(sale.liveValuation?.liveRemainingSDG ?? sale.remainingAmount ?? 0).toLocaleString()} ج.س
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md text-[11px] font-bold">عرض سعر</span>
                                            )}
                                        </td>

                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                            {sale.status === 'QUOTATION' ? (
                                                <span className="text-slate-400 font-mono">-</span>
                                            ) : sale.deliveryStatus === 'DELIVERED' ? (
                                                <div className="flex flex-col gap-0.5 items-start">
                                                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1">
                                                        <PackageCheck size={11} /> مستلم
                                                    </span>
                                                    <button
                                                        onClick={() => { setSelectedDeliverySale(sale); setDeliveryModalOpen(true) }}
                                                        className="text-[10px] text-blue-600 hover:underline font-bold flex items-center gap-0.5"
                                                    >
                                                        <RotateCcw size={9} /> تصحيح
                                                    </button>
                                                </div>
                                            ) : sale.deliveryStatus === 'PARTIAL' ? (
                                                <div className="flex flex-col gap-0.5 items-start">
                                                    <span className="bg-blue-50 text-blue-900 border border-blue-200 px-2 py-0.5 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1">
                                                        <Layers size={11} /> جزئي
                                                    </span>
                                                    <button
                                                        onClick={() => { setSelectedDeliverySale(sale); setDeliveryModalOpen(true) }}
                                                        className="text-[10px] bg-blue-600 hover:bg-blue-700 text-white font-bold px-1.5 py-0.5 rounded"
                                                    >
                                                        صرف الباقي
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex flex-col gap-0.5 items-start">
                                                    <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1">
                                                        <Clock size={11} /> بانتظار
                                                    </span>
                                                    <button
                                                        onClick={() => { setSelectedDeliverySale(sale); setDeliveryModalOpen(true) }}
                                                        className="text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-1.5 py-0.5 rounded"
                                                    >
                                                        تسليم
                                                    </button>
                                                </div>
                                            )}
                                        </td>

                                        <td className="py-2 px-2.5">
                                            <div className="flex items-center gap-1 justify-center">
                                                {sale.status !== 'QUOTATION' && (
                                                    <Button
                                                        variant="outline"
                                                        onClick={() => { setSelectedDeliverySale(sale); setDeliveryModalOpen(true) }}
                                                        className={`p-1 text-xs border ${sale.deliveryStatus === 'DELIVERED' ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50' : 'border-amber-300 text-amber-800 hover:bg-amber-50'}`}
                                                        title="تصحيح / تحديث حالة الاستلام"
                                                    >
                                                        <PackageCheck size={13} />
                                                    </Button>
                                                )}
                                                {sale.status === 'CREDIT' && (
                                                    <Button
                                                        variant="outline"
                                                        onClick={() => {
                                                            setSelectedSale(sale)
                                                            setPaymentAmount(sale.remainingAmount?.toString() || '')
                                                            setPaymentModalOpen(true)
                                                        }}
                                                        className="px-2 py-1 text-[11px] bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 font-bold"
                                                        title="تسجيل دفعة تحصيل"
                                                    >
                                                        <CreditCard size={12} className="ml-0.5 text-amber-600" />
                                                        <span>تسديد</span>
                                                    </Button>
                                                )}
                                                <Link href={`/sales/${sale.id}`}>
                                                    <Button variant="outline" className="p-1 border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700" title="عرض الفاتورة">
                                                        <Eye size={13} />
                                                    </Button>
                                                </Link>
                                                <Link href={`/sales/${sale.id}/edit`}>
                                                    <Button variant="outline" className="p-1 border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700" title="تعديل الفاتورة">
                                                        <Edit size={13} />
                                                    </Button>
                                                </Link>
                                                <Button
                                                    variant="outline"
                                                    onClick={() => window.open(`/sales/${sale.id}?print=true`, '_blank')}
                                                    className="p-1 border-slate-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                                                    title="طباعة مباشرة"
                                                >
                                                    <Printer size={13} />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>

            {/* Smart Credit Payment Modal */}
            <CreditPaymentModal
                isOpen={paymentModalOpen}
                saleId={selectedSale?.id ?? null}
                onClose={() => {
                    setPaymentModalOpen(false)
                    setSelectedSale(null)
                }}
                onSuccess={() => {
                    refreshSales()
                }}
            />

            {/* Delivery Correction Modal */}
            <DeliveryCorrectionModal
                isOpen={deliveryModalOpen}
                sale={selectedDeliverySale}
                onClose={() => {
                    setDeliveryModalOpen(false)
                    setSelectedDeliverySale(null)
                }}
                onSuccess={(updated) => {
                    setSales(prev => prev.map(s => s.id === updated.id ? { ...s, ...updated } : s))
                }}
            />
        </WorkspaceShell>
    )
}
