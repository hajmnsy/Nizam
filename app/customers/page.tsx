'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Users,
    Plus,
    Search,
    MapPin,
    FileText,
    DollarSign,
    Loader2,
    X,
    Eye,
    Edit2,
    Trash2,
    Calendar,
    ArrowUpRight,
    ArrowDownRight,
    CheckCircle2,
    Wallet,
    ShieldCheck,
    AlertTriangle,
    RefreshCw,
    Camera,
    Building2,
    ExternalLink,
    Image as ImageIcon
} from 'lucide-react'
import { getDepositAmountSDG, getSaleBalanceDeductedSDG } from '@/lib/customerBalance'

interface Customer {
    id: number
    name: string
    phone?: string | null
    company?: string | null
    address?: string | null
    notes?: string | null
    createdAt: string
    totalSales: number
    totalDeposits: number
    totalBalanceUsed?: number
    totalUnpaidCredit?: number
    totalAccountDebits?: number
    remainingBalance: number
    salesCount: number
    depositsCount: number
    depositsByCurrency?: Record<string, number>
    depositsSDGByCurrency?: Record<string, number>
    sales?: any[]
    deposits?: any[]
}

interface ReceiptCheckState {
    checking?: boolean
    validFormat?: boolean
    isDuplicate?: boolean
    usedOnDifferentDay?: boolean
    previousDayReceipt?: any
    normalizedRef?: string
    receiptDate?: string
    existingReceipt?: any
    error?: string
}

const POPULAR_BANKS = [
    'بنك الخرطوم (بنكك)',
    'بنك فيصل الإسلامي (فوري)',
    'بنك أم درمان الوطني (أوكاش)',
    'بنك النيل',
    'البنك الأهلي السوداني',
    'بنك العمال الوطني',
    'بنك البركة السوداني',
    'بنك دبي الإسلامي (DIB)',
    'مصرف أبوظبي الإسلامي (ADIB)',
    'بنك الإمارات دبي الوطني (ENBD)',
    'مصرف الشارقة الإسلامي',
    'أخرى (تحديد يدوي)'
]

const BANK_RECEIVING_ACCOUNTS = [
    'حساب المصنع - بنك الخرطوم (بنكك)',
    'حساب المصنع - بنك فيصل الإسلامي (فوري)',
    'حساب المصنع - بنك أم درمان الوطني (أوكاش)',
    'حساب المصنع - بنك النيل',
    'حساب خارجي (دولار USD / درهم AED)'
]

const CASH_RECEIVING_ACCOUNTS = [
    'خزينة فرع السوق',
    'خزينة فرع الإشلاق',
    'خزينة فرع الغابات',
    'خزينة الإدارة المالية بالمصنع'
]

const CHEQUE_RECEIVING_ACCOUNTS = [
    'خزينة الشيكات - المصنع السوداني الماليزي',
    'خزينة الشيكات - فرع السوق',
    'خزينة الشيكات - فرع الإشلاق',
    'خزينة الشيكات - فرع الغابات'
]

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

async function compressReceiptImage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
            const img = new window.Image()
            img.onload = () => {
                const maxDim = 960
                let { width, height } = img
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width)
                        width = maxDim
                    } else {
                        width = Math.round((width * maxDim) / height)
                        height = maxDim
                    }
                }
                const canvas = document.createElement('canvas')
                canvas.width = width
                canvas.height = height
                const ctx = canvas.getContext('2d')
                if (!ctx) {
                    resolve(String(reader.result || ''))
                    return
                }
                ctx.fillStyle = '#ffffff'
                ctx.fillRect(0, 0, width, height)
                ctx.drawImage(img, 0, 0, width, height)
                resolve(canvas.toDataURL('image/jpeg', 0.78))
            }
            img.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'))
            img.src = String(reader.result || '')
        }
        reader.onerror = () => reject(new Error('تعذر قراءة الملف'))
        reader.readAsDataURL(file)
    })
}

