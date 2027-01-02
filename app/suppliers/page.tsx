'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import { COMPANY_BANKS, COMMERCIAL_BANKS, type CompanyBankOption } from '@/lib/companyBanks'
import {
    Users,
    Plus,
    Search,
    Phone,
    Building2,
    MapPin,
    FileText,
    TrendingUp,
    TrendingDown,
    DollarSign,
    Loader2,
    X,
    Eye,
    Edit2,
    Trash2,
    Calendar,
    Download,
    ArrowUpRight,
    ArrowDownRight,
    AlertCircle,
    CheckCircle2,
    Wallet,
    Globe,
    Copy,
    Check,
    RefreshCw,
    ExternalLink,
    MessageCircle
} from 'lucide-react'

interface Supplier {
    id: number
    name: string
    phone?: string | null
    company?: string | null
    address?: string | null
    notes?: string | null
    createdAt: string
    totalPurchases: number
    totalPayments: number
    directCustomerTransfersSDG?: number
    directTransfersCount?: number
    remainingBalance: number
    depositsByCurrency?: Record<string, number>
    advanceBalanceByCurrency?: Record<string, number>
    purchases?: any[]
    expenses?: any[]
    deposits?: any[]
}

interface DepositTransferLine {
    id: string
    paymentMethod: 'BANK' | 'CASH' | 'CHEQUE'
    accountName: string // Our company/branch account deducted (e.g. بنك الفرع 1, بنك الفرع 2)
    bankName: string // Commercial bank / app used (e.g. بنك الخرطوم (بنكك), فوري)
    customBankName: string
    bankRef: string
    chequeNumber: string
    chequeBank: string
    amount: string
}

const makeTransferLine = (
    accountName = COMPANY_BANKS[0].name,
    bankName = COMMERCIAL_BANKS[0]
): DepositTransferLine => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    paymentMethod: 'BANK',
    accountName,
    bankName,
    customBankName: '',
    bankRef: '',
    chequeNumber: '',
    chequeBank: '',
    amount: ''
})

