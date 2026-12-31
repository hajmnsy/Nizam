'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { RotateCcw, Plus, Calendar, Search, FileText } from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect } from 'react'

export default function SalesReturnsList() {
    const [returns, setReturns] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')

    useEffect(() => {
        fetch('/api/sales/returns', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setReturns(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }, [])

    const filteredReturns = returns.filter(r => 
        (r.sale?.customer || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.sale?.invoiceNumber?.toString() || '').includes(searchTerm) ||
        (r.reason || '').toLowerCase().includes(searchTerm.toLowerCase())
    )

    const totalReturnsAmount = filteredReturns.reduce((sum, r) => sum + (r.totalRefund || 0), 0)

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                        <RotateCcw size={16} />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                            سجل راجع البضاعة (مرتجعات المبيعات)
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            سجل عمليات إرجاع البضاعة للمخزن واسترداد الأموال المخصومة من اليومية
                        </p>
                    </div>
                </div>

                <Link href="/sales/returns/new">
                    <Button className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs">
                        <Plus size={14} />
                        <span>تسجيل راجع جديد</span>
                    </Button>
                </Link>
            </section>

            {/* Compact KPI + Search Strip */}
            <section className="shrink-0 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <div className="md:col-span-4 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-900">إجمالي مبالغ الراجع</span>
                    <span className="text-base font-black text-amber-950 font-mono">
                        {totalReturnsAmount.toLocaleString()} <span className="text-[10px] font-sans text-amber-800">ج.س</span>
                    </span>
                </div>
                <div className="md:col-span-3 bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500">عدد عمليات الراجع</span>
                    <span className="text-base font-black text-slate-900 font-mono">
                        {filteredReturns.length} <span className="text-[10px] font-sans text-slate-500">عملية</span>
                    </span>
                </div>
                <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center gap-2">
                    <Search className="text-slate-400 shrink-0" size={14} />
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="ابحث باسم العميل، رقم الفاتورة، أو سبب المرتجع..."
                        className="w-full h-7 bg-transparent font-bold text-slate-800 text-xs outline-none"
                    />
                </div>
            </section>

            {/* Bounded Scrollable Returns Table */}
            <Card noPadding className="flex-1 min-h-0 bg-white border border-slate-200 shadow-2xs rounded-xl overflow-hidden flex flex-col">
                {loading ? (
                    <div className="flex-1 flex items-center justify-center p-8 text-slate-400 font-bold text-xs">جاري تحميل سجل المرتجعات...</div>
                ) : filteredReturns.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center p-8 text-slate-400 font-bold text-xs">لا يوجد سجل راجع بضاعة مسجل حالياً.</div>
                ) : (
                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        <table className="w-full text-right border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-700 text-[11px] font-black">
                                <tr>
                                    <th className="py-2 px-3">التاريخ</th>
                                    <th className="py-2 px-3">الفاتورة الأصلية</th>
                                    <th className="py-2 px-3">اسم العميل</th>
                                    <th className="py-2 px-3">سبب راجع البضاعة</th>
                                    <th className="py-2 px-3 text-center">الأصناف المرتجعة</th>
                                    <th className="py-2 px-3 text-center">المبلغ المسترد</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-800">
                                {filteredReturns.map(ret => (
                                    <tr key={ret.id} className="hover:bg-slate-50/80">
                                        <td className="py-2 px-3 text-slate-600 font-mono whitespace-nowrap">{new Date(ret.createdAt).toLocaleDateString('en-GB')}</td>
                                        <td className="py-2 px-3 font-mono font-black text-blue-600 whitespace-nowrap">
                                            <Link href={`/sales/${ret.saleId}`} className="hover:underline">#{ret.sale?.invoiceNumber || ret.saleId}</Link>
                                        </td>
                                        <td className="py-2 px-3 font-black text-slate-900">{ret.sale?.customer || 'عميل نقدي'}</td>
                                        <td className="py-2 px-3 text-slate-600">{ret.reason || 'إرجاع بضاعة'}</td>
                                        <td className="py-2 px-3 text-center">
                                            <div className="flex flex-wrap gap-1 justify-center">
                                                {ret.items?.map((item: any) => (
                                                    <span key={item.id} className="bg-slate-100 px-2 py-0.5 rounded text-[10.5px] font-bold text-slate-700">
                                                        {item.product?.name} ({item.quantity})
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="py-2 px-3 text-center font-black text-amber-700 font-mono whitespace-nowrap">
                                            {ret.totalRefund.toLocaleString()} ج.س
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </WorkspaceShell>
    )
}
