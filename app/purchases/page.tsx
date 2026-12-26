'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Plus, Package, Calendar, ClipboardCheck, AlertTriangle,
    CheckCircle2, Clock, Search, RefreshCw
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useMemo } from 'react'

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

const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US')

export default function PurchasesList() {
    const [purchases, setPurchases] = useState<Purchase[]>([])
    const [loading, setLoading] = useState(true)
    const [date, setDate] = useState<string>('')
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'VARIANCE' | 'RECEIVED'>('ALL')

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

    const filteredPurchases = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return purchases.filter(p => {
            const st = p.receiptStatus || 'PENDING'
            if (statusFilter !== 'ALL' && st !== statusFilter) return false
            if (!q) return true
            return (
                String(p.invoiceNumber || p.id).toLowerCase().includes(q) ||
                (p.supplier || '').toLowerCase().includes(q) ||
                (p.items || []).some((it: any) => (it.product?.name || '').toLowerCase().includes(q))
            )
        })
    }, [purchases, searchQuery, statusFilter])

    const kpi = useMemo(() => {
        return {
            count: filteredPurchases.length,
            totalSDG: filteredPurchases.reduce((s, p) => s + Number(p.total || 0), 0),
            pending: purchases.filter(p => (p.receiptStatus || 'PENDING') === 'PENDING').length,
            partial: purchases.filter(p => p.receiptStatus === 'PARTIAL').length,
            variance: purchases.filter(p => p.receiptStatus === 'VARIANCE').length,
            received: purchases.filter(p => p.receiptStatus === 'RECEIVED').length
        }
    }, [filteredPurchases, purchases])

    const renderReceiptBadge = (p: Purchase) => {
        const ordered = p.orderedTotalQty ?? p.items.reduce((s, i) => s + (i.quantity || 0), 0)
        const received = p.receivedTotalQty ?? 0
        const st = p.receiptStatus || 'PENDING'

        if (st === 'RECEIVED') {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 size={11} />
                    <span>مطابق ({received}/{ordered})</span>
                </span>
            )
        }
        if (st === 'VARIANCE') {
            const diff = received - ordered
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-50 text-rose-800 border border-rose-300">
                    <AlertTriangle size={11} />
                    <span>فرق ({received}/{ordered} {diff > 0 ? `+${diff}` : diff})</span>
                </span>
            )
        }
        if (st === 'PARTIAL') {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-blue-50 text-blue-800 border border-blue-300">
                    <Clock size={11} />
                    <span>جزئي ({received}/{ordered})</span>
                </span>
            )
        }
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300">
                <Clock size={11} />
                <span>بانتظار الاستلام (0/{ordered})</span>
            </span>
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <div className="shrink-0">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5">
                {/* 1. COMPACT SINGLE-LINE WORKBENCH HEADER */}
                <section className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {(
                            [
                                { id: 'ALL', label: `الكل (${purchases.length})` },
                                { id: 'PENDING', label: `بانتظار (${kpi.pending})` },
                                { id: 'PARTIAL', label: `جزئي (${kpi.partial})` },
                                { id: 'VARIANCE', label: `فروقات (${kpi.variance})` },
                                { id: 'RECEIVED', label: `مطابق (${kpi.received})` }
                            ] as const
                        ).map(t => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setStatusFilter(t.id)}
                                className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold transition-colors ${
                                    statusFilter === t.id
                                        ? 'bg-blue-700 text-white'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="flex items-center bg-white rounded-md border border-slate-300 h-7 px-2 gap-1">
                            <Calendar size={12} className="text-slate-400" />
                            <input
                                type="date"
                                value={date}
                                onChange={e => setDate(e.target.value)}
                                className="border-none text-[11px] font-mono font-bold text-slate-800 outline-none w-28 bg-transparent"
                            />
                            {date && (
                                <button
                                    type="button"
                                    onClick={() => setDate('')}
                                    className="text-[10px] font-bold text-blue-700 hover:underline"
                                >
                                    الكل
                                </button>
                            )}
                        </div>
                        <Link
                            href="/goods-receipts"
                            className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-900 hover:text-white border border-emerald-300 text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors"
                        >
                            <ClipboardCheck size={13} />
                            <span>الوارد المستلم</span>
                        </Link>
                        <Link
                            href="/purchases/new"
                            className="h-7 px-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors"
                        >
                            <Plus size={13} />
                            <span>فاتورة شراء جديدة</span>
                        </Link>
                        <button
                            type="button"
                            onClick={refreshPurchases}
                            className="h-7 w-7 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center"
                            title="تحديث"
                        >
                            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </section>

                {/* 2. COMPACT KPI & SEARCH RIBBON */}
                <section className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="font-bold text-slate-600">
                            الفواتير المعروضة: <strong className="font-mono text-slate-900">{kpi.count}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-600">
                            إجمالي المشتريات: <strong className="font-mono text-blue-800">{fmt(kpi.totalSDG)} ج.س</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-amber-800">
                            بانتظار الاستلام: <strong className="font-mono">{kpi.pending}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-rose-700">
                            فروقات استلام: <strong className="font-mono">{kpi.variance}</strong>
                        </span>
                    </div>

                    <div className="relative">
                        <Search size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="بحث برقم الفاتورة، المورد، أو الصنف..."
                            className="h-6 w-56 pr-7 pl-2 rounded border border-slate-300 bg-slate-50 focus:bg-white text-[11px] font-semibold outline-none focus:border-blue-600"
                        />
                    </div>
                </section>

                {/* 3. STICKY ZERO-SCROLL PURCHASES TABLE */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-auto">
                        <table className="w-full text-right text-[11.5px] border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[10.5px]">
                                <tr>
                                    <th className="py-1.5 px-2.5">الرقم</th>
                                    <th className="py-1.5 px-2.5">المورد / المصنع</th>
                                    <th className="py-1.5 px-2.5">التاريخ</th>
                                    <th className="py-1.5 px-2.5">طريقة السداد</th>
                                    <th className="py-1.5 px-2.5 text-left">الإجمالي</th>
                                    <th className="py-1.5 px-2.5">الأصناف</th>
                                    <th className="py-1.5 px-2.5 text-center">مقارنة الوارد المستلم</th>
                                    <th className="py-1.5 px-2.5 text-center">إجراء</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-slate-400 font-bold">
                                            جاري تحميل فواتير المشتريات...
                                        </td>
                                    </tr>
                                ) : filteredPurchases.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-slate-500 font-bold">
                                            <div className="flex flex-col items-center gap-1.5">
                                                <Package size={28} className="text-slate-300" />
                                                <span>لا توجد فواتير مشتريات مطابقة حالياً</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    filteredPurchases.map(purchase => (
                                        <tr key={purchase.id} className="hover:bg-slate-50/70">
                                            <td className="py-1.5 px-2.5 font-mono font-extrabold text-blue-700 whitespace-nowrap">
                                                #{purchase.invoiceNumber || purchase.id}
                                            </td>
                                            <td className="py-1.5 px-2.5 font-extrabold text-slate-900">
                                                {purchase.supplier || 'مورد عام'}
                                            </td>
                                            <td className="py-1.5 px-2.5 text-slate-600 font-mono whitespace-nowrap">
                                                {new Date(purchase.createdAt).toLocaleDateString('en-GB')}
                                            </td>
                                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                                                {(purchase as any).paymentMethod === 'DEPOSIT_DEDUCTION' ? (
                                                    <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded text-[10.5px] font-bold">
                                                        خصم من الوديعة
                                                    </span>
                                                ) : (purchase as any).paymentMethod === 'BANK' ? (
                                                    <span className="bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 rounded text-[10.5px] font-bold">
                                                        {(purchase as any).bankName || 'تحويل بنكي'}
                                                    </span>
                                                ) : (purchase as any).paymentMethod === 'CREDIT' ? (
                                                    <span className="bg-amber-50 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded text-[10.5px] font-bold">
                                                        آجل
                                                    </span>
                                                ) : (
                                                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded text-[10.5px] font-bold">
                                                        كاش (نقداً)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-1.5 px-2.5 text-left font-mono tabular-nums whitespace-nowrap">
                                                {(purchase as any).currency && (purchase as any).currency !== 'SDG' ? (
                                                    <div>
                                                        <div dir="ltr" className="font-extrabold text-blue-800">
                                                            {(purchase as any).currency === 'USD' ? '$' : ''}
                                                            {(
                                                                (purchase as any).depositDeducted ||
                                                                purchase.total / ((purchase as any).currencyRate || 1)
                                                            ).toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
                                                            {(purchase as any).currency}
                                                        </div>
                                                        <div className="text-[10px] text-slate-500">
                                                            {fmt(purchase.total)} ج.س
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="font-extrabold text-slate-900">
                                                        {fmt(purchase.total)} ج.س
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-1.5 px-2.5">
                                                <div className="flex flex-wrap gap-1 max-w-[260px]">
                                                    {purchase.items.map((item: any, i: number) => (
                                                        <span
                                                            key={i}
                                                            className="text-[10px] bg-slate-50 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200"
                                                        >
                                                            <strong className="font-mono text-blue-700">{item.quantity}</strong> ×{' '}
                                                            {item.product?.name || 'صنف'}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="py-1.5 px-2.5 text-center">
                                                <div className="flex items-center justify-center gap-1 flex-wrap">
                                                    {renderReceiptBadge(purchase)}
                                                    <Link
                                                        href={`/goods-receipts?purchaseId=${purchase.id}`}
                                                        className="text-[10px] font-bold text-emerald-800 hover:text-white bg-emerald-50 hover:bg-emerald-600 border border-emerald-300 px-1.5 py-0.5 rounded transition-colors"
                                                    >
                                                        استلام ومقارنة
                                                    </Link>
                                                </div>
                                            </td>
                                            <td className="py-1.5 px-2.5 text-center">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => handleDelete(purchase.id)}
                                                    className="h-6 px-2 text-[10.5px] border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 font-bold"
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
                </section>
            </div>
        </main>
    )
}
