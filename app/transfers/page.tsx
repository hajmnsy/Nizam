'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { getUnitWeightKg } from '@/lib/tonnage'
import { COMPANY_BANKS, getDefaultCompanyBankFromCookie } from '@/lib/companyBanks'
import {
    ArrowLeftRight,
    Plus,
    Truck,
    CheckCircle2,
    Clock,
    Building2,
    Loader2,
    X,
    Trash2,
    Printer,
    Search,
    RefreshCw,
    ClipboardCheck,
    ArrowLeft,
    Banknote
} from 'lucide-react'

const POPULAR_BANKS = COMPANY_BANKS.map(b => b.name)

interface TransferFormRow {
    key: number
    productId: string
    quantity: string
    notes: string
}

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function StockTransfersPage() {
    const [loading, setLoading] = useState(true)
    const [transfers, setTransfers] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [allBranchProducts, setAllBranchProducts] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [branchFilter, setBranchFilter] = useState('ALL')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [currentUser, setCurrentUser] = useState<any>(null)

    // New Transfer Modal State
    const [showNewModal, setShowNewModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [fromBranchId, setFromBranchId] = useState('')
    const [toBranchId, setToBranchId] = useState('')
    const [executionMode, setExecutionMode] = useState<'IMMEDIATE' | 'IN_TRANSIT'>('IMMEDIATE')
    const [transferDate, setTransferDate] = useState(getTodaySudanStr())
    const [vehicleNumber, setVehicleNumber] = useState('')
    const [driverName, setDriverName] = useState('')
    const [transportCost, setTransportCost] = useState('')
    const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK'>('CASH')
    const [bankName, setBankName] = useState(POPULAR_BANKS[0])
    const [bankRef, setBankRef] = useState('')
    const [recordAsExpense, setRecordAsExpense] = useState(true)
    const [notes, setNotes] = useState('')
    const [rows, setRows] = useState<TransferFormRow[]>([])

    // Printable Transfer Voucher
    const [printTransfer, setPrintTransfer] = useState<any | null>(null)

    const loadAll = async (bFilter = branchFilter, sFilter = statusFilter) => {
        setLoading(true)
        try {
            const [trData, prodsData, meData] = await Promise.all([
                fetch(`/api/transfers?branchId=${encodeURIComponent(bFilter)}&status=${encodeURIComponent(sFilter)}`, {
                    cache: 'no-store'
                }).then(r => r.json()),
                fetch('/api/products?allBranches=true', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])

            if (trData && !trData.error) {
                setTransfers(Array.isArray(trData.transfers) ? trData.transfers : [])
                setBranches(Array.isArray(trData.branches) ? trData.branches : [])
                setSummary(trData.summary || {})
            }
            if (Array.isArray(prodsData)) setAllBranchProducts(prodsData)
            if (meData && !meData.error) setCurrentUser(meData)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll('ALL', 'ALL')
    }, [])

    // Auto-open modal when arriving from Low-Stock Smart Transfer suggestion (?fromBranchId=...&toBranchId=...&productId=...)
    useEffect(() => {
        if (loading || branches.length === 0 || allBranchProducts.length === 0) return
        const params = new URLSearchParams(window.location.search)
        const fId = params.get('fromBranchId')
        const tId = params.get('toBranchId')
        const pId = params.get('productId')
        const qty = params.get('qty') || ''
        if (fId && tId) {
            setFromBranchId(fId)
            setToBranchId(tId)
            setExecutionMode('IMMEDIATE')
            setTransferDate(getTodaySudanStr())
            setVehicleNumber('')
            setDriverName('')
            setTransportCost('')
            setPaymentMethod('CASH')
            setBankName(getDefaultCompanyBankFromCookie(branches))
            setBankRef('')
            setRecordAsExpense(true)
            setNotes('تحويل ذكي لتعويض نقص المخزون')
            setRows([{ key: Date.now(), productId: pId || '', quantity: qty, notes: '' }])
            setShowNewModal(true)
            window.history.replaceState({}, '', '/transfers')
        }
    }, [loading, branches, allBranchProducts])

    const openNewModal = () => {
        const defaultFrom = String(currentUser?.branchId || branches[0]?.id || 4)
        const otherBranch = branches.find(b => String(b.id) !== defaultFrom)
        setFromBranchId(defaultFrom)
        setToBranchId(otherBranch ? String(otherBranch.id) : '')
        setExecutionMode('IMMEDIATE')
        setTransferDate(getTodaySudanStr())
        setVehicleNumber('')
        setDriverName('')
        setTransportCost('')
        setPaymentMethod('CASH')
        setBankName(getDefaultCompanyBankFromCookie(branches))
        setBankRef('')
        setRecordAsExpense(true)
        setNotes('')
        setRows([{ key: Date.now(), productId: '', quantity: '', notes: '' }])
        setShowNewModal(true)
    }

    const sourceProducts = useMemo(() => {
        if (!fromBranchId) return []
        return allBranchProducts
            .filter(p => String(p.branchId) === fromBranchId)
            .sort((a, b) => (b.quantity || 0) - (a.quantity || 0))
    }, [allBranchProducts, fromBranchId])

    const modalTotalTons = useMemo(() => {
        let totalKg = 0
        for (const r of rows) {
            const qty = Math.max(0, parseInt(r.quantity || '0', 10) || 0)
            const prod = sourceProducts.find(p => String(p.id) === r.productId)
            const unitKg = getUnitWeightKg(prod)
            if (qty > 0 && unitKg > 0) totalKg += qty * unitKg
        }
        return Number((totalKg / 1000).toFixed(3))
    }, [rows, sourceProducts])

    const getDestStock = (srcProd: any): number => {
        if (!srcProd || !toBranchId) return 0
        const match = allBranchProducts.find(
            p =>
                String(p.branchId) === toBranchId &&
                ((srcProd.sku && p.sku === srcProd.sku) || p.name === srcProd.name)
        )
        return match ? match.quantity : 0
    }

    const addRow = () => {
        setRows(prev => [...prev, { key: Date.now() + Math.floor(Math.random() * 1000), productId: '', quantity: '', notes: '' }])
    }

    const updateRow = (key: number, field: keyof TransferFormRow, value: string) => {
        setRows(prev => prev.map(r => (r.key === key ? { ...r, [field]: value } : r)))
    }

    const removeRow = (key: number) => {
        if (rows.length <= 1) return
        setRows(prev => prev.filter(r => r.key !== key))
    }

    const swapBranches = () => {
        const oldFrom = fromBranchId
        const oldTo = toBranchId
        setFromBranchId(oldTo)
        setToBranchId(oldFrom)
        setRows([{ key: Date.now(), productId: '', quantity: '', notes: '' }])
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!fromBranchId || !toBranchId || fromBranchId === toBranchId) {
            return alert('يرجى اختيار مخزن مُرسِل ومخزن مُستقبِل مختلفين')
        }
        const validItems = rows
            .filter(r => r.productId && (parseInt(r.quantity || '0', 10) || 0) > 0)
            .map(r => ({
                productId: parseInt(r.productId, 10),
                quantity: parseInt(r.quantity, 10),
                notes: r.notes.trim() || null
            }))
        if (validItems.length === 0) {
            return alert('يرجى إضافة صنف واحد على الأقل بكمية صحيحة')
        }

        setSaving(true)
        try {
            const res = await fetch('/api/transfers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fromBranchId: parseInt(fromBranchId, 10),
                    toBranchId: parseInt(toBranchId, 10),
                    executionMode,
                    transferDate,
                    vehicleNumber,
                    driverName,
                    transportCost: parseFloat(transportCost || '0') || 0,
                    paymentMethod,
                    bankName: paymentMethod === 'BANK' ? bankName : null,
                    bankRef: paymentMethod === 'BANK' ? bankRef.trim() || null : null,
                    recordAsExpense,
                    notes,
                    items: validItems
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowNewModal(false)
                await loadAll(branchFilter, statusFilter)
                const costNote =
                    Number(data.transportCost || 0) > 0 && data.expenseId
                        ? `\nوتم قيد أجرة الترحيل والعتالة (${Number(data.transportCost).toLocaleString()} ج.س) تلقائياً في المنصرفات تحت بند «عتالة وترحيل».`
                        : ''
                alert(
                    (executionMode === 'IMMEDIATE'
                        ? `تم اعتماد التحويل المخزني #${data.transferNumber} وتحديث رصيد المخزنين فوراً!`
                        : `تم تسجيل خروج التحويل #${data.transferNumber} (قيد الطريق) وخصمه من ${data.fromBranch?.name} بانتظار تأكيد الاستلام في ${data.toBranch?.name}.`) +
                        costNote
                )
            } else {
                alert(data.error || 'فشل إنشاء إذن التحويل')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSaving(false)
        }
    }

    const handleConfirmReceive = async (tr: any) => {
        if (
            !confirm(
                `هل تم استلام كامل الأصناف المحوّلة في (${tr.toBranch?.name}) لإذن التحويل #${tr.transferNumber}؟\nسيتم إضافة الكميات فوراً إلى رصيد مخزن ${tr.toBranch?.name}.`
            )
        ) {
            return
        }
        try {
            const res = await fetch(`/api/transfers/${tr.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ receivedBy: currentUser?.fullName || currentUser?.username || 'أمين المخزن' })
            })
            const data = await res.json()
            if (res.ok) {
                loadAll(branchFilter, statusFilter)
            } else {
                alert(data.error || 'فشل تأكيد الاستلام')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        }
    }

    const handleDeleteTransfer = async (tr: any) => {
        if (
            !confirm(
                `هل أنت متأكد من إلغاء وحذف إذن التحويل #${tr.transferNumber}؟\nسيتم استعادة الكميات إلى (${tr.fromBranch?.name})${tr.status === 'COMPLETED' ? ` وخصمها من (${tr.toBranch?.name})` : ''}${tr.expenseId ? `\nكما سيتم حذف قيد منصرف العتالة والترحيل المرتبط (${Number(tr.transportCost || 0).toLocaleString()} ج.س).` : ''}.`
            )
        ) {
            return
        }
        try {
            const res = await fetch(`/api/transfers/${tr.id}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) {
                loadAll(branchFilter, statusFilter)
            } else {
                alert(data.error || 'فشل الحذف')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        }
    }

    const filteredTransfers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return transfers
        return transfers.filter(
            t =>
                String(t.transferNumber).includes(q) ||
                (t.fromBranch?.name || '').toLowerCase().includes(q) ||
                (t.toBranch?.name || '').toLowerCase().includes(q) ||
                (t.vehicleNumber || '').toLowerCase().includes(q) ||
                (t.driverName || '').toLowerCase().includes(q) ||
                (t.items || []).some((it: any) => (it.productName || '').toLowerCase().includes(q))
        )
    }, [transfers, searchQuery])

    return (
        <main className="min-h-screen bg-[#f6f8fa] font-sans pb-16 print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in print:hidden">
                {/* Clean Compact Header */}
                <div className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                    <div>
                        <h1 className="text-base md:text-lg font-bold text-slate-900 flex items-center gap-2">
                            <ArrowLeftRight className="text-blue-700" size={19} />
                            <span>التحويل الداخلي بين المخازن</span>
                        </h1>
                        <p className="text-slate-500 text-xs mt-0.5">
                            نقل البضاعة بين مخازن الفروع مع ضبط الأرصدة وطباعة إذن التحويل وأجرة الترحيل
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link
                            href="/goods-receipts"
                            className="h-8 px-3 rounded-lg border border-gray-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        >
                            <ClipboardCheck size={14} className="text-emerald-600" />
                            <span>الوارد المستلم</span>
                        </Link>
                        <Button
                            onClick={openNewModal}
                            variant="primary"
                            size="sm"
                            className="h-8 text-xs font-bold flex items-center gap-1.5"
                        >
                            <Plus size={14} />
                            <span>إذن تحويل مخزني جديد</span>
                        </Button>
                    </div>
                </div>

                {/* Compact KPI Strip */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                    <Card className="p-3.5 bg-white border border-gray-200 rounded-xl">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold text-slate-500">إجمالي الأذونات</span>
                            <ArrowLeftRight size={15} className="text-blue-700" />
                        </div>
                        <div className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                            {(summary.totalTransfers || 0).toLocaleString('en-US')}
                        </div>
                    </Card>

                    <Card className="p-3.5 bg-white border border-gray-200 rounded-xl">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold text-slate-500">قيد الطريق</span>
                            <Clock size={15} className="text-amber-600" />
                        </div>
                        <div className="text-xl font-bold font-mono text-amber-700 tabular-nums">
                            {(summary.inTransitCount || 0).toLocaleString('en-US')}
                        </div>
                    </Card>

                    <Card className="p-3.5 bg-white border border-gray-200 rounded-xl">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold text-slate-500">مكتملة بالمخازن</span>
                            <CheckCircle2 size={15} className="text-emerald-600" />
                        </div>
                        <div className="text-xl font-bold font-mono text-emerald-700 tabular-nums">
                            {(summary.completedCount || 0).toLocaleString('en-US')}
                        </div>
                    </Card>

                    <Card className="p-3.5 bg-white border border-gray-200 rounded-xl">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold text-slate-500">القطع المنقولة</span>
                            <Truck size={15} className="text-blue-600" />
                        </div>
                        <div className="text-xl font-bold font-mono text-blue-700 tabular-nums">
                            {(summary.totalUnitsMoved || 0).toLocaleString('en-US')}
                        </div>
                    </Card>

                    <Card className="p-3.5 bg-white border border-gray-200 rounded-xl col-span-2 md:col-span-1">
                        <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold text-slate-500">أجور الترحيل</span>
                            <Banknote size={15} className="text-slate-600" />
                        </div>
                        <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
                            {(summary.totalTransportCostSDG || 0).toLocaleString('en-US')}{' '}
                            <span className="text-[10px] font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                    </Card>
                </div>

                {/* Filters Bar */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="بحث برقم التحويل، اسم المخزن، الصنف، رقم العربة أو السائق..."
                            className="w-full pr-9 pl-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none focus:border-indigo-500"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={branchFilter}
                            onChange={(e) => {
                                setBranchFilter(e.target.value)
                                loadAll(e.target.value, statusFilter)
                            }}
                            className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                        >
                            <option value="ALL">كل المخازن</option>
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>

                        <select
                            value={statusFilter}
                            onChange={(e) => {
                                setStatusFilter(e.target.value)
                                loadAll(branchFilter, e.target.value)
                            }}
                            className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                        >
                            <option value="ALL">كل الحالات</option>
                            <option value="IN_TRANSIT">قيد الطريق (بانتظار الاستلام)</option>
                            <option value="COMPLETED">مكتمل ومستلم</option>
                        </select>

                        <button
                            type="button"
                            onClick={() => loadAll(branchFilter, statusFilter)}
                            className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
                            title="تحديث"
                        >
                            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* Transfers Table */}
                <Card className="bg-white border border-slate-200 rounded-2xl overflow-hidden p-0 shadow-xs">
                    {loading ? (
                        <div className="py-20 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                            <Loader2 className="animate-spin text-indigo-600" size={40} />
                            <span>جاري تحميل سجل التحويلات المخزنية...</span>
                        </div>
                    ) : filteredTransfers.length === 0 ? (
                        <div className="py-16 text-center text-slate-400 font-bold space-y-2">
                            <ArrowLeftRight size={48} className="mx-auto text-slate-300" />
                            <p>لا توجد عمليات تحويل بين المخازن مسجلة حتى الآن.</p>
                            <Button onClick={openNewModal} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black mt-2">
                                + إنشاء أول إذن تحويل مخزني
                            </Button>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-black">
                                        <th className="p-3.5">رقم الإذن</th>
                                        <th className="p-3.5">التاريخ</th>
                                        <th className="p-3.5">مسار التحويل (من ⬅️ إلى)</th>
                                        <th className="p-3.5">الأصناف المحوّلة</th>
                                        <th className="p-3.5">النقل / السائق</th>
                                        <th className="p-3.5 text-center">الحالة</th>
                                        <th className="p-3.5 text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {filteredTransfers.map(tr => (
                                        <tr key={tr.id} className="hover:bg-slate-50/80">
                                            <td className="p-3.5 font-mono font-black text-indigo-800">TR-#{tr.transferNumber}</td>
                                            <td className="p-3.5 font-mono text-slate-600 whitespace-nowrap">
                                                {new Date(tr.transferDate).toLocaleDateString('ar-SD')}
                                            </td>
                                            <td className="p-3.5">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-lg text-[11px] font-black">
                                                        {tr.fromBranch?.name}
                                                    </span>
                                                    <ArrowLeft size={14} className="text-indigo-600 shrink-0" />
                                                    <span className="bg-emerald-50 text-emerald-900 border border-emerald-300 px-2 py-0.5 rounded-lg text-[11px] font-black">
                                                        {tr.toBranch?.name}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="p-3.5">
                                                <div className="flex flex-col gap-1 max-w-[260px]">
                                                    {(tr.items || []).map((it: any) => (
                                                        <span key={it.id} className="bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5 text-[11px]">
                                                            <strong className="font-mono text-indigo-700">{it.quantity}</strong> × {it.productName}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="p-3.5 text-slate-600 space-y-1">
                                                {tr.vehicleNumber && (
                                                    <div className="font-mono text-[11px] flex items-center gap-1">
                                                        <Truck size={12} className="text-blue-600" />
                                                        <span>{tr.vehicleNumber}</span>
                                                    </div>
                                                )}
                                                {tr.driverName && <div className="text-[10px]">السائق: {tr.driverName}</div>}
                                                {Number(tr.transportCost || 0) > 0 && (
                                                    <div className="inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-[10px] font-black font-mono">
                                                        <span>{Number(tr.transportCost).toLocaleString()} ج.س</span>
                                                        <span className="font-sans text-[9px] text-blue-700">
                                                            ({tr.paymentMethod === 'BANK' ? `بنكك${tr.bankRef ? ` #${tr.bankRef}` : ''}` : 'كاش'})
                                                        </span>
                                                        {tr.expenseId && (
                                                            <span className="font-sans text-[9px] bg-blue-100 text-blue-800 px-1 rounded">
                                                                عتالة وترحيل
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                                {!tr.vehicleNumber && !tr.driverName && !(Number(tr.transportCost || 0) > 0) && (
                                                    <span className="text-slate-400">-</span>
                                                )}
                                            </td>
                                            <td className="p-3.5 text-center">
                                                {tr.status === 'COMPLETED' ? (
                                                    <div className="flex flex-col items-center gap-0.5">
                                                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-black">
                                                            مكتمل ومستلم
                                                        </span>
                                                        {tr.receivedBy && (
                                                            <span className="text-[10px] text-slate-500">{tr.receivedBy}</span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col items-center gap-1">
                                                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black">
                                                            قيد الطريق
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleConfirmReceive(tr)}
                                                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black shadow-2xs"
                                                        >
                                                            تأكيد الاستلام بالمخزن
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPrintTransfer(tr)
                                                            setTimeout(() => window.print(), 250)
                                                        }}
                                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                        title="طباعة إذن التحويل"
                                                    >
                                                        <Printer size={15} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteTransfer(tr)}
                                                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                                                        title="إلغاء التحويل واستعادة الأرصدة"
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>

            {/* New Transfer Modal */}
            {showNewModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
                    <Card className="w-full max-w-4xl bg-white rounded-xl p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
                        <div className="flex justify-between items-center border-b pb-3">
                            <div>
                                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                                    <ArrowLeftRight className="text-indigo-600" size={24} />
                                    إنشاء إذن تحويل بضاعة بين المخازن
                                </h3>
                                <p className="text-xs font-bold text-slate-500 mt-0.5">
                                    يُخصم الصنف تلقائياً من المخزن المُرسِل ويُضاف إلى المخزن المُستقبِل بدقة تامة.
                                </p>
                            </div>
                            <button onClick={() => setShowNewModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-4">
                            {/* Source & Destination Warehouse Picker */}
                            <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-end bg-slate-50 border border-slate-200 p-3.5 rounded-2xl">
                                <div className="sm:col-span-5">
                                    <label className="block text-xs font-black text-amber-900 mb-1 flex items-center gap-1">
                                        <Building2 size={14} className="text-amber-600" />
                                        <span>من مخزن (المُرسِل — يُخصم منه) *</span>
                                    </label>
                                    <select
                                        value={fromBranchId}
                                        onChange={(e) => {
                                            setFromBranchId(e.target.value)
                                            setRows([{ key: Date.now(), productId: '', quantity: '', notes: '' }])
                                        }}
                                        required
                                        className="w-full h-10 border-2 border-amber-300 rounded-xl px-2.5 bg-white text-xs font-black outline-none"
                                    >
                                        {branches.map(b => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="sm:col-span-1 flex justify-center">
                                    <button
                                        type="button"
                                        onClick={swapBranches}
                                        className="h-10 w-10 rounded-xl bg-white border border-slate-300 hover:bg-indigo-50 text-indigo-600 flex items-center justify-center shadow-2xs"
                                        title="عكس المخزنين"
                                    >
                                        <ArrowLeftRight size={16} />
                                    </button>
                                </div>

                                <div className="sm:col-span-5">
                                    <label className="block text-xs font-black text-emerald-900 mb-1 flex items-center gap-1">
                                        <Building2 size={14} className="text-emerald-600" />
                                        <span>إلى مخزن (المُستقبِل — يُضاف إليه) *</span>
                                    </label>
                                    <select
                                        value={toBranchId}
                                        onChange={(e) => setToBranchId(e.target.value)}
                                        required
                                        className="w-full h-10 border-2 border-emerald-400 rounded-xl px-2.5 bg-white text-xs font-black outline-none"
                                    >
                                        <option value="">-- اختر المخزن المستقبِل --</option>
                                        {branches
                                            .filter(b => String(b.id) !== fromBranchId)
                                            .map(b => (
                                                <option key={b.id} value={b.id}>{b.name}</option>
                                            ))}
                                    </select>
                                </div>
                            </div>

                            {/* Execution Mode */}
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setExecutionMode('IMMEDIATE')}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        executionMode === 'IMMEDIATE' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    اعتماد ونقل فوري للمخزنين
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setExecutionMode('IN_TRANSIT')}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        executionMode === 'IN_TRANSIT' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    خروج قيد الطريق (تأكيد الاستلام من المخزن المستقبِل)
                                </button>
                            </div>

                            {/* Transfer Items Table */}
                            <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                <div className="bg-slate-100 px-3.5 py-2 flex items-center justify-between border-b border-slate-200 flex-wrap gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-black text-slate-800">الأصناف والكميات المطلوب تحويلها:</span>
                                        {modalTotalTons > 0 && (
                                            <span className="text-[11px] font-black font-mono bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                                                الوزن الإجمالي: {modalTotalTons.toFixed(3)} طن
                                            </span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={addRow}
                                        className="text-[11px] font-black text-indigo-700 bg-white border border-indigo-300 hover:bg-indigo-50 px-2.5 py-1 rounded-lg flex items-center gap-1"
                                    >
                                        <Plus size={13} />
                                        <span>إضافة صنف</span>
                                    </button>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-black">
                                                <th className="p-2.5">الصنف (في المخزن المُرسِل)</th>
                                                <th className="p-2.5 text-center w-24">متاح بالمُرسِل</th>
                                                <th className="p-2.5 text-center w-24">بالمُستقبِل حالياً</th>
                                                <th className="p-2.5 text-center w-28">الكمية المحوّلة *</th>
                                                <th className="p-2.5 text-center w-36">المعاينة بعد التحويل</th>
                                                <th className="p-2.5 w-10"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {rows.map(row => {
                                                const srcProd = sourceProducts.find(p => String(p.id) === row.productId)
                                                const destQty = getDestStock(srcProd)
                                                const qty = Math.max(0, parseInt(row.quantity || '0', 10) || 0)
                                                const overStock = Boolean(srcProd && qty > srcProd.quantity)

                                                return (
                                                    <tr key={row.key} className={overStock ? 'bg-rose-50' : ''}>
                                                        <td className="p-2">
                                                            <select
                                                                value={row.productId}
                                                                onChange={(e) => updateRow(row.key, 'productId', e.target.value)}
                                                                required
                                                                className="w-full h-9 border border-slate-300 rounded-lg px-2 text-xs font-bold bg-white outline-none"
                                                            >
                                                                <option value="">-- اختر الصنف --</option>
                                                                {sourceProducts.map(pr => (
                                                                    <option key={pr.id} value={pr.id}>
                                                                        {pr.name}{pr.thickness ? ` (${pr.thickness}مم)` : ''} — [متاح: {pr.quantity}]
                                                                    </option>
                                                                ))}
                                                            </select>
                                                        </td>
                                                        <td className="p-2 text-center font-mono font-black text-amber-800">
                                                            {srcProd ? srcProd.quantity : '-'}
                                                        </td>
                                                        <td className="p-2 text-center font-mono font-bold text-emerald-700">
                                                            {srcProd && toBranchId ? destQty : '-'}
                                                        </td>
                                                        <td className="p-2">
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                max={srcProd ? srcProd.quantity : undefined}
                                                                value={row.quantity}
                                                                onChange={(e) => updateRow(row.key, 'quantity', e.target.value)}
                                                                required
                                                                placeholder="0"
                                                                className={`w-full h-9 text-center font-mono font-black border-2 rounded-lg outline-none ${
                                                                    overStock
                                                                        ? 'border-rose-500 bg-white text-rose-700'
                                                                        : 'border-indigo-400 bg-indigo-50/40 text-indigo-900 focus:bg-white'
                                                                }`}
                                                            />
                                                        </td>
                                                        <td className="p-2 text-center font-mono text-[11px]">
                                                            {srcProd && qty > 0 ? (
                                                                overStock ? (
                                                                    <span className="text-rose-700 font-black">يتجاوز المتاح</span>
                                                                ) : (
                                                                    <div className="space-y-0.5">
                                                                        <div className="text-amber-800">المُرسِل: {srcProd.quantity} ← {srcProd.quantity - qty}</div>
                                                                        <div className="text-emerald-700 font-black">المُستقبِل: {destQty} ← {destQty + qty}</div>
                                                                    </div>
                                                                )
                                                            ) : (
                                                                <span className="text-slate-400">-</span>
                                                            )}
                                                        </td>
                                                        <td className="p-2 text-center">
                                                            {rows.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeRow(row.key)}
                                                                    className="text-rose-500 hover:bg-rose-50 p-1 rounded"
                                                                >
                                                                    <Trash2 size={14} />
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Vehicle / Driver / Date / Notes */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ التحويل</label>
                                    <Input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} className="h-9 text-xs font-mono font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم العربة الناقلة (اختياري)</label>
                                    <Input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="مثال: خ 4821" className="h-9 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم السائق (اختياري)</label>
                                    <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="اسم السائق..." className="h-9 text-xs font-bold" />
                                </div>
                            </div>

                            {/* External Driver Transport & Porterage Cost (Posts under عتالة وترحيل) */}
                            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5 space-y-2.5">
                                <div className="flex items-center justify-between flex-wrap gap-1">
                                    <span className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                                        <Banknote size={15} className="text-blue-700" />
                                        <span>أجرة السائق الخارجي (ترحيل وعتالة بين المخازن):</span>
                                    </span>
                                    <span className="text-[10px] font-bold text-blue-700">
                                        تُقيّد تلقائياً في المنصرفات تحت بند «عتالة وترحيل»
                                    </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                            قيمة الأجرة والعتالة (ج.س — اختياري)
                                        </label>
                                        <Input
                                            type="number"
                                            min="0"
                                            value={transportCost}
                                            onChange={(e) => setTransportCost(e.target.value)}
                                            placeholder="مثال: 250000"
                                            className="h-9 text-xs font-mono font-black bg-white border-blue-300"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">وسيلة الدفع للسائق</label>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setPaymentMethod('CASH')}
                                                className={`h-9 rounded-lg text-xs font-black border transition-colors ${
                                                    paymentMethod === 'CASH'
                                                        ? 'bg-emerald-600 text-white border-emerald-700'
                                                        : 'bg-white text-slate-700 border-slate-300'
                                                }`}
                                            >
                                                كاش
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPaymentMethod('BANK')}
                                                className={`h-9 rounded-lg text-xs font-black border transition-colors ${
                                                    paymentMethod === 'BANK'
                                                        ? 'bg-blue-600 text-white border-blue-700'
                                                        : 'bg-white text-slate-700 border-slate-300'
                                                }`}
                                            >
                                                بنكك
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {paymentMethod === 'BANK' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                        <div>
                                            <label className="block text-[10px] font-bold text-blue-900 mb-0.5">البنك</label>
                                            <select
                                                value={bankName}
                                                onChange={(e) => setBankName(e.target.value)}
                                                className="w-full h-9 px-2 bg-white border border-blue-200 rounded-lg text-xs font-bold outline-none"
                                            >
                                                {POPULAR_BANKS.map(b => (
                                                    <option key={b} value={b}>{b}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[10px] font-bold text-blue-900 mb-0.5">رقم إشعار بنكك / المرجع</label>
                                            <Input
                                                value={bankRef}
                                                onChange={(e) => setBankRef(e.target.value)}
                                                placeholder="مثال: 73194"
                                                className="h-9 text-xs font-mono font-black bg-white border-blue-200"
                                            />
                                        </div>
                                    </div>
                                )}

                                <label className="flex items-center gap-2 text-[11px] font-bold text-blue-950 cursor-pointer pt-0.5">
                                    <input
                                        type="checkbox"
                                        checked={recordAsExpense}
                                        onChange={(e) => setRecordAsExpense(e.target.checked)}
                                        className="rounded text-blue-600"
                                    />
                                    <span>قيد أجرة السائق تلقائياً في المنصرفات (بند: عتالة وترحيل)</span>
                                </label>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات التحويل</label>
                                <Input
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="مثال: تعزيز مخزون فرع الغابات لتغطية المبيعات..."
                                    className="h-10 text-xs font-bold"
                                />
                            </div>

                            <div className="flex justify-end gap-2.5 pt-2">
                                <Button
                                    type="button"
                                    onClick={() => setShowNewModal(false)}
                                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                >
                                    إلغاء
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={saving}
                                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md"
                                >
                                    {saving
                                        ? 'جاري التنفيذ...'
                                        : executionMode === 'IMMEDIATE'
                                        ? 'اعتماد وتنفيذ التحويل المخزني فوراً'
                                        : 'تسجيل خروج البضاعة (قيد الطريق)'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Printable A4 Transfer Voucher */}
            {printTransfer && (
                <div className="hidden print:block p-8 font-sans max-w-3xl mx-auto text-slate-900" dir="rtl">
                    <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                        <h1 className="text-2xl font-black">المصنع السوداني الماليزي</h1>
                        <p className="text-sm font-bold text-slate-700 mt-1">إذن تحويل بضاعة داخلي بين المخازن</p>
                        <div className="flex justify-between text-xs font-bold mt-3 pt-2 border-t border-slate-300">
                            <span>رقم الإذن: <strong className="font-mono">TR-#{printTransfer.transferNumber}</strong></span>
                            <span>التاريخ: <strong className="font-mono">{new Date(printTransfer.transferDate).toLocaleDateString('ar-SD')}</strong></span>
                            <span>الحالة: <strong>{printTransfer.status === 'COMPLETED' ? 'مكتمل ومستلم' : 'قيد الطريق'}</strong></span>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs font-bold mb-4 bg-slate-50 p-3 rounded-lg border border-slate-300">
                        <div>من مخزن (المُرسِل): <strong>{printTransfer.fromBranch?.name}</strong></div>
                        <div>إلى مخزن (المُستقبِل): <strong>{printTransfer.toBranch?.name}</strong></div>
                        <div>رقم العربة: {printTransfer.vehicleNumber || '-'}</div>
                        <div>السائق: {printTransfer.driverName || '-'}</div>
                        {Number(printTransfer.transportCost || 0) > 0 && (
                            <div className="col-span-2 pt-1.5 border-t border-slate-300 flex justify-between">
                                <span>
                                    أجرة الترحيل والعتالة (بند عتالة وترحيل):{' '}
                                    <strong className="font-mono">{Number(printTransfer.transportCost).toLocaleString()} ج.س</strong>
                                </span>
                                <span>
                                    وسيلة الدفع:{' '}
                                    <strong>
                                        {printTransfer.paymentMethod === 'BANK'
                                            ? `${printTransfer.bankName || 'بنكك'}${printTransfer.bankRef ? ` — إشعار #${printTransfer.bankRef}` : ''}`
                                            : 'نقداً (كاش)'}
                                    </strong>
                                </span>
                            </div>
                        )}
                    </div>

                    <table className="w-full text-right border-collapse border border-slate-800 text-xs mb-6">
                        <thead>
                            <tr className="bg-slate-900 text-white">
                                <th className="p-2 border border-slate-700 w-10 text-center">#</th>
                                <th className="p-2 border border-slate-700">الصنف</th>
                                <th className="p-2 border border-slate-700 text-center w-28">الكمية المحوّلة</th>
                                <th className="p-2 border border-slate-700">ملاحظات</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(printTransfer.items || []).map((it: any, idx: number) => (
                                <tr key={it.id} className="border-b border-slate-300">
                                    <td className="p-2 border border-slate-300 text-center font-mono">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{it.productName}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-black">{it.quantity}</td>
                                    <td className="p-2 border border-slate-300">{it.notes || '-'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="grid grid-cols-3 gap-4 text-center text-xs font-bold pt-6">
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع أمين المخزن المُرسِل</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع السائق / الناقل</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع أمين المخزن المُستقبِل</div>
                    </div>
                </div>
            )}
        </main>
    )
}
