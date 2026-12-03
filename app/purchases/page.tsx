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
        <main className="min-h-screen bg-slate-50">
            <Navbar />
            <div className="container mx-auto p-4 max-w-7xl animate-fade-in-up">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-5 gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-slate-800 flex items-center gap-2">
                            <Package className="text-purple-600" />
                            فواتير المشتريات (حسابات المصانع والموردين)
                        </h1>
                        <p className="text-slate-500 text-sm font-medium mt-1">
                            تُوثّق فواتير التوريد والأسعار مع المصانع — بينما يُعتمد دخول البضاعة الفعلي إلى المخزون عبر صفحة «الوارد المستلم» مع المقارنة التلقائية.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                        <Link href="/goods-receipts">
                            <Button className="flex items-center gap-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm">
                                <ClipboardCheck size={17} />
                                <span>صفحة الوارد المستلم والمقارنة</span>
                            </Button>
                        </Link>
                        <Link href="/purchases/new">
                            <Button className="flex items-center gap-2 py-2.5 px-5 shadow-md shadow-purple-200 bg-purple-600 hover:bg-purple-700 text-xs font-black">
                                <Plus size={18} />
                                <span>فاتورة شراء جديدة</span>
                            </Button>
                        </Link>
                    </div>
                </div>

                {/* Clear Operational Rule Banner */}
                <div className="mb-5 bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-2xl p-3.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                    <span>
                        ℹ️ <strong>قاعدة المخزون المعتمدة:</strong> تسجيل فاتورة مشتريات يقيّد الالتزام المالي مع المصنع/المورد ولا يضيف الكميات للمخزون تلقائياً؛ تُضاف الكميات الفعلية عند اعتمادها في{' '}
                        <Link href="/goods-receipts" className="underline font-black text-indigo-700">
                            صفحة الوارد المستلم
                        </Link>
                        {' '}ومقارنتها بالفاتورة.
                    </span>
                </div>

                <div className="flex justify-end mb-4">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-600 font-sans hidden md:inline">تاريخ الفاتورة:</span>
                        <div className="flex items-center bg-white rounded-lg border border-slate-300 shadow-sm px-2">
                            <Calendar size={16} className="text-gray-400" />
                            <input
                                type="date"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="border-none px-2 py-2 text-sm font-bold text-slate-800 outline-none w-36 bg-transparent"
                            />
                        </div>
                        <button
                            onClick={() => setDate('')}
                            className={`text-xs px-3 py-2 rounded-lg border font-bold transition-all ${date === '' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 hover:bg-slate-100 border-slate-300'}`}
                        >
                            الكل
                        </button>
                    </div>
                </div>

                <Card className="overflow-hidden border border-slate-200 shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-right">
                            <thead className="bg-slate-100 text-slate-600 font-black border-b border-slate-200 text-xs">
                                <tr>
                                    <th className="p-3.5">رقم الفاتورة</th>
                                    <th className="p-3.5">المورد / المصنع</th>
                                    <th className="p-3.5">التاريخ</th>
                                    <th className="p-3.5">طريقة السداد</th>
                                    <th className="p-3.5">الإجمالي</th>
                                    <th className="p-3.5">تفاصيل الأصناف المشتراة</th>
                                    <th className="p-3.5 text-center">مقارنة الوارد المستلم</th>
                                    <th className="p-3.5 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-gray-500 font-bold">جاري التحميل...</td>
                                    </tr>
                                ) : purchases.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-12 text-center text-gray-400">
                                            <div className="flex flex-col items-center gap-2 font-bold">
                                                <Package size={48} className="opacity-50" />
                                                <span>لا توجد فواتير مشتريات حتى الآن</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    purchases.map(purchase => (
                                        <tr key={purchase.id} className="hover:bg-slate-50 transition-colors font-bold">
                                            <td className="p-3.5 font-mono font-black text-slate-700">
                                                #{purchase.invoiceNumber || purchase.id}
                                            </td>
                                            <td className="p-3.5 font-black text-slate-800">{purchase.supplier || 'مورد عام'}</td>
                                            <td className="p-3.5 text-gray-600 text-xs font-mono">
                                                {new Date(purchase.createdAt).toLocaleDateString('ar-SD')}
                                            </td>
                                            <td className="p-3.5 text-xs">
                                                {(purchase as any).paymentMethod === 'DEPOSIT_DEDUCTION' ? (
                                                    <span className="bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md font-black">
                                                        خصم من رصيد الوديعة
                                                    </span>
                                                ) : (purchase as any).paymentMethod === 'BANK' ? (
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-md font-black w-fit">
                                                            تحويل بنكي: {(purchase as any).bankName || 'بنكي'}
                                                        </span>
                                                        {(purchase as any).bankRef && (
                                                            <span className="text-[10px] text-blue-700 font-mono">إشعار: {(purchase as any).bankRef}</span>
                                                        )}
                                                    </div>
                                                ) : (purchase as any).paymentMethod === 'CHEQUE' ? (
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="bg-purple-100 text-purple-800 border border-purple-200 px-2 py-0.5 rounded-md font-black w-fit">
                                                            شيك رقم: {(purchase as any).chequeNumber || '-'}
                                                        </span>
                                                        {(purchase as any).chequeBank && (
                                                            <span className="text-[10px] text-purple-700">بنك: {(purchase as any).chequeBank}</span>
                                                        )}
                                                    </div>
                                                ) : (purchase as any).paymentMethod === 'CREDIT' ? (
                                                    <span className="bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-md font-black">
                                                        آجل (على الحساب)
                                                    </span>
                                                ) : (
                                                    <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-black">
                                                        كاش (نقداً)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-3.5 font-mono font-black text-slate-800">
                                                <div>{purchase.total.toLocaleString()} ج.س</div>
                                                {(purchase as any).currency && (purchase as any).currency !== 'SDG' && (
                                                    <div className="text-xs text-purple-700 font-bold">
                                                        {(purchase as any).currency === 'USD' ? '$' : (purchase as any).currency}{' '}
                                                        {(((purchase as any).depositDeducted || (purchase.total / ((purchase as any).currencyRate || 1)))).toLocaleString()}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="p-3.5">
                                                <div className="flex flex-col gap-1 max-w-[240px]">
                                                    {purchase.items.map((item: any, i: number) => (
                                                        <span key={i} className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 w-fit whitespace-normal text-right leading-tight">
                                                            <span className="font-bold text-purple-600">{item.quantity}</span> × {item.product?.name || 'صنف'}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <div className="flex flex-col items-center gap-1.5">
                                                    {renderReceiptBadge(purchase)}
                                                    <Link
                                                        href={`/goods-receipts?purchaseId=${purchase.id}`}
                                                        className="text-[11px] font-black text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors"
                                                    >
                                                        📥 استلام ومقارنة الوارد
                                                    </Link>
                                                </div>
                                            </td>
                                            <td className="p-3.5 text-center">
                                                <Button
                                                    variant="outline"
                                                    onClick={() => handleDelete(purchase.id)}
                                                    className="px-3 py-1 text-xs border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 font-bold"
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