export default function SuppliersPage() {
    const { refreshCompanyBanks } = useTenant()
    const [suppliers, setSuppliers] = useState<Supplier[]>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [liveRates, setLiveRates] = useState<{ usd: number; aed: number }>({ usd: 0, aed: 0 })
    const [companyBanks, setCompanyBanks] = useState<CompanyBankOption[]>(COMPANY_BANKS)
    const [commercialBanks, setCommercialBanks] = useState<string[]>(COMMERCIAL_BANKS)
    const [addingBankLineId, setAddingBankLineId] = useState<string | null>(null)
    const [newBankName, setNewBankName] = useState('')
    const [savingNewBank, setSavingNewBank] = useState(false)

    // Modal state for Add/Edit Supplier
    const [showAddModal, setShowAddModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [formData, setFormData] = useState({
        name: '',
        phone: '',
        company: '',
        address: '',
        notes: ''
    })
    const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)

    // Modal state for Factory Advance Deposit (multi-receipt + SDG->USD/AED conversion)
    const [showDepositModal, setShowDepositModal] = useState(false)
    const [depositSupplierId, setDepositSupplierId] = useState<string>('')
    const [savingDeposit, setSavingDeposit] = useState(false)
    const [deletingDepositId, setDeletingDepositId] = useState<number | null>(null)
    const [depositFormData, setDepositFormData] = useState({
        currency: 'USD' as 'USD' | 'AED' | 'SDG',
        currencyRate: '',
        inputMode: 'SDG_TO_FOREIGN' as 'SDG_TO_FOREIGN' | 'DIRECT_FOREIGN',
        description: 'إيداع دفعة تحت حساب المشتريات والشحنات',
        date: new Date().toISOString().split('T')[0]
    })
    const [transferLines, setTransferLines] = useState<DepositTransferLine[]>([makeTransferLine()])

    // Selected supplier for detail / statement modal
    const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null)
    const [loadingDetails, setLoadingDetails] = useState(false)
    const [supplierDetails, setSupplierDetails] = useState<any>(null)

    // Supplier Self-Service Portal Share Modal (SAP Ariba)
    const [portalModal, setPortalModal] = useState<{
        supplier: Supplier
        portalUrl: string
        loading: boolean
        copied: boolean
    } | null>(null)

    const openSupplierPortalModal = async (supplier: Supplier, regenerate = false) => {
        setPortalModal({
            supplier,
            portalUrl: '',
            loading: true,
            copied: false
        })
        try {
            const res = await fetch(`/api/suppliers/${supplier.id}/portal-token`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ regenerate })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'تعذر إنشاء رابط بوابة المورد')
            const origin = typeof window !== 'undefined' ? window.location.origin : ''
            setPortalModal({
                supplier,
                portalUrl: `${origin}${data.portalPath}`,
                loading: false,
                copied: false
            })
        } catch (err: any) {
            alert(err?.message || 'تعذر إنشاء رابط البوابة')
            setPortalModal(null)
        }
    }

    const handleCopyPortalUrl = async () => {
        if (!portalModal?.portalUrl) return
        try {
            await navigator.clipboard.writeText(portalModal.portalUrl)
            setPortalModal(prev => (prev ? { ...prev, copied: true } : null))
            setTimeout(() => {
                setPortalModal(prev => (prev ? { ...prev, copied: false } : null))
            }, 2000)
        } catch {
            alert('تعذر النسخ التلقائي — يرجى نسخ الرابط يدوياً')
        }
    }

    const fetchSuppliers = () => {
        setLoading(true)
        fetch('/api/suppliers', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data)) setSuppliers(data)
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        fetchSuppliers()
        fetch('/api/exchange-rate', { cache: 'no-store' })
            .then(r => r.json())
            .then(d => {
                if (d) {
                    setLiveRates({
                        usd: Number(d.rate) || 0,
                        aed: Number(d.aedRate) || 0
                    })
                }
            })
            .catch(console.error)
        fetch('/api/banks', { cache: 'no-store' })
            .then(r => r.json())
            .then(d => {
                if (d && Array.isArray(d.companyBanks) && d.companyBanks.length > 0) {
                    setCompanyBanks(d.companyBanks)
                }
                if (d && Array.isArray(d.commercialBanks) && d.commercialBanks.length > 0) {
                    setCommercialBanks(d.commercialBanks)
                }
            })
            .catch(console.error)
    }, [])

    const handleCreateSupplier = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.name.trim()) return alert('الرجاء إدخال اسم المورد')
        setSaving(true)

        try {
            const res = await fetch('/api/suppliers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })

            if (res.ok) {
                setShowAddModal(false)
                setFormData({ name: '', phone: '', company: '', address: '', notes: '' })
                fetchSuppliers()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل إضافة المورد')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSaving(false)
        }
    }

    const openEditModal = (supplier: Supplier) => {
        setEditingSupplier(supplier)
        setFormData({
            name: supplier.name,
            phone: supplier.phone || '',
            company: supplier.company || '',
            address: supplier.address || '',
            notes: supplier.notes || ''
        })
    }

    const handleUpdateSupplier = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingSupplier || !formData.name.trim()) return
        setSaving(true)

        try {
            const res = await fetch(`/api/suppliers/${editingSupplier.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })

            if (res.ok) {
                setEditingSupplier(null)
                setFormData({ name: '', phone: '', company: '', address: '', notes: '' })
                fetchSuppliers()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل تعديل بيانات المورد')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteSupplier = async (supplier: Supplier) => {
        if (!confirm(`هل أنت متأكد من حذف المورد "${supplier.name}"؟`)) return

        try {
            const res = await fetch(`/api/suppliers/${supplier.id}`, { method: 'DELETE' })
            if (res.ok) {
                fetchSuppliers()
            } else {
                const err = await res.json()
                alert(err.error || 'تعذر حذف المورد (قد يكون مرتبطاً بفواتير مشتريات أو منصرفات)')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال')
        }
    }

    const getDefaultRateForCurrency = (curr: string) => {
        if (curr === 'USD') return liveRates.usd > 0 ? String(liveRates.usd) : ''
        if (curr === 'AED') return liveRates.aed > 0 ? String(liveRates.aed) : ''
        return '1'
    }

    const openDepositModal = (supplier?: Supplier) => {
        if (supplier) {
            setDepositSupplierId(supplier.id.toString())
        } else if (suppliers.length > 0) {
            setDepositSupplierId(suppliers[0].id.toString())
        }
        setDepositFormData({
            currency: 'USD',
            currencyRate: getDefaultRateForCurrency('USD'),
            inputMode: 'SDG_TO_FOREIGN',
            description: 'إيداع دفعة تحت حساب المشتريات والشحنات',
            date: new Date().toISOString().split('T')[0]
        })
        setTransferLines([makeTransferLine(companyBanks[0]?.name || COMPANY_BANKS[0].name, commercialBanks[0] || COMMERCIAL_BANKS[0])])
        setAddingBankLineId(null)
        setNewBankName('')
        setShowDepositModal(true)
    }

    const handleDepositCurrencyChange = (nextCurrency: 'USD' | 'AED' | 'SDG') => {
        setDepositFormData(prev => ({
            ...prev,
            currency: nextCurrency,
            currencyRate: getDefaultRateForCurrency(nextCurrency),
            inputMode: nextCurrency === 'SDG' ? 'DIRECT_FOREIGN' : 'SDG_TO_FOREIGN'
        }))
    }

    const updateTransferLine = (id: string, patch: Partial<DepositTransferLine>) => {
        setTransferLines(prev => prev.map(l => (l.id === id ? { ...l, ...patch } : l)))
    }

    const addTransferLine = () => {
        // Cycle cleanly across our company & branch accounts while keeping بنك الخرطوم (بنكك) ready as default platform
        const pool = companyBanks.length > 0 ? companyBanks : COMPANY_BANKS
        const nextAccount = pool[transferLines.length % pool.length]?.name || COMPANY_BANKS[0].name
        setTransferLines(prev => [...prev, makeTransferLine(nextAccount, commercialBanks[0] || COMMERCIAL_BANKS[0])])
    }

    const handleQuickAddBank = async (lineId: string) => {
        const cleanName = newBankName.trim()
        if (!cleanName) return
        setSavingNewBank(true)
        try {
            const res = await fetch('/api/banks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: cleanName })
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                alert(data.error || 'تعذر إضافة الحساب البنكي الجديد')
                return
            }
            const created: CompanyBankOption = data.bank || {
                key: `CUSTOM_${Date.now()}`,
                name: cleanName,
                glCode: '1125',
                isCustom: true
            }
            setCompanyBanks(prev =>
                prev.some(b => b.name.trim().toLowerCase() === created.name.trim().toLowerCase())
                    ? prev
                    : [...prev, created]
            )
            updateTransferLine(lineId, { accountName: created.name })
            refreshCompanyBanks()
            setAddingBankLineId(null)
            setNewBankName('')
        } catch {
            alert('حدث خطأ في الاتصال أثناء حفظ الحساب البنكي')
        } finally {
            setSavingNewBank(false)
        }
    }

    const removeTransferLine = (id: string) => {
        setTransferLines(prev => (prev.length <= 1 ? prev : prev.filter(l => l.id !== id)))
    }

    // Live deposit conversion math
    const agreedRateNum =
        depositFormData.currency === 'SDG' ? 1 : parseFloat(depositFormData.currencyRate) || 0
    const isSdgToForeignMode =
        depositFormData.currency !== 'SDG' && depositFormData.inputMode === 'SDG_TO_FOREIGN'

    const computedLines = transferLines.map(line => {
        const raw = parseFloat(line.amount) || 0
        if (depositFormData.currency === 'SDG') {
            return { ...line, amountSDG: Math.round(raw), amountForeign: Math.round(raw) }
        }
        if (isSdgToForeignMode) {
            const amountSDG = Math.round(raw)
            const amountForeign = agreedRateNum > 0 ? Math.round((amountSDG / agreedRateNum) * 100) / 100 : 0
            return { ...line, amountSDG, amountForeign }
        }
        const amountForeign = Math.round(raw * 100) / 100
        const amountSDG = agreedRateNum > 0 ? Math.round(amountForeign * agreedRateNum) : 0
        return { ...line, amountSDG, amountForeign }
    })

    const totalDepositSDG = computedLines.reduce((s, l) => s + l.amountSDG, 0)
    const totalDepositForeign =
        Math.round(computedLines.reduce((s, l) => s + l.amountForeign, 0) * 100) / 100

    const handleCreateDeposit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!depositSupplierId) return alert('الرجاء اختيار المصنع / المورد')
        if (depositFormData.currency !== 'SDG' && agreedRateNum <= 0) {
            return alert('الرجاء إدخال سعر الصرف المتفق عليه مع المورد (أكبر من صفر)')
        }

        const validTransfers = transferLines
            .filter(l => (parseFloat(l.amount) || 0) > 0)
            .map(l => {
                const resolvedTransferBank = l.bankName === 'أخرى (تحديد يدوي)' ? l.customBankName.trim() : l.bankName
                const resolvedAccount = l.accountName?.trim() || companyBanks[0]?.name || COMPANY_BANKS[0].name
                return {
                    paymentMethod: l.paymentMethod,
                    accountName: l.paymentMethod === 'BANK' ? resolvedAccount : null,
                    transferBank: l.paymentMethod === 'BANK' ? resolvedTransferBank || null : null,
                    bankName:
                        l.paymentMethod === 'BANK'
                            ? resolvedTransferBank
                                ? `${resolvedAccount} — عبر ${resolvedTransferBank}`
                                : resolvedAccount
                            : null,
                    bankRef: l.paymentMethod === 'BANK' ? l.bankRef.trim() || null : null,
                    chequeNumber: l.paymentMethod === 'CHEQUE' ? l.chequeNumber.trim() || null : null,
                    chequeBank: l.paymentMethod === 'CHEQUE' ? l.chequeBank.trim() || null : null,
                    amount: parseFloat(l.amount)
                }
            })

        if (validTransfers.length === 0) {
            return alert('الرجاء إدخال مبلغ صحيح لبند واحد على الأقل')
        }

        setSavingDeposit(true)
        try {
            const payload = {
                currency: depositFormData.currency,
                currencyRate: agreedRateNum,
                inputMode: depositFormData.currency === 'SDG' ? 'DIRECT_FOREIGN' : depositFormData.inputMode,
                description: depositFormData.description,
                date: depositFormData.date,
                transfers: validTransfers
            }

            const res = await fetch(`/api/suppliers/${depositSupplierId}/deposits`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })

            const data = await res.json()
            if (res.ok) {
                setShowDepositModal(false)
                fetchSuppliers()
                if (selectedSupplier && selectedSupplier.id.toString() === depositSupplierId) {
                    openStatementModal(selectedSupplier)
                }
                const foreignText =
                    depositFormData.currency !== 'SDG'
                        ? `${Number(data.totalForeign || totalDepositForeign).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${depositFormData.currency} (معادل ${Number(data.totalSDG || totalDepositSDG).toLocaleString('en-US')} ج.س)`
                        : `${Number(data.totalSDG || totalDepositSDG).toLocaleString('en-US')} ج.س`
                alert(`تم تسجيل إيداع الدفعة للمصنع بنجاح: ${foreignText} (${validTransfers.length} ${validTransfers.length > 1 ? 'إشعارات/حسابات' : 'دفعة'})`)
            } else {
                alert(data.error || 'فشل تسجيل الإيداع')
            }
        } catch (err) {
            console.error(err)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSavingDeposit(false)
        }
    }

    const handleDeleteDeposit = async (depositId: number, label: string) => {
        if (!selectedSupplier) return
        if (
            !confirm(
                `هل أنت متأكد من حذف الدفعة (${label})؟\nسيتم حذف المنصرف المرتبط وعكس القيد المحاسبي وتحديث رصيد المورد فوراً.`
            )
        ) {
            return
        }

        setDeletingDepositId(depositId)
        try {
            const res = await fetch(`/api/suppliers/${selectedSupplier.id}/deposits/${depositId}`, {
                method: 'DELETE'
            })
            const data = await res.json()
            if (res.ok) {
                fetchSuppliers()
                openStatementModal(selectedSupplier)
            } else {
                alert(data.error || 'تعذر حذف الدفعة')
            }
        } catch (err) {
            console.error(err)
            alert('حدث خطأ في الاتصال')
        } finally {
            setDeletingDepositId(null)
        }
    }

    const openStatementModal = (supplier: Supplier) => {
        setSelectedSupplier(supplier)
        setLoadingDetails(true)
        fetch(`/api/suppliers/${supplier.id}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data && !data.error) setSupplierDetails(data)
                setLoadingDetails(false)
            })
            .catch(err => {
                console.error(err)
                setLoadingDetails(false)
            })
    }

    const filteredSuppliers = suppliers.filter(s =>
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (s.company && s.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (s.phone && s.phone.includes(searchTerm))
    )

    // Overall Summary Metrics
    const grandTotalPurchases = suppliers.reduce((sum, s) => sum + s.totalPurchases, 0)
    const grandTotalPayments = suppliers.reduce((sum, s) => sum + s.totalPayments, 0)
    const grandRemainingBalance = grandTotalPurchases - grandTotalPayments

    const grandAdvanceUSD = suppliers.reduce((sum, s) => sum + (s.advanceBalanceByCurrency?.USD || 0), 0)
    const grandAdvanceAED = suppliers.reduce((sum, s) => sum + (s.advanceBalanceByCurrency?.AED || 0), 0)
    const grandAdvanceSDG = suppliers.reduce((sum, s) => sum + (s.advanceBalanceByCurrency?.SDG || 0), 0)

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        <Users size={16} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            إدارة حسابات الموردين والمصانع
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            متابعة ودائع المصانع المسبقة بالعملات (دولار/درهم/جنيه)، تسعير الشحنات، وبوابات الموردين.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                        onClick={() => openDepositModal()}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs"
                    >
                        <Wallet size={13} />
                        <span>+ إيداع دفعة للمصنع</span>
                    </Button>
                    <Button
                        onClick={() => setShowAddModal(true)}
                        className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs"
                    >
                        <Plus size={14} />
                        <span>إضافة مورد جديد</span>
                    </Button>
                </div>
            </section>

            {/* Compact 4-Card KPI Strip */}
            <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">عدد الموردين والمصانع</span>
                        <div className="text-base font-black text-slate-900 font-mono">
                            {suppliers.length} <span className="text-[10px] text-slate-400 font-sans font-bold">مورد</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg shrink-0"><Users size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">إجمالي المشتريات</span>
                        <div className="text-base font-black text-blue-700 font-mono truncate">
                            {grandTotalPurchases.toLocaleString()} <span className="text-[10px] text-slate-400 font-sans font-bold">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg shrink-0"><TrendingUp size={15} /></div>
                </div>

                <div className="bg-emerald-50/40 px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-emerald-800 block">أرصدتنا المودعة بالمصانع</span>
                        <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-black text-emerald-800 font-mono">${grandAdvanceUSD.toLocaleString()}</span>
                            <span className="text-[10.5px] font-bold text-slate-600 font-mono">{grandAdvanceAED.toLocaleString()} د.إ • {grandAdvanceSDG.toLocaleString()} ج</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg shrink-0"><Wallet size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 border-r-4 border-r-amber-500 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">صافي المستحق للموردين</span>
                        <div className="text-base font-black text-amber-700 font-mono truncate">
                            {grandRemainingBalance.toLocaleString()} <span className="text-[10px] text-slate-400 font-sans font-bold">ج.س</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-amber-50 text-amber-600 rounded-lg shrink-0"><AlertCircle size={15} /></div>
                </div>
            </section>

            {/* Compact Search Bar */}
            <section className="shrink-0 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-2">
                <Search className="text-slate-400 shrink-0" size={15} />
                <input
                    type="text"
                    placeholder="ابحث عن مورد أو مصنع بالاسم، اسم الشركة، أو رقم الهاتف..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full h-7 text-xs font-bold bg-transparent outline-none text-slate-800 placeholder-slate-400"
                />
                <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                    {filteredSuppliers.length} / {suppliers.length}
                </span>
            </section>

            {/* Bounded Scrollable Suppliers Table */}
            <Card noPadding className="flex-1 min-h-0 bg-white border border-slate-200 shadow-2xs rounded-xl overflow-hidden flex flex-col">
                {loading ? (
                    <div className="flex-1 flex flex-col items-center justify-center py-12 text-slate-400 font-bold gap-2 text-xs">
                        <Loader2 className="animate-spin text-indigo-600" size={28} />
                        <span>جاري تحميل قائمة الموردين والمصانع...</span>
                    </div>
                ) : filteredSuppliers.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center py-12 text-slate-400 font-bold gap-2 text-xs">
                        <Users size={36} className="text-slate-300" />
                        <span>لا يوجد موردين مسجلين حالياً. اضغط زر &quot;إضافة مورد جديد&quot; بالأعلى.</span>
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        <table className="w-full text-right border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-600 text-[11px] font-black">
                                <tr>
                                    <th className="py-2 px-3">اسم المورد / المصنع</th>
                                    <th className="py-2 px-3">الشركة</th>
                                    <th className="py-2 px-3">الهاتف</th>
                                    <th className="py-2 px-3 text-center">إجمالي المشتريات</th>
                                    <th className="py-2 px-3 text-center">ودائعنا المسبقة لديهم</th>
                                    <th className="py-2 px-3 text-center">الرصيد المستحق</th>
                                    <th className="py-2 px-3 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-800">
                                {filteredSuppliers.map((supplier) => {
                                    const advUSD = supplier.advanceBalanceByCurrency?.USD || 0
                                    const advAED = supplier.advanceBalanceByCurrency?.AED || 0
                                    const advSDG = supplier.advanceBalanceByCurrency?.SDG || 0
                                    const hasAdvance = advUSD > 0 || advAED > 0 || advSDG > 0

                                    return (
                                        <tr key={supplier.id} className="hover:bg-slate-50/80 transition-colors">
                                            <td className="py-2 px-3">
                                                <div className="font-black text-slate-900">{supplier.name}</div>
                                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                                    {supplier.address && (
                                                        <span className="text-[10.5px] text-slate-400 font-medium inline-flex items-center gap-0.5">
                                                            <MapPin size={10} />
                                                            <span>{supplier.address}</span>
                                                        </span>
                                                    )}
                                                    {(supplier.directCustomerTransfersSDG || 0) > 0 && (
                                                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 font-mono">
                                                            حوالات عملاء: {(supplier.directCustomerTransfersSDG || 0).toLocaleString()}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="py-2 px-3 text-slate-600">{supplier.company || '-'}</td>
                                            <td className="py-2 px-3 text-slate-600 font-mono" dir="ltr">{supplier.phone || '-'}</td>
                                            <td className="py-2 px-3 text-center font-mono font-black text-blue-700 whitespace-nowrap">
                                                {supplier.totalPurchases.toLocaleString()} ج.س
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                                {hasAdvance ? (
                                                    <div className="flex flex-wrap justify-center gap-1">
                                                        {advUSD > 0 && <span className="px-1.5 py-0.2 rounded text-[10.5px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">${advUSD.toLocaleString()}</span>}
                                                        {advAED > 0 && <span className="px-1.5 py-0.2 rounded text-[10.5px] font-mono font-bold bg-purple-100 text-purple-800 border border-purple-200">{advAED.toLocaleString()} د.إ</span>}
                                                        {advSDG > 0 && <span className="px-1.5 py-0.2 rounded text-[10.5px] font-mono font-bold bg-blue-100 text-blue-800 border border-blue-200">{advSDG.toLocaleString()} ج.س</span>}
                                                    </div>
                                                ) : (
                                                    <span className="text-[11px] text-slate-400 font-normal">لا توجد ودائع</span>
                                                )}
                                            </td>
                                            <td className="py-2 px-3 text-center whitespace-nowrap">
                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-black font-mono ${
                                                    supplier.remainingBalance > 0
                                                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                                        : supplier.remainingBalance < 0
                                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                                        : 'bg-slate-100 text-slate-600'
                                                }`}>
                                                    {supplier.remainingBalance < 0
                                                        ? `لنا: ${Math.abs(supplier.remainingBalance).toLocaleString()} ج.س`
                                                        : supplier.remainingBalance > 0
                                                        ? `له: ${supplier.remainingBalance.toLocaleString()} ج.س`
                                                        : '0 (خالص)'}
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 text-center whitespace-nowrap">
                                                <div className="flex items-center justify-center gap-1">
                                                    <Button
                                                        onClick={() => openDepositModal(supplier)}
                                                        size="sm"
                                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] px-2 py-1 rounded-lg flex items-center gap-1"
                                                        title="تسجيل إيداع دفعة تحت حساب المصنع"
                                                    >
                                                        <Wallet size={12} />
                                                        <span>+ إيداع</span>
                                                    </Button>
                                                    <Button
                                                        onClick={() => openStatementModal(supplier)}
                                                        size="sm"
                                                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] px-2 py-1 rounded-lg flex items-center gap-1"
                                                    >
                                                        <FileText size={12} />
                                                        <span>كشف</span>
                                                    </Button>
                                                    <Button
                                                        onClick={() => openSupplierPortalModal(supplier)}
                                                        size="sm"
                                                        className="bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] px-2 py-1 rounded-lg flex items-center gap-1"
                                                        title="مشاركة رابط بوابة المورد الذاتية وتقديم عروض الأسعار (RFQ)"
                                                    >
                                                        <Globe size={12} />
                                                        <span>البوابة</span>
                                                    </Button>
                                                    <button
                                                        onClick={() => openEditModal(supplier)}
                                                        title="تعديل المورد"
                                                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteSupplier(supplier)}
                                                        title="حذف المورد"
                                                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                                    >
                                                        <Trash2 size={14} />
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

                {/* Factory Advance Deposit Modal (z-[70] so it always opens ABOVE Statement Modal!) */}
                {showDepositModal && (
                    <div className="fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 animate-fade-in">
                        <Card noPadding className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl relative max-h-[92vh] flex flex-col overflow-hidden">
                            {/* Modal Header */}
                            <div className="shrink-0 flex justify-between items-center px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
                                <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                                    <Wallet className="text-emerald-600" size={20} />
                                    <span>تسجيل إيداع دفعة مقدمة للمصنع / المورد</span>
                                </h3>
                                <button
                                    type="button"
                                    onClick={() => setShowDepositModal(false)}
                                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleCreateDeposit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
                                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-3.5">
                                    {/* Row 1: Supplier & Date */}
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                                        <div className="sm:col-span-8">
                                            <label className="block text-xs font-bold text-slate-700 mb-1">المصنع / المورد المستفيد *</label>
                                            <select
                                                value={depositSupplierId}
                                                onChange={(e) => setDepositSupplierId(e.target.value)}
                                                required
                                                className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs sm:text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                            >
                                                <option value="">-- اختر المصنع / المورد --</option>
                                                {suppliers.map(s => (
                                                    <option key={s.id} value={s.id}>
                                                        {s.name} {s.company ? `(${s.company})` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="sm:col-span-4">
                                            <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ التوريدة</label>
                                            <Input
                                                type="date"
                                                value={depositFormData.date}
                                                onChange={(e) => setDepositFormData(prev => ({ ...prev, date: e.target.value }))}
                                                className="h-10 font-bold text-xs"
                                            />
                                        </div>
                                    </div>

                                    {/* Row 2: Account Currency + Agreed Exchange Rate + Mode Toggle */}
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">عملة حساب المورد *</label>
                                                <select
                                                    value={depositFormData.currency}
                                                    onChange={(e) => handleDepositCurrencyChange(e.target.value as 'USD' | 'AED' | 'SDG')}
                                                    className="w-full h-10 border border-slate-300 rounded-xl px-3 bg-white text-xs sm:text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                >
                                                    <option value="USD">دولار أمريكي ($ USD)</option>
                                                    <option value="AED">درهم إماراتي (د.إ AED)</option>
                                                    <option value="SDG">جنيه سوداني (ج.س SDG)</option>
                                                </select>
                                            </div>

                                            {depositFormData.currency !== 'SDG' ? (
                                                <div>
                                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                                        سعر الصرف المتفق عليه مع المورد (ج.س / {depositFormData.currency}) *
                                                    </label>
                                                    <Input
                                                        type="number"
                                                        step="any"
                                                        required
                                                        value={depositFormData.currencyRate}
                                                        onChange={(e) => setDepositFormData(prev => ({ ...prev, currencyRate: e.target.value }))}
                                                        placeholder={depositFormData.currency === 'USD' ? 'مثال: 2650' : 'مثال: 720'}
                                                        className="h-10 font-black text-sm font-mono bg-white text-blue-800"
                                                    />
                                                </div>
                                            ) : (
                                                <div className="flex items-end">
                                                    <div className="w-full h-10 px-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold flex items-center">
                                                        التوريد بالعملة الأساسية (الجنيه السوداني) مباشرة
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {depositFormData.currency !== 'SDG' && (
                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                                                <span className="text-[11px] font-bold text-slate-600">طريقة إدخال المبالغ:</span>
                                                <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200 gap-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setDepositFormData(prev => ({ ...prev, inputMode: 'SDG_TO_FOREIGN' }))}
                                                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                                            depositFormData.inputMode === 'SDG_TO_FOREIGN'
                                                                ? 'bg-emerald-600 text-white shadow-2xs'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        إدخال بالجنيه ← تحويل لـ {depositFormData.currency}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDepositFormData(prev => ({ ...prev, inputMode: 'DIRECT_FOREIGN' }))}
                                                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                                            depositFormData.inputMode === 'DIRECT_FOREIGN'
                                                                ? 'bg-blue-700 text-white shadow-2xs'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        إيداع مباشر بـ {depositFormData.currency}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Row 3: Multi-Receipt / Multi-Account Lines */}
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-xs font-black text-slate-900">
                                                    تفاصيل الإشعارات والحسابات المحوّل منها ({transferLines.length})
                                                </span>
                                                <span className="block text-[10.5px] text-slate-500 font-medium">
                                                    يمكنك تقسيم التوريدة الواحدة على عدة إشعارات ومن حسابات بنكية أو خزن مختلفة
                                                </span>
                                            </div>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={addTransferLine}
                                                className="h-8 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 text-xs font-bold"
                                            >
                                                <Plus size={14} />
                                                <span>إضافة إشعار / حساب آخر</span>
                                            </Button>
                                        </div>

                                        <div className="space-y-2.5">
                                            {computedLines.map((line, idx) => (
                                                <div
                                                    key={line.id}
                                                    className="bg-blue-50/40 border border-blue-200/80 rounded-xl p-3 space-y-2.5"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <span className="px-2 py-0.5 rounded-md bg-blue-700 text-white text-[10.5px] font-mono font-bold">
                                                                إشعار / دفعة #{idx + 1}
                                                            </span>
                                                            <div className="inline-flex bg-white border border-slate-200 rounded-lg p-0.5 gap-0.5">
                                                                {[
                                                                    { id: 'BANK', label: 'تحويل بنكي' },
                                                                    { id: 'CASH', label: 'نقداً كاش' },
                                                                    { id: 'CHEQUE', label: 'شيك' }
                                                                ].map(m => (
                                                                    <button
                                                                        key={m.id}
                                                                        type="button"
                                                                        onClick={() => updateTransferLine(line.id, { paymentMethod: m.id as any })}
                                                                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors ${
                                                                            line.paymentMethod === m.id
                                                                                ? 'bg-emerald-600 text-white'
                                                                                : 'text-slate-600 hover:text-slate-900'
                                                                        }`}
                                                                    >
                                                                        {m.label}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>

                                                        <div className="flex items-center gap-2">
                                                            {isSdgToForeignMode && line.amountForeign > 0 && (
                                                                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-mono font-black">
                                                                    = {line.amountForeign.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {depositFormData.currency}
                                                                </span>
                                                            )}
                                                            {!isSdgToForeignMode && depositFormData.currency !== 'SDG' && line.amountSDG > 0 && (
                                                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-mono font-bold">
                                                                    = {line.amountSDG.toLocaleString('en-US')} ج.س
                                                                </span>
                                                            )}
                                                            {transferLines.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeTransferLine(line.id)}
                                                                    className="p-1 rounded-md text-rose-600 hover:bg-rose-100 transition-colors"
                                                                    title="حذف هذا البند"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                                                        <div className={line.paymentMethod === 'CASH' ? 'sm:col-span-12' : line.paymentMethod === 'BANK' ? 'sm:col-span-3' : 'sm:col-span-4'}>
                                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                                                {depositFormData.currency === 'SDG' || isSdgToForeignMode
                                                                    ? 'المبلغ بالجنيه (ج.س) *'
                                                                    : `المبلغ (${depositFormData.currency}) *`}
                                                            </label>
                                                            <Input
                                                                type="number"
                                                                step="any"
                                                                required
                                                                autoFocus={idx === 0}
                                                                value={line.amount}
                                                                onChange={(e) => updateTransferLine(line.id, { amount: e.target.value })}
                                                                placeholder="0"
                                                                className="h-9 font-black text-sm font-mono text-emerald-700 bg-white"
                                                            />
                                                        </div>

                                                        {line.paymentMethod === 'BANK' && (
                                                            <>
                                                                <div className="sm:col-span-3">
                                                                    <div className="flex items-center justify-between gap-1 mb-1">
                                                                        <label className="text-[11px] font-bold text-slate-700">خصماً من حسابنا</label>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setAddingBankLineId(addingBankLineId === line.id ? null : line.id)
                                                                                setNewBankName('')
                                                                            }}
                                                                            className="text-[10.5px] font-extrabold text-blue-700 hover:text-blue-900 hover:underline"
                                                                        >
                                                                            {addingBankLineId === line.id ? 'إغلاق' : '+ جديد'}
                                                                        </button>
                                                                    </div>
                                                                    <select
                                                                        value={line.accountName}
                                                                        onChange={(e) => updateTransferLine(line.id, { accountName: e.target.value })}
                                                                        className="w-full h-9 border border-blue-300 rounded-lg px-2 bg-white text-xs font-extrabold text-blue-950 outline-none focus:border-emerald-500"
                                                                    >
                                                                        {companyBanks.map(b => (
                                                                            <option key={b.key} value={b.name}>{b.name}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                                <div className="sm:col-span-3">
                                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">عبر البنك / التطبيق</label>
                                                                    <select
                                                                        value={line.bankName}
                                                                        onChange={(e) => updateTransferLine(line.id, { bankName: e.target.value })}
                                                                        className="w-full h-9 border border-slate-300 rounded-lg px-2 bg-white text-xs font-bold text-slate-800 outline-none focus:border-emerald-500"
                                                                    >
                                                                        {commercialBanks.map(b => (
                                                                            <option key={b} value={b}>{b}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                                <div className="sm:col-span-3">
                                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الإشعار / المرجع</label>
                                                                    <Input
                                                                        value={line.bankRef}
                                                                        onChange={(e) => updateTransferLine(line.id, { bankRef: e.target.value })}
                                                                        placeholder="TRX-9821734"
                                                                        className="h-9 text-xs font-bold bg-white font-mono"
                                                                    />
                                                                </div>
                                                                {addingBankLineId === line.id && (
                                                                    <div className="sm:col-span-12 flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg p-2">
                                                                        <Input
                                                                            value={newBankName}
                                                                            onChange={(e) => setNewBankName(e.target.value)}
                                                                            placeholder="اسم حساب الشركة البنكي الجديد (مثال: بنك فرع بحري، بنك الخزينة...)"
                                                                            className="h-8 text-xs font-bold bg-white flex-1"
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') {
                                                                                    e.preventDefault()
                                                                                    handleQuickAddBank(line.id)
                                                                                }
                                                                            }}
                                                                        />
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            disabled={savingNewBank || !newBankName.trim()}
                                                                            onClick={() => handleQuickAddBank(line.id)}
                                                                            className="h-8 px-3 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shrink-0"
                                                                        >
                                                                            {savingNewBank ? <Loader2 size={12} className="animate-spin" /> : 'حفظ واختيار'}
                                                                        </Button>
                                                                    </div>
                                                                )}
                                                                {line.bankName === 'أخرى (تحديد يدوي)' && (
                                                                    <div className="sm:col-span-12">
                                                                        <Input
                                                                            value={line.customBankName}
                                                                            onChange={(e) => updateTransferLine(line.id, { customBankName: e.target.value })}
                                                                            placeholder="اكتب اسم البنك / الحساب يدوياً..."
                                                                            className="h-9 text-xs font-bold bg-white"
                                                                        />
                                                                    </div>
                                                                )}
                                                            </>
                                                        )}

                                                        {line.paymentMethod === 'CHEQUE' && (
                                                            <>
                                                                <div className="sm:col-span-4">
                                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الشيك</label>
                                                                    <Input
                                                                        value={line.chequeNumber}
                                                                        onChange={(e) => updateTransferLine(line.id, { chequeNumber: e.target.value })}
                                                                        placeholder="CHQ-5521"
                                                                        className="h-9 text-xs font-bold bg-white font-mono"
                                                                    />
                                                                </div>
                                                                <div className="sm:col-span-4">
                                                                    <label className="block text-[11px] font-bold text-slate-700 mb-1">بنك الشيك</label>
                                                                    <Input
                                                                        value={line.chequeBank}
                                                                        onChange={(e) => updateTransferLine(line.id, { chequeBank: e.target.value })}
                                                                        placeholder="بنك الخرطوم"
                                                                        className="h-9 text-xs font-bold bg-white"
                                                                    />
                                                                </div>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Row 4: Live Conversion Summary Box */}
                                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                                        <div>
                                            <span className="text-[11px] font-bold text-emerald-900 block">
                                                إجمالي المدفوع بالجنيه السوداني ({transferLines.length} {transferLines.length > 1 ? 'إشعارات/حسابات' : 'دفعة'})
                                            </span>
                                            <span className="text-base font-black font-mono text-slate-900">
                                                {totalDepositSDG.toLocaleString('en-US')} <span className="text-xs font-sans font-bold text-slate-600">ج.س</span>
                                            </span>
                                        </div>
                                        {depositFormData.currency !== 'SDG' && (
                                            <div className="text-left">
                                                <span className="text-[11px] font-bold text-emerald-800 block">
                                                    المعتمد في حساب المورد (صرف {agreedRateNum > 0 ? agreedRateNum.toLocaleString('en-US') : '—'})
                                                </span>
                                                <span className="text-lg font-black font-mono text-emerald-700" dir="ltr">
                                                    {depositFormData.currency === 'USD' ? '$' : ''}
                                                    {totalDepositForeign.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                                                    {depositFormData.currency}
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Row 5: Description */}
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">البيان / الوصف العام للتوريدة</label>
                                        <Input
                                            value={depositFormData.description}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, description: e.target.value }))}
                                            placeholder="ملاحظة حول الدفعة والشحنة..."
                                            className="h-9 font-bold text-xs"
                                        />
                                    </div>
                                </div>

                                {/* Sticky Modal Footer */}
                                <div className="shrink-0 flex justify-end gap-2.5 px-5 py-3 border-t border-slate-200 bg-slate-50/80">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() => setShowDepositModal(false)}
                                        className="px-5 h-9 text-xs font-bold"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={savingDeposit}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 h-9 rounded-lg shadow-sm"
                                    >
                                        {savingDeposit ? 'جاري الحفظ...' : 'تأكيد إيداع الدفعة للمصنع'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Add Supplier Modal */}
                {showAddModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-xl p-6 shadow-2xl space-y-5 relative">
                            <div className="flex justify-between items-center border-b pb-3">
                                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                    <Users className="text-indigo-600" size={24} />
                                    إضافة مورد جديد
                                </h3>
                                <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleCreateSupplier} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم المورد (مطلوب)</label>
                                    <Input
                                        value={formData.name}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        required
                                        placeholder="مثال: شركة النيل للحديد"
                                        className="h-11 font-bold"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشركة / المصنع</label>
                                        <Input
                                            value={formData.company}
                                            onChange={(e) => setFormData(prev => ({ ...prev, company: e.target.value }))}
                                            placeholder="مثال: مصنع جياد"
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
                                        placeholder="مثال: بحري - المنطقة الصناعية"
                                        className="h-11 font-bold text-xs"
                                    />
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
                                        variant="secondary"
                                        onClick={() => setShowAddModal(false)}
                                        className="px-5 py-2.5 text-xs font-bold"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={saving}
                                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md"
                                    >
                                        {saving ? 'جاري الحفظ...' : 'حفظ المورد'}
                                    </Button>
                                </div>
                            </form>
                        </Card>
                    </div>
                )}

                {/* Edit Supplier Modal */}
                {editingSupplier && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-xl p-6 shadow-2xl space-y-5 relative">
                            <div className="flex justify-between items-center border-b pb-3">
                                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                    <Edit2 className="text-blue-600" size={24} />
                                    تعديل بيانات المورد: {editingSupplier.name}
                                </h3>
                                <button onClick={() => setEditingSupplier(null)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleUpdateSupplier} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">اسم المورد (مطلوب)</label>
                                    <Input
                                        value={formData.name}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        required
                                        placeholder="اسم المورد"
                                        className="h-11 font-bold"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشركة / المصنع</label>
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
                                        variant="secondary"
                                        onClick={() => setEditingSupplier(null)}
                                        className="px-5 py-2.5 text-xs font-bold"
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

                {/* Statement of Account Modal (كشف حساب المورد والمصنع التفصيلي) */}
                {selectedSupplier && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-4xl bg-white rounded-xl p-6 shadow-2xl space-y-6 relative max-h-[90vh] flex flex-col">
                            <div className="flex justify-between items-start border-b pb-4 shrink-0">
                                <div>
                                    <h3 className="text-2xl font-black text-slate-800 flex items-center gap-2">
                                        <FileText className="text-indigo-600" size={28} />
                                        <span>كشف حساب المورد / المصنع: {selectedSupplier.name}</span>
                                    </h3>
                                    <p className="text-xs text-slate-400 font-bold mt-1">
                                        سجل المشتريات، الدفعات المسددة، والودائع المسبقة بالعملات المختلفة
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {supplierDetails && (
                                        <Button
                                            onClick={() => {
                                                const headers = ['التاريخ', 'نوع العملية', 'البيان', 'العملة', 'المبلغ', 'المعادل بالجنيه (ج.س)', 'سعر الصرف', 'طريقة الدفع']
                                                const expMap = new Map<number, number>(
                                                    (supplierDetails.expenses || []).map((e: any) => [e.id, Math.round(e.amount || 0)])
                                                )
                                                const rows = [
                                                    ...(supplierDetails.purchases || []).map((p: any) => [
                                                        new Date(p.createdAt).toLocaleDateString('ar-EG'),
                                                        'فاتورة مشتريات',
                                                        `#${p.invoiceNumber || p.id}`,
                                                        p.currency || 'SDG',
                                                        p.total,
                                                        p.total,
                                                        p.currencyRate || 1,
                                                        p.paymentMethod
                                                    ]),
                                                    ...(supplierDetails.deposits || []).map((d: any) => {
                                                        const exactSDG =
                                                            typeof d.amountSDG === 'number'
                                                                ? d.amountSDG
                                                                : d.currency === 'SDG'
                                                                ? Math.round(d.amount || 0)
                                                                : d.expenseId && expMap.has(d.expenseId)
                                                                ? expMap.get(d.expenseId)!
                                                                : Math.round((d.amount || 0) * (d.currencyRate || 1))
                                                        return [
                                                            new Date(d.date || d.createdAt).toLocaleDateString('ar-EG'),
                                                            d.sourceType === 'CUSTOMER_DIRECT_TRANSFER' ? 'حوالة عميل مباشرة' : 'إيداع للمورد',
                                                            d.description || d.customerName || '-',
                                                            d.currency || 'SDG',
                                                            d.amount,
                                                            exactSDG,
                                                            d.currency === 'SDG' ? 1 : d.currencyRate || 1,
                                                            d.paymentMethod === 'BANK'
                                                                ? `${d.bankName || 'تحويل بنكي'}${d.bankRef ? ` #${d.bankRef}` : ''}`
                                                                : d.paymentMethod
                                                        ]
                                                    })
                                                ]
                                                downloadExcelCsv(`كشف-حساب-مورد-${selectedSupplier.name}.csv`, headers, rows)
                                            }}
                                            size="sm"
                                            className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1"
                                        >
                                            <Download size={14} />
                                            <span>Excel</span>
                                        </Button>
                                    )}
                                    <Button
                                        onClick={() => openDepositModal(selectedSupplier)}
                                        size="sm"
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-xl flex items-center gap-1 shadow-sm"
                                    >
                                        <Wallet size={14} />
                                        <span>إيداع دفعة للمصنع</span>
                                    </Button>
                                    <button onClick={() => setSelectedSupplier(null)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                        <X size={24} />
                                    </button>
                                </div>
                            </div>

                            {loadingDetails || !supplierDetails ? (
                                <div className="py-16 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                                    <Loader2 className="animate-spin text-indigo-600" size={40} />
                                    <span>جاري استخراج كشف الحساب التفصيلي...</span>
                                </div>
                            ) : (
                                <div className="space-y-6 overflow-y-auto flex-1 pr-1">
                                    {/* Mini KPI Header in Modal */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-center">
                                        <div>
                                            <span className="text-xs font-bold text-slate-500 block mb-1">إجمالي المشتريات (مدين)</span>
                                            <span className="text-base font-black text-blue-700 font-mono">{supplierDetails.totalPurchases.toLocaleString()} ج.س</span>
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-slate-500 block mb-1">إجمالي المسدد (منصرفات)</span>
                                            <span className="text-base font-black text-slate-700 font-mono">{supplierDetails.totalPayments.toLocaleString()} ج.س</span>
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-emerald-800 block mb-1">رصيد الودائع الحالي</span>
                                            <div className="text-sm font-black text-emerald-700 font-mono">
                                                ${(supplierDetails.advanceBalanceByCurrency?.USD || 0).toLocaleString()} USD
                                            </div>
                                            <div className="text-[10px] text-slate-500 font-mono">
                                                د.إ {(supplierDetails.advanceBalanceByCurrency?.AED || 0).toLocaleString()} • {(supplierDetails.advanceBalanceByCurrency?.SDG || 0).toLocaleString()} ج.س
                                            </div>
                                        </div>
                                        <div>
                                            <span className="text-xs font-bold text-amber-700 block mb-1">الرصيد المستحق (له)</span>
                                            <span className="text-base font-black text-amber-700 font-mono">{supplierDetails.remainingBalance.toLocaleString()} ج.س</span>
                                        </div>
                                    </div>

                                    {/* Chronological Statement Table */}
                                    <div>
                                        <h4 className="font-black text-slate-800 text-sm mb-3">سجل الحركة المالية والودائع والشحنات:</h4>
                                        <table className="w-full text-right border-collapse text-xs">
                                            <thead>
                                                <tr className="bg-slate-100 border-b text-slate-700 font-black">
                                                    <th className="p-2.5">التاريخ</th>
                                                    <th className="p-2.5">نوع العملية / البيان</th>
                                                    <th className="p-2.5 text-center">العملة وطريقة الدفع</th>
                                                    <th className="p-2.5 text-center">مشتريات وشحنات (+)</th>
                                                    <th className="p-2.5 text-center">إيداعات ومسددات (-)</th>
                                                    <th className="p-2.5 text-center">إجراء</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                                {/* Combine Purchases, Expenses & Deposits chronologically */}
                                                {[
                                                    ...supplierDetails.purchases.map((p: any) => ({
                                                        type: 'PURCHASE',
                                                        date: p.createdAt,
                                                        title: `فاتورة مشتريات #${p.invoiceNumber || p.id} ${p.depositDeducted ? `(خصم من الرصيد: ${p.depositDeducted.toLocaleString()} ${p.currency || 'USD'})` : ''}`,
                                                        method: p.paymentMethod === 'DEPOSIT' ? 'خصم من رصيد المصنع' : p.paymentMethod === 'BANK' ? 'تحويل بنكي' : p.paymentMethod === 'CHEQUE' ? 'شيك' : 'كاش',
                                                        purchaseVal: p.total,
                                                        paymentVal: 0,
                                                        currencyStr: 'ج.س',
                                                        sdgEquiv: null,
                                                        rateUsed: null,
                                                        depositId: null
                                                    })),
                                                    ...(() => {
                                                        const depositExpIds = new Set(
                                                            (supplierDetails.deposits || [])
                                                                .map((d: any) => d.expenseId)
                                                                .filter(Boolean)
                                                        )
                                                        return (supplierDetails.expenses || [])
                                                            .filter((e: any) => !depositExpIds.has(e.id))
                                                            .map((e: any) => ({
                                                                type: 'PAYMENT',
                                                                date: e.date,
                                                                title: `سند سداد: ${e.description}`,
                                                                method: e.paymentMethod === 'BANK' ? 'تحويل بنكي' : e.paymentMethod === 'CHEQUE' ? 'شيك' : 'منصرفات نقدية',
                                                                purchaseVal: 0,
                                                                paymentVal: e.amount,
                                                                currencyStr: 'ج.س',
                                                                sdgEquiv: null,
                                                                rateUsed: null,
                                                                depositId: null
                                                            }))
                                                    })(),
                                                    ...(supplierDetails.deposits?.map((d: any) => {
                                                        const linkedExp = d.expenseId
                                                            ? (supplierDetails.expenses || []).find((e: any) => e.id === d.expenseId)
                                                            : null
                                                        const exactSDG =
                                                            d.currency === 'SDG'
                                                                ? null
                                                                : typeof d.amountSDG === 'number'
                                                                ? d.amountSDG
                                                                : linkedExp
                                                                ? Math.round(linkedExp.amount || 0)
                                                                : Math.round((d.amount || 0) * (d.currencyRate || 1))
                                                        return {
                                                            type: d.sourceType === 'CUSTOMER_DIRECT_TRANSFER' ? 'CUSTOMER_DIRECT' : 'DEPOSIT',
                                                            depositId: d.id,
                                                            date: d.date || d.createdAt,
                                                            title:
                                                                d.sourceType === 'CUSTOMER_DIRECT_TRANSFER'
                                                                    ? `حوالة مباشرة من العميل (${d.customerName || d.sale?.customer || 'عميل'}): ${d.description || ''}`
                                                                    : `إيداع دفعة للمصنع: ${d.description || 'دفعة مقدمة تحت الحساب'}`,
                                                            saleId: d.saleId || null,
                                                            customerDepositId: d.customerDepositId || null,
                                                            invoiceNumber: d.sale?.invoiceNumber || null,
                                                            method: d.paymentMethod === 'BANK'
                                                                ? `تحويل بنكي (${d.bankName || 'بنك'}${d.bankRef ? ` - إشعار #${d.bankRef}` : ''})`
                                                                : d.paymentMethod === 'CHEQUE'
                                                                ? `شيك (${d.chequeBank || ''}${d.chequeNumber ? ` - شيك #${d.chequeNumber}` : ''})`
                                                                : 'نقداً كاش',
                                                            purchaseVal: 0,
                                                            paymentVal: d.amount,
                                                            currencyStr: d.currency === 'USD' ? 'USD ($)' : d.currency === 'AED' ? 'AED (د.إ)' : 'ج.س',
                                                            sdgEquiv: exactSDG,
                                                            rateUsed: d.currency !== 'SDG' ? d.currencyRate : null
                                                        }
                                                    }) || [])
                                                ]
                                                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                                .map((item: any, idx) => (
                                                    <tr key={item.depositId ? `dep-${item.depositId}` : idx} className={`hover:bg-slate-50 ${item.type === 'CUSTOMER_DIRECT' ? 'bg-purple-50/40' : ''}`}>
                                                        <td className="p-2.5 font-mono text-slate-500 whitespace-nowrap">
                                                            {new Date(item.date).toLocaleDateString('ar-EG')}
                                                        </td>
                                                        <td className="p-2.5 font-black text-slate-900">
                                                            {item.type === 'PURCHASE' ? (
                                                                <span className="text-blue-700 flex items-center gap-1">
                                                                    <ArrowUpRight size={14} /> {item.title}
                                                                </span>
                                                            ) : item.type === 'CUSTOMER_DIRECT' ? (
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="text-purple-800">{item.title}</span>
                                                                    {item.saleId ? (
                                                                        <Link
                                                                            href={`/sales/${item.saleId}`}
                                                                            className="text-[10px] font-black bg-purple-600 text-white px-2 py-0.5 rounded-md hover:bg-purple-700"
                                                                        >
                                                                            عرض فاتورة #{item.invoiceNumber || item.saleId}
                                                                        </Link>
                                                                    ) : item.customerDepositId ? (
                                                                        <Link
                                                                            href="/customers"
                                                                            className="text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-300 px-2 py-0.5 rounded-md hover:bg-purple-200"
                                                                        >
                                                                            توريدة عميل #{item.customerDepositId}
                                                                        </Link>
                                                                    ) : null}
                                                                </div>
                                                            ) : item.type === 'DEPOSIT' ? (
                                                                <span className="text-emerald-700 flex items-center gap-1">
                                                                    <Wallet size={14} /> {item.title}
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-700 flex items-center gap-1">
                                                                    <ArrowDownRight size={14} /> {item.title}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="p-2.5 text-center text-slate-600 font-bold">
                                                            <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                                                {item.method}
                                                            </span>
                                                        </td>
                                                        <td className="p-2.5 text-center font-mono font-black text-blue-700 whitespace-nowrap">
                                                            {item.purchaseVal > 0 ? `${item.purchaseVal.toLocaleString()} ج.س` : '-'}
                                                        </td>
                                                        <td className="p-2.5 text-center font-mono font-black text-emerald-700 whitespace-nowrap">
                                                            {item.paymentVal > 0 ? (
                                                                <div>
                                                                    <div>{item.paymentVal.toLocaleString('en-US')} {item.currencyStr}</div>
                                                                    {item.sdgEquiv && (
                                                                        <div className="text-[10px] font-bold text-slate-500">
                                                                            {item.sdgEquiv.toLocaleString('en-US')} ج.س (×{Number(item.rateUsed || 1).toLocaleString('en-US')})
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ) : '-'}
                                                        </td>
                                                        <td className="p-2.5 text-center">
                                                            {item.type === 'DEPOSIT' && item.depositId ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={deletingDepositId === item.depositId}
                                                                    onClick={() =>
                                                                        handleDeleteDeposit(
                                                                            item.depositId,
                                                                            `${item.paymentVal.toLocaleString('en-US')} ${item.currencyStr}`
                                                                        )
                                                                    }
                                                                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                                                                    title="حذف الدفعة وعكس القيد المحاسبي"
                                                                >
                                                                    {deletingDepositId === item.depositId ? (
                                                                        <Loader2 size={12} className="animate-spin" />
                                                                    ) : (
                                                                        <Trash2 size={12} />
                                                                    )}
                                                                    <span>حذف</span>
                                                                </button>
                                                            ) : (
                                                                <span className="text-slate-300">—</span>
                                                            )}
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

                {/* Supplier Self-Service Portal Share Modal (SAP Ariba) */}
                {portalModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-2xl p-5 shadow-2xl space-y-4 relative">
                            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                                <div className="flex items-center gap-2">
                                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700">
                                        <Globe size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-black text-slate-900">بوابة المورد الذاتية (SAP Ariba)</h3>
                                        <p className="text-xs text-slate-500 font-bold">{portalModal.supplier.name}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setPortalModal(null)}
                                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            {portalModal.loading ? (
                                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-500">
                                    <Loader2 size={28} className="animate-spin text-indigo-600" />
                                    <span>جاري تجهيز الرابط الآمن لبوابة المورد...</span>
                                </div>
                            ) : (
                                <>
                                    <p className="text-xs text-slate-600 leading-relaxed font-medium bg-slate-50 border border-slate-200 rounded-xl p-3">
                                        يتيح هذا الرابط المشفّر للمورد متابعة كشف حسابه وأرصدة الدفعات المقدمة والوارد المستلم، بالإضافة إلى{' '}
                                        <strong className="text-indigo-800">تقديم عروض الأسعار إلكترونياً على طلبات (RFQ) المفتوحة</strong>{' '}
                                        دون الحاجة لحساب دخول.
                                    </p>

                                    <div className="space-y-1.5">
                                        <label className="block text-[11px] font-bold text-slate-600">رابط البوابة الآمن</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                readOnly
                                                dir="ltr"
                                                value={portalModal.portalUrl}
                                                className="flex-1 h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 font-mono text-xs text-slate-800 select-all"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleCopyPortalUrl}
                                                className="h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                                            >
                                                {portalModal.copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                                                <span>{portalModal.copied ? 'تم النسخ' : 'نسخ الرابط'}</span>
                                            </button>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                        <a
                                            href={portalModal.portalUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="py-2.5 px-3 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                        >
                                            <ExternalLink size={14} />
                                            <span>فتح البوابة الآن</span>
                                        </a>

                                        <a
                                            href={`https://wa.me/${(portalModal.supplier.phone || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                                                `مرحباً ${portalModal.supplier.name}، يمكنكم متابعة كشف الحساب وتقديم عروض الأسعار (RFQ) مباشرة عبر بوابة المورد الآمنة:\n${portalModal.portalUrl}`
                                            )}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                        >
                                            <MessageCircle size={14} />
                                            <span>إرسال عبر واتساب</span>
                                        </a>

                                        <button
                                            type="button"
                                            onClick={() => openSupplierPortalModal(portalModal.supplier, true)}
                                            className="py-2.5 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                                        >
                                            <RefreshCw size={13} />
                                            <span>توليد رابط جديد</span>
                                        </button>
                                    </div>
                                </>
                            )}
                        </Card>
                    </div>
                )}
        </WorkspaceShell>
    )
}
