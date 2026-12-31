'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Button from '@/components/ui/Button'
import { Activity, Package, ArrowDown, ArrowUp, Loader2, Printer, Search } from 'lucide-react'
import { useState, useEffect } from 'react'

interface Product {
    id: number
    name: string
    quantity: number
    type?: string
    thickness?: number
}

interface HistoryItem {
    type: 'SALE' | 'PURCHASE'
    date: string
    invoiceNumber: string
    customerOrSupplier: string
    quantity: number
    price: number
}

export default function ItemsReport() {
    const [products, setProducts] = useState<Product[]>([])
    const [selectedProduct, setSelectedProduct] = useState<string>('')
    const [productSearchQuery, setProductSearchQuery] = useState<string>('')
    const [history, setHistory] = useState<HistoryItem[]>([])
    const [loading, setLoading] = useState(false)
    const [initialLoad, setInitialLoad] = useState(true)

    const filteredSelectProducts = products.filter(p => {
        const searchString = `${p.name} ${p.type || ''} ${p.thickness || ''}`.toLowerCase()
        return searchString.includes(productSearchQuery.toLowerCase())
    })

    const getTotalSold = () => {
        return history
            .filter(h => h.type === 'SALE')
            .reduce((sum, h) => sum + h.quantity, 0)
    }

    useEffect(() => {
        fetch('/api/products')
            .then(res => res.json())
            .then(data => {
                setProducts(Array.isArray(data) ? data : [])
                setInitialLoad(false)
            })
            .catch(() => setInitialLoad(false))
    }, [])

    useEffect(() => {
        if (!selectedProduct) {
            setHistory([])
            return
        }

        setLoading(true)
        fetch(`/api/reports/items?productId=${selectedProduct}`)
            .then(res => res.json())
            .then(data => {
                setHistory(data.history || [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }, [selectedProduct])

    const selectedObj = products.find(p => p.id.toString() === selectedProduct)

    const getProductStock = () => {
        return selectedObj ? selectedObj.quantity : null
    }

    const handlePrint = () => {
        window.print()
    }

    return (
        <WorkspaceShell printable maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
            {/* Compact Header — Screen Only */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                        <Activity size={16} />
                    </div>
                    <div>
                        <h1 className="text-sm font-black text-slate-900 leading-tight">تقرير حركة الأصناف (Item Ledger)</h1>
                        <p className="text-[10.5px] text-slate-500 font-medium">
                            تتبع حركات البيع والشراء لكل صنف مع أرقام الفواتير والكميات والأسعار
                        </p>
                    </div>
                </div>
                {selectedProduct && history.length > 0 && (
                    <Button
                        size="sm"
                        onClick={handlePrint}
                        className="h-8 px-3 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                        <Printer size={14} />
                        <span>طباعة التقرير</span>
                    </Button>
                )}
            </div>

            {/* Print-Only Header */}
            <div className="hidden print:block text-center mb-6 border-b-2 border-slate-800 pb-3">
                <h1 className="text-2xl font-bold text-slate-800 mb-1">تقرير حركة الصنف</h1>
                <p className="text-lg font-bold text-slate-600">
                    {selectedObj?.name}
                    {selectedObj?.type && ` | النوع: ${selectedObj.type}`}
                    {selectedObj?.thickness && ` | السماكة: ${selectedObj.thickness}مم`}
                </p>
                <p className="text-sm text-gray-500 mt-1">تاريخ الطباعة: {new Date().toLocaleDateString('ar-SD')}</p>
            </div>

            {/* Compact Selector & KPI Strip — Screen Only */}
            <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-2 print:hidden">
                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-col justify-center">
                    <label className="text-[11px] font-bold text-slate-500 mb-1">البحث السريع عن صنف</label>
                    <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 h-8 bg-slate-50 focus-within:bg-white focus-within:border-blue-500">
                        <Search size={13} className="text-slate-400 shrink-0" />
                        <input
                            type="text"
                            placeholder="اكتب الاسم، السمك، أو النوع للتصفية..."
                            value={productSearchQuery}
                            onChange={e => setProductSearchQuery(e.target.value)}
                            className="w-full text-xs font-bold text-slate-800 bg-transparent outline-none"
                        />
                    </div>
                </div>

                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-col justify-center">
                    <label className="text-[11px] font-bold text-slate-500 mb-1">اختر الصنف لعرض حركته ({filteredSelectProducts.length})</label>
                    {initialLoad ? (
                        <div className="h-8 flex items-center gap-2 text-xs text-slate-500 font-bold">
                            <Loader2 className="animate-spin" size={14} /> جاري تحميل الأصناف...
                        </div>
                    ) : (
                        <select
                            value={selectedProduct}
                            onChange={e => setSelectedProduct(e.target.value)}
                            className="w-full h-8 border border-slate-200 rounded-lg px-2.5 outline-none focus:border-blue-500 font-bold text-xs text-slate-800 bg-white"
                        >
                            <option value="">-- اختر الصنف --</option>
                            {filteredSelectProducts.map(p => (
                                <option key={p.id} value={p.id}>
                                    {p.name} {p.type ? `| النوع: ${p.type}` : ''} {p.thickness ? `| السماكة: ${p.thickness}مم` : ''}
                                </option>
                            ))}
                        </select>
                    )}
                </div>

                <div className="lg:col-span-2 bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                    <div>
                        <div className="text-[11px] font-bold text-blue-800">الرصيد بالمخزن</div>
                        <div className="text-lg font-black font-mono text-blue-900 leading-tight mt-0.5">
                            {selectedProduct ? getProductStock() : '—'}
                        </div>
                    </div>
                    <Package size={22} className="text-blue-400 shrink-0" />
                </div>

                <div className="lg:col-span-2 bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                    <div>
                        <div className="text-[11px] font-bold text-rose-800">إجمالي المباع</div>
                        <div className="text-lg font-black font-mono text-rose-900 leading-tight mt-0.5">
                            {selectedProduct ? getTotalSold() : '—'}
                        </div>
                    </div>
                    <Activity size={22} className="text-rose-400 shrink-0" />
                </div>
            </div>

            {/* Bounded Movement Ledger Table */}
            <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden print:block print:border-none print:shadow-none print:overflow-visible">
                <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex justify-between items-center print:hidden">
                    <h2 className="text-xs font-black text-slate-800">
                        سجل حركات الصنف {selectedObj ? `— ${selectedObj.name}` : ''}
                    </h2>
                    <span className="text-[11px] font-mono font-bold text-slate-500">
                        {selectedProduct ? `${history.length} حركة` : 'اختر صنفاً من القائمة أعلاه'}
                    </span>
                </div>

                {!selectedProduct ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                        <Package size={36} className="mb-2 opacity-40" />
                        <p className="text-xs font-bold text-slate-600">اختر صنفاً من القائمة أعلاه لعرض سجل حركاته</p>
                        <p className="text-[11px] text-slate-400 mt-1">يمكنك تصفية الأصناف بالاسم أو النوع أو السماكة للوصول الفوري.</p>
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar print:overflow-visible">
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-bold border-b border-slate-200 print:static print:bg-transparent print:border-b-2 print:border-black">
                                <tr>
                                    <th className="py-2.5 px-3 print:p-2">نوع الحركة</th>
                                    <th className="py-2.5 px-3 print:p-2">التاريخ</th>
                                    <th className="py-2.5 px-3 print:p-2">رقم الفاتورة</th>
                                    <th className="py-2.5 px-3 print:p-2">الجهة (عميل / مورد)</th>
                                    <th className="py-2.5 px-3 text-center print:p-2">الكمية</th>
                                    <th className="py-2.5 px-3 text-left print:p-2">السعر</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? (
                                    <tr>
                                        <td colSpan={6} className="py-12 text-center text-slate-500 font-bold">
                                            <Loader2 className="animate-spin mx-auto mb-2 text-blue-500" size={22} />
                                            جاري التحميل...
                                        </td>
                                    </tr>
                                ) : history.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                                            لا توجد حركات بيع أو شراء مسجلة لهذا الصنف
                                        </td>
                                    </tr>
                                ) : (
                                    history.map((h, i) => (
                                        <tr key={i} className="hover:bg-slate-50 transition-colors print:border-b print:border-slate-200">
                                            <td className="py-2 px-3 print:p-2">
                                                {h.type === 'SALE' ? (
                                                    <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1 print:bg-transparent print:border-none print:text-black">
                                                        <ArrowDown size={12} className="print:hidden" /> بيع (صادر)
                                                    </span>
                                                ) : (
                                                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1 print:bg-transparent print:border-none print:text-black">
                                                        <ArrowUp size={12} className="print:hidden" /> شراء (وارد)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2 px-3 print:p-2 text-slate-700 print:text-black font-bold">
                                                <span>{new Date(h.date).toLocaleDateString('ar-SD')}</span>{' '}
                                                <span className="text-[10.5px] text-slate-400 font-normal">
                                                    {new Date(h.date).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 print:p-2 font-mono font-bold text-slate-700 print:text-black">#{h.invoiceNumber}</td>
                                            <td className="py-2 px-3 print:p-2 font-bold text-slate-900 print:text-black">{h.customerOrSupplier}</td>
                                            <td className="py-2 px-3 text-center print:p-2">
                                                <span className={`font-mono font-black print:text-black ${h.type === 'SALE' ? 'text-rose-600' : 'text-emerald-600'}`}>
                                                    {h.type === 'SALE' ? '-' : '+'}{h.quantity}
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono font-bold text-slate-800 print:p-2 print:text-black">
                                                {h.price.toLocaleString()} ج.س
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </WorkspaceShell>
    )
}
