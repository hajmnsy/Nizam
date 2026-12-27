'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Cog,
    Layers,
    Play,
    CheckCircle2,
    XCircle,
    Plus,
    RefreshCw,
    Search,
    Trash2,
    Loader2,
    AlertTriangle,
    PackageCheck,
    BookOpen,
    X,
    Factory,
    Download
} from 'lucide-react'

interface ProductLite {
    id: number
    sku?: string | null
    name: string
    quantity: number
    price: number
    estimatedUnitCost?: number
    branch?: { id: number; name: string }
}

interface BomRecord {
    id: number
    code: string
    name: string
    outputProductId: number
    outputQuantity: number
    expectedScrapPct: number
    laborCostPerBatch: number
    overheadCostPerBatch: number
    notes?: string | null
    estimatedRawBatchCost: number
    estimatedTotalBatchCost: number
    estimatedUnitCost: number
    branch?: { id: number; name: string }
    outputProduct: ProductLite
    items: Array<{
        id: number
        rawProductId: number
        quantityPerBatch: number
        estimatedUnitCost: number
        rawProduct: ProductLite
    }>
    _count?: { orders: number }
}

interface OrderRecord {
    id: number
    orderNumber: number
    bomId?: number | null
    outputProductId: number
    outputProductName: string
    plannedQuantity: number
    producedQuantity: number
    scrapQuantity: number
    scrapValue: number
    rawMaterialsCost: number
    laborCost: number
    overheadCost: number
    totalProductionCost: number
    unitCost: number
    status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
    workCenter?: string | null
    supervisorName?: string | null
    plannedDate: string
    startedAt?: string | null
    completedAt?: string | null
    notes?: string | null
    branch?: { id: number; name: string }
    bom?: { id: number; code: string; name: string; expectedScrapPct?: number } | null
    outputProduct?: ProductLite
    materials: Array<{
        id: number
        rawProductId: number
        rawProductName: string
        plannedQuantity: number
        actualQuantity: number
        unitCost: number
        totalCost: number
        rawProduct?: ProductLite
    }>
}

