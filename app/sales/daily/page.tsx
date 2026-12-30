'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { Calendar as CalendarIcon, FileText, Printer, ArrowLeft, TrendingUp, HandCoins, AlertCircle, DollarSign } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'

interface SaleItem {
    id: number
    quantity: number
    price: number
    product: {
        name: string
        type: string | null
        thickness: number | null
    }
}

interface Sale {
    id: number
    invoiceNumber?: number
    customer: string
    total: number
    discount?: number
    paidAmount?: number
    remainingAmount?: number
    paymentMethod?: string
    cashAmount?: number
    bankAmount?: number
    chequeAmount?: number
    balanceAmount?: number
    status: string
    createdAt: string
    items: SaleItem[]
}

export default function DailyReport() {
    // Default to today in YYYY-MM-DD local format
    const getTodayLocal = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [startDate, setStartDate] = useState(getTodayLocal())
    const [endDate, setEndDate] = useState(getTodayLocal())
    const [sales, setSales] = useState<Sale[]>([])
    const [loading, setLoading] = useState(true)
    const [exchangeRate, setExchangeRate] = useState<number>(0)

    const fetchSales = (start: string, end: string) => {
        setLoading(true)
        fetch(`/api/sales?startDate=${start}&endDate=${end}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                // Ignore quotations
                const actualSales = data.filter((s: Sale) => s.status !== 'QUOTATION')
                setSales(actualSales)
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        fetchSales(startDate, endDate)
    }, [startDate, endDate])

    const [printAggregated, setPrintAggregated] = useState(true)
    const [printInvoices, setPrintInvoices] = useState(true)
    const [printItemized, setPrintItemized] = useState(true)
    const [printSummaryBoxes, setPrintSummaryBoxes] = useState(true)
    const [activeView, setActiveView] = useState<'AGGREGATED' | 'INVOICES' | 'ITEMIZED'>('AGGREGATED')

    const handlePrint = () => {
        window.print()
    }

    // Calculations
    const totalSales = sales.reduce((sum, s) => sum + s.total, 0)
    const totalPaid = sales.reduce((sum, s) => {
        if (s.status === 'PAID' && (s.paidAmount === null || s.paidAmount === undefined)) {
            return sum + s.total;
        }
        return sum + (s.paidAmount || 0);
    }, 0)
    const totalRemaining = sales.reduce((sum, s) => sum + (s.remainingAmount || 0), 0)

    // Detailed Treasury breakdown calculations
    const totalCashInSafe = sales.reduce((sum, s) => {
        if (s.paymentMethod === 'CUSTOMER_BALANCE') return sum;
        if (s.cashAmount !== undefined && s.cashAmount !== null && s.cashAmount > 0) return sum + s.cashAmount;
        if (s.paymentMethod === 'BANK' || s.paymentMethod === 'CHEQUE' || s.paymentMethod === 'MULTIPLE') return sum;
        if (s.status === 'PAID' && (s.paidAmount === null || s.paidAmount === undefined)) return sum + s.total;
        return sum + (s.paidAmount || 0);
    }, 0)

    const totalBalanceUsed = sales.reduce((sum, s) => {
        if (s.balanceAmount !== undefined && s.balanceAmount !== null && s.balanceAmount > 0) return sum + s.balanceAmount;
        if (s.paymentMethod === 'CUSTOMER_BALANCE') return sum + (s.paidAmount || (s.status === 'PAID' ? s.total : 0));
        return sum;
    }, 0)

    const totalBankTransfer = sales.reduce((sum, s) => {
        if (s.bankAmount !== undefined && s.bankAmount !== null && s.bankAmount > 0) return sum + s.bankAmount;
        if (s.paymentMethod === 'BANK') return sum + (s.paidAmount || (s.status === 'PAID' ? s.total : 0));
        return sum;
    }, 0)

    const totalCheques = sales.reduce((sum, s) => {
        if (s.chequeAmount !== undefined && s.chequeAmount !== null && s.chequeAmount > 0) return sum + s.chequeAmount;
        if (s.paymentMethod === 'CHEQUE') return sum + (s.paidAmount || (s.status === 'PAID' ? s.total : 0));
        return sum;
    }, 0)

    // Items aggregate
    const itemMap = new Map<string, { name: string, type: string | null, thickness: number | null, qty: number, totalVal: number }>()
    sales.forEach(s => {
        const subtotal = s.items.reduce((sum, item) => sum + (item.price * item.quantity), 0)
        const discountRatio = (s.discount || 0) > 0 && subtotal > 0 ? (s.discount || 0) / subtotal : 0

        s.items.forEach(item => {
            const key = `${item.product.name}-${item.product.type || 'none'}-${item.product.thickness || 'none'}`
            const existing = itemMap.get(key) || {
                name: item.product.name,
                type: item.product.type,
                thickness: item.product.thickness,
                qty: 0,
                totalVal: 0
            }
            
            const itemOriginalTotal = item.price * item.quantity
            const itemDiscountedTotal = itemOriginalTotal - (itemOriginalTotal * discountRatio)

            existing.qty += item.quantity
            existing.totalVal += itemDiscountedTotal
            itemMap.set(key, existing)
        })
    })

    const aggregatedItems = Array.from(itemMap.values()).sort((a, b) => b.totalVal - a.totalVal)

    return (
        <WorkspaceShell printable>
            {/* Compact Header Bar - hidden in print */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2.5 min-w-0">
                    <Link href="/sales" className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 shrink-0">
                        <ArrowLeft size={14} />
                        <span>المبيعات</span>
                    </Link>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5 leading-tight">
                            <FileText className="text-blue-600 shrink-0" size={16} />
                            <span>تقرير اليومية</span>
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block">
                            {startDate === endDate
                                ? new Date(startDate).toLocaleDateString('ar-EG', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })
                                : `من ${new Date(startDate).toLocaleDateString('ar-EG')} إلى ${new Date(endDate).toLocaleDateString('ar-EG')}`}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <div className="flex bg-slate-50 rounded-lg border border-slate-300 overflow-hidden h-8 text-xs">
                        <div className="flex items-center gap-1 border-l border-slate-200 px-2">
                            <span className="font-bold text-slate-500 text-[11px]">من</span>
                            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-transparent border-none outline-none font-mono font-bold text-slate-800 w-[114px] text-[11px]" />
                        </div>
                        <div className="flex items-center gap-1 px-2">
                            <span className="font-bold text-slate-500 text-[11px]">إلى</span>
                            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-transparent border-none outline-none font-mono font-bold text-slate-800 w-[114px] text-[11px]" />
                        </div>
                    </div>
                    <div className="flex items-center gap-1 bg-white px-2 h-8 rounded-lg border border-slate-300 w-32">
                        <DollarSign size={14} className="text-emerald-600 shrink-0" />
                        <input
                            type="number"
                            placeholder="سعر الصرف"
                            value={exchangeRate || ''}
                            onChange={(e) => setExchangeRate(Number(e.target.value))}
                            className="bg-transparent border-none outline-none font-mono font-bold text-emerald-700 w-full text-xs"
                        />
                    </div>
                    <Button onClick={handlePrint} size="sm" className="h-8 text-xs px-3 flex items-center gap-1.5">
                        <Printer size={14} />
                        <span>طباعة</span>
                    </Button>
                </div>
            </section>

            {/* Report Header for Print Only */}
            <div className="hidden print:block text-center border-b-2 border-slate-300 pb-3 mb-4">
                <h2 className="text-2xl font-black text-slate-800 mb-1">تقرير اليومية</h2>
                <p className="text-sm font-bold text-slate-600">
                    الفترة: من {new Date(startDate).toLocaleDateString('ar-EG')} إلى {new Date(endDate).toLocaleDateString('ar-EG')}
                </p>
            </div>

            {/* Compact 5-Card Treasury KPI Strip */}
            <section className={`shrink-0 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 ${!printSummaryBoxes ? 'print:hidden' : ''}`}>
                <div className="bg-emerald-50/80 border border-emerald-200 px-3 py-2 rounded-xl print:border-slate-300 print:bg-transparent">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
                        <span>الخزنة النقدية (كاش)</span>
                        <HandCoins size={13} className="text-emerald-600" />
                    </div>
                    <p className="text-base font-black text-emerald-800 print:text-black font-mono mt-0.5">
                        {totalCashInSafe.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                    </p>
                </div>

                <div className="bg-blue-50/80 border border-blue-200 px-3 py-2 rounded-xl print:border-slate-300 print:bg-transparent">
                    <div className="flex items-center justify-between text-[11px] font-bold text-blue-800">
                        <span>الرصيد البنكي</span>
                        <TrendingUp size={13} className="text-blue-600" />
                    </div>
                    <p className="text-base font-black text-blue-800 print:text-black font-mono mt-0.5">
                        {totalBankTransfer.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                    </p>
                </div>

                <div className="bg-purple-50/80 border border-purple-200 px-3 py-2 rounded-xl print:border-slate-300 print:bg-transparent">
                    <div className="flex items-center justify-between text-[11px] font-bold text-purple-800">
                        <span>رصيد الشيكات</span>
                        <FileText size={13} className="text-purple-600" />
                    </div>
                    <p className="text-base font-black text-purple-800 print:text-black font-mono mt-0.5">
                        {totalCheques.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                    </p>
                </div>

                <div className="bg-white border border-slate-200 px-3 py-2 rounded-xl print:border-slate-300">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span>إجمالي المبيعات</span>
                        <TrendingUp size={13} className="text-slate-500" />
                    </div>
                    <p className="text-base font-black text-slate-900 print:text-black font-mono mt-0.5">
                        {totalSales.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                    </p>
                </div>

                <div className="bg-amber-50/80 border border-amber-200 px-3 py-2 rounded-xl print:border-slate-300 print:bg-transparent">
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-800">
                        <span>آجل متبقي</span>
                        <AlertCircle size={13} className="text-amber-600" />
                    </div>
                    <p className="text-base font-black text-amber-800 print:text-black font-mono mt-0.5">
                        {totalRemaining.toLocaleString()} <span className="text-[10px] font-sans text-slate-500">ج.س</span>
                    </p>
                </div>
            </section>

            {totalBalanceUsed > 0 && (
                <div className={`shrink-0 bg-teal-50 border border-teal-300 px-3 py-1.5 rounded-lg flex items-center justify-between text-xs font-bold text-teal-950 ${!printSummaryBoxes ? 'print:hidden' : ''}`}>
                    <span>مسدد بالخصم من أرصدة وأمانات العملاء (لا يدخل الخزنة النقدية):</span>
                    <span className="font-mono text-sm text-teal-800 font-black">{totalBalanceUsed.toLocaleString()} ج.س</span>
                </div>
            )}

            {/* Screen Tab Switcher + Print Inclusion Options */}
            <section className="shrink-0 bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => setActiveView('AGGREGATED')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${activeView === 'AGGREGATED' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                        ملخص الأصناف ({aggregatedItems.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveView('INVOICES')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${activeView === 'INVOICES' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                        سجل الفواتير ({sales.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveView('ITEMIZED')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${activeView === 'ITEMIZED' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                        تفاصيل الأصناف بالفاتورة
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                    <span className="font-bold text-slate-500">في الطباعة:</span>
                    <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={printSummaryBoxes} onChange={e => setPrintSummaryBoxes(e.target.checked)} className="w-3.5 h-3.5 text-blue-600 rounded" />
                        الملخص
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={printAggregated} onChange={e => setPrintAggregated(e.target.checked)} className="w-3.5 h-3.5 text-blue-600 rounded" />
                        الأصناف
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={printInvoices} onChange={e => setPrintInvoices(e.target.checked)} className="w-3.5 h-3.5 text-blue-600 rounded" />
                        الفواتير
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={printItemized} onChange={e => setPrintItemized(e.target.checked)} className="w-3.5 h-3.5 text-blue-600 rounded" />
                        المفصّل
                    </label>
                </div>
            </section>

            {/* Main Single-Screen Table Area (All checked sections print cleanly in A4) */}
            <div className="flex-1 min-h-0 bg-white rounded-xl shadow-2xs border border-slate-200 overflow-hidden flex flex-col print:block print:border-none print:shadow-none print:overflow-visible">
                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar print:overflow-visible print:space-y-8">
                    {loading ? (
                        <div className="h-full flex items-center justify-center py-16 text-gray-500 text-sm font-bold">جاري تحميل البيانات...</div>
                    ) : sales.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center py-16 text-gray-500 text-sm gap-2">
                            <AlertCircle size={36} className="text-gray-300" />
                            <span>لا توجد أي مبيعات أو حركات مسجلة في هذه الفترة.</span>
                        </div>
                    ) : (
                        <>
                            {/* Aggregated Items Table */}
                            <div className={`${activeView !== 'AGGREGATED' ? 'hidden' : ''} ${printAggregated ? 'print:block' : 'print:hidden'}`}>
                                <h3 className="hidden print:block text-base font-bold text-slate-800 mb-2 border-b pb-1">ملخص الأصناف المباعة</h3>
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-100 print:static print:bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                                        <tr>
                                            <th className="py-2 px-2.5 text-center w-10">#</th>
                                            <th className="py-2 px-2.5">الصنف</th>
                                            <th className="py-2 px-2.5 text-center">النوع</th>
                                            <th className="py-2 px-2.5 text-center">السماكة</th>
                                            <th className="py-2 px-2.5 text-center">الكمية</th>
                                            <th className="py-2 px-2.5 text-center">متوسط السعر (ج.س)</th>
                                            {exchangeRate > 0 && <th className="py-2 px-2.5 text-center text-teal-700">متوسط ($)</th>}
                                            <th className="py-2 px-2.5 text-left">إجمالي (ج.س)</th>
                                            {exchangeRate > 0 && <th className="py-2 px-2.5 text-left text-emerald-700">إجمالي ($)</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {aggregatedItems.map((item, i) => (
                                            <tr key={i} className="hover:bg-slate-50">
                                                <td className="py-2 px-2.5 text-center text-slate-400 font-mono">{i + 1}</td>
                                                <td className="py-2 px-2.5 font-bold text-slate-800">{item.name}</td>
                                                <td className="py-2 px-2.5 text-center text-slate-500">{item.type || '-'}</td>
                                                <td className="py-2 px-2.5 text-center text-slate-500" dir="ltr">{item.thickness ? `${item.thickness} mm` : '-'}</td>
                                                <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-700 bg-slate-50/70 print:bg-transparent">{item.qty}</td>
                                                <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-700">
                                                    {(item.totalVal / item.qty).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                </td>
                                                {exchangeRate > 0 && (
                                                    <td className="py-2 px-2.5 text-center font-mono font-bold text-teal-700 bg-teal-50/30 print:bg-transparent">
                                                        {((item.totalVal / item.qty) / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </td>
                                                )}
                                                <td className="py-2 px-2.5 text-left font-mono font-bold text-slate-900">{item.totalVal.toLocaleString()}</td>
                                                {exchangeRate > 0 && (
                                                    <td className="py-2 px-2.5 text-left font-mono font-bold text-emerald-700 bg-emerald-50/30 print:bg-transparent">
                                                        {(item.totalVal / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                        <tr className="bg-slate-50 print:bg-transparent font-black border-t-2 border-slate-200">
                                            <td className="py-2 px-2.5 text-left" colSpan={4}>الإجمالي</td>
                                            <td className="py-2 px-2.5 text-center font-mono text-blue-700">{aggregatedItems.reduce((sum, item) => sum + item.qty, 0)}</td>
                                            <td className="py-2 px-2.5" />
                                            {exchangeRate > 0 && <td className="py-2 px-2.5" />}
                                            <td className="py-2 px-2.5 text-left font-mono text-blue-700">{totalSales.toLocaleString()}</td>
                                            {exchangeRate > 0 && (
                                                <td className="py-2 px-2.5 text-left font-mono text-emerald-700">
                                                    {(totalSales / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </td>
                                            )}
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            {/* Invoices List */}
                            <div className={`${activeView !== 'INVOICES' ? 'hidden' : ''} ${printInvoices ? 'print:block' : 'print:hidden'}`}>
                                <h3 className="hidden print:block text-base font-bold text-slate-800 mb-2 border-b pb-1">سجل الفواتير ({sales.length})</h3>
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-100 print:static print:bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                                        <tr>
                                            <th className="py-2 px-3">رقم</th>
                                            <th className="py-2 px-3">العميل</th>
                                            <th className="py-2 px-3">وسيلة الدفع</th>
                                            <th className="py-2 px-3">الحالة</th>
                                            <th className="py-2 px-3 text-left">الوقت</th>
                                            <th className="py-2 px-3 text-left">قيمة الفاتورة</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {sales.map(s => (
                                            <tr key={s.id} className="hover:bg-slate-50">
                                                <td className="py-2 px-3 font-mono font-bold text-slate-800">#{s.invoiceNumber || s.id}</td>
                                                <td className="py-2 px-3 font-semibold text-slate-800">{s.customer || 'عميل نقدي'}</td>
                                                <td className="py-2 px-3">
                                                    {s.paymentMethod === 'CUSTOMER_BALANCE' ? (
                                                        <span className="text-teal-800 bg-teal-50 px-2 py-0.5 rounded text-[11px] font-bold border border-teal-200">خصم من الرصيد</span>
                                                    ) : s.paymentMethod === 'BANK' ? (
                                                        <span className="text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px] font-bold border border-blue-200">بنك</span>
                                                    ) : s.paymentMethod === 'CHEQUE' ? (
                                                        <span className="text-purple-700 bg-purple-50 px-2 py-0.5 rounded text-[11px] font-bold border border-purple-200">شيك</span>
                                                    ) : s.paymentMethod === 'MULTIPLE' ? (
                                                        <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded text-[11px] font-bold border border-amber-200">
                                                            مجزأ (كاش:{s.cashAmount || 0} / بنك:{s.bankAmount || 0}{s.balanceAmount ? ` / رصيد:${s.balanceAmount}` : ''})
                                                        </span>
                                                    ) : s.paymentMethod === 'CREDIT' ? (
                                                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded text-[11px] font-bold border border-rose-200">آجل</span>
                                                    ) : (
                                                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-bold border border-emerald-200">كاش</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3">
                                                    {s.status === 'PAID' ? (
                                                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px] font-bold border border-emerald-200">مسددة</span>
                                                    ) : (
                                                        <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[11px] font-bold border border-amber-200">آجلة</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3 text-left font-mono text-slate-500">
                                                    {new Date(s.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                                                </td>
                                                <td className="py-2 px-3 text-left font-mono font-bold text-slate-900">{s.total.toLocaleString()}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Detailed Individual Items Table */}
                            <div className={`${activeView !== 'ITEMIZED' ? 'hidden' : ''} ${printItemized ? 'print:block break-before-page' : 'print:hidden'}`}>
                                <h3 className="hidden print:block text-base font-bold text-slate-800 mb-2 border-b pb-1">تفاصيل مبيعات الأصناف (مفصل بالفاتورة)</h3>
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead className="sticky top-0 z-10 bg-slate-100 print:static print:bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                                        <tr>
                                            <th className="py-2 px-2.5">رقم الفاتورة</th>
                                            <th className="py-2 px-2.5">الوقت</th>
                                            <th className="py-2 px-2.5">المنتج</th>
                                            <th className="py-2 px-2.5 text-center">النوع</th>
                                            <th className="py-2 px-2.5 text-center">السماكة</th>
                                            <th className="py-2 px-2.5 text-center">الكمية</th>
                                            <th className="py-2 px-2.5 text-center">سعر الوحدة (ج.س)</th>
                                            {exchangeRate > 0 && <th className="py-2 px-2.5 text-center text-teal-700">سعر ($)</th>}
                                            <th className="py-2 px-2.5 text-left">إجمالي (ج.س)</th>
                                            {exchangeRate > 0 && <th className="py-2 px-2.5 text-left text-emerald-700">إجمالي ($)</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {sales.flatMap(sale => {
                                            const subtotal = sale.items.reduce((sum, i) => sum + (i.price * i.quantity), 0)
                                            const discountRatio = (sale.discount || 0) > 0 && subtotal > 0 ? (sale.discount || 0) / subtotal : 0

                                            return sale.items.map((item, idx) => {
                                                const itemOriginalTotal = item.price * item.quantity
                                                const itemEffectiveTotal = itemOriginalTotal - (itemOriginalTotal * discountRatio)
                                                const effectivePrice = itemEffectiveTotal / item.quantity

                                                return (
                                                    <tr key={`${sale.id}-${idx}`} className="hover:bg-slate-50">
                                                        <td className="py-2 px-2.5 font-mono font-bold text-slate-700">#{sale.invoiceNumber || sale.id}</td>
                                                        <td className="py-2 px-2.5 font-mono text-slate-500">
                                                            {new Date(sale.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                                                        </td>
                                                        <td className="py-2 px-2.5 font-bold text-slate-800">{item.product.name}</td>
                                                        <td className="py-2 px-2.5 text-center text-slate-500">{item.product.type || '-'}</td>
                                                        <td className="py-2 px-2.5 text-center text-slate-500" dir="ltr">{item.product.thickness ? `${item.product.thickness} mm` : '-'}</td>
                                                        <td className="py-2 px-2.5 text-center font-mono text-blue-700 font-bold bg-blue-50/40 print:bg-transparent">{item.quantity}</td>
                                                        <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-700">
                                                            {effectivePrice.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                        </td>
                                                        {exchangeRate > 0 && (
                                                            <td className="py-2 px-2.5 text-center font-mono font-bold text-teal-700 bg-teal-50/30 print:bg-transparent">
                                                                {(effectivePrice / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </td>
                                                        )}
                                                        <td className="py-2 px-2.5 text-left font-mono font-bold text-slate-900">
                                                            {itemEffectiveTotal.toLocaleString()}
                                                        </td>
                                                        {exchangeRate > 0 && (
                                                            <td className="py-2 px-2.5 text-left font-mono font-bold text-emerald-700 bg-emerald-50/30 print:bg-transparent">
                                                                {(itemEffectiveTotal / exchangeRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </td>
                                                        )}
                                                    </tr>
                                                )
                                            })
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}
                </div>
            </div>

            <style jsx global>{`
                @media print {
                    @page {
                        size: A4;
                        margin: 20mm;
                    }
                    body {
                        background: white;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                }
            `}</style>
        </WorkspaceShell>
    )
}
