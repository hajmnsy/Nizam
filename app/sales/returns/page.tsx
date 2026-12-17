'use client'

import Navbar from '@/components/Navbar'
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
        <main className="min-h-screen bg-[#f6f8fa] flex flex-col font-sans">
            <Navbar />

            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-7xl flex-1 space-y-3">
                {/* Unified Slim Header */}
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                            <RotateCcw className="text-amber-700" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                سجل راجع البضاعة (مرتجعات المبيعات)
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                سجل عمليات إرجاع البضاعة واسترداد الأموال المخصومة من يوميات العمل
                            </p>
                        </div>
                    </div>

                    <Link href="/sales/returns/new">
                        <Button size="sm" className="h-8 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5">
                            <Plus size={14} />
                            <span>تسجيل راجع بضاعة جديد</span>
                        </Button>
                    </Link>
                </div>

                {/* Compact KPI Strip */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
                    <Card className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl shadow-2xs">
                        <span className="text-[11px] font-bold text-amber-900 block">إجمالي مبالغ راجع البضاعة</span>
                        <span className="text-lg sm:text-xl font-black text-amber-950 font-mono tabular-nums mt-0.5 block">
                            {totalReturnsAmount.toLocaleString()} <span className="text-[11px] font-bold font-sans text-amber-800">ج.س</span>
                        </span>
                    </Card>
                    <Card className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
                        <span className="text-[11px] font-bold text-slate-500 block">عدد عمليات راجع البضاعة</span>
                        <span className="text-lg sm:text-xl font-black text-slate-900 font-mono tabular-nums mt-0.5 block">
                            {filteredReturns.length} <span className="text-[11px] font-bold font-sans text-slate-400">عملية</span>
                        </span>
                    </Card>
                </div>

                {/* Search Input */}
                <Card className="p-2.5 bg-white border border-slate-200 rounded-xl shadow-2xs">
                    <div className="relative">
                        <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="ابحث باسم العميل، رقم الفاتورة، أو سبب المرتجع..."
                            className="w-full h-9 pr-9 pl-3 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-800 text-xs focus:bg-white focus:border-blue-500 outline-none"
                        />
                    </div>
                </Card>

                {/* Returns Table */}
                <Card className="bg-white border border-slate-200 shadow-2xs rounded-xl overflow-hidden">
                    {loading ? (
                        <div className="p-8 text-center text-slate-400 font-bold">جاري تحميل سجل المرتجعات...</div>
                    ) : filteredReturns.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 font-bold">لا يوجد سجل راجع بضاعة مسجل حالياً.</div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 text-xs font-black">
                                        <th className="p-4">تاريخ المرتجع</th>
                                        <th className="p-4">رقم الفاتورة الأصلية</th>
                                        <th className="p-4">اسم العميل</th>
                                        <th className="p-4">سبب راجع البضاعة</th>
                                        <th className="p-4 text-center">الأصناف المرتجعة</th>
                                        <th className="p-4 text-center">المبلغ المسترد (المنصرف)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-xs font-bold text-slate-800">
                                    {filteredReturns.map(ret => (
                                        <tr key={ret.id} className="hover:bg-slate-50/80">
                                            <td className="p-4 text-slate-600 font-mono">
                                                {new Date(ret.createdAt).toLocaleDateString('en-GB')}
                                            </td>
                                            <td className="p-4 font-mono font-black text-blue-600">
                                                <Link href={`/sales/${ret.saleId}`} className="hover:underline">
                                                    #{ret.sale?.invoiceNumber || ret.saleId}
                                                </Link>
                                            </td>
                                            <td className="p-4 font-black text-slate-900">{ret.sale?.customer || 'عميل نقدي'}</td>
                                            <td className="p-4 text-slate-600">{ret.reason || 'إرجاع بضاعة'}</td>
                                            <td className="p-4 text-center">
                                                <div className="flex flex-col gap-1 items-center">
                                                    {ret.items?.map((item: any) => (
                                                        <span key={item.id} className="bg-slate-100 px-2 py-0.5 rounded text-[11px] font-bold text-slate-700">
                                                            {item.product?.name} ({item.quantity} قطعة)
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="p-4 text-center font-black text-amber-700 font-mono text-sm">
                                                {ret.totalRefund.toLocaleString()} ج.س
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>
            </div>
        </main>
    )
}
