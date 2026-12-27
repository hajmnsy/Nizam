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
    Building2,
    ExternalLink,
    MessageCircle,
    Download,
    Clock
} from 'lucide-react'
import { getDepositAmountSDG, getSaleBalanceDeductedSDG } from '@/lib/customerBalance'
import { buildWhatsAppUrl, formatStatementWhatsAppText } from '@/lib/whatsapp'
import { downloadExcelCsv } from '@/lib/csvExport'

interface Customer {
    id: number
    name: string
    phone?: string | null
    company?: string | null
    address?: string | null
    notes?: string | null
    creditLimit?: number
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

interface DepositTransferRow {
    id: number
    bankName: string
    customBankName: string
    bankRef: string
    amount: string
    date: string
    sender: string
    recipient: string
    destinationType: 'COMPANY' | 'SUPPLIER'
    supplierId: string
}

interface ReceiptCheckState {
    checking?: boolean
    validFormat?: boolean
    isDuplicate?: boolean
    intraDuplicate?: boolean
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
    'خزينة الشيكات — الحساب الرئيسي',
    'خزينة الشيكات - فرع السوق',
    'خزينة الشيكات - فرع الإشلاق',
    'خزينة الشيكات - فرع الغابات'
]

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

function normalizeClientRef(val: string): string {
    const arabic = '٠١٢٣٤٥٦٧٨٩'
    const eastern = '۰۱۲۳۴۵۶۷۸۹'
    let out = val || ''
    for (let i = 0; i < 10; i++) {
        out = out.replace(new RegExp(arabic[i], 'g'), String(i)).replace(new RegExp(eastern[i], 'g'), String(i))
    }
    const digitsOnly = out.replace(/\D/g, '')
    if (digitsOnly.length >= 5) return digitsOnly.slice(-5)
    if (digitsOnly.length >= 3) return digitsOnly
    const alnum = out.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    return alnum.length >= 5 ? alnum.slice(-5) : alnum
}

function createTransferRow(defaultDate: string): DepositTransferRow {
    return {
        id: Date.now() + Math.floor(Math.random() * 10000),
        bankName: 'بنك الخرطوم (بنكك)',
        customBankName: '',
        bankRef: '',
        amount: '',
        date: defaultDate,
        sender: '',
        recipient: '',
        destinationType: 'COMPANY',
        supplierId: ''
    }
}

export default function CustomersPage() {
    const [customers, setCustomers] = useState<Customer[]>([])
    const [suppliers, setSuppliers] = useState<Array<{ id: number; name: string; company?: string | null }>>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [liveUsdRate, setLiveUsdRate] = useState<number>(0)
    const [liveAedRate, setLiveAedRate] = useState<number>(0)

    const createEmptyAddForm = () => ({
        name: '',
        phone: '',
        company: '',
        address: '',
        notes: '',
        creditLimit: '',
        initialDeposit: '',
        depositCurrency: 'SDG',
        depositCurrencyRate: '1',
        depositPaymentMethod: 'CASH',
        depositRecipientAccount: '',
        depositDate: getTodaySudanStr(),
        depositChequeNumber: '',
        depositChequeBank: ''
    })

    const createEmptyDepositForm = () => ({
        amount: '',
        currency: 'SDG',
        currencyRate: '1',
        paymentMethod: 'BANK',
        recipientAccount: '',
        chequeNumber: '',
        chequeBank: '',
        description: 'إيداع بالحساب',
        date: getTodaySudanStr()
    })

    // Add Customer Modal
    const [showAddModal, setShowAddModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [formData, setFormData] = useState(createEmptyAddForm)
    const [initTransfers, setInitTransfers] = useState<DepositTransferRow[]>(() => [createTransferRow(getTodaySudanStr())])
    const [initChecks, setInitChecks] = useState<Record<number, ReceiptCheckState>>({})

    // Edit Customer Modal
    const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)

    // Deposit Modal
    const [depositModalCustomer, setDepositModalCustomer] = useState<Customer | null>(null)
    const [depositData, setDepositData] = useState(createEmptyDepositForm)
    const [depositTransfers, setDepositTransfers] = useState<DepositTransferRow[]>(() => [createTransferRow(getTodaySudanStr())])
    const [depositChecks, setDepositChecks] = useState<Record<number, ReceiptCheckState>>({})
    const [savingDeposit, setSavingDeposit] = useState(false)

    // Statement Modal
    const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
    const [loadingDetails, setLoadingDetails] = useState(false)
    const [customerDetails, setCustomerDetails] = useState<any>(null)

    // Customer Self-Service Portal Link Modal
    const [portalModal, setPortalModal] = useState<{
        customerName: string
        customerPhone?: string | null
        portalUrl: string
        copied?: boolean
    } | null>(null)
    const [openingPortalId, setOpeningPortalId] = useState<number | null>(null)

    const handleOpenPortalLink = async (customer: Customer, regenerate = false) => {
        setOpeningPortalId(customer.id)
        try {
            const res = await fetch(`/api/customers/${customer.id}/portal-token`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ regenerate })
            })
            const data = await res.json()
            if (res.ok && data.portalPath) {
                const fullUrl =
                    typeof window !== 'undefined'
                        ? `${window.location.origin}${data.portalPath}`
                        : `https://nizam-saas.vercel.app${data.portalPath}`
                setPortalModal({
                    customerName: customer.name,
                    customerPhone: customer.phone,
                    portalUrl: fullUrl,
                    copied: false
                })
            } else {
                alert(data.error || 'تعذر تجهيز رابط بوابة العميل')
            }
        } finally {
            setOpeningPortalId(null)
        }
    }

    // Collect previously used receiving accounts for quick suggestions
    const recentRecipientAccounts = useMemo(() => {
        const set = new Set<string>()
        customers.forEach(c => {
            ;(c.deposits || []).forEach((d: any) => {
                if (d.recipientAccount && String(d.recipientAccount).trim()) {
                    String(d.recipientAccount)
                        .split('|')
                        .map(s => s.trim())
                        .filter(Boolean)
                        .forEach(a => set.add(a))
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
        fetch('/api/suppliers', { cache: 'no-store' })
            .then(res => res.json())
            .then(list => {
                if (Array.isArray(list)) setSuppliers(list)
            })
            .catch(() => {})
    }, [])

    const defaultRateForCurrency = (curr: string): string => {
        if (curr === 'USD') return liveUsdRate > 0 ? String(liveUsdRate) : ''
        if (curr === 'AED') return liveAedRate > 0 ? String(liveAedRate) : ''
        return '1'
    }

    // Single-row manual/auto verifier
    const verifySingleRow = async (
        row: DepositTransferRow,
        allRows: DepositTransferRow[],
        fallbackDate: string,
        setChecks: React.Dispatch<React.SetStateAction<Record<number, ReceiptCheckState>>>
    ) => {
        const norm = normalizeClientRef(row.bankRef)
        const effDate = row.date || fallbackDate
        if (!norm || norm.length < 3) {
            setChecks(prev => {
                if (!prev[row.id]) return prev
                const copy = { ...prev }
                delete copy[row.id]
                return copy
            })
            return
        }

        // Intra-deposit duplicate check (same 5 digits + same date across rows)
        const dupCount = allRows.filter(
            r => normalizeClientRef(r.bankRef) === norm && (r.date || fallbackDate) === effDate
        ).length
        if (dupCount > 1) {
            setChecks(prev => ({
                ...prev,
                [row.id]: {
                    checking: false,
                    validFormat: true,
                    isDuplicate: true,
                    intraDuplicate: true,
                    normalizedRef: norm,
                    receiptDate: effDate
                }
            }))
            return
        }

        setChecks(prev => ({
            ...prev,
            [row.id]: { ...prev[row.id], checking: true, intraDuplicate: false, normalizedRef: norm }
        }))

        try {
            const bName = row.bankName === 'أخرى (تحديد يدوي)' ? (row.customBankName || 'تحويل بنكي') : row.bankName
            const res = await fetch(
                `/api/bank-receipts/check?ref=${encodeURIComponent(row.bankRef)}&bank=${encodeURIComponent(bName)}&date=${encodeURIComponent(effDate)}`,
                { cache: 'no-store' }
            )
            const data = await res.json()
            if (res.ok) {
                setChecks(prev => ({
                    ...prev,
                    [row.id]: {
                        checking: false,
                        validFormat: data.validFormat,
                        isDuplicate: data.isDuplicate,
                        intraDuplicate: false,
                        usedOnDifferentDay: data.usedOnDifferentDay,
                        previousDayReceipt: data.previousDayReceipt,
                        normalizedRef: data.normalizedRef,
                        receiptDate: data.receiptDate,
                        existingReceipt: data.existingReceipt
                    }
                }))
            } else {
                setChecks(prev => ({
                    ...prev,
                    [row.id]: { checking: false, error: data.error || 'تعذر فحص رقم الإشعار' }
                }))
            }
        } catch {
            setChecks(prev => ({
                ...prev,
                [row.id]: { checking: false, error: 'تعذر الاتصال بخادم فحص الإشعارات' }
            }))
        }
    }

    // Auto-live check for Add Deposit Modal rows
    useEffect(() => {
        if (!depositModalCustomer || depositData.paymentMethod !== 'BANK') {
            setDepositChecks({})
            return
        }
        const timers = depositTransfers.map(row =>
            setTimeout(() => verifySingleRow(row, depositTransfers, depositData.date, setDepositChecks), 260)
        )
        return () => timers.forEach(clearTimeout)
    }, [depositModalCustomer, depositData.paymentMethod, depositData.date, depositTransfers])

    // Auto-live check for Add Customer Initial Deposit rows
    useEffect(() => {
        if (!showAddModal || formData.depositPaymentMethod !== 'BANK') {
            setInitChecks({})
            return
        }
        const timers = initTransfers.map(row =>
            setTimeout(() => verifySingleRow(row, initTransfers, formData.depositDate, setInitChecks), 260)
        )
        return () => timers.forEach(clearTimeout)
    }, [showAddModal, formData.depositPaymentMethod, formData.depositDate, initTransfers])

    const depositTransfersSum = useMemo(
        () => Number(depositTransfers.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0).toFixed(2)),
        [depositTransfers]
    )
    const depositHasExplicitAmounts = useMemo(
        () => depositTransfers.some(r => r.amount.trim() !== '' && !isNaN(parseFloat(r.amount)) && parseFloat(r.amount) > 0),
        [depositTransfers]
    )
    const depositHasBlockingDup = useMemo(
        () => depositData.paymentMethod === 'BANK' && depositTransfers.some(r => depositChecks[r.id]?.isDuplicate || depositChecks[r.id]?.intraDuplicate),
        [depositData.paymentMethod, depositTransfers, depositChecks]
    )

    const initTransfersSum = useMemo(
        () => Number(initTransfers.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0).toFixed(2)),
        [initTransfers]
    )
    const initHasExplicitAmounts = useMemo(
        () => initTransfers.some(r => r.amount.trim() !== '' && !isNaN(parseFloat(r.amount)) && parseFloat(r.amount) > 0),
        [initTransfers]
    )
    const initHasBlockingDup = useMemo(
        () => formData.depositPaymentMethod === 'BANK' && initTransfers.some(r => initChecks[r.id]?.isDuplicate || initChecks[r.id]?.intraDuplicate),
        [formData.depositPaymentMethod, initTransfers, initChecks]
    )

    const serializeTransfers = (rows: DepositTransferRow[], fallbackAmount: number, fallbackDate: string, fallbackRecipient: string) => {
        const hasAnyAmt = rows.some(r => r.amount.trim() !== '' && !isNaN(parseFloat(r.amount)) && parseFloat(r.amount) > 0)
        return rows.map(r => {
            const isSup = r.destinationType === 'SUPPLIER' && Boolean(r.supplierId)
            const supObj = isSup ? suppliers.find(s => String(s.id) === String(r.supplierId)) : null
            const parsedAmt = parseFloat(r.amount)
            const amt =
                !isNaN(parsedAmt) && parsedAmt > 0
                    ? Number(parsedAmt.toFixed(2))
                    : !hasAnyAmt && rows.length === 1
                    ? fallbackAmount
                    : 0
            return {
                bank: r.bankName === 'أخرى (تحديد يدوي)' ? (r.customBankName.trim() || 'تحويل بنكي') : r.bankName,
                ref: r.bankRef.trim(),
                amount: amt,
                date: r.date || fallbackDate,
                sender: r.sender.trim(),
                recipient: isSup ? (supObj?.name || '') : (r.recipient.trim() || fallbackRecipient.trim()),
                destinationType: isSup ? 'SUPPLIER' : 'COMPANY',
                supplierId: isSup ? parseInt(r.supplierId, 10) : null,
                supplierName: supObj?.name || null
            }
        })
    }

    const handleCreateCustomer = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return alert('الرجاء إدخال اسم العميل')
        if (initHasBlockingDup) {
            return alert('يوجد إشعار مكرر — يرجى مراجعته قبل الحفظ!')
        }

        const effectiveInitAmount =
            formData.depositPaymentMethod === 'BANK' && initHasExplicitAmounts && (initTransfers.length > 1 || !formData.initialDeposit)
                ? initTransfersSum
                : parseFloat(formData.initialDeposit || '0') || 0

        const initRate = formData.depositCurrency === 'SDG' ? 1 : parseFloat(formData.depositCurrencyRate || '0')
        if (effectiveInitAmount > 0 && formData.depositCurrency !== 'SDG' && (!initRate || initRate <= 0)) {
            return alert('يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني')
        }

        if (effectiveInitAmount > 0 && formData.depositPaymentMethod === 'BANK') {
            const missingSup = initTransfers.find(t => t.destinationType === 'SUPPLIER' && !t.supplierId)
            if (missingSup) {
                return alert('اخترت "تحويل مباشر لحساب مورد" — يرجى تحديد المورد المستفيد أولاً!')
            }
        }

        setSaving(true)
        try {
            const serialized =
                effectiveInitAmount > 0 && formData.depositPaymentMethod === 'BANK'
                    ? serializeTransfers(initTransfers, effectiveInitAmount, formData.depositDate, formData.depositRecipientAccount)
                    : []

            const payload = {
                name: formData.name,
                phone: formData.phone,
                company: formData.company,
                address: formData.address,
                notes: formData.notes,
                creditLimit: parseFloat(formData.creditLimit || '0') || 0,
                initialDeposit: effectiveInitAmount,
                depositCurrency: formData.depositCurrency,
                depositCurrencyRate: initRate || 1,
                depositPaymentMethod: formData.depositPaymentMethod,
                depositBankTransfers: serialized,
                depositRecipientAccount: formData.depositRecipientAccount.trim() || null,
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
                setInitTransfers([createTransferRow(getTodaySudanStr())])
                setInitChecks({})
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
            notes: customer.notes || '',
            creditLimit: customer.creditLimit ? String(customer.creditLimit) : ''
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
        const today = getTodaySudanStr()
        setDepositModalCustomer(customer)
        setDepositData(createEmptyDepositForm())
        setDepositTransfers([createTransferRow(today)])
        setDepositChecks({})
    }

    const handleAddDeposit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!depositModalCustomer) return
        if (depositHasBlockingDup) {
            return alert('يوجد إشعار مكرر بنفس التاريخ! يرجى تصحيح رقم الإشعار أولاً.')
        }

        const effectiveAmount =
            depositData.paymentMethod === 'BANK' && depositHasExplicitAmounts && (depositTransfers.length > 1 || !depositData.amount)
                ? depositTransfersSum
                : parseFloat(depositData.amount || '0') || 0

        if (!effectiveAmount || effectiveAmount <= 0) {
            return alert('يرجى إدخال مبلغ إيداع صحيح أكبر من صفر')
        }

        const rateNum = depositData.currency === 'SDG' ? 1 : parseFloat(depositData.currencyRate || '0')
        if (depositData.currency !== 'SDG' && (!rateNum || rateNum <= 0)) {
            return alert('يرجى إدخال سعر صرف صحيح مقابل الجنيه السوداني')
        }

        if (depositData.paymentMethod === 'BANK') {
            const missingSup = depositTransfers.find(t => t.destinationType === 'SUPPLIER' && !t.supplierId)
            if (missingSup) {
                return alert('اخترت "تحويل مباشر لحساب مورد" — يرجى اختيار المورد المستفيد أولاً!')
            }
            if (
                depositTransfers.length > 1 &&
                depositData.amount.trim() !== '' &&
                depositHasExplicitAmounts &&
                Math.abs((parseFloat(depositData.amount) || 0) - depositTransfersSum) > 0.01
            ) {
                return alert(
                    `مجموع الإشعارات المدخلة (${depositTransfersSum.toLocaleString()}) لا يطابق مبلغ التوريدة المدخل بالأعلى (${(parseFloat(depositData.amount) || 0).toLocaleString()}). يرجى مطابقة المبلغ أو النقر على زر اعتماد مجموع الإشعارات.`
                )
            }
        }

        setSavingDeposit(true)
        try {
            const serialized =
                depositData.paymentMethod === 'BANK'
                    ? serializeTransfers(depositTransfers, effectiveAmount, depositData.date, depositData.recipientAccount)
                    : []

            const payload = {
                amount: effectiveAmount,
                currency: depositData.currency,
                currencyRate: rateNum || 1,
                paymentMethod: depositData.paymentMethod,
                bankTransfers: serialized,
                recipientAccount: depositData.recipientAccount.trim() || null,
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
                setDepositChecks({})
                setDepositData(createEmptyDepositForm())
                setDepositTransfers([createTransferRow(getTodaySudanStr())])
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

    const filteredCustomers = customers.filter(c =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.company && c.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (c.phone && c.phone.includes(searchTerm))
    )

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

    const renderRowCheckFeedback = (check?: ReceiptCheckState) => {
        if (!check) return null
        if (check.checking) {
            return (
                <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5 bg-white/80 px-2 py-1 rounded-lg border border-slate-200">
                    <RefreshCw size={12} className="animate-spin text-blue-600" />
                    <span>جاري فحص رقم الإشعار في سجل الفروع...</span>
                </div>
            )
        }
        if (check.error) {
            return (
                <div className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2 py-1 rounded-lg">
                    {check.error}
                </div>
            )
        }
        if (check.intraDuplicate) {
            return (
                <div className="bg-rose-100 border border-rose-400 text-rose-900 rounded-lg p-2 text-[11px] font-black flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-rose-700 shrink-0" />
                    <span>تم إدخال نفس آخر 5 أرقام ({check.normalizedRef}) بتاريخ ({check.receiptDate}) مرتين داخل هذه التوريدة!</span>
                </div>
            )
        }
        if (check.isDuplicate && check.existingReceipt) {
            const ex = check.existingReceipt
            return (
                <div className="bg-rose-600 text-white rounded-xl p-2 text-xs space-y-1 shadow-sm">
                    <div className="flex items-center justify-between gap-2 font-black flex-wrap">
                        <span className="flex items-center gap-1.5">
                            <AlertTriangle size={14} />
                            <span>إشعار مكرر بتاريخ ({ex.receiptDate}) — ({ex.normalizedRef})!</span>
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
                    <div className="grid grid-cols-2 gap-1 text-[10px] bg-rose-950/35 p-1.5 rounded-lg font-bold">
                        <span>العميل: {ex.customerName}</span>
                        <span>المبلغ: {Math.round(Number(ex.amount || 0)).toLocaleString()} ج.س</span>
                        <span>البنك: {ex.bankName}</span>
                        <span>الفرع: {ex.branchName}</span>
                    </div>
                </div>
            )
        }
        if (check.validFormat && !check.isDuplicate) {
            return (
                <div className="bg-emerald-50 border border-emerald-400 text-emerald-900 rounded-lg px-2.5 py-1.5 text-[11px] font-black space-y-0.5">
                    <div className="flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                        <span>
                            إشعار سليم لتاريخ ({check.receiptDate}) — ({check.normalizedRef})
                        </span>
                    </div>
                    {check.usedOnDifferentDay && check.previousDayReceipt && (
                        <div className="text-[10px] text-amber-800 font-bold pr-5">
                            ملاحظة: وردت في يوم سابق ({check.previousDayReceipt.receiptDate}) وهذا مسموح لتغير التاريخ.
                        </div>
                    )}
                </div>
            )
        }
        return null
    }

    const renderBankTransfersEditor = (params: {
        rows: DepositTransferRow[]
        setRows: React.Dispatch<React.SetStateAction<DepositTransferRow[]>>
        checks: Record<number, ReceiptCheckState>
        setChecks: React.Dispatch<React.SetStateAction<Record<number, ReceiptCheckState>>>
        defaultDate: string
        currency: string
        mainAmount: string
        onSyncMainAmount: (sum: number) => void
        datalistId: string
    }) => {
        const { rows, setRows, checks, setChecks, defaultDate, currency, mainAmount, onSyncMainAmount, datalistId } = params
        const rowsSum = Number(rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0).toFixed(2))
        const hasAnyAmt = rows.some(r => r.amount.trim() !== '' && !isNaN(parseFloat(r.amount)) && parseFloat(r.amount) > 0)
        const mainNum = parseFloat(mainAmount || '0') || 0
        const hasMismatch = rows.length > 1 && hasAnyAmt && mainNum > 0 && Math.abs(mainNum - rowsSum) > 0.01
        const currLabel = currency === 'USD' ? 'USD' : currency === 'AED' ? 'د.إ' : 'ج.س'

        const updateRow = (id: number, field: keyof DepositTransferRow, value: string) => {
            setRows(prev => prev.map(r => (r.id === id ? { ...r, [field]: value } : r)))
        }

        const addRow = () => {
            setRows(prev => [...prev, createTransferRow(defaultDate)])
        }

        const removeRow = (id: number) => {
            if (rows.length <= 1) return
            setRows(prev => prev.filter(r => r.id !== id))
            setChecks(prev => {
                const copy = { ...prev }
                delete copy[id]
                return copy
            })
        }

        return (
            <div className="bg-blue-50/80 border border-blue-200 p-3 rounded-2xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                        <ShieldCheck size={15} className="text-blue-600" />
                        <span>إشعارات التوريدة البنكية ({rows.length}) — فحص فوري + تحويل لمورد</span>
                    </span>
                    <button
                        type="button"
                        onClick={addRow}
                        className="text-[11px] font-black text-blue-800 bg-white border border-blue-300 hover:bg-blue-100 px-2.5 py-1 rounded-xl shadow-2xs flex items-center gap-1 transition-colors"
                    >
                        <Plus size={13} />
                        <span>إضافة إشعار آخر</span>
                    </button>
                </div>

                <datalist id={datalistId}>
                    {getReceivingAccountSuggestions('BANK').map(acc => (
                        <option key={acc} value={acc} />
                    ))}
                </datalist>

                <div className="space-y-2.5">
                    {rows.map((row, idx) => {
                        const st = checks[row.id]
                        const isDup = Boolean(st?.isDuplicate || st?.intraDuplicate)
                        const isClean = Boolean(st?.validFormat && !st?.checking && !isDup)

                        return (
                            <div
                                key={row.id}
                                className={`p-2.5 rounded-xl border space-y-2 transition-all text-xs ${
                                    isDup
                                        ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20'
                                        : row.destinationType === 'SUPPLIER'
                                        ? 'bg-purple-50/80 border-purple-400'
                                        : isClean
                                        ? 'bg-emerald-50/50 border-emerald-400'
                                        : 'bg-white border-blue-200'
                                }`}
                            >
                                {/* Row Header: Destination Selector (Company vs Direct-to-Supplier) + Delete */}
                                <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200/80">
                                    <span className="text-[10px] font-black text-slate-600">إشعار #{idx + 1} — وجهة التحويل:</span>
                                    <div className="flex items-center gap-1.5">
                                        <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 gap-1">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    updateRow(row.id, 'destinationType', 'COMPANY')
                                                    updateRow(row.id, 'supplierId', '')
                                                }}
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                                    row.destinationType !== 'SUPPLIER'
                                                        ? 'bg-blue-600 text-white shadow-2xs'
                                                        : 'text-slate-600 hover:bg-white'
                                                }`}
                                            >
                                                حساب الشركة
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateRow(row.id, 'destinationType', 'SUPPLIER')}
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-all ${
                                                    row.destinationType === 'SUPPLIER'
                                                        ? 'bg-purple-600 text-white shadow-2xs'
                                                        : 'text-purple-800 hover:bg-purple-100'
                                                }`}
                                            >
                                                حساب مورد لنا
                                            </button>
                                        </div>
                                        {rows.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => removeRow(row.id)}
                                                className="text-rose-500 hover:text-rose-700 p-1 rounded-lg hover:bg-rose-50"
                                                title="حذف هذا الإشعار"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Destination Details: Supplier Dropdown OR Company Receiving Account */}
                                {row.destinationType === 'SUPPLIER' ? (
                                    <div className="bg-purple-100/70 border border-purple-300 rounded-lg p-2 space-y-1">
                                        <div className="flex flex-wrap items-center justify-between gap-1">
                                            <label className="text-[10px] font-black text-purple-950">
                                                المورد المستفيد من التحويل المباشر *:
                                            </label>
                                            <span className="text-[9.5px] font-bold text-purple-800">
                                                يُضاف لرصيد العميل ويُقيد تلقائياً بحساب المورد ولا يدخل بنك الشركة
                                            </span>
                                        </div>
                                        <select
                                            value={row.supplierId}
                                            onChange={(e) => updateRow(row.id, 'supplierId', e.target.value)}
                                            className="w-full h-9 text-xs font-black px-2 bg-white border-2 border-purple-300 focus:border-purple-600 rounded-lg outline-none text-purple-950"
                                        >
                                            <option value="">-- اختر المورد / المصنع المحوَّل لحسابه --</option>
                                            {suppliers.map(sup => (
                                                <option key={sup.id} value={sup.id}>
                                                    {sup.name}{sup.company ? ` (${sup.company})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        {suppliers.length === 0 && (
                                            <p className="text-[10px] text-rose-700 font-bold">
                                                لا يوجد موردون مسجلون بعد — أضف المورد أولاً من صفحة «الموردين».
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <div>
                                        <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                                            الحساب المستلم (حساب الشركة):
                                        </label>
                                        <input
                                            type="text"
                                            list={datalistId}
                                            value={row.recipient}
                                            onChange={(e) => updateRow(row.id, 'recipient', e.target.value)}
                                            placeholder="مثال: حساب المصنع - بنك الخرطوم (بنكك)..."
                                            className="w-full h-8 border border-slate-300 rounded-lg px-2.5 bg-slate-50 focus:bg-white text-xs font-bold outline-none focus:border-blue-500"
                                        />
                                    </div>
                                )}

                                {/* Bank, Ref + Check Button, Amount, Date */}
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                    <div className="sm:col-span-5">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">البنك / التطبيق</label>
                                        <select
                                            value={row.bankName}
                                            onChange={(e) => updateRow(row.id, 'bankName', e.target.value)}
                                            className="w-full h-9 border border-slate-300 rounded-lg px-2 bg-slate-50 focus:bg-white text-xs font-bold outline-none"
                                        >
                                            {POPULAR_BANKS.map(b => (
                                                <option key={b} value={b}>{b}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="sm:col-span-4">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">المبلغ ({currLabel})</label>
                                        <input
                                            type="number"
                                            step="any"
                                            value={row.amount}
                                            onChange={(e) => updateRow(row.id, 'amount', e.target.value)}
                                            placeholder={rows.length === 1 && mainAmount ? mainAmount : '0'}
                                            className="w-full h-9 border border-slate-300 rounded-lg px-2 bg-slate-50 focus:bg-white text-xs font-black font-mono outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">تاريخ السداد</label>
                                        <input
                                            type="date"
                                            value={row.date}
                                            onChange={(e) => updateRow(row.id, 'date', e.target.value)}
                                            className="w-full h-9 border border-slate-300 rounded-lg px-1.5 bg-slate-50 focus:bg-white text-[11px] font-bold font-mono outline-none"
                                        />
                                    </div>
                                </div>

                                {row.bankName === 'أخرى (تحديد يدوي)' && (
                                    <Input
                                        value={row.customBankName}
                                        onChange={(e) => updateRow(row.id, 'customBankName', e.target.value)}
                                        placeholder="اكتب اسم البنك يدوياً..."
                                        className="h-8 text-xs font-bold bg-white"
                                    />
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                    <div className="sm:col-span-7">
                                        <label className="block text-[10px] font-black text-blue-950 mb-0.5">
                                            رقم الإشعار (آخر 5 أرقام أو الرقم الكامل):
                                        </label>
                                        <div className="flex gap-1">
                                            <input
                                                type="text"
                                                value={row.bankRef}
                                                onChange={(e) => updateRow(row.id, 'bankRef', e.target.value)}
                                                placeholder="مثال: 04821"
                                                className={`flex-1 h-9 px-2.5 border rounded-lg text-xs font-black font-mono outline-none ${
                                                    isDup
                                                        ? 'bg-white border-rose-500 text-rose-800'
                                                        : isClean
                                                        ? 'bg-white border-emerald-500 text-emerald-900'
                                                        : 'bg-slate-50 border-slate-300 focus:bg-white focus:border-blue-500'
                                                }`}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => verifySingleRow(row, rows, defaultDate, setChecks)}
                                                disabled={row.bankRef.trim().length < 3 || Boolean(st?.checking)}
                                                className="h-9 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-black shrink-0 disabled:opacity-50 flex items-center gap-1"
                                            >
                                                <ShieldCheck size={13} />
                                                <span>فحص</span>
                                            </button>
                                        </div>
                                    </div>
                                    <div className="sm:col-span-5">
                                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">اسم المحوّل (اختياري)</label>
                                        <input
                                            type="text"
                                            value={row.sender}
                                            onChange={(e) => updateRow(row.id, 'sender', e.target.value)}
                                            placeholder="اسم المرسل..."
                                            className="w-full h-9 px-2 border border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-xs font-bold outline-none"
                                        />
                                    </div>
                                </div>

                                {renderRowCheckFeedback(st)}
                            </div>
                        )
                    })}
                </div>

                {/* Live Multi-Receipt Summary & Sync */}
                {rows.length > 1 && (
                    <div className={`p-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                        hasMismatch
                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                            : 'bg-white border-blue-200 text-blue-950'
                    }`}>
                        <span className="font-black">
                            مجموع مبالغ الإشعارات ({rows.length} إشعارات):{' '}
                            <strong className="font-mono text-sm text-emerald-700">
                                {rowsSum.toLocaleString()} {currLabel}
                            </strong>
                        </span>
                        {hasAnyAmt && Math.abs(mainNum - rowsSum) > 0.01 && (
                            <button
                                type="button"
                                onClick={() => onSyncMainAmount(rowsSum)}
                                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-black"
                            >
                                اعتماد المجموع ({rowsSum.toLocaleString()}) كمبلغ للتوريدة
                            </button>
                        )}
                    </div>
                )}
            </div>
        )
    }

    const renderPaymentMethodLabel = (s: any) => {
        if (s.paymentMethod === 'CUSTOMER_BALANCE') return 'خصم من رصيد العميل'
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
        if (s.paymentMethod === 'CREDIT') return 'بيع آجل'
        return 'نقداً كاش (خزينة)'
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] font-sans pb-16">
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
                            متابعة ودائع وأمانات العملاء بالعملات (جنيه / دولار / درهم)، تعدد الإشعارات، التحويل المباشر لحساب الموردين، وكشف الحساب بدقة.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href="/aging"
                            className="bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-black text-xs px-4 py-3 rounded-2xl flex items-center gap-1.5 shadow-sm transition-colors"
                        >
                            <Clock size={16} />
                            <span>تقرير أعمار الديون</span>
                        </Link>
                        <Button
                            onClick={() => {
                                const today = getTodaySudanStr()
                                setFormData(createEmptyAddForm())
                                setInitTransfers([createTransferRow(today)])
                                setInitChecks({})
                                setShowAddModal(true)
                            }}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm px-5 py-3 rounded-2xl flex items-center gap-2 shadow-lg shadow-emerald-500/20"
                        >
                            <Plus size={20} />
                            <span>إضافة عميل جديد</span>
                        </Button>
                    </div>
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
                                                    {(customer.creditLimit || 0) > 0 && (
                                                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-200 font-mono">
                                                            سقف ائتماني: {Number(customer.creditLimit).toLocaleString()} ج.س
                                                        </span>
                                                    )}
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
                                                            title="تسجيل إيداع / توريدة جديدة للعميل"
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
                                                        <Button
                                                            onClick={() => handleOpenPortalLink(customer)}
                                                            disabled={openingPortalId === customer.id}
                                                            size="sm"
                                                            className="bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-xs px-2.5 py-1.5 rounded-xl border border-sky-200/80 shadow-sm flex items-center gap-1"
                                                            title="فتح أو مشاركة رابط بوابة العميل الذاتية عبر واتساب"
                                                        >
                                                            <ExternalLink size={13} />
                                                            <span>{openingPortalId === customer.id ? '...' : 'بوابة العميل'}</span>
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

                {/* Customer Self-Service Portal Link Modal */}
                {portalModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                        <Card className="w-full max-w-lg bg-white rounded-xl p-5 shadow-2xl space-y-4">
                            <div className="flex items-center justify-between border-b pb-3">
                                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                    <ExternalLink className="text-blue-700" size={18} />
                                    <span>رابط بوابة العميل الذاتية — {portalModal.customerName}</span>
                                </h3>
                                <button onClick={() => setPortalModal(null)} className="text-slate-400 hover:text-slate-800">
                                    <X size={18} />
                                </button>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                يستطيع العميل عبر هذا الرابط المشفّر متابعة رصيده، فواتيره، دفعاته، كشف حسابه A4، وحالة استلام البضاعة لحظياً دون الحاجة لتسجيل دخول.
                            </p>
                            <div className="flex items-center gap-2 bg-slate-50 border border-gray-200 rounded-lg p-2">
                                <input
                                    type="text"
                                    readOnly
                                    dir="ltr"
                                    value={portalModal.portalUrl}
                                    className="flex-1 bg-transparent text-xs font-mono text-slate-800 outline-none select-all"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        navigator.clipboard?.writeText(portalModal.portalUrl)
                                        setPortalModal(prev => (prev ? { ...prev, copied: true } : prev))
                                    }}
                                    className="px-2.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shrink-0"
                                >
                                    {portalModal.copied ? 'تم النسخ ✓' : 'نسخ الرابط'}
                                </button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                                <a
                                    href={portalModal.portalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                                >
                                    <ExternalLink size={13} />
                                    <span>معاينة البوابة الآن</span>
                                </a>
                                <a
                                    href={buildWhatsAppUrl(
                                        portalModal.customerPhone || '',
                                        `مرحباً أ/ ${portalModal.customerName}،\nيمكنك متابعة رصيدك وفواتيرك وكشف حسابك وحالة استلام بضاعتك لحظياً عبر بوابة العميل الخاصة بك:\n${portalModal.portalUrl}`
                                    )}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                                >
                                    <MessageCircle size={14} />
                                    <span>إرسال للعميل عبر واتساب</span>
                                </a>
                            </div>
                        </Card>
                    </div>
                )}

                {/* Add Customer Modal */}
                {showAddModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-2xl bg-white rounded-xl p-6 shadow-2xl space-y-5 relative max-h-[92vh] overflow-y-auto">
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

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">العنوان / الموقع</label>
                                        <Input
                                            value={formData.address}
                                            onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
                                            placeholder="مثال: السوق الشعبي - أم درمان"
                                            className="h-11 font-bold text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-amber-800 mb-1">الحد الائتماني المسموح بالآجل (ج.س - اختياري)</label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={formData.creditLimit}
                                            onChange={(e) => setFormData(prev => ({ ...prev, creditLimit: e.target.value }))}
                                            placeholder="0 = بدون سقف محدد"
                                            className="h-11 font-bold text-xs font-mono"
                                        />
                                    </div>
                                </div>

                                {/* Initial Deposit Section */}
                                <div className="bg-emerald-50/70 border border-emerald-200/80 p-4 rounded-2xl space-y-3">
                                    <span className="text-xs font-black text-emerald-900 block flex items-center gap-1.5">
                                        <Wallet size={16} />
                                        إيداع رصيد وأمانة افتتاحية (اختياري)
                                    </span>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                                                className="w-full h-10 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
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
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">تاريخ السداد</label>
                                            <Input
                                                type="date"
                                                value={formData.depositDate}
                                                onChange={(e) => {
                                                    const nd = e.target.value
                                                    setFormData(prev => ({ ...prev, depositDate: nd }))
                                                    setInitTransfers(prev => prev.map(r => ({ ...r, date: r.date === formData.depositDate ? nd : r.date })))
                                                }}
                                                className="h-10 text-xs font-bold font-mono bg-white"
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
                                                يعادل بالجنيه: {Math.round((parseFloat(formData.initialDeposit) || initTransfersSum || 0) * (parseFloat(formData.depositCurrencyRate) || 0)).toLocaleString()} ج.س
                                            </p>
                                        </div>
                                    )}

                                    {(parseFloat(formData.initialDeposit || '0') > 0 || (formData.depositPaymentMethod === 'BANK' && initHasExplicitAmounts)) && (
                                        <div className="space-y-3 pt-1 border-t border-emerald-200">
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">طريقة الإيداع</label>
                                                <select
                                                    value={formData.depositPaymentMethod}
                                                    onChange={(e) => setFormData(prev => ({ ...prev, depositPaymentMethod: e.target.value }))}
                                                    className="w-full h-10 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
                                                >
                                                    <option value="CASH">نقداً كاش</option>
                                                    <option value="BANK">تحويل بنكي (إشعار واحد أو أكثر / لمورد)</option>
                                                    <option value="CHEQUE">شيك مصرفي</option>
                                                </select>
                                            </div>

                                            {formData.depositPaymentMethod !== 'BANK' && (
                                                <div>
                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                        الحساب المستلم (الخزينة المستلمة)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        list="init-cash-accounts"
                                                        value={formData.depositRecipientAccount}
                                                        onChange={(e) => setFormData(prev => ({ ...prev, depositRecipientAccount: e.target.value }))}
                                                        placeholder="اختر أو اكتب اسم الخزينة المستلمة..."
                                                        className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs font-bold outline-none"
                                                    />
                                                    <datalist id="init-cash-accounts">
                                                        {getReceivingAccountSuggestions(formData.depositPaymentMethod).map(acc => (
                                                            <option key={acc} value={acc} />
                                                        ))}
                                                    </datalist>
                                                </div>
                                            )}

                                            {formData.depositPaymentMethod === 'BANK' &&
                                                renderBankTransfersEditor({
                                                    rows: initTransfers,
                                                    setRows: setInitTransfers,
                                                    checks: initChecks,
                                                    setChecks: setInitChecks,
                                                    defaultDate: formData.depositDate,
                                                    currency: formData.depositCurrency,
                                                    mainAmount: formData.initialDeposit,
                                                    onSyncMainAmount: (sum) => setFormData(prev => ({ ...prev, initialDeposit: String(sum) })),
                                                    datalistId: 'init-bank-accounts-list'
                                                })}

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
                                        disabled={saving || initHasBlockingDup}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                    >
                                        {saving ? 'جاري الحفظ...' : initHasBlockingDup ? 'إشعار مكرر' : 'حفظ العميل'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Edit Customer Modal */}
                {editingCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-xl p-6 shadow-2xl space-y-5 relative">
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

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                                        <label className="block text-xs font-bold text-amber-800 mb-1">الحد الائتماني المسموح بالآجل (ج.س)</label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={formData.creditLimit}
                                            onChange={(e) => setFormData(prev => ({ ...prev, creditLimit: e.target.value }))}
                                            placeholder="0 = بدون سقف"
                                            className="h-11 font-bold text-xs font-mono"
                                        />
                                    </div>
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

                {/* Add Deposit Modal (توريدة / إيداع لعميل — متعدد الإشعارات + فحص + تحويل مباشر لمورد + تاريخ السداد + الحساب المستلم) */}
                {depositModalCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-2xl bg-white rounded-xl p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-center border-b pb-3">
                                <div>
                                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                        <Wallet className="text-emerald-600" size={24} />
                                        تسجيل توريدة / إيداع لـ: {depositModalCustomer.name}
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
                                        <label className="block text-xs font-bold text-slate-700 mb-1">إجمالي مبلغ التوريدة *</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={depositData.amount}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, amount: e.target.value }))}
                                            required={depositData.paymentMethod !== 'BANK' || !depositHasExplicitAmounts}
                                            placeholder={depositHasExplicitAmounts ? String(depositTransfersSum) : '0.00'}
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
                                            onChange={(e) => {
                                                const nd = e.target.value
                                                setDepositData(prev => ({ ...prev, date: nd }))
                                                setDepositTransfers(prev =>
                                                    prev.map(r => ({ ...r, date: r.date === depositData.date ? nd : r.date }))
                                                )
                                            }}
                                            required
                                            className="h-11 font-bold text-xs font-mono"
                                        />
                                    </div>
                                </div>

                                {/* Foreign Currency Exchange Rate */}
                                {depositData.currency !== 'SDG' && (
                                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-xs font-black text-emerald-950">
                                                سعر الصرف مقابل الجنيه السوداني *
                                            </label>
                                            <span className="text-[11px] font-mono font-black text-emerald-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                                                = {Math.round(((parseFloat(depositData.amount) || depositTransfersSum || 0)) * (parseFloat(depositData.currencyRate) || 0)).toLocaleString()} ج.س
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
                                            { id: 'BANK', label: 'تحويل بنكي (متعدد الإشعارات / مورد)' },
                                            { id: 'CASH', label: 'نقداً كاش' },
                                            { id: 'CHEQUE', label: 'شيك مصرفي' }
                                        ].map((m) => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setDepositData(prev => ({ ...prev, paymentMethod: m.id }))}
                                                className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all ${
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

                                {/* Receiving Account (for CASH / CHEQUE) */}
                                {depositData.paymentMethod !== 'BANK' && (
                                    <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl space-y-2">
                                        <label className="block text-xs font-black text-slate-800 flex items-center gap-1.5">
                                            <Building2 size={14} className="text-indigo-600" />
                                            <span>الحساب / الخزينة المستلمة:</span>
                                        </label>
                                        <input
                                            type="text"
                                            list="deposit-cash-accounts"
                                            value={depositData.recipientAccount}
                                            onChange={(e) => setDepositData(prev => ({ ...prev, recipientAccount: e.target.value }))}
                                            placeholder="مثال: خزينة فرع السوق / الإدارة المالية..."
                                            className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs font-bold outline-none focus:border-indigo-500"
                                        />
                                        <datalist id="deposit-cash-accounts">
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
                                )}

                                {/* Multi-Receipt & Direct-to-Supplier Bank Editor */}
                                {depositData.paymentMethod === 'BANK' &&
                                    renderBankTransfersEditor({
                                        rows: depositTransfers,
                                        setRows: setDepositTransfers,
                                        checks: depositChecks,
                                        setChecks: setDepositChecks,
                                        defaultDate: depositData.date,
                                        currency: depositData.currency,
                                        mainAmount: depositData.amount,
                                        onSyncMainAmount: (sum) => setDepositData(prev => ({ ...prev, amount: String(sum) })),
                                        datalistId: 'deposit-bank-accounts-list'
                                    })}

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
                                        placeholder="مثال: توريدة بنكية مقدماً / تحويل لحساب مورد..."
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
                                        disabled={savingDeposit || depositHasBlockingDup}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                    >
                                        {savingDeposit ? 'جاري التسجيل...' : depositHasBlockingDup ? 'إشعار مكرر — لا يمكن الحفظ' : 'تأكيد الإيداع'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Statement of Account Modal (كشف حساب العميل التفصيلي) */}
                {selectedCustomer && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-5xl bg-white rounded-xl p-6 shadow-2xl space-y-6 relative max-h-[92vh] flex flex-col">
                            <div className="flex justify-between items-start border-b pb-4 shrink-0">
                                <div>
                                    <h3 className="text-2xl font-black text-slate-800 flex items-center gap-2">
                                        <FileText className="text-emerald-600" size={28} />
                                        <span>كشف حساب العميل: {selectedCustomer.name}</span>
                                    </h3>
                                    <p className="text-xs text-slate-500 font-bold mt-1">
                                        سجل الإيداعات بالعملات والإشعارات والتحويلات المباشرة للموردين وفواتير السحب بدقة كاملة
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {customerDetails && (
                                        <>
                                            <a
                                                href={buildWhatsAppUrl(
                                                    selectedCustomer.phone,
                                                    formatStatementWhatsAppText({
                                                        customerName: selectedCustomer.name,
                                                        totalDepositsSDG: customerDetails.totalDeposits || 0,
                                                        totalSalesSDG: customerDetails.totalSales || 0,
                                                        remainingBalanceSDG: customerDetails.remainingBalance || 0,
                                                        depositsByCurrency: customerDetails.depositsByCurrency,
                                                        openCreditInvoicesCount: (customerDetails.sales || []).filter(
                                                            (s: any) => s.status === 'CREDIT' && (s.remainingAmount || 0) > 0
                                                        ).length
                                                    })
                                                )}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="bg-green-600 hover:bg-green-700 text-white font-black text-xs px-3 py-1.5 rounded-xl flex items-center gap-1 shadow-sm"
                                            >
                                                <MessageCircle size={14} />
                                                <span>إرسال الكشف واتساب</span>
                                            </a>
                                            <Button
                                                onClick={() => {
                                                    const headers = ['التاريخ', 'نوع الحركة', 'البيان', 'إيداع (ج.س)', 'خصم/مديونية (ج.س)']
                                                    const rows = [
                                                        ...(customerDetails.deposits || []).map((d: any) => [
                                                            new Date(d.date || d.createdAt).toLocaleDateString('ar-EG'),
                                                            'إيداع/توريدة',
                                                            d.description || d.bankName || '-',
                                                            getDepositAmountSDG(d),
                                                            0
                                                        ]),
                                                        ...(customerDetails.sales || [])
                                                            .filter((s: any) => s.status !== 'QUOTATION')
                                                            .map((s: any) => [
                                                                new Date(s.createdAt).toLocaleDateString('ar-EG'),
                                                                'فاتورة مبيعات',
                                                                `#${s.invoiceNumber || s.id}`,
                                                                0,
                                                                s.total
                                                            ])
                                                    ]
                                                    downloadExcelCsv(`كشف-حساب-عميل-${selectedCustomer.name}.csv`, headers, rows)
                                                }}
                                                size="sm"
                                                className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1"
                                            >
                                                <Download size={14} />
                                                <span>Excel</span>
                                            </Button>
                                        </>
                                    )}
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
                                                    <th className="p-3 text-center">الإشعارات والوجهة / الحساب المستلم</th>
                                                    <th className="p-3 text-center">إيداع (له +)</th>
                                                    <th className="p-3 text-center">خصم / مديونية (عليه -)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                                {[
                                                    ...customerDetails.deposits.map((d: any) => {
                                                        const sdgVal = getDepositAmountSDG(d)
                                                        let parsedRows: any[] = []
                                                        if (d.bankTransfers) {
                                                            try {
                                                                const p = JSON.parse(d.bankTransfers)
                                                                if (Array.isArray(p)) parsedRows = p
                                                            } catch {}
                                                        }
                                                        return {
                                                            type: 'DEPOSIT',
                                                            date: d.date || d.createdAt,
                                                            title: `إيداع: ${d.description || 'إيداع بالحساب'}`,
                                                            recipientAccount: d.recipientAccount,
                                                            senderName: d.senderName,
                                                            destinationType: d.destinationType,
                                                            supplierName: d.supplierName,
                                                            parsedRows,
                                                            paymentMethod:
                                                                d.paymentMethod === 'BANK'
                                                                    ? `تحويل بنكي (${d.bankName || 'بنك'}${d.bankRef ? ` — إشعار #${d.bankRef}` : ''})`
                                                                    : d.paymentMethod === 'CHEQUE'
                                                                    ? `شيك (${d.chequeBank || ''}${d.chequeNumber ? ` — شيك #${d.chequeNumber}` : ''})`
                                                                    : 'نقداً كاش',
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
                                                                destinationType: null,
                                                                supplierName: null,
                                                                parsedRows: [] as any[],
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
                                                                    {item.parsedRows && item.parsedRows.length > 0 ? (
                                                                        item.parsedRows.map((tr: any, tIdx: number) => (
                                                                            <div
                                                                                key={tIdx}
                                                                                className={`px-2 py-0.5 rounded text-[10px] border ${
                                                                                    tr.destinationType === 'SUPPLIER'
                                                                                        ? 'bg-purple-50 text-purple-900 border-purple-300'
                                                                                        : 'bg-slate-100 text-slate-800 border-slate-200'
                                                                                }`}
                                                                            >
                                                                                {tr.destinationType === 'SUPPLIER'
                                                                                    ? `لمورد (${tr.supplierName || tr.recipient || 'مورد'})`
                                                                                    : `${tr.recipient || 'حساب الشركة'}`}{' '}
                                                                                — {tr.bank}
                                                                                {tr.ref ? ` #${tr.ref}` : ''}
                                                                                {tr.amount ? ` (${Number(tr.amount).toLocaleString()})` : ''}
                                                                            </div>
                                                                        ))
                                                                    ) : (
                                                                        <>
                                                                            <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                                                                {item.paymentMethod}
                                                                            </span>
                                                                            {item.supplierName && (
                                                                                <span className="text-[10px] font-black text-purple-900 bg-purple-100 border border-purple-300 px-2 py-0.5 rounded">
                                                                                    تحويل مباشر للمورد: {item.supplierName}
                                                                                </span>
                                                                            )}
                                                                            {!item.supplierName && item.recipientAccount && (
                                                                                <span className="text-[10px] font-black text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                                                                                    المستلم: {item.recipientAccount}
                                                                                </span>
                                                                            )}
                                                                        </>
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
            </div>
        </main>
    )
}
