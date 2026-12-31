'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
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

export default function SuppliersPage() {
    const [suppliers, setSuppliers] = useState<Supplier[]>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')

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

    // Modal state for Factory Advance Deposit
    const [showDepositModal, setShowDepositModal] = useState(false)
    const [depositSupplierId, setDepositSupplierId] = useState<string>('')
    const [savingDeposit, setSavingDeposit] = useState(false)
    const [depositFormData, setDepositFormData] = useState({
        amount: '',
        currency: 'USD',
        currencyRate: '1',
        paymentMethod: 'BANK',
        bankName: 'بنك الخرطوم (بنكك)',
        customBankName: '',
        bankRef: '',
        chequeNumber: '',
        chequeBank: '',
        description: 'إيداع دفعة تحت حساب المشتريات والشحنات',
        date: new Date().toISOString().split('T')[0]
    })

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

    const openDepositModal = (supplier?: Supplier) => {
        if (supplier) {
            setDepositSupplierId(supplier.id.toString())
        } else if (suppliers.length > 0) {
            setDepositSupplierId(suppliers[0].id.toString())
        }
        setDepositFormData({
            amount: '',
            currency: 'USD',
            currencyRate: '1',
            paymentMethod: 'BANK',
            bankName: 'بنك الخرطوم (بنكك)',
            customBankName: '',
            bankRef: '',
            chequeNumber: '',
            chequeBank: '',
            description: 'إيداع دفعة تحت حساب المشتريات والشحنات',
            date: new Date().toISOString().split('T')[0]
        })
        setShowDepositModal(true)
    }

    const handleCreateDeposit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!depositSupplierId) return alert('الرجاء اختيار المصنع / المورد')
        if (!depositFormData.amount || parseFloat(depositFormData.amount) <= 0) {
            return alert('الرجاء إدخال مبلغ صحيح')
        }

        setSavingDeposit(true)
        try {
            const finalBankName = depositFormData.bankName === 'أخرى (تحديد يدوي)'
                ? depositFormData.customBankName
                : depositFormData.bankName

            const payload = {
                amount: parseFloat(depositFormData.amount),
                currency: depositFormData.currency,
                currencyRate: parseFloat(depositFormData.currencyRate) || 1,
                paymentMethod: depositFormData.paymentMethod,
                bankName: depositFormData.paymentMethod === 'BANK' ? finalBankName : null,
                bankRef: depositFormData.paymentMethod === 'BANK' ? depositFormData.bankRef : null,
                chequeNumber: depositFormData.paymentMethod === 'CHEQUE' ? depositFormData.chequeNumber : null,
                chequeBank: depositFormData.paymentMethod === 'CHEQUE' ? depositFormData.chequeBank : null,
                description: depositFormData.description,
                date: depositFormData.date
            }

            const res = await fetch(`/api/suppliers/${depositSupplierId}/deposits`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })

            if (res.ok) {
                setShowDepositModal(false)
                fetchSuppliers()
                if (selectedSupplier && selectedSupplier.id.toString() === depositSupplierId) {
                    openStatementModal(selectedSupplier)
                }
                alert('تم تسجيل إيداع الدفعة للمصنع بنجاح')
            } else {
                const err = await res.json()
                alert(err.error || 'فشل تسجيل الإيداع')
            }
        } catch (err) {
            console.error(err)
            alert('حدث خطأ في الاتصال')
        } finally {
            setSavingDeposit(false)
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

                {/* Factory Advance Deposit Modal */}
                {showDepositModal && (
                    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
                        <Card className="w-full max-w-lg bg-white rounded-xl p-6 shadow-2xl space-y-5 relative max-h-[90vh] overflow-y-auto">
                            <div className="flex justify-between items-center border-b pb-3">
                                <h3 className="text-xl font-black text-slate-800 flex items-center gap-2">
                                    <Wallet className="text-emerald-600" size={24} />
                                    تسجيل إيداع دفعة مقدمة للمصنع
                                </h3>
                                <button onClick={() => setShowDepositModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                    <X size={20} />
                                </button>
                            </div>

                            <form onSubmit={handleCreateDeposit} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">المصنع / المورد المستفيد *</label>
                                    <select
                                        value={depositSupplierId}
                                        onChange={(e) => setDepositSupplierId(e.target.value)}
                                        required
                                        className="w-full h-11 border border-slate-300 rounded-xl px-3 bg-white text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                    >
                                        <option value="">-- اختر المصنع / المورد --</option>
                                        {suppliers.map(s => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} {s.company ? `(${s.company})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">عملة الإيداع *</label>
                                        <select
                                            value={depositFormData.currency}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, currency: e.target.value }))}
                                            className="w-full h-11 border border-slate-300 rounded-xl px-3 bg-white text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                            <option value="USD">دولار أمريكي ($ USD)</option>
                                            <option value="AED">درهم إماراتي (د.إ AED)</option>
                                            <option value="SDG">جنيه سوداني (ج.س SDG)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">مبلغ الدفعة المودعة *</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={depositFormData.amount}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, amount: e.target.value }))}
                                            required
                                            placeholder="0.00"
                                            className="h-11 font-black text-lg font-mono text-emerald-700"
                                            autoFocus
                                        />
                                    </div>
                                </div>

                                {depositFormData.currency !== 'SDG' && (
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">سعر الصرف مقابل الجنيه السوداني</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={depositFormData.currencyRate}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, currencyRate: e.target.value }))}
                                            placeholder="1"
                                            className="h-11 font-bold text-sm font-mono"
                                        />
                                        <p className="text-[11px] text-slate-400 font-bold mt-1">
                                            يعادل بالجنيه: {((parseFloat(depositFormData.amount) || 0) * (parseFloat(depositFormData.currencyRate) || 1)).toLocaleString()} ج.س
                                        </p>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">طريقة الإيداع والتحويل</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {[
                                            { id: 'BANK', label: 'تحويل بنكي' },
                                            { id: 'CHEQUE', label: 'شيك مصرفي' },
                                            { id: 'CASH', label: 'نقداً كاش' }
                                        ].map(m => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setDepositFormData(prev => ({ ...prev, paymentMethod: m.id }))}
                                                className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                                                    depositFormData.paymentMethod === m.id
                                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                                }`}
                                            >
                                                {m.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Detailed Bank Transfer Inputs */}
                                {depositFormData.paymentMethod === 'BANK' && (
                                    <div className="bg-blue-50/70 border border-blue-200 p-3.5 rounded-2xl space-y-3 animate-fade-in">
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم البنك المحول منه / إليه</label>
                                            <select
                                                value={depositFormData.bankName}
                                                onChange={(e) => setDepositFormData(prev => ({ ...prev, bankName: e.target.value }))}
                                                className="w-full h-10 border border-blue-300 rounded-xl px-3 bg-white text-xs font-bold outline-none"
                                            >
                                                {POPULAR_BANKS.map(b => (
                                                    <option key={b} value={b}>{b}</option>
                                                ))}
                                            </select>
                                        </div>
                                        {depositFormData.bankName === 'أخرى (تحديد يدوي)' && (
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اكتب اسم البنك</label>
                                                <Input
                                                    value={depositFormData.customBankName}
                                                    onChange={(e) => setDepositFormData(prev => ({ ...prev, customBankName: e.target.value }))}
                                                    placeholder="مثال: بنك قطر الوطني"
                                                    className="h-10 text-xs font-bold bg-white"
                                                />
                                            </div>
                                        )}
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الإشعار / المرجع للتحويل</label>
                                            <Input
                                                value={depositFormData.bankRef}
                                                onChange={(e) => setDepositFormData(prev => ({ ...prev, bankRef: e.target.value }))}
                                                placeholder="مثال: TRX-9821734"
                                                className="h-10 text-xs font-bold bg-white font-mono"
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* Detailed Cheque Inputs */}
                                {depositFormData.paymentMethod === 'CHEQUE' && (
                                    <div className="bg-purple-50/70 border border-purple-200 p-3.5 rounded-2xl space-y-3 animate-fade-in">
                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">رقم الشيك</label>
                                                <Input
                                                    value={depositFormData.chequeNumber}
                                                    onChange={(e) => setDepositFormData(prev => ({ ...prev, chequeNumber: e.target.value }))}
                                                    placeholder="مثال: CHQ-5521"
                                                    className="h-10 text-xs font-bold bg-white font-mono"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم بنك الشيك</label>
                                                <Input
                                                    value={depositFormData.chequeBank}
                                                    onChange={(e) => setDepositFormData(prev => ({ ...prev, chequeBank: e.target.value }))}
                                                    placeholder="مثال: بنك الخرطوم"
                                                    className="h-10 text-xs font-bold bg-white"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">تاريخ الإيداع</label>
                                        <Input
                                            type="date"
                                            value={depositFormData.date}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, date: e.target.value }))}
                                            className="h-11 font-bold text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">البيان / الوصف</label>
                                        <Input
                                            value={depositFormData.description}
                                            onChange={(e) => setDepositFormData(prev => ({ ...prev, description: e.target.value }))}
                                            placeholder="ملاحظة حول الدفعة والشحنة..."
                                            className="h-11 font-bold text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="flex justify-end gap-3 pt-3">
                                    <Button
                                        type="button"
                                        onClick={() => setShowDepositModal(false)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                    >
                                        إلغاء
                                    </Button>
                                    <Button
                                        type="submit"
                                        disabled={savingDeposit}
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md"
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
                                        onClick={() => setShowAddModal(false)}
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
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
                                        onClick={() => setEditingSupplier(null)}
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
                                                const headers = ['التاريخ', 'نوع العملية', 'البيان', 'العملة', 'المبلغ', 'طريقة الدفع']
                                                const rows = [
                                                    ...(supplierDetails.purchases || []).map((p: any) => [
                                                        new Date(p.createdAt).toLocaleDateString('ar-EG'),
                                                        'فاتورة مشتريات',
                                                        `#${p.invoiceNumber || p.id}`,
                                                        p.currency || 'SDG',
                                                        p.total,
                                                        p.paymentMethod
                                                    ]),
                                                    ...(supplierDetails.deposits || []).map((d: any) => [
                                                        new Date(d.date || d.createdAt).toLocaleDateString('ar-EG'),
                                                        d.sourceType === 'CUSTOMER_DIRECT_TRANSFER' ? 'حوالة عميل مباشرة' : 'إيداع للمورد',
                                                        d.description || d.customerName || '-',
                                                        d.currency || 'SDG',
                                                        d.amount,
                                                        d.paymentMethod
                                                    ])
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
                                                د.إ {(supplierDetails.advanceBalanceByCurrency?.AED || 0).toLocaleString()} AED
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
                                                    <th className="p-3">التاريخ</th>
                                                    <th className="p-3">نوع العملية / البيان</th>
                                                    <th className="p-3 text-center">العملة وطريقة الدفع</th>
                                                    <th className="p-3 text-center">مشتريات وشحنات (+)</th>
                                                    <th className="p-3 text-center">إيداعات ومسددات (-)</th>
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
                                                        currencyStr: 'ج.س'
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
                                                                currencyStr: 'ج.س'
                                                            }))
                                                    })(),
                                                    ...(supplierDetails.deposits?.map((d: any) => ({
                                                        type: d.sourceType === 'CUSTOMER_DIRECT_TRANSFER' ? 'CUSTOMER_DIRECT' : 'DEPOSIT',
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
                                                        currencyStr: d.currency === 'USD' ? 'USD ($)' : d.currency === 'AED' ? 'AED (د.إ)' : 'ج.س'
                                                    })) || [])
                                                ]
                                                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                                .map((item: any, idx) => (
                                                    <tr key={idx} className={`hover:bg-slate-50 ${item.type === 'CUSTOMER_DIRECT' ? 'bg-purple-50/40' : ''}`}>
                                                        <td className="p-3 font-mono text-slate-500">
                                                            {new Date(item.date).toLocaleDateString('ar-EG')}
                                                        </td>
                                                        <td className="p-3 font-black text-slate-900">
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
                                                        <td className="p-3 text-center text-slate-600 font-bold">
                                                            <span className="bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                                                                {item.method}
                                                            </span>
                                                        </td>
                                                        <td className="p-3 text-center font-mono font-black text-blue-700">
                                                            {item.purchaseVal > 0 ? `${item.purchaseVal.toLocaleString()} ج.س` : '-'}
                                                        </td>
                                                        <td className="p-3 text-center font-mono font-black text-emerald-700">
                                                            {item.paymentVal > 0 ? `${item.paymentVal.toLocaleString()} ${item.currencyStr}` : '-'}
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
