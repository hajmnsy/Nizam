'use client'

import { useState, useEffect, useMemo } from 'react'
import {
    PackageCheck, Clock, CheckCircle, X, User, Truck,
    AlertCircle, Loader2, Layers, Check, RotateCcw,
    Building2, ArrowLeftRight, QrCode, Printer, Phone
} from 'lucide-react'
import Button from '@/components/ui/Button'

interface ItemDeliveryState {
    id: number
    productId: number
    productSku?: string | null
    productName: string
    quantity: number
    originalDeliveredQuantity: number
    deliveredQuantity: number
    originalBranchId: number
    dispatchBranchId: number
}

interface BranchOption {
    id: number
    name: string
    code?: string
}

interface DeliveryCorrectionModalProps {
    isOpen: boolean
    onClose: () => void
    sale: {
        id: number
        invoiceNumber?: number | null
        deliveryCode?: string | null
        customer: string
        deliveryStatus?: string | null
        deliveredAt?: string | null
        deliveredBy?: string | null
        deliveryNotes?: string | null
        vehicleNumber?: string | null
        driverName?: string | null
        branchId?: number
        dispatchBranchId?: number | null
        total?: number
        items?: any[]
        dispatches?: any[]
    } | null
    initialBranches?: BranchOption[]
    initialStockByItem?: Record<number, Record<number, number>>
    onSuccess: (updatedSale: any) => void
}

