'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { ArrowLeft, Search, RotateCcw } from 'lucide-react'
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
    
    // Map of productId -> return quantity
    const [returnQtyMap, setReturnQtyMap] = useState<{ [productId: number]: number }>({})

    const fetchSale = async (query: string) => {
        if (!query.trim()) return
        setSearching(true)
        try {
            const res = await fetch(`/api/sales/${query.trim()}`, { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                setSale(data)
                // Initialize default return quantities to 0
                const initialMap: { [key: number]: number } = {}
                data.items?.forEach((item: any) => {
                    initialMap[item.productId] = 0
                })
                setReturnQtyMap(initialMap)
            } else {
                alert('لم يتم العثور على الفاتورة. تأكد من إدخال رقم الفاتورة أو رقم الإذن الصحيح.')
                setSale(null)
            }
        } catch (error) {
            console.error(error)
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
        const qty = parseInt(value) || 0
        if (qty < 0) return
        if (qty > maxQty) {
            alert(`لا يمكن إرجاع كمية أكثر من الكمية المباعة الأصلية (${maxQty})`)
            return
        }
        setReturnQtyMap(prev => ({ ...prev, [productId]: qty }))
    }

    const totalRefund = sale?.items?.reduce((sum: number, item: any) => {
        const qty = returnQtyMap[item.productId] || 0
        return sum + (qty * item.price)
    }, 0) || 0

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

        if (!confirm(`هل أنت متأكد من اعتماد راجع البضاعة بقيمة إجمالية (${totalRefund.toLocaleString()} ج.س)؟\n\nسيتم إرجاع البضاعة للمخزن وخصم المبلغ من يومية اليوم الحالية.`)) {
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
                alert('تم تسجيل راجع البضاعة بنجاح! تم إعادة البضاعة للمخزن وخصم المنصرف من يومية اليوم الحالية.')
                router.push('/sales/returns')
                router.refresh()
            } else {
                const err = await res.json()
                alert(`حدث خطأ: ${err.error || 'فشل تسجيل المرتجع'}`)
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ في الاتصال بالخادم')
        } finally {
            setLoading(false)
        }
    }

    return (
        <WorkspaceShell>
            {/* Compact Header + Invoice Search Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <Link href="/sales/returns" className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 text-xs font-bold">
                        <ArrowLeft size={14} /><span>السجل</span>
                    </Link>
                    <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                        <RotateCcw className="text-amber-600" size={16} />
                        <span>اعتماد راجع بضاعة (مرتجع مبيعات)</span>
                    </h1>
                </div>

                <div className="flex items-center gap-1.5 flex-1 max-w-md">
                    <div className="relative flex-1">
                        <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && fetchSale(searchQuery)}
                            placeholder="أدخل رقم الفاتورة أو الإذن (مثلاً: 1018)..."
                            className="w-full h-8 pr-8 pl-2 bg-slate-50 border border-slate-300 rounded-lg font-bold text-slate-800 text-xs outline-none focus:border-blue-500"
                        />
                    </div>
                    <Button onClick={() => fetchSale(searchQuery)} disabled={searching} className="h-8 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs shrink-0">
                        {searching ? 'بحث...' : 'جلب الفاتورة'}
                    </Button>
                </div>
            </section>

            {!sale ? (
                <Card noPadding className="flex-1 flex flex-col items-center justify-center p-10 text-center bg-white border border-slate-200 rounded-xl text-slate-400 gap-2">
                    <RotateCcw size={36} className="opacity-40" />
                    <p className="text-sm font-bold text-slate-700">ابحث برقم الفاتورة بالأعلى لبدء إرجاع البضاعة</p>
                    <p className="text-xs">تُعاد الكمية الراجعة للمخزن تلقائياً ويُخصم المبلغ المسترد من يومية اليوم</p>
                </Card>
            ) : (
                <div className="flex-1 min-h-0 flex flex-col gap-2">
                    {/* Compact Sale Info Strip */}
                    <section className="shrink-0 bg-white px-3.5 py-2 rounded-xl border border-slate-200 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                        <div><span className="text-[10.5px] font-bold text-slate-400 block">رقم الفاتورة</span><span className="font-black text-slate-900 font-mono">#{sale.invoiceNumber || sale.id}</span></div>
                        <div><span className="text-[10.5px] font-bold text-slate-400 block">العميل</span><span className="font-black text-slate-900">{sale.customer || 'عميل نقدي'}</span></div>
                        <div><span className="text-[10.5px] font-bold text-slate-400 block">التاريخ الأصلي</span><span className="font-bold font-mono text-slate-800">{new Date(sale.createdAt).toLocaleDateString('en-GB')}</span></div>
                        <div><span className="text-[10.5px] font-bold text-slate-400 block">الفرع</span><span className="font-black text-blue-700">{sale.branch?.name || '-'}</span></div>
                    </section>

                    {/* Bounded Scrollable Items Table */}
                    <Card noPadding className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 text-[11px] font-black">
                                    <tr>
                                        <th className="py-2 px-3">الصنف</th>
                                        <th className="py-2 px-2.5 text-center">السماكة</th>
                                        <th className="py-2 px-2.5 text-center">المباعة</th>
                                        <th className="py-2 px-2.5 text-center">سعر الوحدة</th>
                                        <th className="py-2 px-2.5 text-center w-32">الكمية الراجعة</th>
                                        <th className="py-2 px-3 text-center">المبلغ المسترد</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {sale.items.map((item: any) => {
                                        const returnQty = returnQtyMap[item.productId] || 0
                                        const itemRefund = returnQty * item.price
                                        return (
                                            <tr key={item.id} className="hover:bg-slate-50/80">
                                                <td className="py-2 px-3 font-black text-slate-800">{item.product?.name}</td>
                                                <td className="py-2 px-2.5 text-center font-mono text-slate-600">{item.product?.thickness || '-'}</td>
                                                <td className="py-2 px-2.5 text-center font-black font-mono text-slate-900">{item.quantity}</td>
                                                <td className="py-2 px-2.5 text-center font-mono text-slate-700">{item.price.toLocaleString()} ج.س</td>
                                                <td className="py-2 px-2.5 text-center">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max={item.quantity}
                                                        value={returnQty === 0 ? '' : returnQty}
                                                        onChange={(e) => handleQtyChange(item.productId, item.quantity, e.target.value)}
                                                        placeholder="0"
                                                        className="w-20 h-7 text-center bg-amber-50 border border-amber-300 rounded-lg font-black text-amber-900 text-xs outline-none focus:ring-2 focus:ring-amber-500"
                                                    />
                                                </td>
                                                <td className="py-2 px-3 text-center font-black text-emerald-700 font-mono">{itemRefund.toLocaleString()} ج.س</td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    {/* Pinned Bottom Reason + Total + Submit Bar */}
                    <section className="shrink-0 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex-1 min-w-[220px]">
                            <label className="block text-[10.5px] font-bold text-slate-500 mb-0.5">سبب راجع البضاعة</label>
                            <input
                                type="text"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="مثال: تغيير مواصفات، بضاعة زائدة..."
                                className="w-full h-8 px-2.5 bg-slate-50 border border-slate-300 rounded-lg font-bold text-xs text-slate-800 outline-none"
                            />
                        </div>
                        <div className="flex items-center gap-3">
                            <div className="bg-amber-50 border border-amber-200 px-3 py-1 rounded-lg text-right">
                                <span className="text-[10px] font-bold text-amber-900 block">إجمالي المسترد للعميل</span>
                                <span className="text-base font-black text-amber-950 font-mono">{totalRefund.toLocaleString()} ج.س</span>
                            </div>
                            <Button
                                onClick={handleSubmitReturn}
                                disabled={loading || totalRefund <= 0}
                                className="h-9 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
                            >
                                {loading ? 'جاري الاعتماد...' : 'اعتماد راجع البضاعة'}
                            </Button>
                        </div>
                    </section>
                </div>
            )}
        </WorkspaceShell>
    )
}

export default function NewSaleReturn() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-slate-500 font-bold">جاري تحميل الصفحة...</div>}>
            <NewSaleReturnContent />
        </Suspense>
    )
}
