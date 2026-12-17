'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { Plus, Package, Calendar, ClipboardCheck, AlertTriangle, CheckCircle2, Clock } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface Purchase {
    id: number
    invoiceNumber?: string
    supplier: string
    total: number
    status: string
    receiptStatus?: string
    orderedTotalQty?: number
    receivedTotalQty?: number
    varianceTotalQty?: number
    createdAt: string
    items: any[]
    goodsReceipts?: any[]
}

export default function PurchasesList() {
    const [purchases, setPurchases] = useState<Purchase[]>([])
    const [loading, setLoading] = useState(true)
    const [date, setDate] = useState<string>('')

    const refreshPurchases = () => {
        setLoading(true)
        const dateQuery = date ? `?date=${date}` : ''
        fetch(`/api/purchases${dateQuery}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setPurchases(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        refreshPurchases()
    }, [date])

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف فاتورة المشتريات هذه؟')) return

        try {
            const res = await fetch(`/api/purchases/${id}`, { method: 'DELETE' })
            if (res.ok) {
                refreshPurchases()
            } else {
                const data = await res.json()
                alert(data.error || 'حدث خطأ أثناء الحذف')
            }
        } catch (e) {
            console.error(e)
            alert('تعذر الاتصال بالخادم')
        }
    }

    const renderReceiptBadge = (p: Purchase) => {
        const ordered = p.orderedTotalQty ?? p.items.reduce((s, i) => s + (i.quantity || 0), 0)
        const received = p.receivedTotalQty ?? 0
        const st = p.receiptStatus || 'PENDING'

        if (st === 'RECEIVED') {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 size={13} />
                    <span>مطابق ومستلم ({received}/{ordered})</span>
                </span>
            )
        }
        if (st === 'VARIANCE') {
            const diff = received - ordered
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                    <AlertTriangle size={13} />
                    <span>فرق بالوارد ({received}/{ordered} {diff > 0 ? `+${diff}` : diff})</span>
                </span>
            )
        }
        if (st === 'PARTIAL') {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-blue-100 text-blue-800 border border-blue-300">
                    <Clock size={13} />
                    <span>استلام جزئي ({received}/{ordered})</span>
                </span>
            )
        }
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                <Clock size={13} />
                <span>بانتظار الاستلام بالمخزن (0/{ordered})</span>
            </span>
        )
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa]">
            <Navbar />
            <div className="max-w-[1460px] mx-auto px-3 sm:px-4 py-3 space-y-3">
                {/* Unified Compact Header Bar */}
                <section className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                            <Package className="text-blue-700" size={18} />
                            <span>فواتير المشتريات (المصانع والموردين)</span>
                        </h1>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            تقييد فواتير الشراء مع المصانع — وتُعتمد الكميات بالمخزون عبر «الوارد المستلم» مع المقارنة التلقائية
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center bg-white rounded-lg border border-gray-300 h-8 px-2 gap-1.5">
                            <Calendar size={13} className="text-slate-400" />
                            <input
                                type="date"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="border-none text-xs font-mono font-semibold text-slate-800 outline-none w-28 bg-transparent"
                            />
                            {date && (
                                <button
                                    type="button"
                                    onClick={() => setDate('')}
                                    className="text-[10.5px] font-semibold text-blue-700 hover:underline px-1"
                                >
                                    الكل
                                </button>
                            )}
                        </div>
                        <Link
                            href="/goods-receipts"
                            className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                            <ClipboardCheck size={14} />
                            <span>الوارد المستلم</span>
                        </Link>
                        <Link
                            href="/purchases/new"
                            className="h-8 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                            <Plus size={14} />
                            <span>فاتورة شراء جديدة</span>
                        </Link>
                    </div>
                </section>

                <Card className="overflow-hidden border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-gray-200 text-[11px]">
                                <tr>
                                    <th className="py-2.5 px-3">رقم الفاتورة</th>
                                    <th className="py-2.5 px-3">المورد / المصنع</th>
                                    <th className="py-2.5 px-3">التاريخ</th>
                                    <th className="py-2.5 px-3">طريقة السداد</th>
                                    <th className="py-2.5 px-3">الإجمالي</th>
                                    <th className="py-2.5 px-3">الأصناف</th>
                                    <th className="py-2.5 px-3 text-center">مقارنة الوارد المستلم</th>
                                    <th className="py-2.5 px-3 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-slate-400 font-semibold">جاري التحميل...</td>
                                    </tr>
                                ) : purchases.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-12 text-center text-slate-400">
                                            <div className="flex flex-col items-center gap-2 font-semibold">
                                                <Package size={32} className="opacity-40" />
                                                <span>لا توجد فواتير مشتريات مسجلة</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    purchases.map(purchase => (
                                        <tr key={purchase.id} className="hover:bg-slate-50/70 transition-colors">
                                            <td className="py-2.5 px-3 font-mono font-bold text-slate-700">
                                                #{purchase.invoiceNumber || purchase.id}
                                            </td>
                                            <td className="py-2.5 px-3 font-bold text-slate-900">{purchase.supplier || 'مورد عام'}</td>
                                            <td className="py-2.5 px-3 text-slate-500 font-mono">
                                                {new Date(purchase.createdAt).toLocaleDateString('ar-SD')}
                                            </td>
                                            <td className="py-2.5 px-3">
                                                {(purchase as any).paymentMethod === 'DEPOSIT_DEDUCTION' ? (
                                                    <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded font-semibold">
                                                        خصم من الوديعة
                                                    </span>
                                                ) : (purchase as any).paymentMethod === 'BANK' ? (
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded font-semibold w-fit">
                                                            {(purchase as any).bankName || 'تحويل بنكي'}
                                                        </span>
                                                        {(purchase as any).bankRef && (
                                                            <span className="text-[10px] text-slate-500 font-mono">إشعار: {(purchase as any).bankRef}</span>
                                                        )}
                                                    </div>
                                                ) : (purchase as any).paymentMethod === 'CHEQUE' ? (
                                                    <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-semibold">
                                                        شيك #{(purchase as any).chequeNumber || '-'}
                                                    </span>
                                                ) : (purchase as any).paymentMethod === 'CREDIT' ? (
                                                    <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-semibold">
                                                        آجل
                                                    </span>
                                                ) : (
                                                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                                                        كاش (نقداً)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3 font-mono tabular-nums">
                                                {(purchase as any).currency && (purchase as any).currency !== 'SDG' ? (
                                                    <div className="leading-tight">
                                                        <div dir="ltr" className="font-bold text-blue-800 text-right">
                                                            {(purchase as any).currency === 'USD' ? '$' : ''}
                                                            {(((purchase as any).depositDeducted || (purchase.total / ((purchase as any).currencyRate || 1)))).toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
                                                            {(purchase as any).currency}
                                                        </div>
                                                        <div className="text-[10.5px] text-slate-500">
                                                            {purchase.total.toLocaleString('en-US')} ج.س
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="font-bold text-slate-900">
                                                        {purchase.total.toLocaleString('en-US')} ج.س
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3">
                                                <div className="flex flex-col gap-1 max-w-[230px]">
                                                    {purchase.items.map((item: any, i: number) => (
                                                        <span key={i} className="text-[11px] bg-slate-50 text-slate-700 px-2 py-0.5 rounded border border-gray-200 w-fit">
                                                            <span className="font-mono font-bold text-blue-700">{item.quantity}</span> × {item.product?.name || 'صنف'}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="py-2.5 px-3 text-center">
                                                <div className="flex flex-col items-center gap-1">
                                                    {renderReceiptBadge(purchase)}
                                                    <Link
                                                        href={`/goods-receipts?purchaseId=${purchase.id}`}
                                                        className="text-[10.5px] font-bold text-emerald-800 hover:text-white bg-emerald-50 hover:bg-emerald-600 border border-emerald-300 px-2 py-0.5 rounded transition-colors"
                                                    >
                                                        استلام ومقارنة الوارد
                                                    </Link>
                                                </div>
                                            </td>
                                            <td className="py-2.5 px-3 text-center">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleDelete(purchase.id)}
                                                    className="h-7 px-2.5 text-[11px] border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 font-semibold"
                                                >
                                                    حذف
                                                </Button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        </main>
    )
}