export default function CustomersPage() {
    const [customers, setCustomers] = useState<Customer[]>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [liveUsdRate, setLiveUsdRate] = useState<number>(0)
    const [liveAedRate, setLiveAedRate] = useState<number>(0)

    // Lightbox for viewing attached receipt images
    const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null)

    const createEmptyAddForm = () => ({
        name: '',
        phone: '',
        company: '',
        address: '',
        notes: '',
        initialDeposit: '',
        depositCurrency: 'SDG',
        depositCurrencyRate: '1',
        depositPaymentMethod: 'CASH',
        depositBankName: 'بنك الخرطوم (بنكك)',
        customDepositBankName: '',
        depositBankRef: '',
        depositRecipientAccount: '',
        depositSenderName: '',
        depositReceiptImage: '',
        depositDate: getTodaySudanStr(),
        depositChequeNumber: '',
        depositChequeBank: ''
    })

    const createEmptyDepositForm = () => ({
        amount: '',
        currency: 'SDG',
        currencyRate: '1',
        paymentMethod: 'BANK',
        bankName: 'بنك الخرطوم (بنكك)',
        customBankName: '',
        bankRef: '',
        recipientAccount: '',
        senderName: '',
        receiptImage: '',
        chequeNumber: '',
        chequeBank: '',
        description: 'إيداع بالحساب',
        date: getTodaySudanStr()
    })

    // Add Customer Modal
    const [showAddModal, setShowAddModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [formData, setFormData] = useState(createEmptyAddForm)
    const [initReceiptCheck, setInitReceiptCheck] = useState<ReceiptCheckState | null>(null)

    // Edit Customer Modal
    const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)

    // Deposit Modal
    const [depositModalCustomer, setDepositModalCustomer] = useState<Customer | null>(null)
    const [depositData, setDepositData] = useState(createEmptyDepositForm)
    const [savingDeposit, setSavingDeposit] = useState(false)
    const [depositReceiptCheck, setDepositReceiptCheck] = useState<ReceiptCheckState | null>(null)

    // Statement Modal
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
    const [loadingDetails, setLoadingDetails] = useState(false)
    const [customerDetails, setCustomerDetails] = useState<any>(null)

    // Collect previously used receiving accounts for instant autocomplete suggestions
    const recentRecipientAccounts = useMemo(() => {
        const set = new Set<string>()
        customers.forEach(c => {
            ;(c.deposits || []).forEach((d: any) => {
                if (d.recipientAccount && String(d.recipientAccount).trim()) {
                    set.add(String(d.recipientAccount).trim())
                }
            })
        })
        return Array.from(set)
    }, [customers])

    const fetchCustomers = () => {
        setLoading(true)
        fetch('/api/customers', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) setCustomers(data)
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        fetchCustomers()
        fetch('/api/exchange-rate', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data?.rate > 0) setLiveUsdRate(Number(data.rate))
                if (data?.aedRate > 0) setLiveAedRate(Number(data.aedRate))
            })
            .catch(() => {})
    }, [])

    const defaultRateForCurrency = (curr: string): string => {
        if (curr === 'USD') return liveUsdRate > 0 ? String(liveUsdRate) : ''
        if (curr === 'AED') return liveAedRate > 0 ? String(liveAedRate) : ''
        return '1'
    }

    // Reusable bank receipt checker (live & on-demand)
    const runReceiptCheck = async (
        ref: string,
        bank: string,
        date: string,
        setter: (state: ReceiptCheckState | null) => void
    ) => {
        const cleaned = ref.trim()
        if (cleaned.length < 3) {
            setter(null)
            return
        }
        setter({ checking: true })
        try {
            const res = await fetch(
                `/api/bank-receipts/check?ref=${encodeURIComponent(cleaned)}&bank=${encodeURIComponent(bank)}&date=${encodeURIComponent(date)}`,
                { cache: 'no-store' }
            )
            const data = await res.json()
            if (res.ok) {
                setter({
                    checking: false,
                    validFormat: data.validFormat,
                    isDuplicate: data.isDuplicate,
                    usedOnDifferentDay: data.usedOnDifferentDay,
                    previousDayReceipt: data.previousDayReceipt,
                    normalizedRef: data.normalizedRef,
                    receiptDate: data.receiptDate,
                    existingReceipt: data.existingReceipt
                })
            } else {
                setter({ checking: false, error: data.error || 'تعذر فحص رقم الإشعار' })
            }
        } catch {
            setter({ checking: false, error: 'تعذر الاتصال بخادم فحص الإشعارات' })
        }
    }

    // Auto-live check for Add Deposit Modal
    useEffect(() => {
        if (!depositModalCustomer) {
            setDepositReceiptCheck(null)
            return
        }
        const cleaned = depositData.bankRef.trim()
        if (cleaned.length < 3) {
            setDepositReceiptCheck(null)
            return
        }
        const bankLabel =
            depositData.bankName === 'أخرى (تحديد يدوي)'
                ? depositData.customBankName || 'تحويل بنكي'
                : depositData.bankName
        const timer = setTimeout(() => {
            runReceiptCheck(cleaned, bankLabel, depositData.date, setDepositReceiptCheck)
        }, 280)
        return () => clearTimeout(timer)
    }, [depositModalCustomer, depositData.bankRef, depositData.bankName, depositData.customBankName, depositData.date])

    // Auto-live check for Add Customer Initial Deposit
    useEffect(() => {
        if (!showAddModal) {
            setInitReceiptCheck(null)
            return
        }
        const cleaned = formData.depositBankRef.trim()
        if (cleaned.length < 3) {
            setInitReceiptCheck(null)
            return
        }
        const bankLabel =
            formData.depositBankName === 'أخرى (تحديد يدوي)'
                ? formData.customDepositBankName || 'تحويل بنكي'
                : formData.depositBankName
        const timer = setTimeout(() => {
            runReceiptCheck(cleaned, bankLabel, formData.depositDate, setInitReceiptCheck)
        }, 280)
        return () => clearTimeout(timer)
    }, [showAddModal, formData.depositBankRef, formData.depositBankName, formData.customDepositBankName, formData.depositDate])

    const handleCreateCustomer = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return alert('الرجاء إدخال اسم العميل')
        if (initReceiptCheck?.isDuplicate) {
            return alert('⛔ رقم الإشعار مكرر في نفس التاريخ — يرجى مراجعته قبل الحفظ!')
        }
        const initAmt = parseFloat(formData.initialDeposit || '0')
        const initRate = formData.depositCurrency === 'SDG' ? 1 : parseFloat(formData.depositCurrencyRate || '0')
        if (initAmt > 0 && formData.depositCurrency !== 'SDG' && (!initRate || initRate <= 0)) {
            return alert('يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني')
        }

        setSaving(true)
        try {
            const finalBankName = formData.depositPaymentMethod === 'BANK'
                ? (formData.depositBankName === 'أخرى (تحديد يدوي)' ? formData.customDepositBankName : formData.depositBankName)
                : null

            const payload = {
                name: formData.name,
                phone: formData.phone,
                company: formData.company,
                address: formData.address,
                notes: formData.notes,
                initialDeposit: formData.initialDeposit,
                depositCurrency: formData.depositCurrency,
                depositCurrencyRate: initRate || 1,
                depositPaymentMethod: formData.depositPaymentMethod,
                depositBankName: finalBankName,
                depositBankRef: formData.depositBankRef.trim() || null,
                depositRecipientAccount: formData.depositRecipientAccount.trim() || null,
                depositSenderName: formData.depositSenderName.trim() || null,
                depositReceiptImage: formData.depositReceiptImage || null,
                depositDate: formData.depositDate,
                depositChequeNumber: formData.depositChequeNumber,
                depositChequeBank: formData.depositChequeBank
            }

            const res = await fetch('/api/customers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })

            if (res.ok) {
                setShowAddModal(false)
                setFormData(createEmptyAddForm())
                setInitReceiptCheck(null)
                fetchCustomers()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل إضافة العميل')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSaving(false)
        }
    }

    const openEditModal = (customer: Customer) => {
        setEditingCustomer(customer)
        setFormData({
            ...createEmptyAddForm(),
            name: customer.name,
            phone: customer.phone || '',
            company: customer.company || '',
            address: customer.address || '',
            notes: customer.notes || ''
        })
    }

    const handleUpdateCustomer = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingCustomer || !formData.name.trim()) return
        setSaving(true)

        try {
            const res = await fetch(`/api/customers/${editingCustomer.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })

            if (res.ok) {
                setEditingCustomer(null)
                fetchCustomers()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل تعديل بيانات العميل')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteCustomer = async (customer: Customer) => {
        if (!confirm(`هل أنت متأكد من حذف العميل "${customer.name}"؟`)) return

        try {
            const res = await fetch(`/api/customers/${customer.id}`, { method: 'DELETE' })
            if (res.ok) {
                fetchCustomers()
            } else {
                const err = await res.json()
                alert(err.error || 'تعذر حذف العميل (قد يكون مرتبطاً بمبيعات أو إيداعات)')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        }
    }

    const openDepositModal = (customer: Customer) => {
        setDepositModalCustomer(customer)
        setDepositReceiptCheck(null)
        setDepositData(createEmptyDepositForm())
    }

    const handleAddDeposit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!depositModalCustomer || !depositData.amount) return
        if (depositReceiptCheck?.isDuplicate) {
            return alert('⛔ إشعار مكرر بنفس تاريخ السداد! يرجى التحقق من رقم الإشعار أولاً.')
        }
        const rateNum = depositData.currency === 'SDG' ? 1 : parseFloat(depositData.currencyRate || '0')
        if (depositData.currency !== 'SDG' && (!rateNum || rateNum <= 0)) {
            return alert('يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني')
        }

        setSavingDeposit(true)
        try {
            const finalBankName = depositData.paymentMethod === 'BANK'
                ? (depositData.bankName === 'أخرى (تحديد يدوي)' ? depositData.customBankName : depositData.bankName)
                : null

            const payload = {
                amount: parseFloat(depositData.amount),
                currency: depositData.currency,
                currencyRate: rateNum || 1,
                paymentMethod: depositData.paymentMethod,
                bankName: finalBankName,
                bankRef: depositData.bankRef.trim() || null,
                recipientAccount: depositData.recipientAccount.trim() || null,
                senderName: depositData.senderName.trim() || null,
                receiptImage: depositData.receiptImage || null,
                chequeNumber: depositData.paymentMethod === 'CHEQUE' ? depositData.chequeNumber : null,
                chequeBank: depositData.paymentMethod === 'CHEQUE' ? depositData.chequeBank : null,
                description: depositData.description,
                date: depositData.date
            }

            const res = await fetch(`/api/customers/${depositModalCustomer.id}/deposits`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })

            if (res.ok) {
                const targetCustomer = depositModalCustomer
                setDepositModalCustomer(null)
                setDepositReceiptCheck(null)
                setDepositData(createEmptyDepositForm())
                fetchCustomers()
                if (selectedCustomer && selectedCustomer.id === targetCustomer.id) {
                    openStatementModal(targetCustomer)
                }
            } else {
                const err = await res.json()
                alert(err.error || 'فشل تسجيل الإيداع')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSavingDeposit(false)
        }
    }

    const openStatementModal = (customer: Customer) => {
        setSelectedCustomer(customer)
        setLoadingDetails(true)
        fetch(`/api/customers/${customer.id}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data && !data.error) setCustomerDetails(data)
                setLoadingDetails(false)
            })
            .catch(err => {
                console.error(err)
                setLoadingDetails(false)
            })
    }

    const handleReceiptPhotoSelect = async (
        file: File | null,
        onDone: (dataUrl: string) => void
    ) => {
        if (!file) return
        try {
            const compressed = await compressReceiptImage(file)
            onDone(compressed)
        } catch (err: any) {
            alert(err?.message || 'تعذر تحميل صورة الإشعار')
        }
    }

    const filteredCustomers = customers.filter(c =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.company && c.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (c.phone && c.phone.includes(searchTerm))
    )

    // Overall KPI Summaries (Authoritative SDG totals including converted USD/AED deposits!)
    const grandTotalDeposits = customers.reduce((sum, c) => sum + (c.totalDeposits || 0), 0)
    const grandRemainingBalance = customers.reduce((sum, c) => sum + (c.remainingBalance || 0), 0)
    const grandUSDDeposits = customers.reduce((sum, c) => sum + (c.depositsByCurrency?.USD || 0), 0)
    const grandAEDDeposits = customers.reduce((sum, c) => sum + (c.depositsByCurrency?.AED || 0), 0)

    const getReceivingAccountSuggestions = (method: string) => {
        const base =
            method === 'BANK'
                ? BANK_RECEIVING_ACCOUNTS
                : method === 'CHEQUE'
                ? CHEQUE_RECEIVING_ACCOUNTS
                : CASH_RECEIVING_ACCOUNTS
        return Array.from(new Set([...base, ...recentRecipientAccounts]))
    }

    const renderReceiptCheckFeedback = (check: ReceiptCheckState | null) => {
        if (!check) return null
        if (check.checking) {
            return (
                <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 bg-white/80 px-2.5 py-1.5 rounded-lg border border-slate-200">
                    <RefreshCw size={12} className="animate-spin text-blue-600" />
                    <span>جاري فحص رقم الإشعار في سجل الإشعارات لجميع الفروع...</span>
                </div>
            )
        }
        if (check.error) {
            return (
                <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1.5 rounded-lg">
                    ⚠️ {check.error}
                </div>
            )
        }
        if (check.isDuplicate && check.existingReceipt) {
            const ex = check.existingReceipt
            return (
                <div className="bg-rose-600 text-white rounded-xl p-2.5 text-xs space-y-1.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2 font-black flex-wrap">
                        <span className="flex items-center gap-1.5">
                            <AlertTriangle size={15} />
                            <span>🚨 إشعار مكرر بتاريخ ({ex.receiptDate}) — آخر 5 أرقام ({ex.normalizedRef})!</span>
                        </span>
                        {ex.saleId && (
                            <Link
                                href={`/sales/${ex.saleId}`}
                                target="_blank"
                                className="underline bg-white/20 hover:bg-white/30 px-2 py-0.5 rounded text-[10px] inline-flex items-center gap-1"
                            >
                                <span>فاتورة #{ex.invoiceNumber || ex.saleId}</span>
                                <ExternalLink size={11} />
                            </Link>
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-rose-950/35 p-2 rounded-lg font-bold">
                        <span>العميل: {ex.customerName}</span>
                        <span>المبلغ: {Math.round(Number(ex.amount || 0)).toLocaleString()} ج.س</span>
                        <span>البنك: {ex.bankName}</span>
                        <span>الفرع: {ex.branchName}</span>
                        {ex.recipientName && <span className="col-span-2">الحساب المستلم: {ex.recipientName}</span>}
                    </div>
                </div>
            )
        }
        if (check.validFormat && !check.isDuplicate) {
            return (
                <div className="bg-emerald-50 border border-emerald-400 text-emerald-900 rounded-xl p-2 text-[11px] font-black space-y-0.5">
                    <div className="flex items-center gap-1.5">
                        <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
                        <span>
                            ✓ إشعار سليم ومتاح لتاريخ ({check.receiptDate}) — آخر 5 أرقام المعتمدة: ({check.normalizedRef})
                        </span>
                    </div>
                    {check.usedOnDifferentDay && check.previousDayReceipt && (
                        <div className="text-[10px] text-amber-800 font-bold pr-5">
                            ملاحظة: وردت نفس الأرقام في يوم سابق ({check.previousDayReceipt.receiptDate}) وهذا مسموح طالما التاريخ مختلف.
                        </div>
                    )}
                </div>
            )
        }
        return null
    }

    const renderPaymentMethodLabel = (s: any) => {
        if (s.paymentMethod === 'CUSTOMER_BALANCE') {
            return '💳 خصم من رصيد العميل'
        }
        if (s.paymentMethod === 'BANK') {
            return `تحويل بنكي (${s.bankName || 'بنك'}${s.bankRef ? ` - إشعار #${s.bankRef}` : ''})`
        }
        if (s.paymentMethod === 'CHEQUE') {
            return `شيك (${s.chequeBank || ''}${s.chequeNumber ? ` - شيك #${s.chequeNumber}` : ''})`
        }
        if (s.paymentMethod === 'MULTIPLE') {
            return s.balanceAmount > 0
                ? `مجزأ (خصم رصيد ${Number(s.balanceAmount).toLocaleString()} + أخرى)`
                : 'سداد مجزأ'
        }
        if (s.paymentMethod === 'CREDIT') {
            return 'بيع آجل'
        }
        return 'نقداً كاش (خزينة)'
    }

    return (
        <main className="min-h-screen bg-slate-50 font-sans pb-16">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in">
                {/* Page Title & Action */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-black text-slate-800 flex items-center gap-3">
                            <Users className="text-emerald-600" size={32} />
                            إدارة حسابات العملاء والإيداعات
                        </h1>
                        <p className="text-slate-500 font-medium text-sm mt-1">
                            متابعة ودائع وأمانات العملاء بالعملات (جنيه / دولار / درهم) بسعر الصرف الفعلي، فحص الإشعارات، وكشف الحساب بدقة.
                        </p>
                    </div>

                    <Button
                        onClick={() => {
                            setFormData(createEmptyAddForm())
                            setInitReceiptCheck(null)
                            setShowAddModal(true)
                        }}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm px-5 py-3 rounded-2xl flex items-center gap-2 shadow-lg shadow-emerald-500/20"
                    >
                        <Plus size={20} />
                        <span>إضافة عميل جديد</span>
                    </Button>
                </div>

                {/* Overall KPI Metrics Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 bg-white border border-slate-200 shadow-sm rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">عدد العملاء</span>
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                <Users size={20} />
                            </div>
                        </div>
                        <div className="text-2xl font-black text-slate-800 font-mono">
                            {customers.length} <span className="text-xs text-slate-400 font-sans font-bold">عميل</span>
                        </div>
                    </Card>

                    <Card className="p-5 bg-white border border-slate-200 shadow-sm rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">إجمالي الودائع (معادل بالجنيه)</span>
                            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                                <Wallet size={20} />
                            </div>
                        </div>
                        <div className="text-2xl font-black text-blue-700 font-mono">
                            {grandTotalDeposits.toLocaleString()} <span className="text-xs text-slate-400 font-sans font-bold">ج.س</span>
                        </div>
                    </Card>

                    <Card className="p-5 bg-white border border-emerald-200 bg-emerald-50/30 shadow-sm rounded-2xl">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-emerald-800">أمانات العملاء بالعملات الأجنبية</span>
                            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                                <DollarSign size={20} />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <div className="text-xl font-black text-emerald-800 font-mono">
                                ${grandUSDDeposits.toLocaleString()} <span className="text-xs font-sans text-emerald-600 font-bold">USD</span>
                            </div>
                            <div className="text-xs font-bold text-slate-600 font-mono">
                                د.إ {grandAEDDeposits.toLocaleString()} AED
                            </div>
                        </div>
                    </Card>

                    <Card className="p-5 bg-white border border-slate-200 shadow-sm rounded-2xl border-r-4 border-r-emerald-500">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-bold text-slate-500">صافي أرصدة العملاء المتبقية</span>
                            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                                <CheckCircle2 size={20} />
                            </div>
                        </div>
                        <div className={`text-2xl font-black font-mono ${grandRemainingBalance >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {grandRemainingBalance.toLocaleString()} <span className="text-xs text-slate-400 font-sans font-bold">ج.س</span>
                        </div>
                    </Card>
                </div>

                {/* Filter & Search Bar */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3">
                    <Search className="text-slate-400" size={20} />
                    <input
                        type="text"
                        placeholder="ابحث عن عميل بالاسم، اسم المحل/الشركة، أو رقم الهاتف..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full text-sm font-bold bg-transparent outline-none text-slate-800 placeholder-slate-400"
                    />
                </div>

                {/* Customers Table */}
                <Card className="bg-white border border-slate-200 shadow-sm rounded-2xl overflow-hidden p-0">
                    {loading ? (
                        <div className="py-20 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                            <Loader2 className="animate-spin text-emerald-600" size={40} />
                            <span>جاري تحميل قائمة العملاء...</span>
                        </div>
                    ) : filteredCustomers.length === 0 ? (
                        <div className="py-20 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                            <Users size={48} className="text-slate-300" />
                            <span>لا يوجد عملاء مسجلين حالياً. اضغط زر &quot;إضافة عميل جديد&quot; بالأعلى.</span>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs font-black">
                                        <th className="p-4">اسم العميل</th>
                                        <th className="p-4">الشركة / المحل</th>
                                        <th className="p-4">الهاتف</th>
                                        <th className="p-4 text-center">إجمالي الودائع والعملات</th>
                                        <th className="p-4 text-center">المخصوم من الرصيد / الآجل</th>
                                        <th className="p-4 text-center">صافي الرصيد المتبقي</th>
                                        <th className="p-4 text-center">إجراءات الحساب</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-sm font-bold text-slate-800">
                                    {filteredCustomers.map((customer) => {
                                        const depUSD = customer.depositsByCurrency?.USD || 0
                                        const depAED = customer.depositsByCurrency?.AED || 0
                                        const depSDG = customer.depositsByCurrency?.SDG || 0
                                        const hasDeposits = depUSD > 0 || depAED > 0 || depSDG > 0
                                        const debits = customer.totalAccountDebits ?? ((customer.totalBalanceUsed || 0) + (customer.totalUnpaidCredit || 0))

                                        return (
                                            <tr key={customer.id} className="hover:bg-slate-50/80 transition-colors">
                                                <td className="p-4">
                                                    <div className="font-black text-slate-900">{customer.name}</div>
                                                    {customer.address && (
                                                        <div className="text-xs text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                                                            <MapPin size={12} />
                                                            <span>{customer.address}</span>
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-4 text-slate-600 font-bold">
                                                    {customer.company || '-'}
                                                </td>
                                                <td className="p-4 text-slate-600 font-mono font-bold" dir="ltr">
                                                    {customer.phone || '-'}
                                                </td>
                                                <td className="p-4 text-center">
                                                    {hasDeposits ? (
                                                        <div className="flex flex-col items-center gap-1">
                                                            <div className="flex flex-wrap justify-center gap-1">
                                                                {depUSD > 0 && (
                                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                                        ${depUSD.toLocaleString()} USD
                                                                    </span>
                                                                )}
                                                                {depAED > 0 && (
                                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-purple-100 text-purple-800 border border-purple-300">
                                                                        {depAED.toLocaleString()} د.إ
                                                                    </span>
                                                                )}
                                                                {depSDG > 0 && (
                                                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-blue-100 text-blue-800 border border-blue-300">
                                                                        {depSDG.toLocaleString()} ج.س
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <span className="text-[11px] font-mono font-black text-slate-700">
                                                                المعادل الكلي: {customer.totalDeposits.toLocaleString()} ج.س
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-slate-400 font-normal">لا توجد ودائع</span>
                                                    )}
                                                </td>
                                                <td className="p-4 text-center">
                                                    <div className="font-mono font-black text-purple-700">
                                                        {debits.toLocaleString()} ج.س
                                                    </div>
                                                    {customer.totalSales !== debits && customer.totalSales > 0 && (
                                                        <span className="text-[10px] text-slate-400 font-mono block">
                                                            إجمالي فواتيره: {customer.totalSales.toLocaleString()} ج.س
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-4 text-center">
                                                    <span className={`px-3 py-1 rounded-full text-xs font-black font-mono ${
                                                        customer.remainingBalance > 0
                                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                            : customer.remainingBalance < 0
                                                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                                            : 'bg-slate-100 text-slate-600'
                                                    }`}>
                                                        {customer.remainingBalance > 0
                                                            ? `له أمانات: ${customer.remainingBalance.toLocaleString()}`
                                                            : customer.remainingBalance < 0
                                                            ? `عليه: ${Math.abs(customer.remainingBalance).toLocaleString()}`
                                                            : '0'}{' '}
                                                        ج.س
                                                    </span>
                                                </td>
                                                <td className="p-4 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Button
                                                            onClick={() => openDepositModal(customer)}
                                                            size="sm"
                                                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs px-2.5 py-1.5 rounded-xl border border-emerald-200/60 shadow-sm flex items-center gap-1"
                                                            title="تسجيل إيداع مالي جديد للعميل"
                                                        >
                                                            <Wallet size={14} />
                                                            <span>+ إيداع</span>
                                                        </Button>
                                                        <Button
                                                            onClick={() => openStatementModal(customer)}
                                                            size="sm"
                                                            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs px-2.5 py-1.5 rounded-xl border border-indigo-200/60 shadow-sm flex items-center gap-1"
                                                        >
                                                            <FileText size={14} />
                                                            <span>كشف الحساب</span>
                                                        </Button>
                                                        <button
                                                            onClick={() => openEditModal(customer)}
                                                            title="تعديل بيانات العميل"
                                                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-xl transition-colors border border-transparent hover:border-blue-200"
                                                        >
                                                            <Edit2 size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteCustomer(customer)}
                                                            title="حذف العميل"
                                                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-transparent hover:border-rose-200"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>

                {/* Add Customer Modal */}
                {showAddModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-center border-b pb-3">
                                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                    <Users className="text-emerald-600" size={24} />
                                    إضافة عميل جديد
                                </h3>
                                <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleCreateCustomer} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم العميل (مطلوب)</label>
                                    <Input
                                        value={formData.name}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        required
                                        placeholder="مثال: أحمد عبد الله"
                                        className="h-11 font-bold"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشركة / المحل</label>
                                        <Input
                                            value={formData.company}
                                            onChange={(e) => setFormData(prev => ({ ...prev, company: e.target.value }))}
                                            placeholder="مثال: مؤسسة النيل للتجارة"
                                            className="h-11 font-bold text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                                        <Input
                                            value={formData.phone}
                                            onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                                            placeholder="0123456789"
                                            className="h-11 font-bold text-xs text-left" dir="ltr"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">العنوان / الموقع</label>
                                    <Input
                                        value={formData.address}
                                        onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                                        placeholder="مثال: السوق الشعبي - أم درمان"
                                        className="h-11 font-bold text-xs"
                                    />
                                </div>

                                {/* Initial Deposit Section */}
                                <div className="bg-emerald-50/70 border border-emerald-200/80 p-4 rounded-2xl space-y-3">
                                    <span className="text-xs font-black text-emerald-900 block flex items-center gap-1.5">
                                        <Wallet size={16} />
                                        إيداع رصيد وأمانة افتتاحية (اختياري)
                                    </span>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">العملة</label>
                                            <select
                                                value={formData.depositCurrency}
                                                onChange={(e) => {
                                                    const curr = e.target.value
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        depositCurrency: curr,
                                                        depositCurrencyRate: defaultRateForCurrency(curr)
                                                    }))
                                                }}
                                                className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs font-bold outline-none"
                                            >
                                                <option value="SDG">جنيه سوداني (SDG)</option>
                                                <option value="USD">دولار أمريكي (USD $)</option>
                                                <option value="AED">درهم إماراتي (AED د.إ)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">المبلغ المودع</label>
                                            <Input
                                                type="number"
                                                step="any"
                                                value={formData.initialDeposit}
                                                onChange={(e) => setFormData(prev => ({ ...prev, initialDeposit: e.target.value }))}
                                                placeholder="0.00"
                                                className="h-10 font-bold text-xs font-mono bg-white text-emerald-700"
                                            />
                                        </div>
                                    </div>

                                    {formData.depositCurrency !== 'SDG' && (
                                        <div className="bg-white border border-emerald-200 rounded-xl p-2.5 space-y-1">
                                            <label className="block text-[11px] font-black text-slate-700">
                                                سعر الصرف مقابل الجنيه السوداني *
                                            </label>
                                            <Input
                                                type="number"
                                                step="any"
                                                value={formData.depositCurrencyRate}
                                                onChange={(e) => setFormData(prev => ({ ...prev, depositCurrencyRate: e.target.value }))}
                                                placeholder={formData.depositCurrency === 'USD' ? 'مثال: 11000' : 'مثال: 3000'}
                                                className="h-9 font-black text-xs font-mono bg-slate-50"
                                            />
                                            <p className="text-[11px] text-emerald-800 font-black font-mono">
                                                يعادل بالجنيه: {Math.round((parseFloat(formData.initialDeposit) || 0) * (parseFloat(formData.depositCurrencyRate) || 0)).toLocaleString()} ج.س
                                            </p>
                                        </div>
                                    )}

                                    {parseFloat(formData.initialDeposit || '0') > 0 && (
                                        <div className="space-y-3 pt-1 border-t border-emerald-200">
                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">طريقة الإيداع</label>
                                                    <select
                                                        value={formData.depositPaymentMethod}
                                                        onChange={(e) => setFormData(prev => ({ ...prev, depositPaymentMethod: e.target.value }))}
                                                        className="w-full h-10 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
                                                    >
                                                        <option value="CASH">نقداً كاش</option>
                                                        <option value="BANK">تحويل بنكي (بإشعار)</option>
                                                        <option value="CHEQUE">شيك مصرفي</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">تاريخ السداد / الإيداع</label>
                                                    <Input
                                                        type="date"
                                                        value={formData.depositDate}
                                                        onChange={(e) => setFormData(prev => ({ ...prev, depositDate: e.target.value }))}
                                                        className="h-10 text-xs font-bold font-mono bg-white"
                                                    />
                                                </div>
                                            </div>

                                            {/* Receiving Account */}
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                    الحساب المستلم (حساب البنك أو الخزينة المستلمة)
                                                </label>
                                                <input
                                                    type="text"
                                                    list="init-receiving-accounts"
                                                    value={formData.depositRecipientAccount}
                                                    onChange={(e) => setFormData(prev => ({ ...prev, depositRecipientAccount: e.target.value }))}
                                                    placeholder="اختر أو اكتب اسم/رقم الحساب المستلم..."
                                                    className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs font-bold outline-none focus:border-emerald-500"
                                                />
                                                <datalist id="init-receiving-accounts">
                                                    {getReceivingAccountSuggestions(formData.depositPaymentMethod).map(acc => (
                                                        <option key={acc} value={acc} />
                                                    ))}
                                                </datalist>
                                            </div>

                                            {formData.depositPaymentMethod === 'BANK' && (
                                                <div className="bg-blue-50/80 border border-blue-200 p-3 rounded-xl space-y-2.5">
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                        <div>
                                                            <label className="block text-[10px] font-bold text-slate-700 mb-1">اسم البنك</label>
                                                            <select
                                                                value={formData.depositBankName}
                                                                onChange={(e) => setFormData(prev => ({ ...prev, depositBankName: e.target.value }))}
                                                                className="w-full h-9 border border-blue-300 rounded-lg px-2 bg-white text-xs font-bold outline-none"
                                                            >
                                                                {POPULAR_BANKS.map(b => (
                                                                    <option key={b} value={b}>{b}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                        <div>
                                                            <label className="block text-[10px] font-bold text-slate-700 mb-1">اسم المحوّل (اختياري)</label>
                                                            <Input
                                                                value={formData.depositSenderName}
                                                                onChange={(e) => setFormData(prev => ({ ...prev, depositSenderName: e.target.value }))}
                                                                placeholder="اسم المرسل..."
                                                                className="h-9 text-xs font-bold bg-white"
                                                            />
                                                        </div>
                                                    </div>

                                                    {formData.depositBankName === 'أخرى (تحديد يدوي)' && (
                                                        <Input
                                                            value={formData.customDepositBankName}
                                                            onChange={(e) => setFormData(prev => ({ ...prev, customDepositBankName: e.target.value }))}
                                                            placeholder="اكتب اسم البنك..."
                                                            className="h-9 text-xs font-bold bg-white"
                                                        />
                                                    )}

                                                    <div>
                                                        <label className="block text-[10px] font-black text-blue-950 mb-1">
                                                            رقم الإشعار (آخر 5 أرقام أو الرقم الكامل) — مع فحص فوري:
                                                        </label>
                                                        <div className="flex gap-1.5">
                                                            <Input
                                                                value={formData.depositBankRef}
                                                                onChange={(e) => setFormData(prev => ({ ...prev, depositBankRef: e.target.value }))}
                                                                placeholder="مثال: 04821"
                                                                className="h-9 text-xs font-black bg-white font-mono flex-1"
                                                            />
                                                            <Button
                                                                type="button"
                                                                onClick={() => {
                                                                    const b = formData.depositBankName === 'أخرى (تحديد يدوي)' ? (formData.customDepositBankName || 'تحويل بنكي') : formData.depositBankName
                                                                    runReceiptCheck(formData.depositBankRef, b, formData.depositDate, setInitReceiptCheck)
                                                                }}
                                                                className="h-9 px-3 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black rounded-lg shrink-0 flex items-center gap-1"
                                                            >
                                                                <ShieldCheck size={14} />
                                                                <span>فحص الإشعار</span>
                                                            </Button>
                                                        </div>
                                                    </div>

                                                    {renderReceiptCheckFeedback(initReceiptCheck)}

                                                    {/* Optional Receipt Photo Attachment */}
                                                    <div className="flex items-center justify-between gap-2 pt-1">
                                                        <label className="inline-flex items-center gap-1.5 text-[11px] font-black text-blue-800 bg-white border border-blue-300 hover:bg-blue-50 px-2.5 py-1.5 rounded-lg cursor-pointer">
                                                            <Camera size={14} />
                                                            <span>{formData.depositReceiptImage ? 'تغيير صورة الإشعار' : 'إرفاق صورة الإشعار (اختياري)'}</span>
                                                            <input
                                                                type="file"
                                                                accept="image/*"
                                                                className="hidden"
                                                                onChange={(e) => handleReceiptPhotoSelect(e.target.files?.[0] || null, (src) => setFormData(prev => ({ ...prev, depositReceiptImage: src })))}
                                                            />
                                                        </label>
                                                        {formData.depositReceiptImage && (
                                                            <div className="flex items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPreviewImage({ src: formData.depositReceiptImage, title: 'معاينة صورة الإشعار' })}
                                                                    className="text-[11px] font-black text-emerald-700 hover:underline flex items-center gap-1"
                                                                >
                                                                    <Eye size={13} /> معاينة
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setFormData(prev => ({ ...prev, depositReceiptImage: '' }))}
                                                                    className="text-[11px] font-bold text-rose-600 hover:underline"
                                                                >
                                                                    حذف
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {formData.depositPaymentMethod === 'CHEQUE' && (
                                                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-slate-700 mb-1">رقم الشيك</label>
                                                        <Input
                                                            value={formData.depositChequeNumber}
                                                            onChange={(e) => setFormData(prev => ({ ...prev, depositChequeNumber: e.target.value }))}
                                                            placeholder="رقم الشيك"
                                                            className="h-9 text-xs font-bold bg-white font-mono"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-[10px] font-bold text-slate-700 mb-1">اسم بنك الشيك</label>
                                                        <Input
                                                            value={formData.depositChequeBank}
                                                            onChange={(e) => setFormData(prev => ({ ...prev, depositChequeBank: e.target.value }))}
                                                            placeholder="اسم البنك"
                                                            className="h-9 text-xs font-bold bg-white"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
                                    <Input
                                        value={formData.notes}
                                        onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                                        placeholder="ملاحظات اختيارية..."
                                        className="h-11 font-bold text-xs"
                                    />
                                </div>

                                <div className="flex justify-end gap-3 pt-3">
                                    <Button
                                        type="button"
                                        onClick={() => setShowAddModal(false)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={saving || Boolean(initReceiptCheck?.isDuplicate)}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                    >
                                        {saving ? 'جاري الحفظ...' : initReceiptCheck?.isDuplicate ? '⛔ إشعار مكرر' : 'حفظ العميل'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Edit Customer Modal */}
                {editingCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl space-y-5 relative">
                            <div className="flex justify-between items-center border-b pb-3">
                                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                    <Edit2 className="text-blue-600" size={24} />
                                    تعديل بيانات العميل: {editingCustomer.name}
                                </h3>
                                <button onClick={() => setEditingCustomer(null)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleUpdateCustomer} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم العميل (مطلوب)</label>
                                    <Input
                                        value={formData.name}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        required
                                        placeholder="اسم العميل"
                                        className="h-11 font-bold"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشركة / المحل</label>
                                        <Input
                                            value={formData.company}
                                            onChange={(e) => setFormData(prev => ({ ...prev, company: e.target.value }))}
                                            placeholder="اسم الشركة"
                                            className="h-11 font-bold text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                                        <Input
                                            value={formData.phone}
                                            onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                                            placeholder="0123456789"
                                            className="h-11 font-bold text-xs text-left" dir="ltr"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">العنوان / الموقع</label>
                                    <Input
                                        value={formData.address}
                                        onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                                        placeholder="العنوان"
                                        className="h-11 font-bold text-xs"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات</label>
                                    <Input
                                        value={formData.notes}
                                        onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                                        placeholder="ملاحظات..."
                                        className="h-11 font-bold text-xs"
                                    />
                                </div>

                                <div className="flex justify-end gap-3 pt-3">
                                    <Button
                                        type="button"
                                        onClick={() => setEditingCustomer(null)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={saving}
                                        className="bg-blue-600 hover:bg-blue-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md"
                                    >
                                        {saving ? 'جاري التعديل...' : 'تحديث البيانات'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Add Deposit Modal (تسجيل إيداع لعميل — مع إشعار وفحص وتاريخ سداد وحساب مستلم) */}
                {depositModalCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-center border-b pb-3">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                        <Wallet className="text-emerald-600" size={24} />
                                        تسجيل إيداع لـ: {depositModalCustomer.name}
                                    </h3>
                                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                                        الرصيد الحالي: <strong className="font-mono text-emerald-700">{depositModalCustomer.remainingBalance.toLocaleString()} ج.س</strong>
                                    </p>
                                </div>
                                <button onClick={() => setDepositModalCustomer(null)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleAddDeposit} className="space-y-3.5">
                                {/* Currency, Amount & Payment Date */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">العملة *</label>
                                        <select
                                            value={depositData.currency}
                                            onChange={(e) => {
                                                const curr = e.target.value
                                                setDepositData(prev => ({
                                                    ...prev,
                                                    currency: curr,
                                                    currencyRate: defaultRateForCurrency(curr)
                                                }))
                                            }}
                                            className="w-full h-11 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                            <option value="SDG">جنيه سوداني (SDG)</option>
                                            <option value="USD">دولار أمريكي (USD $)</option>
                                            <option value="AED">درهم إماراتي (AED د.إ)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">المبلغ المودع *</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={depositData.amount}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, amount: e.target.value }))}
                                            required
                                            placeholder="0.00"
                                            className="h-11 font-black text-base font-mono text-emerald-700"
                                            autoFocus
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                                            <Calendar size={12} className="text-blue-600" />
                                            <span>تاريخ السداد *</span>
                                        </label>
                                        <Input
                                            type="date"
                                            value={depositData.date}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, date: e.target.value }))}
                                            required
                                            className="h-11 font-bold text-xs font-mono"
                                        />
                                    </div>
                                </div>

                                {/* Foreign Currency Exchange Rate & Live SDG Equivalent */}
                                {depositData.currency !== 'SDG' && (
                                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-xs font-black text-emerald-950">
                                                سعر الصرف مقابل الجنيه السوداني *
                                            </label>
                                            <span className="text-[11px] font-mono font-black text-emerald-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                                                = {Math.round((parseFloat(depositData.amount) || 0) * (parseFloat(depositData.currencyRate) || 0)).toLocaleString()} ج.س
                                            </span>
                                        </div>
                                        <Input
                                            type="number"
                                            step="any"
                                            required
                                            value={depositData.currencyRate}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, currencyRate: e.target.value }))}
                                            placeholder={depositData.currency === 'USD' ? 'مثال: 11000' : 'مثال: 3000'}
                                            className="h-10 font-black text-sm font-mono bg-white"
                                        />
                                    </div>
                                )}

                                {/* Payment Method */}
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">وسيلة الدفع والإيداع</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {[
                                            { id: 'BANK', label: 'تحويل بنكي (بإشعار)' },
                                            { id: 'CASH', label: 'نقداً كاش' },
                                            { id: 'CHEQUE', label: 'شيك مصرفي' }
                                        ].map((m) => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setDepositData(prev => ({ ...prev, paymentMethod: m.id }))}
                                                className={`py-2.5 rounded-xl text-xs font-black border transition-all ${
                                                    depositData.paymentMethod === m.id
                                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                                }`}
                                            >
                                                {m.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Receiving Account (الحساب المستلم) — Always Visible & Prominent */}
                                <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl space-y-2">
                                    <label className="block text-xs font-black text-slate-800 flex items-center gap-1.5">
                                        <Building2 size={14} className="text-indigo-600" />
                                        <span>الحساب المستلم (حساب البنك أو الخزينة التي استلمت المبلغ):</span>
                                    </label>
                                    <input
                                        type="text"
                                        list="deposit-receiving-accounts"
                                        value={depositData.recipientAccount}
                                        onChange={(e) => setDepositData(prev => ({ ...prev, recipientAccount: e.target.value }))}
                                        placeholder={
                                            depositData.paymentMethod === 'BANK'
                                                ? 'مثال: حساب المصنع - بنكك أو اسم صاحب الحساب المستلم...'
                                                : 'مثال: خزينة فرع السوق / الإدارة المالية...'
                                        }
                                        className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs font-bold outline-none focus:border-indigo-500"
                                    />
                                    <datalist id="deposit-receiving-accounts">
                                        {getReceivingAccountSuggestions(depositData.paymentMethod).map(acc => (
                                            <option key={acc} value={acc} />
                                        ))}
                                    </datalist>
                                    <div className="flex flex-wrap gap-1">
                                        {getReceivingAccountSuggestions(depositData.paymentMethod).slice(0, 4).map(acc => (
                                            <button
                                                key={acc}
                                                type="button"
                                                onClick={() => setDepositData(prev => ({ ...prev, recipientAccount: acc }))}
                                                className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition-colors ${
                                                    depositData.recipientAccount === acc
                                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                                        : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                                                }`}
                                            >
                                                {acc}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Bank & Receipt Verification Panel (إضافة الإشعار + فحص الإشعار + صورة الإشعار) */}
                                <div className={`border p-3 rounded-xl space-y-2.5 animate-fade-in ${
                                    depositReceiptCheck?.isDuplicate
                                        ? 'bg-rose-50 border-rose-400'
                                        : 'bg-blue-50/70 border-blue-200'
                                }`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                                            <ShieldCheck size={15} className="text-blue-600" />
                                            <span>
                                                {depositData.paymentMethod === 'BANK'
                                                    ? 'بيانات التحويل والإشعار البنكي (مع الفحص الفوري)'
                                                    : 'إرفاق رقم أو صورة إشعار / سند قبض (اختياري)'}
                                            </span>
                                        </span>
                                    </div>

                                    {depositData.paymentMethod === 'BANK' && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم البنك / التطبيق</label>
                                                <select
                                                    value={depositData.bankName}
                                                    onChange={(e) => setDepositData(prev => ({ ...prev, bankName: e.target.value }))}
                                                    className="w-full h-10 border border-blue-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
                                                >
                                                    {POPULAR_BANKS.map(b => (
                                                        <option key={b} value={b}>{b}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم المحوّل / المرسل (اختياري)</label>
                                                <Input
                                                    value={depositData.senderName}
                                                    onChange={(e) => setDepositData(prev => ({ ...prev, senderName: e.target.value }))}
                                                    placeholder="اسم صاحب الحساب المحوّل منه..."
                                                    className="h-10 text-xs font-bold bg-white"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {depositData.paymentMethod === 'BANK' && depositData.bankName === 'أخرى (تحديد يدوي)' && (
                                        <Input
                                            value={depositData.customBankName}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, customBankName: e.target.value }))}
                                            placeholder="اكتب اسم البنك يدوياً..."
                                            className="h-9 text-xs font-bold bg-white"
                                        />
                                    )}

                                    {/* Receipt Ref Input + Explicit Check Button */}
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-700 mb-1">
                                            رقم الإشعار / المرجع (آخر 5 أرقام أو الرقم الكامل):
                                        </label>
                                        <div className="flex gap-1.5">
                                            <Input
                                                value={depositData.bankRef}
                                                onChange={(e) => setDepositData(prev => ({ ...prev, bankRef: e.target.value }))}
                                                placeholder="أدخل آخر 5 أرقام أو رقم الإشعار كاملاً..."
                                                className={`h-10 text-xs font-black bg-white font-mono flex-1 ${
                                                    depositReceiptCheck?.isDuplicate
                                                        ? 'border-rose-500 text-rose-800'
                                                        : depositReceiptCheck?.validFormat
                                                        ? 'border-emerald-500 text-emerald-900'
                                                        : ''
                                                }`}
                                            />
                                            <Button
                                                type="button"
                                                onClick={() => {
                                                    const b = depositData.bankName === 'أخرى (تحديد يدوي)' ? (depositData.customBankName || 'تحويل بنكي') : depositData.bankName
                                                    runReceiptCheck(depositData.bankRef, b, depositData.date, setDepositReceiptCheck)
                                                }}
                                                disabled={depositData.bankRef.trim().length < 3 || Boolean(depositReceiptCheck?.checking)}
                                                className="h-10 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl shrink-0 flex items-center gap-1 disabled:opacity-50"
                                            >
                                                <ShieldCheck size={14} />
                                                <span>فحص الإشعار</span>
                                            </Button>
                                        </div>
                                    </div>

                                    {renderReceiptCheckFeedback(depositReceiptCheck)}

                                    {/* Optional Receipt Photo Attachment */}
                                    <div className="pt-1 border-t border-blue-200/70 flex flex-wrap items-center justify-between gap-2">
                                        <label className="inline-flex items-center gap-1.5 text-xs font-black text-blue-900 bg-white border border-blue-300 hover:bg-blue-100/60 px-3 py-1.5 rounded-xl cursor-pointer transition-colors">
                                            <Camera size={14} />
                                            <span>{depositData.receiptImage ? 'تغيير صورة الإشعار' : 'إرفاق / التقاط صورة الإشعار'}</span>
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={(e) => handleReceiptPhotoSelect(e.target.files?.[0] || null, (src) => setDepositData(prev => ({ ...prev, receiptImage: src })))}
                                            />
                                        </label>
                                        {depositData.receiptImage && (
                                            <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-xl border border-emerald-300">
                                                <img
                                                    src={depositData.receiptImage}
                                                    alt="معاينة الإشعار"
                                                    className="w-8 h-8 rounded object-cover border border-slate-200 cursor-pointer"
                                                    onClick={() => setPreviewImage({ src: depositData.receiptImage, title: 'معاينة صورة الإشعار المرفق' })}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewImage({ src: depositData.receiptImage, title: 'معاينة صورة الإشعار المرفق' })}
                                                    className="text-[11px] font-black text-blue-700 hover:underline"
                                                >
                                                    تكبير
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDepositData(prev => ({ ...prev, receiptImage: '' }))}
                                                    className="text-[11px] font-bold text-rose-600 hover:underline"
                                                >
                                                    إزالة
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Cheque Details */}
                                {depositData.paymentMethod === 'CHEQUE' && (
                                    <div className="bg-purple-50/70 border border-purple-200 p-3 rounded-xl space-y-2.5 animate-fade-in">
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الشيك</label>
                                                <Input
                                                    value={depositData.chequeNumber}
                                                    onChange={(e) => setDepositData(prev => ({ ...prev, chequeNumber: e.target.value }))}
                                                    placeholder="رقم الشيك..."
                                                    className="h-10 text-xs font-bold bg-white font-mono"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم بنك الشيك</label>
                                                <Input
                                                    value={depositData.chequeBank}
                                                    onChange={(e) => setDepositData(prev => ({ ...prev, chequeBank: e.target.value }))}
                                                    placeholder="اسم البنك..."
                                                    className="h-10 text-xs font-bold bg-white"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">البيان / الوصف</label>
                                    <Input
                                        value={depositData.description}
                                        onChange={(e) => setDepositData(prev => ({ ...prev, description: e.target.value }))}
                                        placeholder="مثال: إيداع نقدي مقدماً / تحويل بنكي..."
                                        className="h-10 font-bold text-xs"
                                    />
                                </div>

                                <div className="flex justify-end gap-3 pt-2">
                                    <Button
                                        type="button"
                                        onClick={() => setDepositModalCustomer(null)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={savingDeposit || Boolean(depositReceiptCheck?.isDuplicate)}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                    >
                                        {savingDeposit ? 'جاري التسجيل...' : depositReceiptCheck?.isDuplicate ? '⛔ إشعار مكرر — لا يمكن الحفظ' : 'تأكيد الإيداع'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Statement of Account Modal (كشف حساب العميل التفصيلي) */}
                {selectedCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-5xl bg-white rounded-3xl p-6 shadow-2xl space-y-6 relative max-h-[92vh] flex flex-col">
                            <div className="flex justify-between items-start border-b pb-4 shrink-0">
                                <div>
                                    <h3 className="text-2xl font-black text-slate-800 flex items-center gap-2">
                                        <FileText className="text-emerald-600" size={28} />
                                        <span>كشف حساب العميل: {selectedCustomer.name}</span>
                                    </h3>
                                    <p className="text-xs text-slate-500 font-bold mt-1">
                                        سجل الإيداعات بالعملات (بسعر الصرف المسجل) والحسابات المستلمة والإشعارات وفواتير السحب بدقة كاملة
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        onClick={() => openDepositModal(selectedCustomer)}
                                        size="sm"
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1 shadow-sm"
                                    >
                                        <Plus size={14} />
                                        <span>إيداع جديد</span>
                                    </Button>
                                    <button onClick={() => setSelectedCustomer(null)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                        <X size={24} />
                                    </button>
                                </div>
                            </div>

                            {loadingDetails || !customerDetails ? (
                                <div className="py-16 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                                    <Loader2 className="animate-spin text-emerald-600" size={40} />
                                    <span>جاري استخراج كشف الحساب التفصيلي...</span>
                                </div>
                            ) : (
                                <div className="space-y-6 overflow-y-auto flex-1 pr-1">
                                    {/* Mini KPI Header in Modal */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-center">
                                        <div>
                                            <span className="text-xs font-bold text-slate-500 block mb-1">إجمالي الإيداعات (معادل ج.س)</span>
                                            <span className="text-base font-black text-blue-700 font-mono">{(customerDetails.totalDeposits || 0).toLocaleString()} ج.س</span>
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-emerald-800 block mb-1">ودائع العملات الأجنبية</span>
                                            <div className="text-sm font-black text-emerald-700 font-mono">
                                                ${(customerDetails.depositsByCurrency?.USD || 0).toLocaleString()} USD
                                            </div>
                                            <div className="text-[10px] text-slate-500 font-mono">
                                                د.إ {(customerDetails.depositsByCurrency?.AED || 0).toLocaleString()} AED
                                            </div>
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-slate-500 block mb-1">المخصوم من الرصيد / الآجل</span>
                                            <span className="text-base font-black text-purple-700 font-mono">
                                                {(customerDetails.totalAccountDebits ?? ((customerDetails.totalBalanceUsed || 0) + (customerDetails.totalUnpaidCredit || 0))).toLocaleString()} ج.س
                                            </span>
                                            {customerDetails.totalSales !== (customerDetails.totalAccountDebits ?? 0) && (
                                                <span className="block text-[10px] text-slate-400 font-mono">
                                                    إجمالي الفواتير: {(customerDetails.totalSales || 0).toLocaleString()} ج.س
                                                </span>
                                            )}
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-slate-500 block mb-1">صافي الرصيد المتبقي</span>
                                            <span className={`text-base font-black font-mono ${customerDetails.remainingBalance >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                                {customerDetails.remainingBalance > 0
                                                    ? `له: ${customerDetails.remainingBalance.toLocaleString()}`
                                                    : customerDetails.remainingBalance < 0
                                                    ? `عليه: ${Math.abs(customerDetails.remainingBalance).toLocaleString()}`
                                                    : '0'}{' '}
                                                ج.س
                                            </span>
                                        </div>
                                    </div>

                                    {/* Chronological Statement Table */}
                                    <div className="overflow-x-auto">
                                        <h4 className="font-black text-slate-800 text-sm mb-3">سجل الحركة المالية والإيداعات والفواتير:</h4>
                                        <table className="w-full text-right border-collapse text-xs">
                                            <thead>
                                                <tr className="bg-slate-100 border-b text-slate-700 font-black">
                                                    <th className="p-3">تاريخ السداد</th>
                                                    <th className="p-3">نوع العملية / البيان</th>
                                                    <th className="p-3 text-center">طريقة الدفع والحساب المستلم</th>
                                                    <th className="p-3 text-center">إيداع (له +)</th>
                                                    <th className="p-3 text-center">خصم / مديونية (عليه -)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                                {[
                                                    ...customerDetails.deposits.map((d: any) => {
                                                        const sdgVal = getDepositAmountSDG(d)
                                                        return {
                                                            type: 'DEPOSIT',
                                                            date: d.date || d.createdAt,
                                                            title: `إيداع: ${d.description || 'إيداع بالحساب'}`,
                                                            recipientAccount: d.recipientAccount,
                                                            senderName: d.senderName,
                                                            receiptImage: d.receiptImage,
                                                            paymentMethod:
                                                                d.paymentMethod === 'BANK'
                                                                    ? `تحويل بنكي (${d.bankName || 'بنك'}${d.bankRef ? ` — إشعار #${d.bankRef}` : ''})`
                                                                    : d.paymentMethod === 'CHEQUE'
                                                                    ? `شيك (${d.chequeBank || ''}${d.chequeNumber ? ` — شيك #${d.chequeNumber}` : ''})`
                                                                    : `نقداً كاش${d.bankRef ? ` — سند #${d.bankRef}` : ''}`,
                                                            depositVal: d.amount,
                                                            depositSDG: sdgVal,
                                                            currency: d.currency || 'SDG',
                                                            currencyRate: d.currencyRate || 1,
                                                            currencyStr: d.currency === 'USD' ? 'USD ($)' : d.currency === 'AED' ? 'AED (د.إ)' : 'ج.س',
                                                            saleVal: 0,
                                                            accountDebitVal: 0,
                                                            saleId: null as number | null
                                                        }
                                                    }),
                                                    ...customerDetails.sales
                                                        .filter((s: any) => s.status !== 'QUOTATION')
                                                        .map((s: any) => {
                                                            const balDeduct = getSaleBalanceDeductedSDG(s)
                                                            const unpaidCred = s.status === 'CREDIT' ? Math.max(0, Math.round(Number(s.remainingAmount || 0))) : 0
                                                            const accountDebitVal = balDeduct + unpaidCred
                                                            return {
                                                                type: 'SALE',
                                                                date: s.createdAt,
                                                                title: `فاتورة بيع #${s.invoiceNumber || s.id} (${s.items?.length || 0} صنف)`,
                                                                recipientAccount: null,
                                                                senderName: null,
                                                                receiptImage: null,
                                                                paymentMethod: renderPaymentMethodLabel(s),
                                                                depositVal: 0,
                                                                depositSDG: 0,
                                                                currency: 'SDG',
                                                                currencyRate: 1,
                                                                currencyStr: 'ج.س',
                                                                saleVal: s.total,
                                                                accountDebitVal,
                                                                saleId: s.id as number
                                                            }
                                                        })
                                                ]
                                                    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                                    .map((item, idx) => (
                                                        <tr key={idx} className="hover:bg-slate-50">
                                                            <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                                                                {new Date(item.date).toLocaleDateString('ar-SD')}
                                                            </td>
                                                            <td className="p-3 font-black text-slate-900">
                                                                {item.type === 'DEPOSIT' ? (
                                                                    <div className="space-y-0.5">
                                                                        <span className="text-emerald-700 flex items-center gap-1">
                                                                            <ArrowDownRight size={14} /> {item.title}
                                                                        </span>
                                                                        {item.senderName && (
                                                                            <span className="text-[10px] text-slate-500 block pr-4">
                                                                                المحوّل: {item.senderName}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    <Link
                                                                        href={`/sales/${item.saleId}`}
                                                                        className="text-purple-700 hover:underline flex items-center gap-1"
                                                                    >
                                                                        <ArrowUpRight size={14} /> {item.title}
                                                                    </Link>
                                                                )}
                                                            </td>
                                                            <td className="p-3 text-center text-slate-600 font-bold">
                                                                <div className="flex flex-col items-center gap-1">
                                                                    <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                                                        {item.paymentMethod}
                                                                    </span>
                                                                    {item.recipientAccount && (
                                                                        <span className="text-[10px] font-black text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                                                                            🏦 المستلم: {item.recipientAccount}
                                                                        </span>
                                                                    )}
                                                                    {item.receiptImage && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setPreviewImage({ src: item.receiptImage, title: item.title })}
                                                                            className="text-[10px] font-black text-blue-700 hover:text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded inline-flex items-center gap-1"
                                                                        >
                                                                            <ImageIcon size={11} />
                                                                            <span>فحص صورة الإشعار</span>
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="p-3 text-center font-mono font-black text-emerald-700">
                                                                {item.depositVal > 0 ? (
                                                                    <div>
                                                                        <div>{Number(item.depositVal).toLocaleString()} {item.currencyStr}</div>
                                                                        {item.currency !== 'SDG' && (
                                                                            <div className="text-[10px] text-slate-600 font-bold">
                                                                                = {item.depositSDG.toLocaleString()} ج.س (@ {Number(item.currencyRate).toLocaleString()})
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                ) : '-'}
                                                            </td>
                                                            <td className="p-3 text-center font-mono font-black text-purple-700">
                                                                {item.type === 'SALE' ? (
                                                                    item.accountDebitVal > 0 ? (
                                                                        <div>
                                                                            <div>{item.accountDebitVal.toLocaleString()} ج.س</div>
                                                                            {item.saleVal > item.accountDebitVal && (
                                                                                <div className="text-[10px] text-slate-400 font-normal">
                                                                                    (فاتورة {item.saleVal.toLocaleString()} ج.س)
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ) : (
                                                                        <span className="text-[10px] text-slate-400 font-sans font-bold">
                                                                            مسددة نقداً/بنك ({item.saleVal.toLocaleString()} ج.س)
                                                                        </span>
                                                                    )
                                                                ) : '-'}
                                                            </td>
                                                        </tr>
                                                    ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </Card>
                    </div>
                )}

                {/* Receipt Image Lightbox Modal */}
                {previewImage && (
                    <div
                        className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
                        onClick={() => setPreviewImage(null)}
                    >
                        <div
                            className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                                <span className="font-black text-sm flex items-center gap-2">
                                    <ImageIcon size={16} className="text-emerald-400" />
                                    {previewImage.title}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setPreviewImage(null)}
                                    className="p-1 hover:bg-white/10 rounded-lg text-slate-300 hover:text-white"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="p-4 bg-slate-100 flex items-center justify-center overflow-auto flex-1">
                                <img
                                    src={previewImage.src}
                                    alt={previewImage.title}
                                    className="max-w-full max-h-[75vh] rounded-xl shadow-md object-contain"
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </main>
    )
}