export default function DeliveryCorrectionModal({
    isOpen,
    onClose,
    sale,
    initialBranches,
    initialStockByItem,
    onSuccess
}: DeliveryCorrectionModalProps) {
    const [itemStates, setItemStates] = useState<ItemDeliveryState[]>([])
    const [deliveredBy, setDeliveredBy] = useState('')
    const [deliveryNotes, setDeliveryNotes] = useState('')
    const [vehicleNumber, setVehicleNumber] = useState('')
    const [driverName, setDriverName] = useState('')
    const [driverPhone, setDriverPhone] = useState('')
    const [warehouseChangeReason, setWarehouseChangeReason] = useState('')
    const [branches, setBranches] = useState<BranchOption[]>(initialBranches || [])
    const [stockByItem, setStockByItem] = useState<Record<number, Record<number, number>>>(initialStockByItem || {})
    const [dispatches, setDispatches] = useState<any[]>([])
    const [justCreatedDispatch, setJustCreatedDispatch] = useState<any | null>(null)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        if (!isOpen || !sale) return

        setDeliveredBy(sale.deliveredBy || '')
        setDeliveryNotes(sale.deliveryNotes || '')
        setVehicleNumber(sale.vehicleNumber || '')
        setDriverName(sale.driverName || '')
        setDriverPhone('')
        setWarehouseChangeReason('')
        setJustCreatedDispatch(null)
        setError('')

        if (Array.isArray(sale.dispatches)) {
            setDispatches(sale.dispatches)
        } else {
            setDispatches([])
            fetch(`/api/sales/${sale.id}`, { cache: 'no-store' })
                .then(r => (r.ok ? r.json() : null))
                .then(full => {
                    if (full && Array.isArray(full.dispatches)) setDispatches(full.dispatches)
                })
                .catch(() => {})
        }

        const isFullyDelivered = sale.deliveryStatus === 'DELIVERED'
        const fallbackBranchId = sale.dispatchBranchId || sale.branchId || 4

        if (Array.isArray(sale.items) && sale.items.length > 0) {
            setItemStates(
                sale.items.map((it: any) => {
                    const qty = parseInt(it.quantity) || 0
                    let delivered =
                        it.deliveredQuantity !== undefined && it.deliveredQuantity !== null
                            ? parseInt(it.deliveredQuantity)
                            : isFullyDelivered
                            ? qty
                            : 0
                    delivered = Math.max(0, Math.min(qty, delivered))

                    const bId = it.dispatchBranchId || it.product?.branchId || fallbackBranchId

                    return {
                        id: it.id,
                        productId: it.productId,
                        productSku: it.product?.sku || null,
                        productName: it.product?.name || it.name || `صنف #${it.productId}`,
                        quantity: qty,
                        originalDeliveredQuantity: delivered,
                        deliveredQuantity: delivered,
                        originalBranchId: bId,
                        dispatchBranchId: bId
                    }
                })
            )
        } else {
            setItemStates([])
        }

        // Load branches + live cross-branch stock so warehouse keeper sees availability across all 3 warehouses!
        if (initialBranches && initialBranches.length > 0 && initialStockByItem && Object.keys(initialStockByItem).length > 0) {
            setBranches(initialBranches)
            setStockByItem(initialStockByItem)
        } else {
            Promise.all([
                fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/products?allBranches=true', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
            ]).then(([brList, allProds]) => {
                if (Array.isArray(brList)) setBranches(brList)
                if (Array.isArray(brList) && Array.isArray(allProds) && Array.isArray(sale.items)) {
                    const map: Record<number, Record<number, number>> = {}
                    for (const it of sale.items) {
                        const perBranch: Record<number, number> = {}
                        for (const b of brList) {
                            const match =
                                (it.product?.sku
                                    ? allProds.find((p: any) => p.branchId === b.id && p.sku === it.product.sku)
                                    : null) ||
                                allProds.find((p: any) => p.branchId === b.id && p.name === (it.product?.name || it.name))
                            perBranch[b.id] = match ? Number(match.quantity || 0) : 0
                        }
                        map[it.id] = perBranch
                    }
                    setStockByItem(map)
                }
            })
        }
    }, [isOpen, sale, initialBranches, initialStockByItem])

    const summary = useMemo(() => {
        const totalOrdered = itemStates.reduce((sum, it) => sum + it.quantity, 0)
        const totalDelivered = itemStates.reduce((sum, it) => sum + it.deliveredQuantity, 0)
        const totalRemaining = Math.max(0, totalOrdered - totalDelivered)
        const newDispatchedPieces = itemStates.reduce(
            (sum, it) => sum + Math.max(0, it.deliveredQuantity - it.originalDeliveredQuantity),
            0
        )
        const changedWarehousesCount = itemStates.filter(it => it.dispatchBranchId !== it.originalBranchId).length

        let status: 'DELIVERED' | 'PARTIAL' | 'PENDING' = 'PENDING'
        if (totalDelivered === 0) status = 'PENDING'
        else if (totalDelivered >= totalOrdered && totalOrdered > 0) status = 'DELIVERED'
        else status = 'PARTIAL'

        return { totalOrdered, totalDelivered, totalRemaining, newDispatchedPieces, status, changedWarehousesCount }
    }, [itemStates])

    if (!isOpen || !sale) return null

    const getBranchName = (bId: number) =>
        branches.find(b => b.id === bId)?.name || `فرع #${bId}`

    const handleItemQuantityChange = (itemId: number, val: number) => {
        setItemStates(prev =>
            prev.map(item => {
                if (item.id === itemId) {
                    const bounded = Math.max(0, Math.min(item.quantity, isNaN(val) ? 0 : val))
                    return { ...item, deliveredQuantity: bounded }
                }
                return item
            })
        )
    }

    const handleItemBranchChange = (itemId: number, newBranchId: number) => {
        setItemStates(prev =>
            prev.map(item => (item.id === itemId ? { ...item, dispatchBranchId: newBranchId } : item))
        )
    }

    const handleBulkBranchChange = (newBranchId: number) => {
        if (!newBranchId) return
        setItemStates(prev => prev.map(item => ({ ...item, dispatchBranchId: newBranchId })))
    }

    const handleDeliverAll = () => {
        setItemStates(prev => prev.map(it => ({ ...it, deliveredQuantity: it.quantity })))
    }

    const handleResetAll = () => {
        setItemStates(prev => prev.map(it => ({ ...it, deliveredQuantity: 0 })))
    }

    const handleSave = async () => {
        setSaving(true)
        setError('')
        try {
            const payload = {
                deliveryStatus: summary.status,
                deliveredBy: summary.status !== 'PENDING' ? deliveredBy : null,
                deliveryNotes: summary.status !== 'PENDING' ? deliveryNotes : null,
                deliveredAt: summary.status !== 'PENDING' ? new Date().toISOString() : null,
                vehicleNumber: vehicleNumber.trim() || null,
                driverName: driverName.trim() || null,
                driverPhone: driverPhone.trim() || null,
                receiverName: deliveredBy.trim() || null,
                warehouseChangeReason: summary.changedWarehousesCount > 0 ? warehouseChangeReason.trim() || null : null,
                items: itemStates.map(it => ({
                    id: it.id,
                    deliveredQuantity: it.deliveredQuantity,
                    dispatchBranchId: it.dispatchBranchId
                }))
            }

            const res = await fetch(`/api/sales/${sale.id}/delivery`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })

            const data = await res.json()
            if (res.ok) {
                const updatedObj =
                    data.sale || {
                        ...sale,
                        deliveryStatus: summary.status,
                        deliveredBy,
                        deliveryNotes,
                        items: itemStates.map(it => ({ ...it, deliveredQuantity: it.deliveredQuantity }))
                    }
                onSuccess(updatedObj)
                if (data.createdDispatch?.id) {
                    setJustCreatedDispatch(data.createdDispatch)
                    if (Array.isArray(data.sale?.dispatches)) {
                        setDispatches(data.sale.dispatches)
                    } else {
                        setDispatches(prev => [data.createdDispatch, ...prev])
                    }
                } else {
                    onClose()
                }
            } else {
                setError(data.error || 'حدث خطأ أثناء تحديث حالة الاستلام')
            }
        } catch (e: any) {
            console.error('Error updating delivery status:', e)
            setError('تعذر الاتصال بالخادم. تأكد من اتصال الإنترنت.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 animate-fade-in print:hidden">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col animate-slide-up border border-slate-200">
                {/* Header */}
                <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/80 flex justify-between items-center shrink-0">
                    <div>
                        <h3 className="font-black text-slate-900 text-base sm:text-lg flex items-center gap-2">
                            <PackageCheck className="text-blue-600" size={22} />
                            تصحيح استلام البضاعة وتحديد مخزن الصرف
                        </h3>
                        <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                            <span>
                                فاتورة رقم <strong className="font-mono text-blue-700">#{sale.invoiceNumber || sale.id}</strong>
                            </span>
                            <span>•</span>
                            <span>
                                العميل: <strong className="text-slate-800">{sale.customer}</strong>
                            </span>
                            {sale.deliveryCode && (
                                <span className="inline-flex items-center gap-1 bg-slate-900 text-white px-2 py-0.5 rounded font-mono text-[10px] font-black" dir="ltr">
                                    <QrCode size={11} />
                                    {sale.deliveryCode}
                                </span>
                            )}
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-200 transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Body Content - Scrollable */}
                <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-center gap-2">
                            <AlertCircle size={16} />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Instant Gate Pass Issued Banner */}
                    {justCreatedDispatch && (
                        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 text-emerald-950">
                                <CheckCircle size={20} className="text-emerald-600 shrink-0" />
                                <div>
                                    <div className="text-xs font-bold">
                                        تم اعتماد الصرف وإصدار إذن خروج بوابة رسمي رقم{' '}
                                        <span className="font-mono text-emerald-800" dir="ltr">
                                            GP-{String(justCreatedDispatch.dispatchNumber).padStart(4, '0')}
                                        </span>
                                    </div>
                                    <div className="text-[11px] text-emerald-800 mt-0.5">
                                        يمكنك طباعة إذن الخروج الآن لتسليمه للسائق وأمن البوابة.
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <a
                                    href={`/warehouse/gate-pass/${justCreatedDispatch.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-2xs transition-colors"
                                >
                                    <Printer size={14} />
                                    <span>طباعة إذن الخروج الآن</span>
                                </a>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                                >
                                    إغلاق
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Overall Status Banner */}
                    <div
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                            summary.status === 'DELIVERED'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                                : summary.status === 'PARTIAL'
                                ? 'bg-blue-50 border-blue-200 text-blue-950'
                                : 'bg-amber-50 border-amber-200 text-amber-950'
                        }`}
                    >
                        <div className="flex items-center gap-2.5">
                            {summary.status === 'DELIVERED' && <CheckCircle size={22} className="text-emerald-600 shrink-0" />}
                            {summary.status === 'PARTIAL' && <Layers size={22} className="text-blue-600 shrink-0" />}
                            {summary.status === 'PENDING' && <Clock size={22} className="text-amber-600 shrink-0" />}
                            <div>
                                <div className="font-black text-sm">
                                    {summary.status === 'DELIVERED' && 'تم الاستلام والصرف بالكامل'}
                                    {summary.status === 'PARTIAL' && 'استلام جزئي (تم استلام جزء وباقي جزء بالمخزن)'}
                                    {summary.status === 'PENDING' && 'لم يأتِ صاحب البضاعة بعد (بانتظار الاستلام)'}
                                </div>
                                <div className="text-xs opacity-85 mt-0.5">
                                    المطلوب: <span className="font-bold font-mono">{summary.totalOrdered}</span> | المستلم:{' '}
                                    <span className="font-bold font-mono text-emerald-700">{summary.totalDelivered}</span> | المتبقي:{' '}
                                    <span className="font-bold font-mono text-amber-700">{summary.totalRemaining}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 self-stretch sm:self-auto">
                            <button
                                type="button"
                                onClick={handleDeliverAll}
                                className="flex-1 sm:flex-initial text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1 shadow-xs transition-colors"
                            >
                                <Check size={14} />
                                <span>صرف كل الأصناف</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleResetAll}
                                className="flex-1 sm:flex-initial text-[11px] font-bold bg-slate-200 hover:bg-slate-300 text-slate-700 px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1 transition-colors"
                            >
                                <RotateCcw size={13} />
                                <span>تصفير</span>
                            </button>
                        </div>
                    </div>

                    {/* Bulk Warehouse Switcher Strip */}
                    {branches.length > 1 && (
                        <div className="bg-indigo-50/80 border border-indigo-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 font-black text-indigo-950">
                                <ArrowLeftRight size={16} className="text-indigo-600 shrink-0" />
                                <span>تحويل مخزن الصرف لكامل الفاتورة (إذا تغيّر توفر البضاعة):</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                {branches.map(b => (
                                    <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => handleBulkBranchChange(b.id)}
                                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-600 hover:text-white text-indigo-900 border border-indigo-300 font-black text-[11px] transition-colors"
                                    >
                                        {b.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Items List with Quantity Corrections + Per-Item Warehouse Switcher */}
                    <div>
                        <div className="flex justify-between items-center mb-2">
                            <h4 className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                                <Layers size={14} className="text-blue-600" />
                                الأصناف، مخزن الصرف، والكميات المستلمة:
                            </h4>
                            <span className="text-[11px] text-slate-500 font-medium">
                                يمكنك تغيير مخزن الصرف لكل صنف بشكل مستقل 
                            </span>
                        </div>

                        <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 bg-white shadow-xs">
                            {itemStates.map((item, idx) => {
                                const remaining = Math.max(0, item.quantity - item.deliveredQuantity)
                                const isItemComplete = item.deliveredQuantity >= item.quantity
                                const isItemEmpty = item.deliveredQuantity === 0
                                const warehouseChanged = item.dispatchBranchId !== item.originalBranchId
                                const willSplitRemaining =
                                    warehouseChanged &&
                                    item.originalDeliveredQuantity > 0 &&
                                    item.originalDeliveredQuantity < item.quantity
                                const itemStocks = stockByItem[item.id] || {}

                                return (
                                    <div
                                        key={item.id}
                                        className={`p-3 sm:p-3.5 space-y-2.5 transition-colors ${
                                            warehouseChanged ? 'bg-indigo-50/40' : 'hover:bg-slate-50/60'
                                        }`}
                                    >
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                                                <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                                                    {idx + 1}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="font-bold text-xs sm:text-sm text-slate-900 leading-tight">
                                                        {item.productName}
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                                                        <span>
                                                            إجمالي الفاتورة: <strong className="font-mono text-slate-800">{item.quantity}</strong> قطعة
                                                        </span>
                                                        <span>•</span>
                                                        <span
                                                            className={`font-bold ${
                                                                isItemComplete ? 'text-emerald-600' : isItemEmpty ? 'text-amber-600' : 'text-blue-600'
                                                            }`}
                                                        >
                                                            {isItemComplete ? 'تم استلامه كاملاً' : isItemEmpty ? 'لم يُستلم منه شيء' : `متبقي ${remaining} قطعة`}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Counter / Input Controls */}
                                            <div className="flex items-center gap-2 justify-end shrink-0">
                                                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white shadow-xs">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleItemQuantityChange(item.id, item.deliveredQuantity - 1)}
                                                        disabled={item.deliveredQuantity <= 0}
                                                        className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 font-bold text-base"
                                                    >
                                                        -
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        max={item.quantity}
                                                        value={item.deliveredQuantity}
                                                        onChange={e => handleItemQuantityChange(item.id, parseInt(e.target.value) || 0)}
                                                        className="w-16 h-8 text-center font-mono font-bold text-sm outline-none border-x border-slate-200"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleItemQuantityChange(item.id, item.deliveredQuantity + 1)}
                                                        disabled={item.deliveredQuantity >= item.quantity}
                                                        className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 font-bold text-base"
                                                    >
                                                        +
                                                    </button>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => handleItemQuantityChange(item.id, item.quantity)}
                                                    className={`text-[10px] font-bold px-2 py-1.5 rounded border transition-colors ${
                                                        isItemComplete
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : 'bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100'
                                                    }`}
                                                    title="تسليم كامل الكمية لهذا الصنف"
                                                >
                                                    الكل ({item.quantity})
                                                </button>
                                            </div>
                                        </div>

                                        {/* Per-Item Warehouse Selector with Live Cross-Branch Stock */}
                                        {branches.length > 0 && (
                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                                                <div className="flex items-center gap-1.5 font-bold text-slate-600">
                                                    <Building2 size={13} className={warehouseChanged ? 'text-indigo-600' : 'text-slate-400'} />
                                                    <span>مخزن الصرف:</span>
                                                    <select
                                                        value={item.dispatchBranchId}
                                                        onChange={e => handleItemBranchChange(item.id, parseInt(e.target.value, 10))}
                                                        className={`h-8 px-2.5 rounded-lg border font-black text-xs outline-none transition-colors ${
                                                            warehouseChanged
                                                                ? 'bg-indigo-600 text-white border-indigo-700'
                                                                : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-white'
                                                        }`}
                                                    >
                                                        {branches.map(b => {
                                                            const avail = itemStocks[b.id]
                                                            const stockHint =
                                                                avail !== undefined ? ` (المتاح الآن: ${avail})` : ''
                                                            return (
                                                                <option key={b.id} value={b.id} className="bg-white text-slate-900">
                                                                    {b.name}
                                                                    {stockHint}
                                                                </option>
                                                            )
                                                        })}
                                                    </select>
                                                </div>

                                                {warehouseChanged && (
                                                    <span className="text-[10.5px] font-black text-indigo-800 bg-indigo-100 border border-indigo-300 px-2 py-0.5 rounded-md">
                                                        {willSplitRemaining
                                                            ? `سيبقى المستلم (${item.originalDeliveredQuantity}) في ${getBranchName(item.originalBranchId)} ويُحوّل المتبقي (${item.quantity - item.originalDeliveredQuantity}) إلى ${getBranchName(item.dispatchBranchId)}`
                                                            : `تحويل تلقائي للمخزون: ${getBranchName(item.originalBranchId)} ⬅️ ${getBranchName(item.dispatchBranchId)}`}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    {/* Warehouse Change Reason Box (Shown whenever any item's warehouse is switched) */}
                    {summary.changedWarehousesCount > 0 && (
                        <div className="bg-indigo-50 border-2 border-indigo-300 p-3.5 rounded-xl space-y-2 animate-fade-in">
                            <div className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                                <ArrowLeftRight size={15} className="text-indigo-700" />
                                <span>
                                    سيتم نقل أرصدة ({summary.changedWarehousesCount}) صنف تلقائياً من المخزن القديم إلى المخزن الجديد وإشعار الفرعين!
                                </span>
                            </div>
                            <input
                                type="text"
                                value={warehouseChangeReason}
                                onChange={e => setWarehouseChangeReason(e.target.value)}
                                placeholder="سبب تغيير المخزن (اختياري — مثال: تأخر العميل وتغيّر التوفر في الفرع الأصلي)"
                                className="w-full text-xs font-bold bg-white border border-indigo-300 rounded-lg p-2 outline-none focus:border-indigo-600"
                            />
                        </div>
                    )}

                    {/* Driver, Vehicle & Gate Pass Details */}
                    {summary.status !== 'PENDING' && (
                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3 animate-fade-in">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                    <Truck size={14} className="text-blue-700" />
                                    بيانات إذن خروج البوابة والسائق
                                </span>
                                {summary.newDispatchedPieces > 0 && (
                                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                                        سيصدر إذن خروج تلقائي لعدد {summary.newDispatchedPieces} قطعة
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                        <User size={12} className="text-slate-400" />
                                        اسم المستلم (العميل / المندوب):
                                    </label>
                                    <input
                                        type="text"
                                        value={deliveredBy}
                                        onChange={e => setDeliveredBy(e.target.value)}
                                        placeholder="مثال: العميل بنفسه أو اسم المندوب"
                                        className="w-full text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-2 outline-none focus:border-blue-600"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                        <Truck size={12} className="text-slate-400" />
                                        رقم العربة / اللوحة:
                                    </label>
                                    <input
                                        type="text"
                                        value={vehicleNumber}
                                        onChange={e => setVehicleNumber(e.target.value)}
                                        placeholder="مثال: دفار خ2 / 48291"
                                        className="w-full text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-2 outline-none focus:border-blue-600"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                        اسم السائق:
                                    </label>
                                    <input
                                        type="text"
                                        value={driverName}
                                        onChange={e => setDriverName(e.target.value)}
                                        placeholder="اسم سائق الشاحنة (اختياري)"
                                        className="w-full text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-2 outline-none focus:border-blue-600"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                        <Phone size={12} className="text-slate-400" />
                                        هاتف السائق:
                                    </label>
                                    <input
                                        type="text"
                                        value={driverPhone}
                                        onChange={e => setDriverPhone(e.target.value)}
                                        placeholder="09xxxxxxxx"
                                        dir="ltr"
                                        className="w-full text-xs font-mono bg-white border border-slate-300 rounded-lg px-2.5 py-2 outline-none focus:border-blue-600 text-right"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    ملاحظات الصرف والتسليم (اختياري):
                                </label>
                                <input
                                    type="text"
                                    value={deliveryNotes}
                                    onChange={e => setDeliveryNotes(e.target.value)}
                                    placeholder="مثال: دفعة أولى والباقي يحجز بالمخزن"
                                    className="w-full text-xs font-medium bg-white border border-slate-300 rounded-lg px-2.5 py-2 outline-none focus:border-blue-600"
                                />
                            </div>
                        </div>
                    )}

                    {/* Previous Gate Passes Issued for This Invoice */}
                    {dispatches.length > 0 && (
                        <div className="bg-white border border-gray-200 rounded-xl p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                    <Printer size={14} className="text-blue-700" />
                                    سجل أذونات خروج البوابة الصادرة لهذه الفاتورة ({dispatches.length})
                                </span>
                            </div>
                            <div className="divide-y divide-gray-100">
                                {dispatches.map((d: any) => {
                                    const pcs = (d.items || []).reduce((s: number, it: any) => s + (it.quantity || 0), 0)
                                    return (
                                        <div key={d.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono font-bold text-blue-700" dir="ltr">
                                                        GP-{String(d.dispatchNumber).padStart(4, '0')}
                                                    </span>
                                                    <span className="text-slate-600 font-semibold">{pcs} قطعة</span>
                                                    {d.vehicleNumber && (
                                                        <span className="text-slate-500 text-[11px]">· عربة {d.vehicleNumber}</span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-slate-400 font-mono">
                                                    {new Date(d.dispatchedAt).toLocaleString('ar-EG', {
                                                        dateStyle: 'short',
                                                        timeStyle: 'short'
                                                    })}
                                                    {d.driverName ? ` — السائق: ${d.driverName}` : ''}
                                                </div>
                                            </div>
                                            <a
                                                href={`/warehouse/gate-pass/${d.id}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 text-[11px] font-semibold shrink-0 transition-colors"
                                            >
                                                <Printer size={12} />
                                                <span>طباعة الإذن</span>
                                            </a>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* Footer Buttons */}
                <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
                    <div className="text-xs text-slate-500 font-bold">
                        الحالة الناتجة:{' '}
                        <strong
                            className={
                                summary.status === 'DELIVERED'
                                    ? 'text-emerald-700'
                                    : summary.status === 'PARTIAL'
                                    ? 'text-blue-700'
                                    : 'text-amber-700'
                            }
                        >
                            {summary.status === 'DELIVERED' && 'تم التسليم بالكامل'}
                            {summary.status === 'PARTIAL' && 'استلام جزئي'}
                            {summary.status === 'PENDING' && 'قيد الانتظار'}
                        </strong>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button variant="outline" onClick={onClose} disabled={saving} className="text-xs font-bold">
                            إلغاء
                        </Button>
                        <Button
                            onClick={handleSave}
                            disabled={saving}
                            className={`text-xs font-black flex items-center gap-1.5 px-5 ${
                                summary.changedWarehousesCount > 0
                                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                    : summary.status === 'DELIVERED'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : summary.status === 'PARTIAL'
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : 'bg-amber-600 hover:bg-amber-700 text-white'
                            }`}
                        >
                            {saving && <Loader2 size={14} className="animate-spin" />}
                            <span>
                                {saving
                                    ? 'جاري الحفظ...'
                                    : summary.changedWarehousesCount > 0
                                    ? 'حفظ تحويل المخزن وتحديث الاستلام'
                                    : 'حفظ وتحديث الاستلام'}
                            </span>
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
