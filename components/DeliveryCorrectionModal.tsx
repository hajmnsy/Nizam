'use client'

import { useState, useEffect, useMemo } from 'react'
import {
    PackageCheck, Clock, CheckCircle, X, Truck,
    AlertCircle, Loader2, Layers, Check, RotateCcw,
    ArrowLeftRight, Printer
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
        const fallbackBranchId = sale.dispatchBranchId || sale.branchId || 1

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

    useEffect(() => {
        if (!isOpen) return
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !saving) onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [isOpen, saving, onClose])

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
        <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-3 print:hidden"
            onClick={e => {
                if (e.target === e.currentTarget && !saving) onClose()
            }}
        >
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[94dvh] overflow-hidden flex flex-col border border-slate-200 border-t-2 border-t-blue-700">
                {/* 1. COMPACT SINGLE-LINE HEADER */}
                <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <PackageCheck className="text-blue-700 shrink-0" size={18} />
                        <h3 className="font-extrabold text-slate-900 text-sm whitespace-nowrap">
                            تصحيح الاستلام والمخزن
                        </h3>
                        <span className="font-mono text-xs font-extrabold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                            #{sale.invoiceNumber || sale.id}
                        </span>
                        <span className="text-xs font-bold text-slate-700 truncate max-w-[200px]">
                            {sale.customer}
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={handleDeliverAll}
                            className="h-6 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold flex items-center gap-1 transition-colors"
                        >
                            <Check size={13} />
                            <span>صرف الكل</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleResetAll}
                            className="h-6 px-2 rounded-md bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                            <RotateCcw size={12} />
                            <span>تصفير</span>
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={saving}
                            className="h-6 w-6 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200 flex items-center justify-center transition-colors"
                            title="إغلاق (Esc)"
                        >
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* 2. BODY (NO OUTER SCROLL ON 1366×640 — ONLY TABLE SCROLLS IF > 6 ITEMS) */}
                <div className="p-2.5 sm:p-3 space-y-2 flex-1 min-h-0 flex flex-col overflow-hidden">
                    {error && (
                        <div className="px-2.5 py-1.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-[11px] font-bold flex items-center gap-1.5 shrink-0">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Instant Gate Pass Issued Banner (compact single line) */}
                    {justCreatedDispatch && (
                        <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-300 rounded-lg flex flex-wrap items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2 text-emerald-950 text-xs font-bold">
                                <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                                <span>
                                    تم اعتماد الصرف وإصدار إذن خروج{' '}
                                    <span className="font-mono text-emerald-800" dir="ltr">
                                        GP-{String(justCreatedDispatch.dispatchNumber).padStart(4, '0')}
                                    </span>
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <a
                                    href={`/warehouse/gate-pass/${justCreatedDispatch.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 h-7 px-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold transition-colors"
                                >
                                    <Printer size={13} />
                                    <span>طباعة الإذن</span>
                                </a>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="h-7 px-2.5 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] font-bold"
                                >
                                    إغلاق
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Compact Status + Bulk Warehouse Switcher Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 text-[11px] shrink-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-extrabold border ${
                                    summary.status === 'DELIVERED'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : summary.status === 'PARTIAL'
                                        ? 'bg-blue-50 text-blue-800 border-blue-300'
                                        : 'bg-amber-50 text-amber-900 border-amber-300'
                                }`}
                            >
                                {summary.status === 'DELIVERED' && <CheckCircle size={12} />}
                                {summary.status === 'PARTIAL' && <Layers size={12} />}
                                {summary.status === 'PENDING' && <Clock size={12} />}
                                {summary.status === 'DELIVERED'
                                    ? 'تسليم كامل'
                                    : summary.status === 'PARTIAL'
                                    ? 'استلام جزئي'
                                    : 'بانتظار الاستلام'}
                            </span>
                            <span className="text-slate-600 font-bold">
                                المطلوب: <strong className="font-mono text-slate-900">{summary.totalOrdered}</strong>
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="text-emerald-700 font-bold">
                                المستلم: <strong className="font-mono">{summary.totalDelivered}</strong>
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="text-amber-700 font-bold">
                                المتبقي: <strong className="font-mono">{summary.totalRemaining}</strong>
                            </span>
                        </div>

                        {branches.length > 1 && (
                            <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-[10.5px] font-bold text-indigo-900 flex items-center gap-1">
                                    <ArrowLeftRight size={12} className="text-indigo-600" />
                                    <span>تحويل الكل:</span>
                                </span>
                                {branches.map(b => (
                                    <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => handleBulkBranchChange(b.id)}
                                        className="h-5 px-2 rounded bg-white hover:bg-indigo-600 hover:text-white text-indigo-900 border border-indigo-300 font-bold text-[10.5px] transition-colors"
                                    >
                                        {b.name}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Compact Items Table (Zero Bloat — Fits 3–6 items cleanly without scrolling!) */}
                    <div className="border border-slate-200 rounded-lg overflow-hidden bg-white flex-1 min-h-0 flex flex-col">
                        <div className="overflow-y-auto flex-1 max-h-[225px]">
                            <table className="w-full text-right border-collapse text-[11.5px]">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                    <tr>
                                        <th className="py-1.5 px-2 w-8 text-center">#</th>
                                        <th className="py-1.5 px-2">الصنف والمواصفات</th>
                                        {branches.length > 0 && <th className="py-1.5 px-2 w-52">مخزن الصرف (المتاح)</th>}
                                        <th className="py-1.5 px-2 w-14 text-center">المطلوب</th>
                                        <th className="py-1.5 px-2 w-44 text-center">الكمية المستلمة</th>
                                        <th className="py-1.5 px-2 w-16 text-center">المتبقي</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {itemStates.map((item, idx) => {
                                        const remaining = Math.max(0, item.quantity - item.deliveredQuantity)
                                        const isItemComplete = item.deliveredQuantity >= item.quantity
                                        const warehouseChanged = item.dispatchBranchId !== item.originalBranchId
                                        const willSplitRemaining =
                                            warehouseChanged &&
                                            item.originalDeliveredQuantity > 0 &&
                                            item.originalDeliveredQuantity < item.quantity
                                        const itemStocks = stockByItem[item.id] || {}

                                        return (
                                            <tr
                                                key={item.id}
                                                className={warehouseChanged ? 'bg-indigo-50/50' : 'hover:bg-slate-50/70'}
                                            >
                                                <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-500">
                                                    {idx + 1}
                                                </td>
                                                <td className="py-1.5 px-2">
                                                    <div className="font-bold text-slate-900 leading-snug">
                                                        {item.productName}
                                                    </div>
                                                    {warehouseChanged && (
                                                        <div className="text-[10px] font-bold text-indigo-700 mt-0.5">
                                                            {willSplitRemaining
                                                                ? `تقسيم: ${item.originalDeliveredQuantity} بـ${getBranchName(item.originalBranchId)} + ${item.quantity - item.originalDeliveredQuantity} بـ${getBranchName(item.dispatchBranchId)}`
                                                                : `تحويل: ${getBranchName(item.originalBranchId)} ← ${getBranchName(item.dispatchBranchId)}`}
                                                        </div>
                                                    )}
                                                </td>

                                                {branches.length > 0 && (
                                                    <td className="py-1.5 px-2">
                                                        <select
                                                            value={item.dispatchBranchId}
                                                            onChange={e => handleItemBranchChange(item.id, parseInt(e.target.value, 10))}
                                                            className={`w-full h-7 px-2 rounded-md border font-bold text-[11px] outline-none transition-colors ${
                                                                warehouseChanged
                                                                    ? 'bg-indigo-600 text-white border-indigo-700'
                                                                    : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-white'
                                                            }`}
                                                        >
                                                            {branches.map(b => {
                                                                const avail = itemStocks[b.id]
                                                                const stockHint = avail !== undefined ? ` (${avail})` : ''
                                                                return (
                                                                    <option key={b.id} value={b.id} className="bg-white text-slate-900">
                                                                        {b.name}
                                                                        {stockHint}
                                                                    </option>
                                                                )
                                                            })}
                                                        </select>
                                                    </td>
                                                )}

                                                <td className="py-1.5 px-2 text-center font-mono font-extrabold text-slate-900">
                                                    {item.quantity}
                                                </td>

                                                <td className="py-1.5 px-2">
                                                    <div className="flex items-center justify-center gap-1">
                                                        <div className="flex items-center border border-slate-300 rounded-md overflow-hidden bg-white">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleItemQuantityChange(item.id, item.deliveredQuantity - 1)}
                                                                disabled={item.deliveredQuantity <= 0}
                                                                className="w-6 h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-30 font-extrabold text-sm"
                                                            >
                                                                -
                                                            </button>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={item.quantity}
                                                                value={item.deliveredQuantity}
                                                                onChange={e => handleItemQuantityChange(item.id, parseInt(e.target.value) || 0)}
                                                                className="w-12 h-7 text-center font-mono font-extrabold text-xs outline-none border-x border-slate-200"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => handleItemQuantityChange(item.id, item.deliveredQuantity + 1)}
                                                                disabled={item.deliveredQuantity >= item.quantity}
                                                                className="w-6 h-7 flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-30 font-extrabold text-sm"
                                                            >
                                                                +
                                                            </button>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleItemQuantityChange(item.id, isItemComplete ? 0 : item.quantity)
                                                            }
                                                            className={`h-7 px-2 rounded-md border text-[10.5px] font-bold transition-colors ${
                                                                isItemComplete
                                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-amber-50 hover:text-amber-900'
                                                                    : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-emerald-600 hover:text-white'
                                                            }`}
                                                            title={isItemComplete ? 'تصفير الصنف' : 'تسليم كامل الكمية'}
                                                        >
                                                            {isItemComplete ? '✓' : 'الكل'}
                                                        </button>
                                                    </div>
                                                </td>

                                                <td className="py-1.5 px-2 text-center font-mono font-extrabold">
                                                    {remaining === 0 ? (
                                                        <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px]">
                                                            تم
                                                        </span>
                                                    ) : (
                                                        <span className="text-amber-700">{remaining}</span>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Inline Warehouse Transfer Reason (only when a branch was changed) */}
                    {summary.changedWarehousesCount > 0 && (
                        <div className="bg-indigo-50 border border-indigo-300 px-2.5 py-1.5 rounded-lg flex flex-wrap items-center gap-2 shrink-0">
                            <span className="text-[11px] font-extrabold text-indigo-950 flex items-center gap-1 whitespace-nowrap">
                                <ArrowLeftRight size={13} className="text-indigo-700" />
                                <span>تحويل ({summary.changedWarehousesCount}) صنف:</span>
                            </span>
                            <input
                                type="text"
                                value={warehouseChangeReason}
                                onChange={e => setWarehouseChangeReason(e.target.value)}
                                placeholder="سبب تغيير المخزن (اختياري)..."
                                className="flex-1 min-w-[200px] h-7 text-[11px] font-semibold bg-white border border-indigo-300 rounded-md px-2 outline-none focus:border-indigo-600"
                            />
                        </div>
                    )}

                    {/* Single-Row Compact Driver / Vehicle / Notes Strip */}
                    {summary.status !== 'PENDING' && (
                        <div className="bg-slate-50 px-2.5 py-2 rounded-lg border border-slate-200 shrink-0">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-[10.5px] font-extrabold text-slate-700 flex items-center gap-1">
                                    <Truck size={12} className="text-blue-700" />
                                    <span>بيانات التسليم والعربة (اختياري)</span>
                                </span>
                                {summary.newDispatchedPieces > 0 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                        سيصدر إذن خروج لعدد {summary.newDispatchedPieces} قطعة
                                    </span>
                                )}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-12 gap-1.5">
                                <input
                                    type="text"
                                    value={deliveredBy}
                                    onChange={e => setDeliveredBy(e.target.value)}
                                    placeholder="اسم المستلم"
                                    className="sm:col-span-3 h-7 text-[11px] font-semibold bg-white border border-slate-300 rounded-md px-2 outline-none focus:border-blue-600"
                                />
                                <input
                                    type="text"
                                    value={vehicleNumber}
                                    onChange={e => setVehicleNumber(e.target.value)}
                                    placeholder="رقم العربة"
                                    className="sm:col-span-2 h-7 text-[11px] font-semibold bg-white border border-slate-300 rounded-md px-2 outline-none focus:border-blue-600"
                                />
                                <input
                                    type="text"
                                    value={driverName}
                                    onChange={e => setDriverName(e.target.value)}
                                    placeholder="اسم السائق"
                                    className="sm:col-span-2 h-7 text-[11px] font-semibold bg-white border border-slate-300 rounded-md px-2 outline-none focus:border-blue-600"
                                />
                                <input
                                    type="text"
                                    value={driverPhone}
                                    onChange={e => setDriverPhone(e.target.value)}
                                    placeholder="هاتف السائق"
                                    dir="ltr"
                                    className="sm:col-span-2 h-7 text-[11px] font-mono bg-white border border-slate-300 rounded-md px-2 outline-none focus:border-blue-600 text-right"
                                />
                                <input
                                    type="text"
                                    value={deliveryNotes}
                                    onChange={e => setDeliveryNotes(e.target.value)}
                                    placeholder="ملاحظات التسليم..."
                                    className="col-span-2 sm:col-span-3 h-7 text-[11px] font-semibold bg-white border border-slate-300 rounded-md px-2 outline-none focus:border-blue-600"
                                />
                            </div>
                        </div>
                    )}

                    {/* Ultra-Compact Horizontal Gate Passes Chips (No vertical bloat!) */}
                    {dispatches.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-[10.5px] shrink-0">
                            <span className="font-extrabold text-slate-700 flex items-center gap-1 ml-1">
                                <Printer size={12} className="text-blue-700" />
                                <span>أذونات سابقة ({dispatches.length}):</span>
                            </span>
                            {dispatches.slice(0, 6).map((d: any) => {
                                const pcs = (d.items || []).reduce((s: number, it: any) => s + (it.quantity || 0), 0)
                                return (
                                    <a
                                        key={d.id}
                                        href={`/warehouse/gate-pass/${d.id}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-50 hover:bg-blue-50 text-slate-800 hover:text-blue-800 border border-slate-300 font-bold transition-colors"
                                        title={`طباعة إذن الخروج GP-${String(d.dispatchNumber).padStart(4, '0')}`}
                                    >
                                        <span className="font-mono text-blue-700" dir="ltr">
                                            GP-{String(d.dispatchNumber).padStart(4, '0')}
                                        </span>
                                        <span className="text-slate-500">({pcs} ق)</span>
                                    </a>
                                )
                            })}
                        </div>
                    )}
                </div>

                {/* 3. COMPACT FOOTER */}
                <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    <div className="text-[11px] text-slate-600 font-bold">
                        الحالة:{' '}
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
                            {summary.status === 'PENDING' && 'بانتظار الاستلام'}
                        </strong>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={onClose}
                            disabled={saving}
                            className="h-8 px-3 text-xs font-bold"
                        >
                            إلغاء
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleSave}
                            disabled={saving}
                            className={`h-8 px-4 text-xs font-extrabold flex items-center gap-1.5 ${
                                summary.changedWarehousesCount > 0
                                    ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                    : summary.status === 'DELIVERED'
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : summary.status === 'PARTIAL'
                                    ? 'bg-blue-700 hover:bg-blue-800 text-white'
                                    : 'bg-amber-600 hover:bg-amber-700 text-white'
                            }`}
                        >
                            {saving && <Loader2 size={13} className="animate-spin" />}
                            <span>
                                {saving
                                    ? 'جاري الحفظ...'
                                    : summary.changedWarehousesCount > 0
                                    ? 'حفظ التحويل والاستلام'
                                    : 'حفظ الاستلام'}
                            </span>
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
