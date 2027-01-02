'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Button from '@/components/ui/Button'
import { useTenant } from '@/components/TenantProvider'
import { Plus, Package, Calendar, ClipboardCheck, AlertTriangle, CheckCircle2, Clock, Search, RefreshCw, Truck } from 'lucide-react'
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
    scrapTotalQty?: number
    remainingTotalQty?: number
    varianceTotalQty?: number
    calculatedWeightTons?: number
    truckTrips?: Array<{ id: number; tripNumber: number; plateNumber: string; status: string }>
    createdAt: string
    items: any[]
}

const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US')

export default function MizanPurchasesList() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'
    const [purchases, setPurchases] = useState<Purchase[]>([])
    const [loading, setLoading] = useState(true)
    const [date, setDate] = useState<string>('')
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL' | 'VARIANCE' | 'RECEIVED'>('ALL')

    const refreshPurchases = () => {
        setLoading(true)
        fetch(`/api/purchases${date ? `?date=${date}` : ''}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => setPurchases(Array.isArray(data) ? data : []))
            .catch(console.error)
            .finally(() => setLoading(false))
    }

    useEffect(() => { refreshPurchases() }, [date])

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف فاتورة المشتريات هذه؟')) return
        const res = await fetch(`/api/purchases/${id}`, { method: 'DELETE' })
        if (res.ok) refreshPurchases()
        else alert('تعذر الحذف')
    }

    const filteredPurchases = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return purchases.filter(p => {
            const st = p.receiptStatus || 'PENDING'
            if (statusFilter !== 'ALL' && st !== statusFilter) return false
            if (!q) return true
            return String(p.invoiceNumber || p.id).toLowerCase().includes(q) || (p.supplier || '').toLowerCase().includes(q)
        })
    }, [purchases, searchQuery, statusFilter])

    const kpi = useMemo(() => ({
        count: filteredPurchases.length,
        totalSDG: filteredPurchases.reduce((s, p) => s + Number(p.total || 0), 0),
        pending: purchases.filter(p => (p.receiptStatus || 'PENDING') === 'PENDING').length,
        partial: purchases.filter(p => p.receiptStatus === 'PARTIAL').length,
        variance: purchases.filter(p => p.receiptStatus === 'VARIANCE').length,
        received: purchases.filter(p => p.receiptStatus === 'RECEIVED').length
    }), [filteredPurchases, purchases])

    const renderReceiptBadge = (p: Purchase) => {
        const ordered = p.orderedTotalQty ?? p.items.reduce((s, i) => s + (i.quantity || 0), 0)
        const received = p.receivedTotalQty ?? 0
        const st = p.receiptStatus || 'PENDING'
        if (st === 'RECEIVED') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300"><CheckCircle2 size={11} /> مطابق ({received}/{ordered})</span>
        if (st === 'VARIANCE') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-rose-50 text-rose-800 border border-rose-300"><AlertTriangle size={11} /> فرق ({received}/{ordered})</span>
        if (st === 'PARTIAL') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-blue-50 text-blue-800 border border-blue-300"><Clock size={11} /> جزئي ({received}/{ordered})</span>
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300"><Clock size={11} /> بانتظار (0/{ordered})</span>
    }

    return (
        <WorkspaceShell>
                <section className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1 flex-wrap">
                        {([
                            { id: 'ALL', label: `الكل (${purchases.length})` },
                            { id: 'PENDING', label: `بانتظار (${kpi.pending})` },
                            { id: 'PARTIAL', label: `جزئي (${kpi.partial})` },
                            { id: 'VARIANCE', label: `فروقات (${kpi.variance})` },
                            { id: 'RECEIVED', label: `مطابق (${kpi.received})` }
                        ] as const).map(t => (
                            <button key={t.id} type="button" onClick={() => setStatusFilter(t.id)} className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold ${statusFilter === t.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{t.label}</button>
                        ))}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="flex items-center bg-white rounded-md border border-slate-300 h-7 px-2 gap-1">
                            <Calendar size={12} className="text-slate-400" />
                            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border-none text-[11px] font-mono font-bold text-slate-800 outline-none w-28 bg-transparent" />
                            {date && <button type="button" onClick={() => setDate('')} className="text-[10px] font-bold text-blue-700">الكل</button>}
                        </div>
                        <Link href="/goods-receipts" className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-600 text-emerald-900 hover:text-white border border-emerald-300 text-[11px] font-extrabold inline-flex items-center gap-1"><ClipboardCheck size={13} /><span>الوارد المستلم</span></Link>
                        <Link href="/purchases/new" className="h-7 px-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1"><Plus size={13} /><span>فاتورة شراء</span></Link>
                        <button type="button" onClick={refreshPurchases} className="h-7 w-7 rounded-md border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center"><RefreshCw size={12} className={loading ? 'animate-spin' : ''} /></button>
                    </div>
                </section>

                <section className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3">
                        <span className="font-bold text-slate-600">الفواتير: <strong className="font-mono text-slate-900">{kpi.count}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-600">الإجمالي: <strong className="font-mono text-blue-800">{fmt(kpi.totalSDG)} {cur}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-amber-800">بانتظار الاستلام: <strong className="font-mono">{kpi.pending}</strong></span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-rose-700">فروقات: <strong className="font-mono">{kpi.variance}</strong></span>
                    </div>
                    <div className="relative">
                        <Search size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="بحث بالفاتورة أو المورد..." className="h-6 w-52 pr-7 pl-2 rounded border border-slate-300 bg-slate-50 focus:bg-white text-[11px] font-semibold outline-none" />
                    </div>
                </section>

                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-auto">
                        <table className="w-full text-right text-[11.5px] border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200 text-[10.5px]">
                                <tr><th className="py-1.5 px-2.5">الرقم</th><th className="py-1.5 px-2.5">المورد</th><th className="py-1.5 px-2.5">التاريخ</th><th className="py-1.5 px-2.5">السداد</th><th className="py-1.5 px-2.5 text-left">الإجمالي</th><th className="py-1.5 px-2.5">الأصناف</th><th className="py-1.5 px-2.5 text-center">مقارنة الوارد</th><th className="py-1.5 px-2.5 text-center">إجراء</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {loading ? <tr><td colSpan={8} className="py-10 text-center text-slate-400 font-bold">جاري التحميل...</td></tr>
                                : filteredPurchases.length === 0 ? <tr><td colSpan={8} className="py-10 text-center text-slate-500 font-bold"><Package size={26} className="mx-auto text-slate-300 mb-1" />لا توجد فواتير مشتريات مطابقة</td></tr>
                                : filteredPurchases.map(purchase => (
                                    <tr key={purchase.id} className="hover:bg-slate-50/70">
                                        <td className="py-1.5 px-2.5 font-mono font-extrabold text-blue-700">#{purchase.invoiceNumber || purchase.id}</td>
                                        <td className="py-1.5 px-2.5 font-extrabold text-slate-900">{purchase.supplier || 'مورد عام'}</td>
                                        <td className="py-1.5 px-2.5 text-slate-600 font-mono">{new Date(purchase.createdAt).toLocaleDateString('en-GB')}</td>
                                        <td className="py-1.5 px-2.5"><span className="bg-slate-100 text-slate-800 border border-slate-200 px-1.5 py-0.5 rounded text-[10.5px] font-bold">{(purchase as any).paymentMethod || 'CASH'}</span></td>
                                        <td className="py-1.5 px-2.5 text-left font-mono font-extrabold text-slate-900">{fmt(purchase.total)} {cur}</td>
                                        <td className="py-1.5 px-2.5"><div className="flex flex-wrap gap-1 max-w-[240px]">{purchase.items.map((item: any, i: number) => <span key={i} className="text-[10px] bg-slate-50 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200"><strong className="font-mono text-blue-700">{item.quantity}</strong> × {item.product?.name || 'صنف'}</span>)}</div></td>
                                        <td className="py-1.5 px-2.5 text-center">
                                            <div className="flex items-center justify-center gap-1 flex-wrap">
                                                {renderReceiptBadge(purchase)}
                                                {purchase.truckTrips && purchase.truckTrips.length > 0 && (
                                                    <Link href="/logistics" className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5" title={`عربة ${purchase.truckTrips[0].plateNumber}`}>
                                                        <Truck size={10} /><span>رحلة #{purchase.truckTrips[0].tripNumber}</span>
                                                    </Link>
                                                )}
                                                {purchase.receiptStatus !== 'RECEIVED' && (purchase.remainingTotalQty ?? 1) > 0 && (
                                                    <>
                                                        {!(purchase.truckTrips && purchase.truckTrips.length > 0) && (
                                                            <Link href={`/logistics?purchaseId=${purchase.id}`} className="text-[10px] font-bold text-purple-800 bg-purple-50 hover:bg-purple-600 hover:text-white border border-purple-300 px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 transition-colors" title="تسجيل تحرك عربة وتعبئة البيانات تلقائياً من هذه الفاتورة">
                                                                <Truck size={10} /><span>شحن</span>
                                                            </Link>
                                                        )}
                                                        <Link href={`/goods-receipts?purchaseId=${purchase.id}`} className="text-[10px] font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-300 px-1.5 py-0.5 rounded transition-colors">استلام</Link>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-1.5 px-2.5 text-center"><Button variant="outline" size="sm" onClick={() => handleDelete(purchase.id)} className="h-6 px-2 text-[10.5px] border-rose-200 text-rose-700 font-bold">حذف</Button></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
        </WorkspaceShell>
    )
}