export default function ManufacturingPage() {
    const { tenant } = useTenant()
    const currencySymbol = tenant?.baseCurrencySymbol || 'ج.س'

    const [activeTab, setActiveTab] = useState<'ORDERS' | 'BOMS'>('ORDERS')
    const [loading, setLoading] = useState(true)
    const [boms, setBoms] = useState<BomRecord[]>([])
    const [products, setProducts] = useState<ProductLite[]>([])
    const [orders, setOrders] = useState<OrderRecord[]>([])
    const [summary, setSummary] = useState<any>({})
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)
    const [banner, setBanner] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    // Create BOM Modal
    const [showBomModal, setShowBomModal] = useState(false)
    const [savingBom, setSavingBom] = useState(false)
    const [bomForm, setBomForm] = useState({
        code: '',
        name: '',
        outputProductId: '',
        outputQuantity: '10',
        expectedScrapPct: '2',
        laborCostPerBatch: '0',
        overheadCostPerBatch: '0',
        notes: '',
        items: [{ rawProductId: '', quantityPerBatch: '1' }]
    })

    // Create Order Modal
    const [showOrderModal, setShowOrderModal] = useState(false)
    const [savingOrder, setSavingOrder] = useState(false)
    const [orderForm, setOrderForm] = useState({
        bomId: '',
        plannedQuantity: '10',
        workCenter: 'خط الإنتاج والتشكيل #1',
        supervisorName: '',
        laborCost: '',
        overheadCost: '',
        notes: '',
        startImmediately: true
    })

    // Complete Order Modal (SAP CO11N)
    const [completingOrder, setCompletingOrder] = useState<OrderRecord | null>(null)
    const [submittingComplete, setSubmittingComplete] = useState(false)
    const [completeForm, setCompleteForm] = useState({
        producedQuantity: '0',
        scrapQuantity: '0',
        scrapValue: '0',
        laborCost: '0',
        overheadCost: '0',
        updateProductCost: true,
        allowNegativeStock: false,
        notes: '',
        materials: [] as Array<{ id: number; rawProductName: string; availableQty: number; plannedQuantity: number; actualQuantity: string; unitCost: number }>
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const [bomRes, ordRes] = await Promise.all([
                fetch('/api/manufacturing/boms', { cache: 'no-store' }),
                fetch('/api/manufacturing/orders', { cache: 'no-store' })
            ])
            const bomData = await bomRes.json()
            const ordData = await ordRes.json()
            if (bomRes.ok) {
                setBoms(Array.isArray(bomData.boms) ? bomData.boms : [])
                setProducts(Array.isArray(bomData.products) ? bomData.products : [])
            }
            if (ordRes.ok) {
                setOrders(Array.isArray(ordData.orders) ? ordData.orders : [])
                setSummary(ordData.summary || {})
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredOrders = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return orders.filter(o => {
            if (statusFilter !== 'ALL' && o.status !== statusFilter) return false
            if (!q) return true
            return (
                (o.outputProductName || '').toLowerCase().includes(q) ||
                `mo-${String(o.orderNumber).padStart(4, '0')}`.includes(q) ||
                (o.workCenter || '').toLowerCase().includes(q) ||
                (o.bom?.name || '').toLowerCase().includes(q)
            )
        })
    }, [orders, statusFilter, searchQuery])

    const filteredBoms = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return boms
        return boms.filter(
            b =>
                b.name.toLowerCase().includes(q) ||
                b.code.toLowerCase().includes(q) ||
                (b.outputProduct?.name || '').toLowerCase().includes(q)
        )
    }, [boms, searchQuery])

    const selectedOrderBom = useMemo(
        () => boms.find(b => String(b.id) === String(orderForm.bomId)) || null,
        [boms, orderForm.bomId]
    )

    const orderExplodedPreview = useMemo(() => {
        if (!selectedOrderBom) return null
        const qty = Math.max(1, parseInt(orderForm.plannedQuantity || '1', 10) || 1)
        const factor = selectedOrderBom.outputQuantity > 0 ? qty / selectedOrderBom.outputQuantity : qty
        const mats = selectedOrderBom.items.map(it => {
            const reqQty = Math.round(it.quantityPerBatch * factor * 100) / 100
            const avail = it.rawProduct?.quantity ?? 0
            return {
                name: it.rawProduct?.name || '',
                reqQty,
                avail,
                shortage: Math.max(0, Math.round(reqQty) - avail),
                cost: Math.round(reqQty * (it.estimatedUnitCost || 0))
            }
        })
        const rawCost = mats.reduce((s, m) => s + m.cost, 0)
        const labor =
            orderForm.laborCost !== ''
                ? Math.max(0, parseFloat(orderForm.laborCost) || 0)
                : Math.round(selectedOrderBom.laborCostPerBatch * factor)
        const overhead =
            orderForm.overheadCost !== ''
                ? Math.max(0, parseFloat(orderForm.overheadCost) || 0)
                : Math.round(selectedOrderBom.overheadCostPerBatch * factor)
        const total = rawCost + labor + overhead
        return {
            mats,
            rawCost,
            labor,
            overhead,
            total,
            unitCost: qty > 0 ? Math.round(total / qty) : 0,
            hasShortage: mats.some(m => m.shortage > 0)
        }
    }, [selectedOrderBom, orderForm.plannedQuantity, orderForm.laborCost, orderForm.overheadCost])

    const bomCostPreview = useMemo(() => {
        const rawCost = bomForm.items.reduce((sum, it) => {
            const prod = products.find(p => String(p.id) === String(it.rawProductId))
            const qty = parseFloat(it.quantityPerBatch || '0') || 0
            return sum + (prod?.estimatedUnitCost || 0) * qty
        }, 0)
        const labor = parseFloat(bomForm.laborCostPerBatch || '0') || 0
        const overhead = parseFloat(bomForm.overheadCostPerBatch || '0') || 0
        const total = Math.round(rawCost + labor + overhead)
        const outQty = Math.max(0.01, parseFloat(bomForm.outputQuantity || '1') || 1)
        return { rawCost: Math.round(rawCost), total, unitCost: Math.round(total / outQty) }
    }, [bomForm, products])

    const completeLiveSummary = useMemo(() => {
        const rawCost = completeForm.materials.reduce((s, m) => {
            const q = Math.max(0, parseFloat(m.actualQuantity || '0') || 0)
            return s + Math.round(q * m.unitCost)
        }, 0)
        const labor = Math.max(0, parseFloat(completeForm.laborCost || '0') || 0)
        const overhead = Math.max(0, parseFloat(completeForm.overheadCost || '0') || 0)
        const total = Math.round(rawCost + labor + overhead)
        const scrapVal = Math.min(total, Math.max(0, parseFloat(completeForm.scrapValue || '0') || 0))
        const produced = Math.max(0, parseInt(completeForm.producedQuantity || '0', 10) || 0)
        const scrapQty = Math.max(0, parseInt(completeForm.scrapQuantity || '0', 10) || 0)
        const yieldPct = produced + scrapQty > 0 ? Number(((produced / (produced + scrapQty)) * 100).toFixed(1)) : 100
        const unitCost = produced > 0 ? Math.round((total - scrapVal) / produced) : 0
        return { rawCost, labor, overhead, total, scrapVal, goodVal: total - scrapVal, unitCost, yieldPct }
    }, [completeForm])

    const handleCreateBom = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingBom(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/manufacturing/boms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bomForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowBomModal(false)
                setBomForm({
                    code: '',
                    name: '',
                    outputProductId: '',
                    outputQuantity: '10',
                    expectedScrapPct: '2',
                    laborCostPerBatch: '0',
                    overheadCostPerBatch: '0',
                    notes: '',
                    items: [{ rawProductId: '', quantityPerBatch: '1' }]
                })
                setBanner({ type: 'success', text: `تم حفظ قائمة المواد (${data.code}) بنجاح.` })
                await loadAll()
            } else {
                alert(data.error || 'تعذر حفظ قائمة المواد')
            }
        } finally {
            setSavingBom(false)
        }
    }

    const handleDeleteBom = async (bom: BomRecord) => {
        if (!confirm(`هل تريد حذف قائمة المواد (${bom.code} — ${bom.name})؟`)) return
        setBusyId(`bom-${bom.id}`)
        try {
            const res = await fetch(`/api/manufacturing/boms/${bom.id}`, { method: 'DELETE' })
            if (res.ok) {
                await loadAll()
            } else {
                const d = await res.json()
                alert(d.error || 'تعذر الحذف')
            }
        } finally {
            setBusyId(null)
        }
    }

    const openOrderFromBom = (bom: BomRecord) => {
        setOrderForm({
            bomId: String(bom.id),
            plannedQuantity: String(Math.max(1, Math.round(bom.outputQuantity))),
            workCenter: 'خط الإنتاج والتشكيل #1',
            supervisorName: '',
            laborCost: String(bom.laborCostPerBatch || 0),
            overheadCost: String(bom.overheadCostPerBatch || 0),
            notes: '',
            startImmediately: true
        })
        setShowOrderModal(true)
    }

    const handleCreateOrder = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!orderForm.bomId) return alert('يرجى اختيار قائمة المواد (BOM)')
        setSavingOrder(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/manufacturing/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(orderForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowOrderModal(false)
                setActiveTab('ORDERS')
                setBanner({
                    type: 'success',
                    text: `تم إصدار أمر الإنتاج #MO-${String(data.orderNumber).padStart(4, '0')} بنجاح.`
                })
                await loadAll()
            } else {
                alert(data.error || 'تعذر إصدار أمر الإنتاج')
            }
        } finally {
            setSavingOrder(false)
        }
    }

    const handleOrderAction = async (order: OrderRecord, action: 'START' | 'CANCEL') => {
        if (action === 'CANCEL' && !confirm(`إلغاء أمر الإنتاج #MO-${String(order.orderNumber).padStart(4, '0')}؟`)) return
        setBusyId(`ord-${order.id}`)
        try {
            const res = await fetch(`/api/manufacturing/orders/${order.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            })
            const data = await res.json()
            if (res.ok) {
                await loadAll()
            } else {
                alert(data.error || 'تعذر تنفيذ الإجراء')
            }
        } finally {
            setBusyId(null)
        }
    }

    const openCompleteModal = (order: OrderRecord) => {
        setCompletingOrder(order)
        setCompleteForm({
            producedQuantity: String(order.plannedQuantity),
            scrapQuantity: '0',
            scrapValue: '0',
            laborCost: String(order.laborCost || 0),
            overheadCost: String(order.overheadCost || 0),
            updateProductCost: true,
            allowNegativeStock: false,
            notes: order.notes || '',
            materials: order.materials.map(m => ({
                id: m.id,
                rawProductName: m.rawProductName,
                availableQty: m.rawProduct?.quantity ?? 0,
                plannedQuantity: m.plannedQuantity,
                actualQuantity: String(m.actualQuantity || m.plannedQuantity),
                unitCost: m.unitCost
            }))
        })
    }

    const handleCompleteOrder = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!completingOrder) return
        setSubmittingComplete(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch(`/api/manufacturing/orders/${completingOrder.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'COMPLETE',
                    producedQuantity: parseInt(completeForm.producedQuantity || '0', 10),
                    scrapQuantity: parseInt(completeForm.scrapQuantity || '0', 10),
                    scrapValue: parseFloat(completeForm.scrapValue || '0') || 0,
                    laborCost: parseFloat(completeForm.laborCost || '0') || 0,
                    overheadCost: parseFloat(completeForm.overheadCost || '0') || 0,
                    updateProductCost: completeForm.updateProductCost,
                    allowNegativeStock: completeForm.allowNegativeStock,
                    notes: completeForm.notes,
                    materials: completeForm.materials.map(m => ({
                        id: m.id,
                        actualQuantity: parseFloat(m.actualQuantity || '0') || 0,
                        unitCost: m.unitCost
                    }))
                })
            })
            const data = await res.json()
            if (res.ok) {
                const jvText = data.journalEntryNumber ? ` وترحيل قيد محاسبي #JV-${String(data.journalEntryNumber).padStart(5, '0')}` : ''
                setBanner({
                    type: 'success',
                    text: `تم إغلاق أمر الإنتاج #MO-${String(completingOrder.orderNumber).padStart(4, '0')} وتحديث المخزون${jvText} بنجاح!`
                })
                setCompletingOrder(null)
                await loadAll()
            } else {
                alert(data.error || 'تعذر إغلاق أمر الإنتاج')
            }
        } finally {
            setSubmittingComplete(false)
        }
    }

    const handleExportManufacturingExcel = () => {
        if (activeTab === 'BOMS') {
            downloadExcelCsv(
                `قوائم-المواد-BOM.csv`,
                ['الكود', 'اسم الوصفة', 'المنتج النهائي', 'عائد الدفعة', 'الهالك المتوقع %', 'تكلفة الخامات', 'الأجور', 'التشغيل', 'إجمالي الدفعة', 'تكلفة الوحدة'],
                filteredBoms.map(b => [
                    b.code,
                    b.name,
                    b.outputProduct?.name || '',
                    b.outputQuantity,
                    b.expectedScrapPct,
                    b.estimatedRawBatchCost,
                    b.laborCostPerBatch,
                    b.overheadCostPerBatch,
                    b.estimatedTotalBatchCost,
                    b.estimatedUnitCost
                ])
            )
            return
        }
        downloadExcelCsv(
            `أوامر-الإنتاج-PP.csv`,
            ['رقم الأمر', 'خط الإنتاج', 'المنتج النهائي', 'الكمية المخططة', 'الإنتاج الصالح', 'الهالك', 'تكلفة الخامات', 'الأجور', 'التشغيل', 'إجمالي التكلفة', 'تكلفة الوحدة', 'الحالة'],
            filteredOrders.map(o => [
                `MO-${String(o.orderNumber).padStart(4, '0')}`,
                o.workCenter || '',
                o.outputProductName,
                o.plannedQuantity,
                o.producedQuantity,
                o.scrapQuantity,
                Math.round(o.rawMaterialsCost),
                Math.round(o.laborCost),
                Math.round(o.overheadCost),
                Math.round(o.totalProductionCost),
                Math.round(o.unitCost),
                o.status
            ])
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + Tabs + Actions */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Cog size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    التصنيع وأوامر الإنتاج (SAP PP / BOM)
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    قوائم المواد، صرف الخامات الآلي، احتساب الهالك والتكلفة الفعلية، والترحيل المباشر لدفتر الأستاذ
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200/80 gap-0.5">
                            <button
                                type="button"
                                onClick={() => setActiveTab('ORDERS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'ORDERS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <Factory size={13} />
                                <span>أوامر الإنتاج (CO01)</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-100 text-slate-700">{orders.length}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('BOMS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'BOMS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <Layers size={13} />
                                <span>قوائم المواد (BOM)</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-100 text-slate-700">{boms.length}</span>
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button onClick={handleExportManufacturingExcel} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Download size={13} />
                            <span>Excel</span>
                        </Button>
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </Button>
                        <Button onClick={() => setShowBomModal(true)} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Layers size={13} />
                            <span>+ قائمة مواد</span>
                        </Button>
                        <Button
                            onClick={() => {
                                if (boms.length === 0) {
                                    setShowBomModal(true)
                                } else {
                                    openOrderFromBom(boms[0])
                                }
                            }}
                            variant="primary"
                            size="sm"
                            className="h-8 px-3 text-xs"
                        >
                            <Plus size={13} />
                            <span>أمر إنتاج جديد</span>
                        </Button>
                    </div>
                </div>

                {banner.text && (
                    <div
                        className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                    >
                        <span>{banner.text}</span>
                        <button onClick={() => setBanner({ type: '', text: '' })} className="opacity-60 hover:opacity-100">
                            <X size={14} />
                        </button>
                    </div>
                )}

                {/* Compact 5-Card KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">قيد التشغيل / مخطط</span>
                        <span className="text-lg font-black font-mono text-amber-700">
                            {(summary.plannedCount || 0) + (summary.inProgressCount || 0)}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">أوامر مكتملة (GL)</span>
                        <span className="text-lg font-black font-mono text-emerald-800">{summary.completedCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">إجمالي الإنتاج الصالح</span>
                        <span className="text-lg font-black font-mono text-blue-900">
                            {(summary.totalProducedUnits || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-slate-500">كفاءة الإنتاج (Yield)</div>
                            <div className="text-[10px] text-rose-600 font-semibold">
                                هالك: {(summary.totalScrapUnits || 0).toLocaleString()}
                            </div>
                        </div>
                        <span className="text-lg font-black font-mono text-emerald-700">{summary.avgYieldPct ?? 100}%</span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-700">تكلفة التصنيع</span>
                        <span className="text-sm font-black font-mono text-slate-900">
                            {(summary.totalProductionCost || 0).toLocaleString()}{' '}
                            <span className="text-[10px] font-sans font-normal text-slate-400">{currencySymbol}</span>
                        </span>
                    </div>
                </div>

                {/* Main Scrollable Workbench */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    {/* Filter Toolbar */}
                    <div className="shrink-0 px-3 py-2 border-b border-gray-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[200px] max-w-md">
                            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder={activeTab === 'ORDERS' ? 'بحث برقم الأمر، المنتج، خط الإنتاج...' : 'بحث بكود BOM أو اسم الوصفة أو المنتج...'}
                                className="w-full h-8 pr-8 pl-3 text-xs font-medium border border-gray-200 rounded-lg bg-white focus:border-blue-600 outline-none"
                            />
                        </div>

                        {activeTab === 'ORDERS' && (
                            <div className="flex flex-wrap items-center gap-1">
                                {[
                                    { id: 'ALL', label: 'الكل' },
                                    { id: 'PLANNED', label: 'مخطط' },
                                    { id: 'IN_PROGRESS', label: 'قيد التشغيل' },
                                    { id: 'COMPLETED', label: 'مكتمل' },
                                    { id: 'CANCELLED', label: 'ملغى' }
                                ].map(st => (
                                    <button
                                        key={st.id}
                                        type="button"
                                        onClick={() => setStatusFilter(st.id)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                                            statusFilter === st.id
                                                ? 'bg-blue-700 text-white border-blue-700'
                                                : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                        }`}
                                    >
                                        {st.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {loading ? (
                        <div className="flex-1 flex items-center justify-center py-12">
                            <Loader2 className="animate-spin text-blue-700" size={30} />
                        </div>
                    ) : activeTab === 'ORDERS' ? (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="px-3 py-2.5">رقم الأمر وخط الإنتاج</th>
                                        <th className="px-3 py-2.5">المنتج النهائي / الوصفة</th>
                                        <th className="px-3 py-2.5">الخامات المصروفة</th>
                                        <th className="px-3 py-2.5 text-center">الكمية والهالك</th>
                                        <th className="px-3 py-2.5 text-center">التكلفة والوحدة</th>
                                        <th className="px-3 py-2.5 text-center">الحالة</th>
                                        <th className="px-3 py-2.5 text-center">إجراءات التنفيذ</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {filteredOrders.map(o => {
                                        const totalAttempt = (o.producedQuantity || 0) + (o.scrapQuantity || 0)
                                        const yieldPct =
                                            o.status === 'COMPLETED' && totalAttempt > 0
                                                ? Math.round((o.producedQuantity / totalAttempt) * 100)
                                                : null
                                        return (
                                            <tr key={o.id} className="hover:bg-blue-50/25 transition-colors">
                                                <td className="px-3 py-2">
                                                    <div className="font-mono font-black text-blue-800">
                                                        #MO-{String(o.orderNumber).padStart(4, '0')}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {o.workCenter || 'خط رئيسي'} • {new Date(o.plannedDate).toLocaleDateString('ar-SD')}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="font-bold text-slate-900">{o.outputProductName}</div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {o.bom ? `${o.bom.code} — ${o.bom.name}` : 'أمر تصنيع مباشر'} • {o.branch?.name}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="flex flex-wrap gap-1 max-w-xs">
                                                        {o.materials.map(m => (
                                                            <span
                                                                key={m.id}
                                                                className="px-1.5 py-0.5 rounded bg-slate-100 border border-gray-200 text-[10px] font-semibold text-slate-700"
                                                            >
                                                                {m.rawProductName} ({o.status === 'COMPLETED' ? m.actualQuantity : m.plannedQuantity})
                                                            </span>
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono text-[11px]">
                                                    <div>
                                                        مخطط: <strong>{o.plannedQuantity}</strong>
                                                        {o.status === 'COMPLETED' && (
                                                            <>
                                                                {' '}• منتج: <strong className="text-emerald-700">{o.producedQuantity}</strong>
                                                            </>
                                                        )}
                                                    </div>
                                                    {o.status === 'COMPLETED' && (
                                                        <div className="text-[10px] text-slate-500">
                                                            هالك: <span className={o.scrapQuantity > 0 ? 'text-rose-600 font-bold' : ''}>{o.scrapQuantity}</span>
                                                            {yieldPct !== null && ` • كفاءة ${yieldPct}%`}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono text-[11px]">
                                                    <div className="font-bold text-slate-900">
                                                        {Math.round(o.totalProductionCost).toLocaleString()} {currencySymbol}
                                                    </div>
                                                    <div className="text-[10px] text-blue-700 font-semibold">
                                                        {Math.round(o.unitCost).toLocaleString()} / وحدة
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            o.status === 'COMPLETED'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : o.status === 'IN_PROGRESS'
                                                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                : o.status === 'PLANNED'
                                                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                                                : 'bg-rose-50 text-rose-700 border-rose-200'
                                                        }`}
                                                    >
                                                        {o.status === 'COMPLETED'
                                                            ? 'مكتمل ومُرحّل'
                                                            : o.status === 'IN_PROGRESS'
                                                            ? 'قيد التشغيل'
                                                            : o.status === 'PLANNED'
                                                            ? 'مخطط'
                                                            : 'ملغى'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    {o.status === 'COMPLETED' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                                            <BookOpen size={11} />
                                                            <span>مُرحّل للمخزن و GL</span>
                                                        </span>
                                                    ) : o.status === 'CANCELLED' ? (
                                                        <span className="text-[10px] text-slate-400">ملغى</span>
                                                    ) : (
                                                        <div className="flex items-center justify-center gap-1">
                                                            {o.status === 'PLANNED' && (
                                                                <button
                                                                    type="button"
                                                                    disabled={busyId === `ord-${o.id}`}
                                                                    onClick={() => handleOrderAction(o, 'START')}
                                                                    className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold flex items-center gap-1"
                                                                >
                                                                    <Play size={11} />
                                                                    <span>بدء</span>
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => openCompleteModal(o)}
                                                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1"
                                                            >
                                                                <PackageCheck size={12} />
                                                                <span>إغلاق وترحيل</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `ord-${o.id}`}
                                                                onClick={() => handleOrderAction(o, 'CANCEL')}
                                                                className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/80"
                                                                title="إلغاء الأمر"
                                                            >
                                                                <XCircle size={12} />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                    {filteredOrders.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد أوامر إنتاج مسجلة بعد. ابدأ بإنشاء قائمة مواد (BOM) ثم أصدر أول أمر إنتاج.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="px-3 py-2.5">الكود والوصفة</th>
                                        <th className="px-3 py-2.5">المنتج النهائي / الدفعة</th>
                                        <th className="px-3 py-2.5">مكونات الخامات (لكل دفعة)</th>
                                        <th className="px-3 py-2.5 text-center">الأجور والتشغيل</th>
                                        <th className="px-3 py-2.5 text-center">التكلفة التقديرية</th>
                                        <th className="px-3 py-2.5 text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {filteredBoms.map(bom => (
                                        <tr key={bom.id} className="hover:bg-blue-50/25">
                                            <td className="px-3 py-2">
                                                <div className="font-mono font-black text-blue-800">{bom.code}</div>
                                                <div className="font-bold text-slate-900">{bom.name}</div>
                                                <div className="text-[10px] text-slate-500">
                                                    هالك متوقع: {bom.expectedScrapPct}% • أوامر سابقة: {bom._count?.orders || 0}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2">
                                                <div className="font-bold text-slate-900">{bom.outputProduct?.name}</div>
                                                <div className="text-[10px] text-emerald-700 font-semibold">
                                                    عائد الدفعة: {bom.outputQuantity} وحدة • متوفر بالمخزن: {bom.outputProduct?.quantity ?? 0}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2">
                                                <div className="flex flex-wrap gap-1 max-w-sm">
                                                    {bom.items.map(it => (
                                                        <span
                                                            key={it.id}
                                                            className="px-2 py-0.5 rounded bg-slate-100 border border-gray-200 text-[10px] font-semibold text-slate-700"
                                                        >
                                                            {it.rawProduct?.name} × <strong>{it.quantityPerBatch}</strong>{' '}
                                                            <span className="text-slate-400">(رصيد {it.rawProduct?.quantity ?? 0})</span>
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono text-[11px]">
                                                <div>أجور: {Math.round(bom.laborCostPerBatch).toLocaleString()}</div>
                                                <div className="text-slate-500">تشغيل: {Math.round(bom.overheadCostPerBatch).toLocaleString()}</div>
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono text-[11px]">
                                                <div className="font-bold text-slate-900">
                                                    {Math.round(bom.estimatedTotalBatchCost).toLocaleString()} {currencySymbol}
                                                </div>
                                                <div className="text-[10px] text-blue-700 font-bold">
                                                    {Math.round(bom.estimatedUnitCost).toLocaleString()} / وحدة
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-center">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => openOrderFromBom(bom)}
                                                        className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold flex items-center gap-1"
                                                    >
                                                        <Play size={11} />
                                                        <span>إصدار أمر إنتاج</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={busyId === `bom-${bom.id}`}
                                                        onClick={() => handleDeleteBom(bom)}
                                                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/80"
                                                        title="حذف قائمة المواد"
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredBoms.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد قوائم مواد (BOM) معرفة حتى الآن. أضف أول قائمة مواد لربط الخامات بالمنتج النهائي.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal 1: Create Bill of Materials (BOM) */}
            {showBomModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-2xl bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Layers className="text-blue-700" size={18} />
                                <span>إنشاء قائمة مواد جديدة (BOM / CS01)</span>
                            </h3>
                            <button onClick={() => setShowBomModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateBom} className="space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div className="sm:col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">اسم الوصفة / خط التصنيع *</label>
                                    <Input
                                        required
                                        value={bomForm.name}
                                        onChange={e => setBomForm(p => ({ ...p, name: e.target.value }))}
                                        placeholder="مثال: تقطيع وتشكيل مواسير 4×4 من الصاج الأسود"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رمز BOM (اختياري)</label>
                                    <Input
                                        dir="ltr"
                                        value={bomForm.code}
                                        onChange={e => setBomForm(p => ({ ...p, code: e.target.value }))}
                                        placeholder="تلقائي BOM-001"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                <div className="sm:col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">المنتج النهائي الناتج *</label>
                                    <select
                                        required
                                        value={bomForm.outputProductId}
                                        onChange={e => setBomForm(p => ({ ...p, outputProductId: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="">اختر المنتج النهائي...</option>
                                        {products.map(pr => (
                                            <option key={pr.id} value={pr.id}>
                                                {pr.name} — ({pr.branch?.name}) [رصيد {pr.quantity}]
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">كمية الإنتاج / دفعة *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        step="any"
                                        required
                                        value={bomForm.outputQuantity}
                                        onChange={e => setBomForm(p => ({ ...p, outputQuantity: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الهالك المتوقع (%)</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max="50"
                                        step="0.5"
                                        value={bomForm.expectedScrapPct}
                                        onChange={e => setBomForm(p => ({ ...p, expectedScrapPct: e.target.value }))}
                                    />
                                </div>
                            </div>

                            {/* Raw Materials Rows */}
                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="font-bold text-slate-800">الخامات والمكونات المطلوبة لإنتاج الدفعة:</span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setBomForm(p => ({
                                                ...p,
                                                items: [...p.items, { rawProductId: '', quantityPerBatch: '1' }]
                                            }))
                                        }
                                        className="px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[11px]"
                                    >
                                        + إضافة خام
                                    </button>
                                </div>
                                {bomForm.items.map((row, idx) => (
                                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                                        <select
                                            required
                                            value={row.rawProductId}
                                            onChange={e =>
                                                setBomForm(p => ({
                                                    ...p,
                                                    items: p.items.map((x, i) => (i === idx ? { ...x, rawProductId: e.target.value } : x))
                                                }))
                                            }
                                            className="col-span-8 h-9 px-2 rounded-lg border border-slate-300 bg-white font-semibold"
                                        >
                                            <option value="">اختر الخام من المخزن...</option>
                                            {products
                                                .filter(pr => String(pr.id) !== String(bomForm.outputProductId))
                                                .map(pr => (
                                                    <option key={pr.id} value={pr.id}>
                                                        {pr.name} — ({pr.branch?.name}) [متوفر: {pr.quantity}]
                                                    </option>
                                                ))}
                                        </select>
                                        <Input
                                            type="number"
                                            min="0.01"
                                            step="any"
                                            required
                                            value={row.quantityPerBatch}
                                            onChange={e =>
                                                setBomForm(p => ({
                                                    ...p,
                                                    items: p.items.map((x, i) => (i === idx ? { ...x, quantityPerBatch: e.target.value } : x))
                                                }))
                                            }
                                            placeholder="الكمية"
                                            className="col-span-3"
                                        />
                                        {bomForm.items.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setBomForm(p => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))
                                                }
                                                className="col-span-1 p-2 rounded bg-rose-50 text-rose-600 flex justify-center"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">أجور عمال مباشرة / دفعة ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={bomForm.laborCostPerBatch}
                                        onChange={e => setBomForm(p => ({ ...p, laborCostPerBatch: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكاليف كهرباء وتشغيل / دفعة ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={bomForm.overheadCostPerBatch}
                                        onChange={e => setBomForm(p => ({ ...p, overheadCostPerBatch: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="bg-blue-50/80 border border-blue-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 font-bold text-blue-900">
                                <span>تكلفة الخامات: {bomCostPreview.rawCost.toLocaleString()} {currencySymbol}</span>
                                <span>إجمالي الدفعة: {bomCostPreview.total.toLocaleString()} {currencySymbol}</span>
                                <span className="bg-white px-2 py-0.5 rounded border border-blue-200">
                                    تكلفة الوحدة: {bomCostPreview.unitCost.toLocaleString()} {currencySymbol}
                                </span>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowBomModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={savingBom} variant="primary">
                                    {savingBom ? 'جاري الحفظ...' : 'حفظ قائمة المواد (BOM)'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Modal 2: Create Production Order (SAP CO01) */}
            {showOrderModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-xl bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Factory className="text-blue-700" size={18} />
                                <span>إصدار أمر إنتاج جديد (CO01)</span>
                            </h3>
                            <button onClick={() => setShowOrderModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div className="sm:col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">قائمة المواد (BOM) *</label>
                                    <select
                                        required
                                        value={orderForm.bomId}
                                        onChange={e => {
                                            const found = boms.find(b => String(b.id) === e.target.value)
                                            setOrderForm(p => ({
                                                ...p,
                                                bomId: e.target.value,
                                                plannedQuantity: found ? String(Math.max(1, Math.round(found.outputQuantity))) : p.plannedQuantity,
                                                laborCost: found ? String(found.laborCostPerBatch || 0) : '',
                                                overheadCost: found ? String(found.overheadCostPerBatch || 0) : ''
                                            }))
                                        }}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="">اختر قائمة المواد...</option>
                                        {boms.map(b => (
                                            <option key={b.id} value={b.id}>
                                                {b.code} — {b.name} ({b.outputProduct?.name})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الكمية المخطط إنتاجها *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={orderForm.plannedQuantity}
                                        onChange={e => setOrderForm(p => ({ ...p, plannedQuantity: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">خط الإنتاج / مركز العمل</label>
                                    <Input
                                        value={orderForm.workCenter}
                                        onChange={e => setOrderForm(p => ({ ...p, workCenter: e.target.value }))}
                                        placeholder="مثال: خط التقطيع والدرفلة #1"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">المشرف المسؤول</label>
                                    <Input
                                        value={orderForm.supervisorName}
                                        onChange={e => setOrderForm(p => ({ ...p, supervisorName: e.target.value }))}
                                        placeholder="اسم مشرف الوردية"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكلفة الأجور المقدرة ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={orderForm.laborCost}
                                        onChange={e => setOrderForm(p => ({ ...p, laborCost: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكلفة التشغيل والمصنع ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={orderForm.overheadCost}
                                        onChange={e => setOrderForm(p => ({ ...p, overheadCost: e.target.value }))}
                                    />
                                </div>
                            </div>

                            {orderExplodedPreview && (
                                <div className="bg-slate-50 border border-gray-200 rounded-lg p-3 space-y-2">
                                    <div className="flex items-center justify-between font-bold text-slate-800">
                                        <span>فحص توفر الخامات المطلوبة تلقائياً (MRP Check):</span>
                                        {orderExplodedPreview.hasShortage ? (
                                            <span className="text-rose-600 flex items-center gap-1 text-[11px]">
                                                <AlertTriangle size={13} />
                                                <span>يوجد عجز جزئي في الخامات</span>
                                            </span>
                                        ) : (
                                            <span className="text-emerald-700 flex items-center gap-1 text-[11px]">
                                                <CheckCircle2 size={13} />
                                                <span>جميع الخامات متوفرة</span>
                                            </span>
                                        )}
                                    </div>
                                    <div className="space-y-1">
                                        {orderExplodedPreview.mats.map((m, idx) => (
                                            <div key={idx} className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1.5 rounded border border-gray-200">
                                                <span className="font-semibold text-slate-800">{m.name}</span>
                                                <span className="font-mono">
                                                    مطلوب: <strong>{m.reqQty}</strong> | متوفر:{' '}
                                                    <strong className={m.shortage > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                                                        {m.avail}
                                                    </strong>
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="flex justify-between pt-1.5 border-t border-gray-200 font-bold text-blue-900">
                                        <span>إجمالي التكلفة التقديرية: {orderExplodedPreview.total.toLocaleString()} {currencySymbol}</span>
                                        <span>تكلفة الوحدة: {orderExplodedPreview.unitCost.toLocaleString()} {currencySymbol}</span>
                                    </div>
                                </div>
                            )}

                            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={orderForm.startImmediately}
                                    onChange={e => setOrderForm(p => ({ ...p, startImmediately: e.target.checked }))}
                                    className="rounded border-gray-300 text-blue-700"
                                />
                                <span>بدء تشغيل أمر الإنتاج فوراً (IN_PROGRESS)</span>
                            </label>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowOrderModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={savingOrder} variant="primary">
                                    {savingOrder ? 'جاري الإصدار...' : 'إصدار أمر الإنتاج'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Modal 3: Complete & Post Production Order (SAP CO11N) */}
            {completingOrder && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-2xl bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <PackageCheck className="text-emerald-600" size={18} />
                                <span>
                                    تأكيد وإغلاق أمر الإنتاج #MO-{String(completingOrder.orderNumber).padStart(4, '0')} — {completingOrder.outputProductName}
                                </span>
                            </h3>
                            <button onClick={() => setCompletingOrder(null)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleCompleteOrder} className="space-y-3 text-xs">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                <div>
                                    <label className="block font-bold text-emerald-800 mb-1">الإنتاج الصالح الفعلي *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={completeForm.producedQuantity}
                                        onChange={e => setCompleteForm(p => ({ ...p, producedQuantity: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-rose-700 mb-1">كمية الهالك / الإسكراب</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={completeForm.scrapQuantity}
                                        onChange={e => setCompleteForm(p => ({ ...p, scrapQuantity: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">قيمة الإسكراب المستردة</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={completeForm.scrapValue}
                                        onChange={e => setCompleteForm(p => ({ ...p, scrapValue: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">كفاءة التشغيل (Yield)</label>
                                    <div className="h-9 px-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center font-mono font-black text-emerald-800">
                                        {completeLiveSummary.yieldPct}%
                                    </div>
                                </div>
                            </div>

                            {/* Editable Actual Consumed Materials */}
                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3 space-y-2">
                                <div className="font-bold text-slate-800">الاستهلاك الفعلي للخامات (سيُخصم من المخزون آلياً):</div>
                                {completeForm.materials.map((m, idx) => (
                                    <div key={m.id} className="grid grid-cols-12 gap-2 items-center bg-white px-2.5 py-1.5 rounded border border-gray-200">
                                        <div className="col-span-6">
                                            <div className="font-bold text-slate-900">{m.rawProductName}</div>
                                            <div className="text-[10px] text-slate-500">
                                                متوفر بالمخزن: <strong>{m.availableQty}</strong> • مخطط: {m.plannedQuantity}
                                            </div>
                                        </div>
                                        <div className="col-span-3">
                                            <Input
                                                type="number"
                                                min="0"
                                                step="any"
                                                value={m.actualQuantity}
                                                onChange={e =>
                                                    setCompleteForm(p => ({
                                                        ...p,
                                                        materials: p.materials.map((x, i) =>
                                                            i === idx ? { ...x, actualQuantity: e.target.value } : x
                                                        )
                                                    }))
                                                }
                                            />
                                        </div>
                                        <div className="col-span-3 text-left font-mono font-bold text-slate-700">
                                            {Math.round((parseFloat(m.actualQuantity || '0') || 0) * m.unitCost).toLocaleString()} {currencySymbol}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الأجور المباشرة الفعلية ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={completeForm.laborCost}
                                        onChange={e => setCompleteForm(p => ({ ...p, laborCost: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكاليف التشغيل والمصنع الفعلية ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={completeForm.overheadCost}
                                        onChange={e => setCompleteForm(p => ({ ...p, overheadCost: e.target.value }))}
                                    />
                                </div>
                            </div>

                            {/* Live Double-Entry GL Preview */}
                            <div className="bg-blue-50/80 border border-blue-200 rounded-lg p-3 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-blue-950">
                                    <span>إجمالي تكلفة التصنيع: {completeLiveSummary.total.toLocaleString()} {currencySymbol}</span>
                                    <span className="bg-white px-2 py-0.5 rounded border border-blue-200">
                                        التكلفة الصافية للوحدة: {completeLiveSummary.unitCost.toLocaleString()} {currencySymbol}
                                    </span>
                                </div>
                                <div className="text-[10px] text-blue-800 font-medium">
                                    القيد المحاسبي التلقائي (FI/CO): مدين 1150 (منتج تام: {completeLiveSummary.goodVal.toLocaleString()}
                                    {completeLiveSummary.scrapVal > 0 ? ` + إسكراب: ${completeLiveSummary.scrapVal.toLocaleString()}` : ''}) ⇄ دائن 1150 (خامات: {completeLiveSummary.rawCost.toLocaleString()})
                                    {completeLiveSummary.labor > 0 ? ` + دائن 5210 (أجور: ${completeLiveSummary.labor.toLocaleString()})` : ''}
                                    {completeLiveSummary.overhead > 0 ? ` + دائن 5240 (تشغيل: ${completeLiveSummary.overhead.toLocaleString()})` : ''}
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-4">
                                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={completeForm.updateProductCost}
                                        onChange={e => setCompleteForm(p => ({ ...p, updateProductCost: e.target.checked }))}
                                        className="rounded border-gray-300 text-blue-700"
                                    />
                                    <span>تحديث تكلفة الوحدة للمنتج النهائي تلقائياً</span>
                                </label>
                                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={completeForm.allowNegativeStock}
                                        onChange={e => setCompleteForm(p => ({ ...p, allowNegativeStock: e.target.checked }))}
                                        className="rounded border-gray-300 text-amber-600"
                                    />
                                    <span>السماح بالإغلاق حتى مع تجاوز رصيد الخام الدفتري</span>
                                </label>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setCompletingOrder(null)}>إلغاء</Button>
                                <Button type="submit" disabled={submittingComplete} variant="primary" className="bg-emerald-600 hover:bg-emerald-700">
                                    {submittingComplete ? 'جاري الترحيل...' : 'تأكيد الإنتاج وترحيل المخزون و GL'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
