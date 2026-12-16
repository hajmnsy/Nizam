'use client'

import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { ArrowLeft, Search, RotateCcw, CheckCircle2, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

function NewSaleReturnContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const initialSaleId = searchParams.get('saleId') || ''

    const [searchQuery, setSearchQuery] = useState(initialSaleId)
    const [sale, setSale] = useState<any>(null)
    const [loading, setLoading] = useState(false)
    const [searching, setSearching] = useState(false)
    const [reason, setReason] = useState('إرجاع بضاعة من الزبون')
    const [returnQtyMap, setReturnQtyMap] = useState<{ [productId: number]: number }>({})

    const fetchSale = async (query: string) => {
        if (!query.trim()) return
        setSearching(true)
        try {
            const res = await fetch(`/api/sales/${query.trim()}`, { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                setSale(data)
                const initialMap: { [key: number]: number } = {}
                data.items?.forEach((item: any) => {
                    initialMap[item.productId] = 0
                })
                setReturnQtyMap(initialMap)
            } else {
                alert('لم يتم العثور على الفاتورة. تأكد من إدخال رقم الفاتورة الصحيح.')
                setSale(null)
            }
        } catch {
            alert('حدث خطأ أثناء البحث عن الفاتورة')
        } finally {
            setSearching(false)
        }
    }

    useEffect(() => {
        if (initialSaleId) {
            fetchSale(initialSaleId)
        }
    }, [initialSaleId])

    const handleQtyChange = (productId: number, maxQty: number, value: string) => {
        const qty = parseInt(value, 10) || 0
        if (qty < 0) return
        if (qty > maxQty) {
            alert(`لا يمكن إرجاع كمية أكبر من الكمية المباعة الأصلية (${maxQty})`)
            return
        }
        setReturnQtyMap(prev => ({ ...prev, [productId]: qty }))
    }

    const totalRefund =
        sale?.items?.reduce((sum: number, item: any) => {
            const qty = returnQtyMap[item.productId] || 0
            return sum + qty * item.price
        }, 0) || 0

    const totalReturnedUnits =
        sale?.items?.reduce((sum: number, item: any) => sum + (returnQtyMap[item.productId] || 0), 0) || 0

    const handleSubmitReturn = async () => {
        if (!sale) return

        const returnItems = sale.items
            .filter((item: any) => (returnQtyMap[item.productId] || 0) > 0)
            .map((item: any) => ({
                productId: item.productId,
                quantity: returnQtyMap[item.productId],
                unitPrice: item.price
            }))

        if (returnItems.length === 0) {
            return alert('الرجاء إدخال الكمية المراد إرجاعها لصنف واحد على الأقل.')
        }

        if (
            !confirm(
                `هل تؤكد اعتماد راجع البضاعة بقيمة (${totalRefund.toLocaleString('en-US')} ج.س)؟\nسيتم إرجاع الأصناف للمخزن وخصم المبلغ من يومية اليوم.`
            )
        ) {
            return
        }

        setLoading(true)
        try {
            const res = await fetch('/api/sales/returns', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    saleId: sale.id,
                    reason,
                    items: returnItems
                })
            })

            if (res.ok) {
                alert('تم اعتماد راجع البضاعة بنجاح وإعادة الكميات للمخزن.')
                router.push('/sales/returns')
                router.refresh()
            } else {
                const err = await res.json().catch(() => ({}))
                alert(`خطأ: ${err.error || 'فشل تسجيل المرتجع'}`)
            }
        } catch {
            alert('حدث خطأ في الاتصال بالخادم')
        } finally {
            setLoading(false)
        }
    }

    return (
        <main className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#f6f8fa] flex flex-col">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2.5 sm:px-4 py-2.5 gap-2.5">
                {/* 1. ULTRA-SLIM SINGLE-ROW HEADER & INVOICE LOOKUP */}
                <section className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                        <div className="lg:col-span-4 flex items-center gap-2">
                            <Link
                                href="/sales/returns"
                                className="w-8 h-8 rounded-lg border border-gray-200 text-slate-600 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center shrink-0 transition-colors"
                                title="سجل المرتجعات"
                            >
                                <ArrowLeft size={15} />
                            </Link>
                            <div>
                                <h1 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 leading-tight">
                                    <RotateCcw size={15} className="text-blue-700" />
                                    <span>اعتماد راجع بضاعة (مرتجع مبيعات)</span>
                                </h1>
                                <p className="text-[11px] text-slate-500">
                                    أدخل رقم الفاتورة وحدد الكميات المرتجعة مباشرة
                                </p>
                            </div>
                        </div>

                        <div className="lg:col-span-5 flex items-center gap-1.5">
                            <div className="relative flex-1">
                                <Search
                                    size={13}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && fetchSale(searchQuery)}
                                    placeholder="رقم الفاتورة / الإذن (مثلاً: 16)..."
                                    className="w-full h-8 pr-8 pl-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                                />
                            </div>
                            <Button
                                type="button"
                                variant="primary"
                                onClick={() => fetchSale(searchQuery)}
                                disabled={searching}
                                className="h-8 px-4 text-xs font-bold shrink-0"
                            >
                                {searching ? <Loader2 size={13} className="animate-spin" /> : 'بحث'}
                            </Button>
                        </div>

                        <div className="lg:col-span-3 flex items-center justify-end gap-2 text-xs">
                            {sale ? (
                                <div className="flex items-center gap-2 bg-slate-50 border border-gray-200 rounded-lg px-2.5 py-1.5 w-full justify-between">
                                    <span className="font-bold text-slate-900 truncate">
                                        {sale.customer || 'عميل نقدي'}
                                    </span>
                                    <span className="font-mono text-[11px] font-bold text-blue-700 shrink-0">
                                        #{sale.invoiceNumber || sale.id}
                                    </span>
                                </div>
                            ) : (
                                <div className="w-full h-8 px-2.5 rounded-lg border border-dashed border-gray-200 bg-slate-50/60 flex items-center justify-center text-[11px] text-slate-400">
                                    بانتظار رقم الفاتورة
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* 2. FLEXIBLE MIDDLE ITEMS TABLE */}
                <section className="flex-1 min-h-[200px] bg-white border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col overflow-hidden">
                    <div className="shrink-0 px-3.5 py-2 border-b border-gray-100 bg-slate-50/40 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h2 className="text-xs font-bold text-slate-900">أصناف الفاتورة والكميات الراجعة</h2>
                            {sale && (
                                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                                    الفرع: {sale.branch?.name || '—'} ·{' '}
                                    {new Date(sale.createdAt).toLocaleDateString('en-GB')}
                                </span>
                            )}
                        </div>
                        {totalReturnedUnits > 0 && (
                            <span className="text-[11px] font-mono font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                إجمالي المرتجع: {totalReturnedUnits} قطعة
                            </span>
                        )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                        {!sale ? (
                            <div className="h-full flex flex-col items-center justify-center p-10 text-slate-400 text-xs gap-2">
                                <RotateCcw size={32} className="opacity-35" />
                                <span className="font-semibold">
                                    ابحث عن رقم الفاتورة في الشريط العلوي لعرض الأصناف وتسجيل المرتجع
                                </span>
                            </div>
                        ) : (
                            <table className="w-full text-right border-collapse min-w-[680px] text-xs">
                                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                    <tr>
                                        <th className="py-2 px-3">الصنف</th>
                                        <th className="py-2 px-2 text-center w-24">السماكة</th>
                                        <th className="py-2 px-2 text-center w-24">المباع</th>
                                        <th className="py-2 px-2 text-center w-32">سعر الوحدة (ج.س)</th>
                                        <th className="py-2 px-2 text-center w-32">الكمية الراجعة</th>
                                        <th className="py-2 px-3 text-left w-36">المسترد (ج.س)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {sale.items.map((item: any) => {
                                        const returnQty = returnQtyMap[item.productId] || 0
                                        const itemRefund = returnQty * item.price

                                        return (
                                            <tr key={item.id} className="hover:bg-slate-50/70">
                                                <td className="py-2 px-3 font-semibold text-slate-900">
                                                    {item.product?.name}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono text-slate-500">
                                                    {item.product?.thickness ? `${item.product.thickness} مم` : '—'}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono font-bold text-slate-800">
                                                    {item.quantity}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono font-semibold text-slate-700 tabular-nums">
                                                    {Number(item.price || 0).toLocaleString('en-US')}
                                                </td>
                                                <td className="py-2 px-2 text-center">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max={item.quantity}
                                                        dir="ltr"
                                                        value={returnQty === 0 ? '' : returnQty}
                                                        onChange={e =>
                                                            handleQtyChange(
                                                                item.productId,
                                                                item.quantity,
                                                                e.target.value
                                                            )
                                                        }
                                                        placeholder="0"
                                                        className="w-24 h-8 text-center rounded-lg border border-gray-300 bg-white font-mono font-bold text-xs text-blue-800 tabular-nums outline-none focus:border-blue-600"
                                                    />
                                                </td>
                                                <td className="py-2 px-3 text-left font-mono font-bold text-slate-900 tabular-nums">
                                                    {itemRefund.toLocaleString('en-US')}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                </section>

                {/* 3. COMPACT BOTTOM DOCK (Reason + Refund Summary + Direct Action) */}
                {sale && (
                    <section className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
                        <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-center gap-1.5">
                            <label className="text-[11px] font-bold text-slate-700">سبب راجع البضاعة</label>
                            <input
                                type="text"
                                value={reason}
                                onChange={e => setReason(e.target.value)}
                                placeholder="مثال: تغيير مواصفات، كمية زائدة..."
                                className="w-full h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                            />
                            <p className="text-[10.5px] text-slate-500">
                                تُعاد الأصناف الراجعة للمخزن تلقائياً ويُقيد المبلغ المسترد في يومية اليوم.
                            </p>
                        </div>

                        <aside className="lg:col-span-4 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2">
                            <div className="flex items-baseline justify-between">
                                <span className="text-xs font-bold text-slate-700">إجمالي المبلغ المسترد</span>
                                <span className="font-mono font-bold text-lg text-blue-700 tabular-nums">
                                    {totalRefund.toLocaleString('en-US')}{' '}
                                    <span className="text-[10px] font-sans font-semibold text-slate-500">ج.س</span>
                                </span>
                            </div>

                            <Button
                                type="button"
                                variant="primary"
                                onClick={handleSubmitReturn}
                                disabled={loading || totalRefund <= 0}
                                className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                                {loading ? (
                                    <Loader2 size={14} className="animate-spin" />
                                ) : (
                                    <CheckCircle2 size={14} />
                                )}
                                <span>اعتماد راجع البضاعة وإرجاع المخزون</span>
                            </Button>
                        </aside>
                    </section>
                )}
            </div>
        </main>
    )
}

export default function NewSaleReturn() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-[#f6f8fa] flex items-center justify-center text-slate-500 text-xs font-semibold">
                    جاري التحميل...
                </div>
            }
        >
            <NewSaleReturnContent />
        </Suspense>
    )
}
