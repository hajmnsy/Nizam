'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    ArrowLeft, Check, Package as PackageIcon, Clock,
    CheckCircle, Layers, User, Truck, Loader2
} from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'
import InvoiceBarcode from '@/components/InvoiceBarcode'

interface SaleItem {
    id: number
    productId: number
    product?: {
        name: string
        thickness?: number | null
    }
    quantity: number
    deliveredQuantity?: number
}

interface Sale {
    id: number
    invoiceNumber?: number | null
    deliveryCode?: string | null
    customer: string
    createdAt: string
    status: string
    deliveryStatus?: string
    deliveredAt?: string
    deliveredBy?: string
    deliveryNotes?: string
    branchId?: number
    dispatchBranchId?: number | null
    items: SaleItem[]
}

export default function WarehouseOrderDetails() {
    const params = useParams()
    const [order, setOrder] = useState<Sale | null>(null)
    const [loading, setLoading] = useState(true)
    const [modalOpen, setModalOpen] = useState(false)

    const fetchOrder = () => {
        fetch(`/api/sales/${params.id}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => setOrder(data))
            .catch(console.error)
            .finally(() => setLoading(false))
    }

    useEffect(() => {
        fetchOrder()
    }, [params.id])

    if (loading) {
        return (
            <WorkspaceShell maxWidthClass="max-w-[1200px]">
                <div className="flex-1 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                    <Loader2 className="animate-spin text-blue-600" size={20} />
                    <span>جاري تحميل بيانات الطلب...</span>
                </div>
            </WorkspaceShell>
        )
    }

    if (!order) {
        return (
            <WorkspaceShell maxWidthClass="max-w-[1200px]">
                <div className="flex-1 flex items-center justify-center text-sm font-bold text-rose-600">
                    الطلب غير موجود
                </div>
            </WorkspaceShell>
        )
    }

    const isFullyDelivered = order.deliveryStatus === 'DELIVERED'
    const isPartial = order.deliveryStatus === 'PARTIAL'

    const totalQty = (order.items || []).reduce((sum, it) => sum + (it.quantity || 0), 0)
    const deliveredQty = (order.items || []).reduce((sum, it) => sum + (it.deliveredQuantity || (isFullyDelivered ? it.quantity : 0)), 0)
    const remainingQty = Math.max(0, totalQty - deliveredQty)

    return (
        <WorkspaceShell maxWidthClass="max-w-[1200px]" bodyClassName="px-3 py-2 gap-2">
            {/* Compact Header Bar */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <Link
                        href="/warehouse"
                        className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                    >
                        <ArrowLeft size={14} />
                        <span>رجوع للمخزن</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <PackageIcon className="text-blue-600" size={18} />
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                تجهيز طلب #{order.invoiceNumber || order.id} — {order.customer || 'عميل نقدي'}
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                تاريخ الفاتورة: {new Date(order.createdAt).toLocaleString('ar-SD')}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 border ${
                        isFullyDelivered
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : isPartial
                            ? 'bg-blue-50 text-blue-900 border-blue-300'
                            : 'bg-amber-50 text-amber-900 border-amber-300'
                    }`}>
                        {isFullyDelivered && <CheckCircle size={13} className="text-emerald-600" />}
                        {isPartial && <Layers size={13} className="text-blue-600" />}
                        {!isFullyDelivered && !isPartial && <Clock size={13} className="text-amber-600" />}
                        <span>
                            {isFullyDelivered ? 'تم التسليم بالكامل' : isPartial ? 'استلام جزئي' : 'بانتظار الاستلام'}
                        </span>
                    </span>

                    <Link href={`/sales/${order.id}?mode=delivery`}>
                        <Button variant="outline" size="sm" className="h-8 px-3 text-xs font-bold">
                            طباعة إذن الاستلام
                        </Button>
                    </Link>
                </div>
            </div>

            {/* Bounded 12-Col Split Workspace */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                <Card noPadding className="lg:col-span-8 min-h-0 p-3.5 shadow-2xs border border-slate-200 flex flex-col gap-2.5 overflow-hidden">
                    {/* Customer & Quantity Summary Box */}
                    <div className="shrink-0 bg-slate-50 p-3 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div>
                            <span className="text-slate-500 font-bold block text-[10.5px]">المطلوب / المستلم / المتبقي</span>
                            <span className="font-bold font-mono text-slate-900">
                                {totalQty} / <span className="text-emerald-700">{deliveredQty}</span> / <span className="text-amber-700">{remainingQty}</span>
                            </span>
                        </div>
                        <div>
                            <span className="text-slate-500 font-bold text-[10.5px] flex items-center gap-1">
                                <User size={11} /> المستلم / السائق
                            </span>
                            <span className="font-bold text-slate-900">{order.deliveredBy || '—'}</span>
                        </div>
                        <div>
                            <span className="text-slate-500 font-bold text-[10.5px] flex items-center gap-1">
                                <Truck size={11} /> ملاحظات التسليم
                            </span>
                            <span className="font-medium text-slate-800 truncate block">{order.deliveryNotes || '—'}</span>
                        </div>
                    </div>

                    {/* Bounded Scrollable Items List */}
                    <div className="shrink-0 flex items-center justify-between">
                        <h3 className="font-black text-xs text-slate-800 flex items-center gap-1.5">
                            <Layers size={14} className="text-blue-600" />
                            قائمة الأصناف للتجهيز والصرف ({order.items.length})
                        </h3>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2 pr-0.5">
                        {order.items.map((item, idx) => {
                            const itemDelivered = item.deliveredQuantity ?? (isFullyDelivered ? item.quantity : 0)
                            const itemRemaining = Math.max(0, item.quantity - itemDelivered)
                            const isComplete = itemDelivered >= item.quantity

                            return (
                                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 bg-white gap-2">
                                    <div className="flex items-center gap-2.5">
                                        <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center text-blue-700 font-bold text-xs font-mono shrink-0">
                                            {idx + 1}
                                        </div>
                                        <div>
                                            <span className="font-bold text-xs text-slate-900 block">
                                                {item.product?.name || `صنف #${item.productId}`}
                                            </span>
                                            <span className="text-[10.5px] text-slate-500">
                                                المطلوب بالفاتورة: <strong className="font-mono text-slate-700">{item.quantity}</strong> قطعة
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 self-end sm:self-auto font-mono text-xs">
                                        <span className={`px-2 py-0.5 rounded-md font-bold ${
                                            isComplete ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                                        }`}>
                                            المستلم: {itemDelivered}
                                        </span>
                                        <span className={`px-2 py-0.5 rounded-md font-bold ${
                                            itemRemaining > 0 ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-slate-100 text-slate-400'
                                        }`}>
                                            المتبقي: {itemRemaining}
                                        </span>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </Card>

                {/* Actions Card */}
                <Card noPadding className="lg:col-span-4 min-h-0 p-4 shadow-2xs border border-slate-200 flex flex-col justify-between overflow-y-auto custom-scrollbar">
                    <div className="space-y-3">
                        <h2 className="font-black text-sm text-slate-900">إجراءات التسليم والصرف</h2>
                        <p className="text-xs text-slate-500 leading-relaxed">
                            يمكنك تأكيد تسليم كافة الأصناف، أو تصحيح الكميات المستلمة إذا استلم العميل جزءاً وبقي جزء بالمخزن.
                        </p>

                        <Button
                            onClick={() => setModalOpen(true)}
                            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-xs font-black shadow-md flex items-center justify-center gap-2"
                        >
                            <Check size={16} />
                            <span>تسليم / تغيير المخزن وتصحيح الأصناف</span>
                        </Button>

                        {order.deliveryCode && (
                            <div className="flex justify-center py-2 border-t border-slate-100">
                                <InvoiceBarcode code={order.deliveryCode} saleId={order.id} compact />
                            </div>
                        )}
                    </div>

                    <p className="text-[11px] text-slate-400 text-center pt-2 border-t border-slate-100">
                        سيتم تحديث رصيد البضاعة المباعة والمتبقية بالمخزن فور الحفظ.
                    </p>
                </Card>
            </div>

            {/* Delivery Correction Modal */}
            <DeliveryCorrectionModal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                sale={order}
                onSuccess={(updated) => {
                    setOrder(updated)
                    setModalOpen(false)
                }}
            />
        </WorkspaceShell>
    )
}
