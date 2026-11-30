'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { Plus, Eye, FileText, CheckCircle, Clock, ChevronRight, ChevronLeft, CreditCard, X, Loader2, Printer, Edit, Search, Download, DollarSign, Wallet, AlertCircle, Building2, Calendar, RefreshCw, PackageCheck, Truck, RotateCcw, Layers } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useMemo } from 'react'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'

interface Sale {
    id: number
    invoiceNumber?: number
    customer: string
    total: number
    paidAmount?: number
    remainingAmount?: number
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
                totalRemaining += (s.remainingAmount || 0)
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
            const paymentMethodStr = (sale as any).paymentMethod === 'BANK' ? 'تحويل بنكي' : (sale as any).paymentMethod === 'CHEQUE' ? 'شيك' : (sale as any).paymentMethod === 'MULTIPLE' ? 'دفع مجزأ' : (sale as any).paymentMethod === 'CREDIT' ? 'آجل' : 'نقدي'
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
        <main className="min-h-screen bg-slate-50">
            <Navbar />
            <div className="container mx-auto p-3 sm:p-6 max-w-7xl animate-fade-in-up space-y-6">
                
                {/* Header Title & Primary Action Buttons */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 flex items-center gap-2.5">
                            {tab === 'ALL' ? <FileText className="text-slate-600" /> : tab === 'PAID' ? <CheckCircle className="text-emerald-600" /> : tab === 'CREDIT' ? <Clock className="text-amber-600" /> : <FileText className="text-blue-600" />}
                            <span>{tab === 'ALL' ? 'سجل المبيعات الشامل' : tab === 'PAID' ? 'فواتير المبيعات المسددة' : tab === 'CREDIT' ? 'المبيعات الآجلة (المتبقيات)' : 'عروض الأسعار والمسودات'}</span>
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1">
                            متابعة دقيقة لحركة فواتير البيع اليومية، التحصيل المالي، والذمم المدينة
                        </p>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
                        <Button 
                            onClick={exportToExcel}
                            variant="outline" 
                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 py-2.5 px-4 border-slate-300 text-slate-700 bg-white hover:bg-slate-50 font-bold text-xs shadow-xs"
                            title="تصدير إلى ملف إكسل"
                        >
                            <Download size={16} className="text-emerald-600" />
                            <span>تصدير إكسل</span>
                        </Button>

                        <Link href="/sales/daily" className="flex-1 sm:flex-none">
                            <Button variant="outline" className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 border-slate-300 text-slate-700 bg-white hover:bg-slate-50 font-bold text-xs shadow-xs">
                                <FileText size={16} className="text-blue-600" />
                                <span>تقرير اليومية</span>
                            </Button>
                        </Link>
                        
                        <Link href="/sales/new" className="flex-1 sm:flex-none">
                            <Button className="w-full flex items-center justify-center gap-1.5 py-2.5 px-5 font-black text-xs shadow-md shadow-blue-500/20">
                                <Plus size={16} />
                                <span>فاتورة جديدة</span>
                            </Button>
                        </Link>
                    </div>
                </div>

                {/* 1. Live Executive KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {/* Total Invoiced */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500">إجمالي المبيعات</span>
                            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                                <DollarSign size={18} />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 mt-2 font-mono">
                            {kpi.totalSales.toLocaleString()} <span className="text-xs font-bold font-sans text-slate-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-400 mt-1 block">
                            من {kpi.totalCount} عملية بيع
                        </span>
                    </div>

                    {/* Total Cash & Bank Collected */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-emerald-600">المحصل الفعلي (خزينة/بنك)</span>
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                <Wallet size={18} />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-emerald-700 mt-2 font-mono">
                            {kpi.totalPaid.toLocaleString()} <span className="text-xs font-bold font-sans text-emerald-500">ج.س</span>
                        </div>
                        <span className="text-[11px] font-bold text-emerald-600/80 mt-1 block">
                            سيولة نقدية محصلة
                        </span>
                    </div>

                    {/* Total Receivables (Credit) */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-rose-600">الآجل المتبقي (الذمم)</span>
                            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
                                <AlertCircle size={18} />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-rose-700 mt-2 font-mono">
                            {kpi.totalRemaining.toLocaleString()} <span className="text-xs font-bold font-sans text-rose-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-bold text-rose-600/80 mt-1 block">
                            {kpi.creditCount} فواتير آجلة
                        </span>
                    </div>

                    {/* Invoices Count Breakdown */}
                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500">عدد العمليات</span>
                            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                                <FileText size={18} />
                            </div>
                        </div>
                        <div className="text-xl sm:text-2xl font-black text-indigo-900 mt-2 font-mono">
                            {kpi.totalCount} <span className="text-xs font-bold font-sans text-slate-400">فاتورة</span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] font-bold">
                            <span className="text-emerald-600">{kpi.paidCount} مسدد</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-amber-600">{kpi.creditCount} آجل</span>
                            {kpi.quotationCount > 0 && (
                                <>
                                    <span className="text-slate-300">•</span>
                                    <span className="text-blue-600">{kpi.quotationCount} عرض</span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* 2. Comprehensive Filter, Search & Date Range Bar */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3.5">

                    {/* Row 1: Wide Search Box + Branch Selector + Refresh */}
                    <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                        {/* Instant Search Box */}
                        <div className="relative flex-1">
                            <Search size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="ابحث برقم الفاتورة، اسم العميل، الصنف، الفرع، أو آخر 5 أرقام من إشعار بنكك..."
                                className="w-full h-11 pr-10 pl-28 bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-800 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                            />
                            {searchTerm && (
                                <div className="absolute left-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                                    <span className="text-[11px] font-black font-mono bg-blue-100 text-blue-800 px-2 py-0.5 rounded-md">
                                        {filteredSales.length} نتيجة
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setSearchTerm('')}
                                        className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 p-1 rounded-lg transition-colors"
                                        title="مسح البحث"
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Branch Filter (Admin chooses ALL or any branch; Staff sees their branch badge) */}
                        {currentUser?.role === 'ADMIN' && branches.length > 1 ? (
                            <div className="flex items-center gap-1.5 h-11 bg-slate-50 border border-slate-300 rounded-xl px-3 shrink-0">
                                <Building2 size={16} className="text-indigo-600 shrink-0" />
                                <select
                                    value={selectedBranchId}
                                    onChange={(e) => setSelectedBranchId(e.target.value)}
                                    className="bg-transparent text-xs sm:text-sm font-black text-slate-800 outline-none cursor-pointer min-w-[130px]"
                                >
                                    <option value="ALL">🏢 كل الفروع</option>
                                    {branches.map(b => (
                                        <option key={b.id} value={String(b.id)}>{b.name}</option>
                                    ))}
                                </select>
                            </div>
                        ) : currentUser?.branch?.name ? (
                            <div className="flex items-center gap-1.5 h-11 bg-slate-50 border border-slate-200 rounded-xl px-3 shrink-0 text-xs font-black text-slate-700">
                                <Building2 size={15} className="text-indigo-600 shrink-0" />
                                <span>{currentUser.branch.name}</span>
                            </div>
                        ) : null}

                        <button
                            type="button"
                            onClick={refreshSales}
                            disabled={loading}
                            className="h-11 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                            title="تحديث قائمة المبيعات"
                        >
                            <RefreshCw size={15} className={loading ? 'animate-spin text-blue-600' : ''} />
                            <span className="hidden sm:inline">تحديث</span>
                        </button>
                    </div>

                    {/* Row 2: Dedicated Spacious Date Range Bar (شريط المدة) */}
                    <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-2.5 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                        {/* Quick Period Presets */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-slate-700 flex items-center gap-1 ml-1 shrink-0">
                                <Calendar size={15} className="text-blue-600" />
                                <span>المدة:</span>
                            </span>
                            <div className="flex items-center bg-white rounded-xl border border-slate-200 p-1 gap-1 flex-wrap shadow-2xs">
                                <button
                                    type="button"
                                    onClick={setTodayPreset}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        datePreset === 'TODAY'
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    اليوم
                                </button>
                                <button
                                    type="button"
                                    onClick={setYesterdayPreset}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        datePreset === 'YESTERDAY'
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    أمس
                                </button>
                                <button
                                    type="button"
                                    onClick={setThisWeekPreset}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        datePreset === 'THIS_WEEK'
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    هذا الأسبوع
                                </button>
                                <button
                                    type="button"
                                    onClick={setThisMonthPreset}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        datePreset === 'THIS_MONTH'
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    هذا الشهر
                                </button>
                                <button
                                    type="button"
                                    onClick={setAllTimePreset}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        datePreset === 'ALL'
                                            ? 'bg-slate-900 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    كل التواريخ
                                </button>
                            </div>
                        </div>

                        {/* Custom From/To Date Pickers + Day Stepper */}
                        <div className="flex items-center gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                                <label className="text-[11px] font-black text-slate-600 shrink-0">من:</label>
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => handleStartDateChange(e.target.value)}
                                    className="h-9 px-2.5 w-[142px] bg-white border border-slate-300 focus:border-blue-500 rounded-lg text-xs font-bold font-mono text-slate-800 outline-none shadow-2xs"
                                />
                            </div>
                            <div className="flex items-center gap-1.5">
                                <label className="text-[11px] font-black text-slate-600 shrink-0">إلى:</label>
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => handleEndDateChange(e.target.value)}
                                    className="h-9 px-2.5 w-[142px] bg-white border border-slate-300 focus:border-blue-500 rounded-lg text-xs font-bold font-mono text-slate-800 outline-none shadow-2xs"
                                />
                            </div>

                            {/* Quick +/- 1 Day Stepper */}
                            <div className="flex items-center bg-white rounded-lg border border-slate-300 overflow-hidden shadow-2xs">
                                <button
                                    type="button"
                                    onClick={() => changeDateByDays(1)}
                                    className="h-9 px-2 text-slate-600 hover:bg-slate-100 transition-colors border-l border-slate-200"
                                    title="اليوم التالي"
                                >
                                    <ChevronRight size={15} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => changeDateByDays(-1)}
                                    className="h-9 px-2 text-slate-600 hover:bg-slate-100 transition-colors"
                                    title="اليوم السابق"
                                >
                                    <ChevronLeft size={15} />
                                </button>
                            </div>

                            {searchTerm.trim() && datePreset !== 'ALL' && (
                                <button
                                    type="button"
                                    onClick={setAllTimePreset}
                                    className="h-9 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-black transition-colors shadow-2xs"
                                >
                                    بحث في كل التواريخ
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Row 3: Financial Status Tabs (With Real Live Counts on ALL Tabs) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <div className="flex gap-1.5 overflow-x-auto">
                            <button
                                type="button"
                                onClick={() => setTab('ALL')}
                                className={`px-4 py-2 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    tab === 'ALL'
                                        ? 'bg-slate-900 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                <span>الكل</span>
                                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${tab === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                                    {tabCounts.all}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setTab('PAID')}
                                className={`px-4 py-2 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    tab === 'PAID'
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                <CheckCircle size={14} />
                                <span>الفواتير المسددة</span>
                                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${tab === 'PAID' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                                    {tabCounts.paid}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setTab('CREDIT')}
                                className={`px-4 py-2 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    tab === 'CREDIT'
                                        ? 'bg-amber-600 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                <Clock size={14} />
                                <span>المبيعات الآجلة</span>
                                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${tab === 'CREDIT' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'}`}>
                                    {tabCounts.credit}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setTab('QUOTATION')}
                                className={`px-4 py-2 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    tab === 'QUOTATION'
                                        ? 'bg-blue-600 text-white shadow-sm'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                <FileText size={14} />
                                <span>عروض الأسعار</span>
                                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${tab === 'QUOTATION' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-800'}`}>
                                    {tabCounts.quotation}
                                </span>
                            </button>
                        </div>

                        {(searchTerm || tab !== 'ALL' || deliveryTab !== 'ALL' || datePreset !== 'THIS_MONTH' || (currentUser?.role === 'ADMIN' && selectedBranchId !== 'ALL')) && (
                            <button
                                type="button"
                                onClick={resetAllFilters}
                                className="text-[11px] font-black text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1"
                            >
                                <RotateCcw size={12} />
                                <span>إعادة ضبط الفلاتر</span>
                            </button>
                        )}
                    </div>

                    {/* Delivery Status Sub-Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <div className="flex items-center gap-1.5 overflow-x-auto">
                            <span className="text-xs font-black text-slate-700 ml-1 flex items-center gap-1 shrink-0">
                                <PackageCheck size={15} className="text-blue-600" />
                                <span>حالة استلام البضاعة:</span>
                            </span>
                            <button
                                onClick={() => setDeliveryTab('ALL')}
                                className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all whitespace-nowrap ${
                                    deliveryTab === 'ALL'
                                        ? 'bg-slate-800 text-white shadow-xs'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                }`}
                            >
                                <span>الكل</span>
                            </button>
                            <button
                                onClick={() => setDeliveryTab('PENDING')}
                                className={`px-3 py-1.5 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    deliveryTab === 'PENDING'
                                        ? 'bg-amber-500 text-slate-950 shadow-sm ring-2 ring-amber-400/50'
                                        : 'bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-300'
                                }`}
                                title="الفواتير التي لم يأتِ أصحابها لاستلام بضاعتهم بعد"
                            >
                                <Clock size={13} className="text-amber-800 animate-pulse" />
                                <span>لم يأتِ صاحبه بعد للاستلام</span>
                                <span className="bg-amber-200 text-amber-950 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold">
                                    {deliveryKPI.pending}
                                </span>
                            </button>
                            <button
                                onClick={() => setDeliveryTab('PARTIAL')}
                                className={`px-3 py-1.5 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    deliveryTab === 'PARTIAL'
                                        ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-500/50'
                                        : 'bg-blue-50 text-blue-900 hover:bg-blue-100 border border-blue-200'
                                }`}
                                title="الفواتير التي تم استلام جزء منها وباقي جزء بالمخزن"
                            >
                                <Layers size={13} className="text-blue-700" />
                                <span>استلام جزئي</span>
                                <span className="bg-blue-200 text-blue-950 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold">
                                    {deliveryKPI.partial}
                                </span>
                            </button>
                            <button
                                onClick={() => setDeliveryTab('DELIVERED')}
                                className={`px-3 py-1.5 rounded-xl font-black text-xs transition-all whitespace-nowrap flex items-center gap-1.5 ${
                                    deliveryTab === 'DELIVERED'
                                        ? 'bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/50'
                                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                                }`}
                                title="الفواتير التي تم تسليم وصرف بضاعتها بالكامل"
                            >
                                <CheckCircle size={13} className="text-emerald-700" />
                                <span>تم الاستلام والصرف بالكامل</span>
                                <span className="bg-emerald-200 text-emerald-950 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold">
                                    {deliveryKPI.delivered}
                                </span>
                            </button>
                        </div>

                        {deliveryTab === 'PENDING' && (
                            <div className="text-[11px] text-amber-800 font-bold bg-amber-50 px-3 py-1 rounded-lg border border-amber-200">
                                ⏳ يتم الآن عرض الفواتير التي لم يحضر أصحابها لاستلام البضاعة بعد
                            </div>
                        )}
                        {deliveryTab === 'PARTIAL' && (
                            <div className="text-[11px] text-blue-800 font-bold bg-blue-50 px-3 py-1 rounded-lg border border-blue-200">
                                🔄 يتم الآن عرض الفواتير ذات الاستلام الجزئي (تم استلام جزء وباقي جزء بالمخزن)
                            </div>
                        )}
                    </div>
                </div>

                {customerFilter && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between shadow-xs">
                        <span className="font-bold text-xs sm:text-sm flex items-center gap-2">
                            <CheckCircle size={18} className="text-emerald-500" /> 
                            يتم عرض نتائج البحث الخاصة بالعميل: <span className="font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md">{customerFilter}</span>
                        </span>
                        <button 
                            onClick={() => {
                                setCustomerFilter('')
                                setThisMonthPreset()
                                window.history.replaceState({}, '', '/sales')
                            }} 
                            className="text-emerald-600 hover:bg-emerald-100 p-1.5 rounded-full transition-colors"
                            title="إلغاء الفلتر"
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}

                <Card className="overflow-hidden border border-slate-200 shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs sm:text-sm">
                            <thead className="bg-slate-100/90 text-slate-700 font-black border-b border-slate-200 text-xs">
                                <tr>
                                    <th className="p-3.5 sm:p-4">{tab === 'QUOTATION' ? 'الرمز' : 'رقم الفاتورة'}</th>
                                    <th className="p-3.5 sm:p-4">العميل</th>
                                    <th className="p-3.5 sm:p-4">الفرع والمستودع</th>
                                    <th className="p-3.5 sm:p-4">التاريخ والوقت</th>
                                    <th className="p-3.5 sm:p-4">الإجمالي وطريقة الدفع</th>
                                    <th className="p-3.5 sm:p-4">تفاصيل الأصناف</th>
                                    <th className="p-3.5 sm:p-4">حالة السداد</th>
                                    <th className="p-3.5 sm:p-4">حالة استلام البضاعة</th>
                                    <th className="p-3.5 sm:p-4 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={9} className="p-12 text-center text-slate-400">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                                <Loader2 size={28} className="animate-spin text-blue-600" />
                                                <span className="font-bold text-xs">جاري تحميل سجل المبيعات...</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : filteredSales.length === 0 ? (
                                    <tr>
                                        <td colSpan={9} className="p-12 text-center text-slate-400">
                                            <div className="flex flex-col items-center justify-center gap-3">
                                                <FileText size={42} className="opacity-40" />
                                                <span className="font-black text-sm text-slate-700">لا توجد فواتير مطابقة للبحث أو الفلتر المختار</span>
                                                <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                                                    {datePreset !== 'ALL' && (
                                                        <button
                                                            type="button"
                                                            onClick={setAllTimePreset}
                                                            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-black shadow-xs transition-colors"
                                                        >
                                                            📅 عرض كل التواريخ
                                                        </button>
                                                    )}
                                                    {tab !== 'ALL' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setTab('ALL')}
                                                            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-black shadow-xs transition-colors"
                                                        >
                                                            عرض كل الحالات (المسدد والآجل)
                                                        </button>
                                                    )}
                                                    {searchTerm && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSearchTerm('')}
                                                            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-black transition-colors"
                                                        >
                                                            مسح نص البحث
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredSales.map(sale => (
                                        <tr key={sale.id} className="hover:bg-blue-50/40 transition-colors">
                                            <td className="p-3.5 sm:p-4 font-mono font-black text-slate-800">
                                                {sale.status === 'QUOTATION' ? (
                                                    <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded text-xs font-mono font-bold">مسودة</span>
                                                ) : (
                                                    <span className="text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-100 font-mono font-black text-xs sm:text-sm">
                                                        #{sale.invoiceNumber || sale.id}
                                                    </span>
                                                )}
                                            </td>
                                            
                                            <td className="p-3.5 sm:p-4">
                                                <div className="font-black text-slate-900 leading-snug">{sale.customer || 'عميل نقدي'}</div>
                                            </td>

                                            <td className="p-3.5 sm:p-4">
                                                <div className="flex flex-col gap-1">
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md w-fit border border-slate-200/60">
                                                        <Building2 size={12} className="text-indigo-500" />
                                                        <span>{(sale as any).branch?.name || 'فرع الشركة'}</span>
                                                    </span>
                                                    {(sale as any).dispatchBranch && (sale as any).dispatchBranchId !== sale.branch?.id && (
                                                        <span className="text-[10px] text-amber-700 font-bold">
                                                            صرف: {(sale as any).dispatchBranch?.name}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="p-3.5 sm:p-4 text-slate-600 text-xs">
                                                <span className="font-bold text-slate-800 font-mono block">
                                                    {new Date(sale.createdAt).toLocaleDateString('ar-SD')}
                                                </span>
                                                <span className="text-[11px] text-slate-400 font-mono">
                                                    {new Date(sale.createdAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </td>

                                            <td className="p-3.5 sm:p-4">
                                                <div className="font-black text-slate-900 font-mono text-sm">
                                                    {sale.total.toLocaleString()} <span className="text-[11px] font-sans font-bold text-slate-500">ج.س</span>
                                                </div>
                                                
                                                {/* Currency Tag */}
                                                {(sale as any).currency && (sale as any).currency !== 'SDG' && (
                                                    <span className="text-[10px] font-mono font-bold text-emerald-700 block mt-0.5">
                                                        {((sale.total / ((sale as any).currencyRate || 1))).toLocaleString(undefined, { maximumFractionDigits: 2 })} {(sale as any).currency}
                                                    </span>
                                                )}

                                                {/* Payment Method Details */}
                                                <div className="mt-1 flex flex-wrap gap-1">
                                                    {(sale as any).paymentMethod === 'BANK' ? (
                                                        <span className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-bold border border-blue-200/80 flex items-center gap-1">
                                                            <span>بنك: {(sale as any).bankName || 'تحويل'}</span>
                                                            {(sale as any).bankRef && (
                                                                <span className="font-mono text-blue-900 font-black">#{(sale as any).bankRef}</span>
                                                            )}
                                                        </span>
                                                    ) : (sale as any).paymentMethod === 'CHEQUE' ? (
                                                        <span className="text-[10px] bg-amber-50 text-amber-800 px-2 py-0.5 rounded font-bold border border-amber-200">
                                                            شيك #{(sale as any).chequeNumber || ''}
                                                        </span>
                                                    ) : (sale as any).paymentMethod === 'MULTIPLE' ? (
                                                        <span className="text-[10px] bg-purple-50 text-purple-700 px-2 py-0.5 rounded font-bold border border-purple-200">
                                                            دفع مجزأ
                                                        </span>
                                                    ) : (sale as any).paymentMethod === 'CREDIT' ? (
                                                        <span className="text-[10px] bg-rose-50 text-rose-700 px-2 py-0.5 rounded font-bold border border-rose-200">
                                                            بيع آجل
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded font-bold border border-emerald-200">
                                                            نقدي (خزينة)
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            <td className="p-3.5 sm:p-4">
                                                <div className="flex flex-col gap-1 max-w-[260px]">
                                                    {sale.items.map((item: any, i: number) => (
                                                        <span key={i} className="text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200/80 w-fit whitespace-normal text-right leading-tight">
                                                            <span className="font-black text-blue-600">{item.quantity}</span> × {item.product?.name || 'صنف'} {item.product?.thickness ? `(${item.product.thickness}مم)` : ''}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>

                                            <td className="p-3.5 sm:p-4">
                                                {sale.status === 'PAID' ? (
                                                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit">
                                                        <CheckCircle size={13} className="text-emerald-600" />
                                                        <span>مسددة</span>
                                                    </span>
                                                ) : sale.status === 'CREDIT' ? (
                                                    <div className="flex flex-col gap-1">
                                                        <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit">
                                                            <Clock size={13} className="text-amber-600" />
                                                            <span>آجلة</span>
                                                        </span>
                                                        <span className="text-[11px] text-rose-600 font-black font-mono whitespace-nowrap">
                                                            المتبقي: {sale.remainingAmount?.toLocaleString() || 0} ج.س
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 w-fit">
                                                        <FileText size={13} className="text-blue-600" />
                                                        <span>عرض سعر</span>
                                                    </span>
                                                )}
                                            </td>

                                            {/* Delivery Status & Correction Cell */}
                                            <td className="p-3.5 sm:p-4">
                                                {sale.status === 'QUOTATION' ? (
                                                    <span className="text-slate-400 text-xs font-mono">-</span>
                                                ) : sale.deliveryStatus === 'DELIVERED' ? (
                                                    <div className="flex flex-col gap-1 items-start">
                                                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1">
                                                            <PackageCheck size={13} className="text-emerald-600" />
                                                            <span>تم الاستلام والصرف بالكامل</span>
                                                        </span>
                                                        {sale.deliveredAt && (
                                                            <span className="text-[10px] text-slate-500 font-mono">
                                                                {new Date(sale.deliveredAt).toLocaleDateString('ar-SD')} {new Date(sale.deliveredAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}
                                                            </span>
                                                        )}
                                                        {sale.deliveredBy && (
                                                            <span className="text-[10px] text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                                                                المستلم: {sale.deliveredBy}
                                                            </span>
                                                        )}
                                                        <button
                                                            onClick={() => {
                                                                setSelectedDeliverySale(sale)
                                                                setDeliveryModalOpen(true)
                                                            }}
                                                            className="text-[10px] text-blue-600 hover:text-blue-800 hover:underline font-black mt-0.5 flex items-center gap-0.5"
                                                            title="تصحيح أو تعديل بيانات الاستلام"
                                                        >
                                                            <RotateCcw size={10} />
                                                            <span>تصحيح الاستلام</span>
                                                        </button>
                                                    </div>
                                                ) : sale.deliveryStatus === 'PARTIAL' ? (
                                                    <div className="flex flex-col gap-1 items-start">
                                                        <span className="bg-blue-50 text-blue-900 border border-blue-300 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1">
                                                            <Layers size={13} className="text-blue-600" />
                                                            <span>استلام جزئي</span>
                                                        </span>
                                                        {sale.deliveredBy && (
                                                            <span className="text-[10px] text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                                                                المستلم: {sale.deliveredBy}
                                                            </span>
                                                        )}
                                                        <button
                                                            onClick={() => {
                                                                setSelectedDeliverySale(sale)
                                                                setDeliveryModalOpen(true)
                                                            }}
                                                            className="text-[11px] bg-blue-600 hover:bg-blue-700 text-white font-black px-2.5 py-1 rounded-md shadow-xs mt-1 flex items-center gap-1 transition-all"
                                                            title="متابعة أو تصحيح صرف باقي الأصناف"
                                                        >
                                                            <Layers size={12} />
                                                            <span>صرف الباقي / تصحيح</span>
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col gap-1 items-start">
                                                        <span className="bg-amber-50 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1">
                                                            <Clock size={13} className="text-amber-600 animate-pulse" />
                                                            <span>لم يأتِ صاحبه بعد</span>
                                                        </span>
                                                        <button
                                                            onClick={() => {
                                                                setSelectedDeliverySale(sale)
                                                                setDeliveryModalOpen(true)
                                                            }}
                                                            className="text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white font-black px-2.5 py-1 rounded-md shadow-xs mt-1 flex items-center gap-1 transition-all"
                                                            title="تأكيد أو تصحيح استلام البضاعة"
                                                        >
                                                            <CheckCircle size={12} />
                                                            <span>تأكيد / تسليم</span>
                                                        </button>
                                                    </div>
                                                )}
                                            </td>

                                            <td className="p-3.5 sm:p-4">
                                                <div className="flex items-center gap-1.5 justify-center">
                                                    {/* Quick Delivery Correction Button */}
                                                    {sale.status !== 'QUOTATION' && (
                                                        <Button
                                                            variant="outline"
                                                            onClick={() => {
                                                                setSelectedDeliverySale(sale)
                                                                setDeliveryModalOpen(true)
                                                            }}
                                                            className={`p-1.5 text-xs border ${
                                                                sale.deliveryStatus === 'DELIVERED'
                                                                    ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                                                    : 'border-amber-300 text-amber-800 hover:bg-amber-50'
                                                            }`}
                                                            title="تصحيح / تحديث حالة الاستلام"
                                                        >
                                                            <PackageCheck size={15} />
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
                                                            className="px-2.5 py-1 text-xs bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 font-black"
                                                            title="تسجيل دفعة تحصيل"
                                                        >
                                                            <CreditCard size={13} className="ml-1 text-amber-600" />
                                                            <span>تسديد</span>
                                                        </Button>
                                                    )}
                                                    <Link href={`/sales/${sale.id}`}>
                                                        <Button variant="outline" className="p-1.5 text-xs border-slate-200 text-slate-700 hover:bg-blue-50 hover:text-blue-700" title="عرض وطباعة الفاتورة">
                                                            <Eye size={15} />
                                                        </Button>
                                                    </Link>
                                                    <Link href={`/sales/${sale.id}/edit`}>
                                                        <Button variant="outline" className="p-1.5 text-xs border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700" title="تعديل الفاتورة">
                                                            <Edit size={15} />
                                                        </Button>
                                                    </Link>
                                                    <Button 
                                                        variant="outline" 
                                                        onClick={() => window.open(`/sales/${sale.id}?print=true`, '_blank')}
                                                        className="p-1.5 text-xs border-slate-200 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                                                        title="طباعة مباشرة"
                                                    >
                                                        <Printer size={15} />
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
            </div>

            {/* Quick Payment Modal */}
            {paymentModalOpen && selectedSale && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden flex flex-col animate-slide-up">
                        <div className="flex justify-between items-center p-4 sm:p-6 border-b border-slate-100 bg-slate-50/50">
                            <h3 className="font-black text-slate-800 text-lg sm:text-xl flex items-center gap-2">
                                <CreditCard className="text-amber-500" size={24} />
                                تسديد دفعة جديدة
                            </h3>
                            <button
                                onClick={() => setPaymentModalOpen(false)}
                                className="text-slate-400 hover:text-slate-600 transition-colors p-2 hover:bg-slate-100 rounded-full"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-4 sm:p-6 flex-1 overflow-y-auto">
                            <div className="bg-slate-50 rounded-xl p-4 mb-6 border border-slate-100">
                                <div className="text-sm font-bold text-slate-700 flex justify-between mb-2">
                                    <span>الفاتورة:</span>
                                    <span>#{selectedSale.invoiceNumber || selectedSale.id}</span>
                                </div>
                                <div className="text-sm font-bold text-slate-700 flex justify-between mb-2">
                                    <span>العميل:</span>
                                    <span>{selectedSale.customer || 'عميل نقدي'}</span>
                                </div>
                                <div className="text-sm font-bold text-slate-700 flex justify-between mb-2">
                                    <span>الإجمالي:</span>
                                    <span className="text-blue-600">{selectedSale.total.toLocaleString()} ج.س</span>
                                </div>
                                <div className="text-sm font-black text-rose-600 flex justify-between pt-2 border-t border-slate-200 mt-2">
                                    <span>الباقي للمطلبة:</span>
                                    <span>{selectedSale.remainingAmount?.toLocaleString()} ج.س</span>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-2">
                                        المبلغ المدفوع (ج.س) <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="number"
                                        value={paymentAmount}
                                        onChange={(e) => setPaymentAmount(e.target.value)}
                                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 font-bold text-slate-800 text-lg outline-none focus:border-amber-500 transition-all bg-white"
                                        placeholder="0"
                                        min="1"
                                        max={selectedSale.remainingAmount}
                                        autoFocus
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') handleQuickPayment()
                                        }}
                                    />
                                    {parseFloat(paymentAmount) > (selectedSale.remainingAmount || 0) && (
                                        <p className="text-xs text-red-500 font-bold mt-2 flex items-center gap-1">
                                            المبلغ المدفوع أكبر من الباقي!
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="p-4 sm:p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
                            <Button
                                variant="outline"
                                onClick={() => setPaymentModalOpen(false)}
                                className="flex-1 py-3 text-slate-600 font-bold hover:bg-slate-200 hover:text-slate-800"
                            >
                                إلغاء
                            </Button>
                            <Button
                                onClick={handleQuickPayment}
                                disabled={submittingPayment || !paymentAmount || isNaN(parseFloat(paymentAmount)) || parseFloat(paymentAmount) <= 0 || parseFloat(paymentAmount) > (selectedSale.remainingAmount || 0)}
                                className="flex-1 py-3 border-transparent"
                            >
                                {submittingPayment ? (
                                    <><Loader2 className="animate-spin ml-2" size={18} /> جاري الحفظ...</>
                                ) : (
                                    <>حفظ الدفعة</>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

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
        </main>
    )
}
