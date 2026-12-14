'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { getUnitWeightKg } from '@/lib/tonnage'
import {
    ClipboardCheck,
    Plus,
    Package,
    CheckCircle2,
    AlertTriangle,
    Clock,
    Building2,
    Truck,
    Loader2,
    X,
    Trash2,
    Printer,
    ArrowLeftRight,
    Scale,
    Search,
    RefreshCw
} from 'lucide-react'

interface ReceiptFormRow {
    key: number
    productId: string
    productName: string
    orderedQuantity: number
    previouslyReceived: number
    receivedQuantity: string
    scrapQuantity: string
    notes: string
}

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function GoodsReceiptsPage() {
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<'RECONCILE' | 'RECEIPTS'>('RECONCILE')
    const [receipts, setReceipts] = useState<any[]>([])
    const [purchasesRec, setPurchasesRec] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [truckTrips, setTruckTrips] = useState<any[]>([])
    const [products, setProducts] = useState<any[]>([])
    const [suppliers, setSuppliers] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [branchFilter, setBranchFilter] = useState<string>('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [currentUser, setCurrentUser] = useState<any>(null)

    // New Goods Receipt Modal State
    const [showNewModal, setShowNewModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [mode, setMode] = useState<'LINKED' | 'DIRECT'>('LINKED')
    const [selectedPurchaseId, setSelectedPurchaseId] = useState<string>('')
    const [selectedTruckTripId, setSelectedTruckTripId] = useState<string>('')
    const [weighbridgeTons, setWeighbridgeTons] = useState<string>('')
    const [logisticsCostSDG, setLogisticsCostSDG] = useState<string>('')
    const [warehouseBranchId, setWarehouseBranchId] = useState<string>('')
    const [supplierId, setSupplierId] = useState<string>('')
    const [supplierName, setSupplierName] = useState<string>('')
    const [receivedAt, setReceivedAt] = useState<string>(getTodaySudanStr())
    const [truckPlate, setTruckPlate] = useState('')
    const [driverName, setDriverName] = useState('')
    const [receivedBy, setReceivedBy] = useState('')
    const [notes, setNotes] = useState('')
    const [formRows, setFormRows] = useState<ReceiptFormRow[]>([])

    // Printable receipt modal
    const [printReceipt, setPrintReceipt] = useState<any | null>(null)

    const loadAll = async (bFilter = branchFilter) => {
        setLoading(true)
        try {
            const [grData, prodsData, supData, meData] = await Promise.all([
                fetch(`/api/goods-receipts?branchId=${encodeURIComponent(bFilter)}`, { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/products', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])
            if (grData && !grData.error) {
                setReceipts(Array.isArray(grData.receipts) ? grData.receipts : [])
                setPurchasesRec(Array.isArray(grData.purchasesReconciliation) ? grData.purchasesReconciliation : [])
                setBranches(Array.isArray(grData.branches) ? grData.branches : [])
                setTruckTrips(Array.isArray(grData.truckTrips) ? grData.truckTrips : [])
                setSummary(grData.summary || {})
                if (!warehouseBranchId && Array.isArray(grData.branches) && grData.branches.length > 0) {
                    setWarehouseBranchId(String(meData?.branchId || grData.branches[0].id))
                }
            }
            if (Array.isArray(prodsData)) setProducts(prodsData)
            if (Array.isArray(supData)) setSuppliers(supData)
            if (meData && !meData.error) {
                setCurrentUser(meData)
                if (!receivedBy) setReceivedBy(meData.fullName || meData.username || '')
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll('ALL')
    }, [])

    // Auto-open modal if navigated from /purchases?purchaseId=... OR /logistics?truckTripId=...
    useEffect(() => {
        if (loading) return
        const params = new URLSearchParams(window.location.search)
        const pid = params.get('purchaseId')
        const tid = params.get('truckTripId')
        if (pid && purchasesRec.length > 0) {
            const match = purchasesRec.find(p => String(p.id) === pid)
            if (match) {
                openModalForPurchase(match)
                window.history.replaceState({}, '', '/goods-receipts')
                return
            }
        }
        if (tid && truckTrips.length > 0) {
            const tr = truckTrips.find(t => String(t.id) === tid)
            if (tr) {
                openDirectReceiptModal()
                handleTruckTripChange(String(tr.id))
                window.history.replaceState({}, '', '/goods-receipts')
            }
        }
    }, [loading, purchasesRec, truckTrips])

    const handleTruckTripChange = (tid: string) => {
        setSelectedTruckTripId(tid)
        const tr = truckTrips.find(t => String(t.id) === tid)
        if (!tr) return
        if (tr.plateNumber) setTruckPlate(tr.plateNumber)
        if (tr.driverName) setDriverName(tr.driverName)
        if (tr.destinationBranchId) setWarehouseBranchId(String(tr.destinationBranchId))
        if (tr.weightTons > 0) setWeighbridgeTons(String(tr.weightTons))
        if (tr.totalTripCostSDG > 0) setLogisticsCostSDG(String(tr.totalTripCostSDG))
    }

    const openModalForPurchase = (purchase: any) => {
        setMode('LINKED')
        setSelectedPurchaseId(String(purchase.id))
        setSupplierId(purchase.supplierId ? String(purchase.supplierId) : '')
        setSupplierName(purchase.supplier || '')
        setWarehouseBranchId(String(currentUser?.branchId || purchase.branch?.id || branches[0]?.id || 4))
        setReceivedAt(getTodaySudanStr())
        setTruckPlate('')
        setDriverName('')
        setReceivedBy(currentUser?.fullName || currentUser?.username || '')
        setNotes('')
        setFormRows(
            (purchase.comparisonItems || [])
                .filter((it: any) => it.orderedQuantity > 0)
                .map((it: any, idx: number) => ({
                    key: Date.now() + idx,
                    productId: String(it.productId),
                    productName: it.productName,
                    orderedQuantity: it.orderedQuantity,
                    previouslyReceived: it.receivedQuantity,
                    receivedQuantity: String(Math.max(0, it.remainingQuantity)),
                    scrapQuantity: '0',
                    notes: ''
                }))
        )
        setShowNewModal(true)
    }

    const openDirectReceiptModal = () => {
        setMode('DIRECT')
        setSelectedPurchaseId('')
        setSupplierId('')
        setSupplierName('')
        setWarehouseBranchId(String(currentUser?.branchId || branches[0]?.id || 4))
        setReceivedAt(getTodaySudanStr())
        setTruckPlate('')
        setDriverName('')
        setReceivedBy(currentUser?.fullName || currentUser?.username || '')
        setNotes('')
        setFormRows([
            {
                key: Date.now(),
                productId: '',
                productName: '',
                orderedQuantity: 0,
                previouslyReceived: 0,
                receivedQuantity: '',
                scrapQuantity: '0',
                notes: ''
            }
        ])
        setShowNewModal(true)
    }

    const handlePurchaseDropdownChange = (pid: string) => {
        setSelectedPurchaseId(pid)
        const match = purchasesRec.find(p => String(p.id) === pid)
        if (!match) {
            setFormRows([])
            return
        }
        setSupplierId(match.supplierId ? String(match.supplierId) : '')
        setSupplierName(match.supplier || '')
        setFormRows(
            (match.comparisonItems || [])
                .filter((it: any) => it.orderedQuantity > 0)
                .map((it: any, idx: number) => ({
                    key: Date.now() + idx,
                    productId: String(it.productId),
                    productName: it.productName,
                    orderedQuantity: it.orderedQuantity,
                    previouslyReceived: it.receivedQuantity,
                    receivedQuantity: String(Math.max(0, it.remainingQuantity)),
                    scrapQuantity: '0',
                    notes: ''
                }))
        )
    }

    const addExtraRow = () => {
        setFormRows(prev => [
            ...prev,
            {
                key: Date.now() + Math.floor(Math.random() * 1000),
                productId: '',
                productName: '',
                orderedQuantity: 0,
                previouslyReceived: 0,
                receivedQuantity: '',
                scrapQuantity: '0',
                notes: ''
            }
        ])
    }

    const updateFormRow = (key: number, field: keyof ReceiptFormRow, value: string) => {
        setFormRows(prev =>
            prev.map(r => {
                if (r.key !== key) return r
                if (field === 'productId') {
                    const p = products.find(pr => String(pr.id) === value)
                    return { ...r, productId: value, productName: p?.name || '' }
                }
                return { ...r, [field]: value }
            })
        )
    }

    const removeFormRow = (key: number) => {
        setFormRows(prev => prev.filter(r => r.key !== key))
    }

    // Live variance, scrap, tonnage & landed cost preview inside modal
    const modalPreview = useMemo(() => {
        let totalOrdered = 0
        let totalThisReceive = 0
        let totalThisScrap = 0
        let totalAfter = 0
        let hasShortage = false
        let hasOverage = false
        let totalKg = 0
        for (const r of formRows) {
            const qty = Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0)
            const scrap = Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0)
            totalOrdered += r.orderedQuantity
            totalThisReceive += qty
            totalThisScrap += scrap
            const cumulative = r.previouslyReceived + qty
            totalAfter += cumulative
            if (mode === 'LINKED') {
                if (cumulative > r.orderedQuantity) hasOverage = true
                else if (cumulative < r.orderedQuantity) hasShortage = true
            }
            const pObj = products.find(pr => String(pr.id) === String(r.productId))
            const unitKg = getUnitWeightKg(pObj)
            if (unitKg > 0 && qty + scrap > 0) totalKg += unitKg * (qty + scrap)
        }
        const calculatedTons = Number((totalKg / 1000).toFixed(3))
        const wbTons = Math.max(0, parseFloat(weighbridgeTons || '0') || 0)
        const scaleDiffTons = wbTons > 0 && calculatedTons > 0 ? Number((wbTons - calculatedTons).toFixed(3)) : 0
        const logCost = Math.max(0, parseFloat(logisticsCostSDG || '0') || 0)
        const effectiveTons = wbTons > 0 ? wbTons : calculatedTons
        const landedCostPerTon = effectiveTons > 0 && logCost > 0 ? Math.round(logCost / effectiveTons) : 0
        return {
            totalOrdered,
            totalThisReceive,
            totalThisScrap,
            totalAfter,
            hasShortage,
            hasOverage,
            calculatedTons,
            wbTons,
            scaleDiffTons,
            logCost,
            landedCostPerTon
        }
    }, [formRows, mode, products, weighbridgeTons, logisticsCostSDG])

    const handleSubmitReceipt = async (e: React.FormEvent) => {
        e.preventDefault()
        const payloadItems = formRows
            .filter(r => {
                if (!r.productId) return false
                const rec = Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0)
                const scr = Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0)
                return rec > 0 || scr > 0
            })
            .map(r => ({
                productId: parseInt(r.productId, 10),
                orderedQuantity: mode === 'LINKED' ? r.orderedQuantity : 0,
                receivedQuantity: Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0),
                scrapQuantity: Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0),
                notes: r.notes.trim() || null
            }))

        if (payloadItems.length === 0) {
            return alert('يرجى إدخال كمية مستلمة (سليمة أو إسكراب) أكبر من صفر لصنف واحد على الأقل')
        }
        if (!warehouseBranchId) {
            return alert('يرجى اختيار المخزن المستلم')
        }

        setSaving(true)
        try {
            const supObj = suppliers.find(s => String(s.id) === supplierId)
            const res = await fetch('/api/goods-receipts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    purchaseId: mode === 'LINKED' && selectedPurchaseId ? parseInt(selectedPurchaseId, 10) : null,
                    truckTripId: selectedTruckTripId ? parseInt(selectedTruckTripId, 10) : null,
                    weighbridgeTons: parseFloat(weighbridgeTons || '0') || 0,
                    logisticsCostSDG: parseFloat(logisticsCostSDG || '0') || 0,
                    warehouseBranchId: parseInt(warehouseBranchId, 10),
                    supplierId: supplierId ? parseInt(supplierId, 10) : null,
                    supplierName: supObj?.name || supplierName.trim() || null,
                    receivedAt,
                    truckPlate,
                    driverName,
                    receivedBy,
                    notes,
                    items: payloadItems
                })
            })

            const data = await res.json()
            if (res.ok) {
                setShowNewModal(false)
                await loadAll(branchFilter)
                const wacMsg =
                    Array.isArray(data.wacUpdates) && data.wacUpdates.length > 0
                        ? `\n\nتم تحديث متوسط التكلفة المرجح (WAC) تلقائياً لـ ${data.wacUpdates.length} صنف.`
                        : ''
                alert(
                    `تم اعتماد سند الوارد المستلم #${data.receiptNumber} وإضافة الكميات الفعلية إلى مخزن (${data.warehouseBranch?.name || ''}) بنجاح!${wacMsg}`
                )
            } else {
                alert(data.error || 'فشل تسجيل الوارد المستلم')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteReceipt = async (r: any) => {
        if (
            !confirm(
                `هل أنت متأكد من حذف سند الوارد المستلم #${r.receiptNumber}؟\nسيتم خصم الكميات المستلمة منه من مخزن (${r.warehouseBranch?.name || ''}) وإعادة تحديث مقارنة فاتورة المشتريات.`
            )
        ) {
            return
        }
        try {
            const res = await fetch(`/api/goods-receipts/${r.id}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) {
                loadAll(branchFilter)
            } else {
                alert(data.error || 'فشل الحذف')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        }
    }

    const filteredPurchases = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return purchasesRec
        return purchasesRec.filter(
            p =>
                String(p.invoiceNumber || p.id).toLowerCase().includes(q) ||
                (p.supplier || '').toLowerCase().includes(q) ||
                (p.comparisonItems || []).some((it: any) => (it.productName || '').toLowerCase().includes(q))
        )
    }, [purchasesRec, searchQuery])

    const filteredReceipts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return receipts
        return receipts.filter(
            r =>
                String(r.receiptNumber).includes(q) ||
                (r.supplierName || '').toLowerCase().includes(q) ||
                (r.warehouseBranch?.name || '').toLowerCase().includes(q) ||
                (r.truckPlate || '').toLowerCase().includes(q) ||
                (r.items || []).some((it: any) => (it.productName || '').toLowerCase().includes(q))
        )
    }, [receipts, searchQuery])

    return (
        <main className="min-h-screen bg-[#f6f8fa] font-sans pb-16 print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto p-4 md:p-6 max-w-7xl space-y-6 animate-fade-in print:hidden">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-black text-slate-800 flex items-center gap-2.5">
                            <ClipboardCheck className="text-emerald-600" size={32} />
                            الوارد المستلم ومقارنة المشتريات
                        </h1>
                        <p className="text-slate-500 font-medium text-sm mt-1">
                            المرجع المعتمد لدخول البضاعة الفعلية وأعدادها في المخازن — مع مقارنة فورية لكل صنف مع فاتورة المشتريات لكشف العجز أو الزيادة.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Link href="/purchases">
                            <Button variant="outline" className="text-xs font-black border-slate-300 text-slate-700 bg-white flex items-center gap-1.5">
                                <Package size={15} className="text-purple-600" />
                                <span>فواتير المشتريات</span>
                            </Button>
                        </Link>
                        <Link href="/transfers">
                            <Button variant="outline" className="text-xs font-black border-slate-300 text-slate-700 bg-white flex items-center gap-1.5">
                                <ArrowLeftRight size={15} className="text-indigo-600" />
                                <span>التحويل بين المخازن</span>
                            </Button>
                        </Link>
                        <Button
                            onClick={openDirectReceiptModal}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-md"
                        >
                            <Plus size={17} />
                            <span>تسجيل وارد مستلم جديد</span>
                        </Button>
                    </div>
                </div>

                {/* KPI Summary Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-4 bg-white border border-slate-200 rounded-2xl">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-slate-500">سندات الوارد المعتمدة</span>
                            <ClipboardCheck size={18} className="text-emerald-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-slate-900">
                            {(summary.totalReceipts || 0).toLocaleString()}
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700 font-mono">
                            إجمالي القطع المستلمة: {(summary.totalReceivedUnits || 0).toLocaleString()}
                        </span>
                    </Card>

                    <Card className="p-4 bg-white border border-amber-200 bg-amber-50/30 rounded-2xl">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-amber-800">مشتريات بانتظار / استلام جزئي</span>
                            <Clock size={18} className="text-amber-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-amber-900">
                            {((summary.pendingPurchasesCount || 0) + (summary.partialPurchasesCount || 0)).toLocaleString()}
                        </div>
                        <span className="text-[11px] font-bold text-amber-700">
                            بانتظار: {summary.pendingPurchasesCount || 0} | جزئي: {summary.partialPurchasesCount || 0}
                        </span>
                    </Card>

                    <Card className="p-4 bg-white border border-emerald-200 bg-emerald-50/30 rounded-2xl">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-emerald-800">فواتير مطابقة 100%</span>
                            <CheckCircle2 size={18} className="text-emerald-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-emerald-800">
                            {(summary.matchedPurchasesCount || 0).toLocaleString()}
                        </div>
                        <span className="text-[11px] font-bold text-emerald-700">المستلم يطابق فاتورة المصنع تماماً</span>
                    </Card>

                    <Card className="p-4 bg-white border border-rose-200 bg-rose-50/30 rounded-2xl">
                        <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-rose-800">فروقات وإجمالي الإسكراب</span>
                            <AlertTriangle size={18} className="text-rose-600" />
                        </div>
                        <div className="text-2xl font-black font-mono text-rose-700">
                            {(summary.variancePurchasesCount || 0).toLocaleString()} <span className="text-xs font-sans">فاتورة</span>
                        </div>
                        <span className="text-[11px] font-black text-rose-700">
                            إجمالي الإسكراب / التالف: {(summary.totalScrapUnits || 0).toLocaleString()} قطعة
                        </span>
                    </Card>
                </div>

                {/* Tabs + Search + Branch Filter */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-xs">
                    <div className="flex gap-1.5 bg-slate-100 p-1 rounded-xl self-start">
                        <button
                            type="button"
                            onClick={() => setActiveTab('RECONCILE')}
                            className={`px-4 py-2 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                activeTab === 'RECONCILE' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Scale size={14} />
                            <span>مقارنة المشتريات مع الوارد ({purchasesRec.length})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('RECEIPTS')}
                            className={`px-4 py-2 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                                activeTab === 'RECEIPTS' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <ClipboardCheck size={14} />
                            <span>سجل فواتير الوارد المستلم ({receipts.length})</span>
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[200px]">
                            <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="بحث برقم الفاتورة، المورد، الصنف، أو رقم العربة..."
                                className="w-full pr-9 pl-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none focus:border-emerald-500"
                            />
                        </div>

                        {activeTab === 'RECEIPTS' && branches.length > 0 && (
                            <select
                                value={branchFilter}
                                onChange={(e) => {
                                    setBranchFilter(e.target.value)
                                    loadAll(e.target.value)
                                }}
                                className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 outline-none"
                            >
                                <option value="ALL">كل المخازن</option>
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                        )}

                        <button
                            type="button"
                            onClick={() => loadAll(branchFilter)}
                            className="p-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
                            title="تحديث"
                        >
                            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* Main Content */}
                {loading ? (
                    <div className="py-20 text-center text-slate-400 font-bold flex flex-col items-center gap-3">
                        <Loader2 className="animate-spin text-emerald-600" size={40} />
                        <span>جاري تحميل بيانات الوارد المستلم والمقارنات...</span>
                    </div>
                ) : activeTab === 'RECONCILE' ? (
                    filteredPurchases.length === 0 ? (
                        <Card className="p-12 text-center bg-white border border-slate-200 rounded-2xl space-y-3">
                            <Scale size={48} className="mx-auto text-slate-300" />
                            <p className="text-slate-600 font-black">لا توجد فواتير مشتريات للمقارنة حالياً</p>
                            <p className="text-xs text-slate-400 font-bold">
                                يمكنك تسجيل فاتورة مشتريات من المصنع أولاً، أو تسجيل «وارد مستلم مباشر» للمخزن مباشرة بالزر بالأعلى.
                            </p>
                            <div className="flex justify-center gap-2 pt-2">
                                <Link href="/purchases/new">
                                    <Button className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-black">
                                        + فاتورة مشتريات جديدة
                                    </Button>
                                </Link>
                                <Button onClick={openDirectReceiptModal} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black">
                                    + تسجيل وارد مباشر للمخزن
                                </Button>
                            </div>
                        </Card>
                    ) : (
                        <div className="space-y-4">
                            {filteredPurchases.map(p => (
                                <Card key={p.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden p-0 shadow-xs">
                                    <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                                        <div className="space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono font-black text-sm text-purple-800 bg-purple-100 border border-purple-200 px-2.5 py-0.5 rounded-lg">
                                                    فاتورة مشتريات #{p.invoiceNumber || p.id}
                                                </span>
                                                <span className="font-black text-slate-900">{p.supplier || 'مورد عام'}</span>
                                                <span className="text-xs text-slate-500 font-mono">
                                                    • {new Date(p.createdAt).toLocaleDateString('ar-SD')}
                                                </span>
                                                {p.receiptStatus === 'RECEIVED' ? (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                                                        مطابق 100% ({p.receivedTotalQty}/{p.orderedTotalQty})
                                                    </span>
                                                ) : p.receiptStatus === 'VARIANCE' ? (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                                        يوجد فرق ({p.receivedTotalQty}/{p.orderedTotalQty})
                                                    </span>
                                                ) : p.receiptStatus === 'PARTIAL' ? (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-100 text-blue-800 border border-blue-300">
                                                        استلام جزئي ({p.receivedTotalQty}/{p.orderedTotalQty})
                                                    </span>
                                                ) : (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                                                        لم يُستلم بالمخزن بعد (0/{p.orderedTotalQty})
                                                    </span>
                                                )}
                                            </div>
                                            {p.goodsReceipts && p.goodsReceipts.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 font-bold">
                                                    <span>سندات الوارد المرتبطة:</span>
                                                    {p.goodsReceipts.map((gr: any) => (
                                                        <span key={gr.id} className="bg-white border border-slate-200 px-2 py-0.5 rounded-md font-mono">
                                                            GR-#{gr.receiptNumber} ({gr.warehouseBranch?.name})
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        <Button
                                            onClick={() => openModalForPurchase(p)}
                                            size="sm"
                                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5"
                                        >
                                            <Plus size={15} />
                                            <span>{p.receiptsCount > 0 ? 'استلام دفعة / وارد إضافي' : 'تسجيل الوارد المستلم لهذه الفاتورة'}</span>
                                        </Button>
                                    </div>

                                    {/* Per-Item Side-by-Side Comparison Table */}
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-right text-xs border-collapse">
                                            <thead>
                                                <tr className="bg-white text-slate-500 border-b border-slate-200 font-black">
                                                    <th className="p-3">الصنف</th>
                                                    <th className="p-3 text-center">الكمية بفاتورة المشتريات</th>
                                                    <th className="p-3 text-center">السليم بالمخزن (المعتمد)</th>
                                                    <th className="p-3 text-center">الإسكراب / التالف</th>
                                                    <th className="p-3 text-center">الفرق (عجز / زيادة)</th>
                                                    <th className="p-3 text-center">نتيجة المقارنة</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 font-bold">
                                                {(p.comparisonItems || []).map((it: any, idx: number) => (
                                                    <tr key={idx} className={it.scrapQuantity > 0 || it.status === 'OVERAGE' || it.status === 'EXTRA' ? 'bg-rose-50/40' : it.status === 'SHORTAGE' ? 'bg-amber-50/40' : ''}>
                                                        <td className="p-3 font-black text-slate-900">{it.productName}</td>
                                                        <td className="p-3 text-center font-mono text-slate-700">{it.orderedQuantity.toLocaleString()}</td>
                                                        <td className="p-3 text-center font-mono font-black text-emerald-700">{it.receivedQuantity.toLocaleString()}</td>
                                                        <td className="p-3 text-center font-mono font-black">
                                                            {(it.scrapQuantity || 0) > 0 ? (
                                                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px]">
                                                                    {it.scrapQuantity.toLocaleString()} إسكراب
                                                                </span>
                                                            ) : (
                                                                <span className="text-slate-400">0</span>
                                                            )}
                                                        </td>
                                                        <td className="p-3 text-center font-mono font-black">
                                                            {it.variance === 0 ? (
                                                                <span className="text-emerald-700">0</span>
                                                            ) : it.variance > 0 ? (
                                                                <span className="text-rose-700">+{it.variance.toLocaleString()} (زيادة)</span>
                                                            ) : (
                                                                <span className="text-amber-700">{it.variance.toLocaleString()} (عجز)</span>
                                                            )}
                                                        </td>
                                                        <td className="p-3 text-center">
                                                            {it.status === 'MATCHED' && (
                                                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black">مطابق</span>
                                                            )}
                                                            {it.status === 'PENDING' && (
                                                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-black">لم يُستلم</span>
                                                            )}
                                                            {it.status === 'SHORTAGE' && (
                                                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-black">عجز {Math.abs(it.variance)} قطعة</span>
                                                            )}
                                                            {it.status === 'OVERAGE' && (
                                                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-black">زيادة +{it.variance} قطعة</span>
                                                            )}
                                                            {it.status === 'EXTRA' && (
                                                                <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[11px] font-black">صنف إضافي غير موجود بالفاتورة</span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )
                ) : (
                    /* Confirmed Goods Receipts Table */
                    <Card className="bg-white border border-slate-200 rounded-2xl overflow-hidden p-0 shadow-xs">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-black">
                                        <th className="p-3.5">رقم السند</th>
                                        <th className="p-3.5">تاريخ الاستلام</th>
                                        <th className="p-3.5">المخزن المستلم</th>
                                        <th className="p-3.5">فاتورة المشتريات / المورد</th>
                                        <th className="p-3.5">العربة / المستلم</th>
                                        <th className="p-3.5">الأصناف المستلمة (معتمد بالمخزن)</th>
                                        <th className="p-3.5 text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {filteredReceipts.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="p-12 text-center text-slate-400">
                                                لا توجد سندات وارد مستلم مسجلة حتى الآن.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredReceipts.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50/80">
                                                <td className="p-3.5 font-mono font-black text-emerald-800">GR-#{r.receiptNumber}</td>
                                                <td className="p-3.5 font-mono text-slate-600">
                                                    {new Date(r.receivedAt).toLocaleDateString('ar-SD')}
                                                </td>
                                                <td className="p-3.5">
                                                    <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-lg text-[11px] font-black">
                                                        <Building2 size={12} />
                                                        {r.warehouseBranch?.name || 'المخزن'}
                                                    </span>
                                                </td>
                                                <td className="p-3.5">
                                                    {r.purchase ? (
                                                        <div>
                                                            <span className="text-purple-800 font-black">
                                                                فاتورة مشتريات #{r.purchase.invoiceNumber || r.purchase.id}
                                                            </span>
                                                            <span className="block text-[11px] text-slate-500">{r.supplierName || r.purchase.supplier}</span>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            <span className="text-slate-700 font-black">وارد مباشر للمخزن</span>
                                                            {r.supplierName && <span className="block text-[11px] text-slate-500">{r.supplierName}</span>}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3.5 text-slate-600">
                                                    {r.truckPlate && (
                                                        <div className="flex items-center gap-1 text-[11px] font-mono">
                                                            <Truck size={12} className="text-blue-600" />
                                                            <span>{r.truckPlate}</span>
                                                            {r.truckTrip && (
                                                                <span className="bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded text-[9px] font-black">
                                                                    رحلة #{r.truckTrip.tripNumber}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                    {r.driverName && <div className="text-[10px]">السائق: {r.driverName}</div>}
                                                    {r.receivedBy && <div className="text-[10px] text-emerald-700">المستلم: {r.receivedBy}</div>}
                                                    {(r.calculatedWeightTons > 0 || r.weighbridgeTons > 0) && (
                                                        <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-mono">
                                                            {r.calculatedWeightTons > 0 && (
                                                                <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                                                                    حسابي: {Number(r.calculatedWeightTons).toFixed(3)} طن
                                                                </span>
                                                            )}
                                                            {r.weighbridgeTons > 0 && (
                                                                <span className="bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                                                                    ميزان: {Number(r.weighbridgeTons).toFixed(3)} طن
                                                                </span>
                                                            )}
                                                            {r.landedCostPerTonSDG > 0 && (
                                                                <span className="bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-black">
                                                                    ترحيل/طن: {Number(r.landedCostPerTonSDG).toLocaleString()} ج.س
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="p-3.5">
                                                    <div className="flex flex-col gap-1 max-w-[280px]">
                                                        {(r.items || []).map((it: any) => (
                                                            <div key={it.id} className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] flex items-center justify-between gap-2">
                                                                <span className="font-black text-slate-800">{it.productName}</span>
                                                                <div className="flex items-center gap-1 font-mono shrink-0">
                                                                    <span className="text-emerald-700 font-black">+{it.receivedQuantity} سليم</span>
                                                                    {(it.scrapQuantity || 0) > 0 && (
                                                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-black">
                                                                            {it.scrapQuantity} إسكراب
                                                                        </span>
                                                                    )}
                                                                    {r.purchaseId && it.variance !== 0 && (
                                                                        <span className={`text-[10px] px-1 rounded ${it.variance > 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                                                                            ({it.variance > 0 ? `+${it.variance}` : it.variance})
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="p-3.5 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setPrintReceipt(r)
                                                                setTimeout(() => window.print(), 250)
                                                            }}
                                                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                            title="طباعة سند الوارد المستلم"
                                                        >
                                                            <Printer size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteReceipt(r)}
                                                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                                                            title="حذف السند وعكس المخزون"
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>

            {/* New Goods Receipt Modal */}
            {showNewModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
                    <Card className="w-full max-w-4xl bg-white rounded-xl p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
                        <div className="flex justify-between items-center border-b pb-3">
                            <div>
                                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                                    <ClipboardCheck className="text-emerald-600" size={24} />
                                    اعتماد فاتورة الوارد المستلم بالمخزن
                                </h3>
                                <p className="text-xs font-bold text-slate-500 mt-0.5">
                                    الكميات المُدخلة هنا هي المعتمدة فعلياً وتُضاف مباشرة إلى رصيد المخزن المحدد.
                                </p>
                            </div>
                            <button onClick={() => setShowNewModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmitReceipt} className="space-y-4">
                            {/* Mode Toggle: Linked to Purchase vs Direct */}
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setMode('LINKED')}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        mode === 'LINKED' ? 'bg-purple-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    ربط ومقارنة مع فاتورة مشتريات
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMode('DIRECT')
                                        setSelectedPurchaseId('')
                                        if (formRows.length === 0) addExtraRow()
                                    }}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        mode === 'DIRECT' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    وارد مباشر للمخزن (بدون فاتورة مشتريات)
                                </button>
                            </div>

                            {/* Purchase or Supplier + Warehouse Branch + Date */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {mode === 'LINKED' ? (
                                    <div>
                                        <label className="block text-xs font-black text-slate-700 mb-1">فاتورة المشتريات للمقارنة *</label>
                                        <select
                                            value={selectedPurchaseId}
                                            onChange={(e) => handlePurchaseDropdownChange(e.target.value)}
                                            required
                                            className="w-full h-10 border border-purple-300 rounded-xl px-2.5 bg-purple-50/40 text-xs font-black outline-none"
                                        >
                                            <option value="">-- اختر فاتورة المشتريات --</option>
                                            {purchasesRec.map(p => (
                                                <option key={p.id} value={p.id}>
                                                    #{p.invoiceNumber || p.id} — {p.supplier} ({p.receivedTotalQty}/{p.orderedTotalQty})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                ) : (
                                    <div>
                                        <label className="block text-xs font-black text-slate-700 mb-1">المورد / المصنع (اختياري)</label>
                                        <select
                                            value={supplierId}
                                            onChange={(e) => {
                                                setSupplierId(e.target.value)
                                                const s = suppliers.find(x => String(x.id) === e.target.value)
                                                setSupplierName(s?.name || '')
                                            }}
                                            className="w-full h-10 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
                                        >
                                            <option value="">-- المصنع السوداني الماليزي / مورد عام --</option>
                                            {suppliers.map(s => (
                                                <option key={s.id} value={s.id}>{s.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-black text-slate-700 mb-1">المخزن المستلم للبضاعة *</label>
                                    <select
                                        value={warehouseBranchId}
                                        onChange={(e) => setWarehouseBranchId(e.target.value)}
                                        required
                                        className="w-full h-10 border-2 border-emerald-400 rounded-xl px-2.5 bg-emerald-50/40 text-xs font-black outline-none text-emerald-950"
                                    >
                                        {branches.map(b => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-700 mb-1">تاريخ الاستلام الفعلي *</label>
                                    <Input
                                        type="date"
                                        value={receivedAt}
                                        onChange={(e) => setReceivedAt(e.target.value)}
                                        required
                                        className="h-10 text-xs font-bold font-mono"
                                    />
                                </div>
                            </div>

                            {/* Linked Truck Trip + Weighbridge & Landed Cost Panel */}
                            <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-3.5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                                        <Truck size={15} className="text-amber-700" />
                                        ربط برحلة عربة ومطابقة الميزان وتكلفة الترحيل (Landed Cost)
                                    </span>
                                    {modalPreview.calculatedTons > 0 && (
                                        <span className="text-[11px] font-black font-mono bg-white border border-amber-300 text-amber-900 px-2.5 py-0.5 rounded-full">
                                            الوزن الحسابي للأصناف: {modalPreview.calculatedTons.toFixed(3)} طن
                                        </span>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">رحلة العربة (من صفحة العربات)</label>
                                        <select
                                            value={selectedTruckTripId}
                                            onChange={(e) => handleTruckTripChange(e.target.value)}
                                            className="w-full h-9 border border-amber-300 rounded-xl px-2 bg-white text-xs font-bold outline-none"
                                        >
                                            <option value="">-- بدون ربط برحلة عربة --</option>
                                            {truckTrips.map(tr => (
                                                <option key={tr.id} value={tr.id}>
                                                    رحلة #{tr.tripNumber} — {tr.plateNumber} ({tr.driverName}){tr.totalTripCostSDG > 0 ? ` — ${tr.totalTripCostSDG.toLocaleString()} ج.س` : ''}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">وزن الميزان الفعلي (طن)</label>
                                        <Input
                                            type="number"
                                            step="0.001"
                                            value={weighbridgeTons}
                                            onChange={(e) => setWeighbridgeTons(e.target.value)}
                                            placeholder="مثال: 32.500"
                                            className="h-9 text-xs font-mono font-bold bg-white"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">تكلفة الترحيل والمصاريف (ج.س)</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={logisticsCostSDG}
                                            onChange={(e) => setLogisticsCostSDG(e.target.value)}
                                            placeholder="تُجلب تلقائياً من العربة"
                                            className="h-9 text-xs font-mono font-bold bg-white"
                                        />
                                    </div>
                                </div>
                                {(modalPreview.landedCostPerTon > 0 || modalPreview.scaleDiffTons !== 0) && (
                                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-black font-mono">
                                        {modalPreview.landedCostPerTon > 0 && (
                                            <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-lg">
                                                تكلفة الترحيل الحقيقية للطن: {modalPreview.landedCostPerTon.toLocaleString()} ج.س / طن
                                            </span>
                                        )}
                                        {modalPreview.scaleDiffTons !== 0 && (
                                            <span className={`px-2.5 py-1 rounded-lg border ${
                                                Math.abs(modalPreview.scaleDiffTons) >= 0.05
                                                    ? 'bg-rose-100 text-rose-900 border-rose-300'
                                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                            }`}>
                                                فرق الميزان عن الحسابي: {modalPreview.scaleDiffTons > 0 ? `+${modalPreview.scaleDiffTons}` : modalPreview.scaleDiffTons} طن
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Truck / Driver / Receiver Metadata */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم العربة (اختياري)</label>
                                    <Input value={truckPlate} onChange={(e) => setTruckPlate(e.target.value)} placeholder="مثال: خ 4821" className="h-9 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم السائق (اختياري)</label>
                                    <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="اسم السائق..." className="h-9 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">أمين المخزن / المستلم</label>
                                    <Input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="اسم المستلم بالمخزن..." className="h-9 text-xs font-bold" />
                                </div>
                            </div>

                            {/* Items Table */}
                            <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                <div className="bg-slate-100 px-3.5 py-2 flex items-center justify-between border-b border-slate-200">
                                    <span className="text-xs font-black text-slate-800">أصناف الوارد المستلم والكميات الفعلية المعدودة:</span>
                                    <button
                                        type="button"
                                        onClick={addExtraRow}
                                        className="text-[11px] font-black text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-50 px-2.5 py-1 rounded-lg flex items-center gap-1"
                                    >
                                        <Plus size={13} />
                                        <span>إضافة صنف {mode === 'LINKED' ? 'إضافي' : ''}</span>
                                    </button>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-black">
                                                <th className="p-2.5">الصنف</th>
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">بالمشتريات</th>}
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">استُلم سابقاً</th>}
                                                <th className="p-2.5 text-center w-28">السليم للمخزن *</th>
                                                <th className="p-2.5 text-center w-24 text-rose-700">إسكراب / تالف</th>
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">الفرق</th>}
                                                <th className="p-2.5 w-32">ملاحظة</th>
                                                <th className="p-2.5 w-10"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {formRows.map(row => {
                                                const qty = Math.max(0, parseInt(row.receivedQuantity || '0', 10) || 0)
                                                const scrapQty = Math.max(0, parseInt(row.scrapQuantity || '0', 10) || 0)
                                                const cumDiff = row.previouslyReceived + qty - row.orderedQuantity
                                                return (
                                                    <tr key={row.key} className={scrapQty > 0 ? 'bg-rose-50/40' : ''}>
                                                        <td className="p-2">
                                                            {row.orderedQuantity > 0 ? (
                                                                <span className="font-black text-slate-900">{row.productName}</span>
                                                            ) : (
                                                                <select
                                                                    value={row.productId}
                                                                    onChange={(e) => updateFormRow(row.key, 'productId', e.target.value)}
                                                                    className="w-full h-9 border border-slate-300 rounded-lg px-2 text-xs font-bold bg-white outline-none"
                                                                >
                                                                    <option value="">-- اختر الصنف --</option>
                                                                    {products.map(pr => (
                                                                        <option key={pr.id} value={pr.id}>
                                                                            {pr.name}{pr.thickness ? ` (${pr.thickness}مم)` : ''}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                        </td>
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono font-bold text-slate-700">
                                                                {row.orderedQuantity}
                                                            </td>
                                                        )}
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono text-slate-500">
                                                                {row.previouslyReceived}
                                                            </td>
                                                        )}
                                                        <td className="p-2">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={row.receivedQuantity}
                                                                onChange={(e) => updateFormRow(row.key, 'receivedQuantity', e.target.value)}
                                                                className="w-full h-9 text-center font-mono font-black text-emerald-800 bg-emerald-50/50 border-2 border-emerald-400 rounded-lg outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        <td className="p-2">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={row.scrapQuantity}
                                                                onChange={(e) => updateFormRow(row.key, 'scrapQuantity', e.target.value)}
                                                                placeholder="0"
                                                                className="w-full h-9 text-center font-mono font-black text-rose-800 bg-rose-50/50 border-2 border-rose-300 rounded-lg outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono font-black">
                                                                {cumDiff === 0 ? (
                                                                    <span className="text-emerald-700">مطابق </span>
                                                                ) : cumDiff > 0 ? (
                                                                    <span className="text-rose-700">+{cumDiff} زيادة</span>
                                                                ) : (
                                                                    <span className="text-amber-700">{cumDiff} عجز</span>
                                                                )}
                                                            </td>
                                                        )}
                                                        <td className="p-2">
                                                            <input
                                                                type="text"
                                                                value={row.notes}
                                                                onChange={(e) => updateFormRow(row.key, 'notes', e.target.value)}
                                                                placeholder="ملاحظة..."
                                                                className="w-full h-9 px-2 border border-slate-200 rounded-lg text-xs font-bold outline-none"
                                                            />
                                                        </td>
                                                        <td className="p-2 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeFormRow(row.key)}
                                                                className="text-rose-500 hover:bg-rose-50 p-1 rounded"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Live Comparison Summary Banner */}
                            {mode === 'LINKED' && selectedPurchaseId && (
                                <div
                                    className={`p-3 rounded-xl border text-xs font-black flex flex-wrap items-center justify-between gap-2 ${
                                        modalPreview.hasOverage
                                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                                            : modalPreview.hasShortage
                                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    }`}
                                >
                                    <span>
                                        {modalPreview.hasOverage
                                            ? 'تنبيه: الكمية المستلمة تتجاوز فاتورة المشتريات في بعض الأصناف (سيُعتمد المستلم الفعلي فقط بالمخزن وتُوثق الزيادة).'
                                            : modalPreview.hasShortage
                                            ? 'تنبيه: الكمية المستلمة أقل من فاتورة المشتريات (سيُعتمد المستلم الفعلي فقط بالمخزن وتُقيد الحالة كاستلام جزئي / عجز).'
                                            : 'ممتاز! الكميات المستلمة مطابقة تماماً لفاتورة المشتريات.'}
                                    </span>
                                    <span className="font-mono">
                                        سليم للمخزن: +{modalPreview.totalThisReceive.toLocaleString()} قطعة
                                        {modalPreview.totalThisScrap > 0 && ` | إسكراب (لا يدخل المخزن): ${modalPreview.totalThisScrap.toLocaleString()}`}
                                    </span>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات الاستلام والتفريغ</label>
                                <Input
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="أي ملاحظات حول حالة البضاعة أو العجز أو التالف..."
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
                                    disabled={saving || (modalPreview.totalThisReceive <= 0 && modalPreview.totalThisScrap <= 0)}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                >
                                    {saving
                                        ? 'جاري الاعتماد...'
                                        : `اعتماد فاتورة الاستلام (+${modalPreview.totalThisReceive} سليم${modalPreview.totalThisScrap > 0 ? ` | ${modalPreview.totalThisScrap} إسكراب` : ''})`}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Printable A4 Goods Receipt Voucher */}
            {printReceipt && (
                <div className="hidden print:block p-8 font-sans max-w-3xl mx-auto text-slate-900" dir="rtl">
                    <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                        <h1 className="text-2xl font-black">المصنع السوداني الماليزي</h1>
                        <p className="text-sm font-bold text-slate-700 mt-1">
                            سند وارد مستلم بالمخزن (معتمد للمخزون) — {printReceipt.warehouseBranch?.name}
                        </p>
                        <div className="flex justify-between text-xs font-bold mt-3 pt-2 border-t border-slate-300">
                            <span>رقم السند: <strong className="font-mono">GR-#{printReceipt.receiptNumber}</strong></span>
                            <span>التاريخ: <strong className="font-mono">{new Date(printReceipt.receivedAt).toLocaleDateString('ar-SD')}</strong></span>
                            <span>
                                {printReceipt.purchase
                                    ? `فاتورة مشتريات #${printReceipt.purchase.invoiceNumber || printReceipt.purchase.id}`
                                    : 'وارد مباشر للمخزن'}
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs font-bold mb-4 bg-slate-50 p-3 rounded-lg border border-slate-300">
                        <div>المورد: {printReceipt.supplierName || '-'}</div>
                        <div>رقم العربة: {printReceipt.truckPlate || '-'}</div>
                        <div>السائق / المستلم: {printReceipt.driverName || '-'} / {printReceipt.receivedBy || '-'}</div>
                    </div>

                    <table className="w-full text-right border-collapse border border-slate-800 text-xs mb-6">
                        <thead>
                            <tr className="bg-slate-900 text-white">
                                <th className="p-2 border border-slate-700">#</th>
                                <th className="p-2 border border-slate-700">الصنف</th>
                                <th className="p-2 border border-slate-700 text-center">بفاتورة المشتريات</th>
                                <th className="p-2 border border-slate-700 text-center">السليم للمخزن</th>
                                <th className="p-2 border border-slate-700 text-center">الإسكراب / التالف</th>
                                <th className="p-2 border border-slate-700 text-center">الفرق</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(printReceipt.items || []).map((it: any, idx: number) => (
                                <tr key={it.id} className="border-b border-slate-300">
                                    <td className="p-2 border border-slate-300 font-mono">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{it.productName}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono">{it.orderedQuantity || '-'}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-black">{it.receivedQuantity}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-black text-rose-700">{it.scrapQuantity || 0}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-bold">
                                        {printReceipt.purchaseId ? (it.variance === 0 ? 'مطابق' : it.variance > 0 ? `+${it.variance}` : it.variance) : '-'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="grid grid-cols-3 gap-4 text-center text-xs font-bold pt-6">
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع أمين المخزن المستلم</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع السائق / الناقل</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">اعتماد المحاسب / الإدارة</div>
                    </div>
                </div>
            )}
        </main>
    )
}
