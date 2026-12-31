'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Button from '@/components/ui/Button'
import { FileText, Printer, ArrowLeft, Filter } from 'lucide-react'
import { useState, useEffect } from 'react'
import Link from 'next/link'

interface Expense {
    id: number
    description: string
    amount: number
    date: string
    category: string
}

const COLUMNS = [
    { id: 'صدقة', label: 'صدقة' },
    { id: 'عام', label: 'عام', color: 'bg-indigo-100 text-indigo-600' },
    { id: 'عتالة وترحيل', label: 'عتالة وترحيل' },
    { id: 'النثريات', label: 'النثريات' },
    { id: 'الرواتب', label: 'الرواتب' },
    { id: 'سداد موردين', label: 'سداد موردين' },
    { id: 'مشتريات', label: 'مشتريات' },
    { id: 'سعر الصرف', label: 'سعر الصرف' },
    { id: 'توريدات', label: 'التوريدات' },
    { id: 'الفطور', label: 'الفطور' }
]

export default function ExpensesReportPage() {
    const [expenses, setExpenses] = useState<Expense[]>([])
    const [loading, setLoading] = useState(true)

    const getDaysAgo = (days: number) => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000) - (days * 24 * 60 * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [startDate, setStartDate] = useState(getDaysAgo(9))
    const [endDate, setEndDate] = useState(getDaysAgo(0))

    const handlePrint = () => {
        window.print()
    }

    const fetchExpenses = () => {
        setLoading(true)
        const qp = new URLSearchParams()
        if (startDate) qp.append('startDate', startDate)
        if (endDate) qp.append('endDate', endDate)

        fetch(`/api/expenses?${qp.toString()}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                setExpenses(Array.isArray(data) ? data : [])
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        fetchExpenses()
    }, [])

    const grouped: Record<string, Record<string, Expense[]>> = {}
    const datesSet = new Set<string>()

    expenses.forEach(e => {
        const dateStr = new Date(e.date).toISOString().split('T')[0]
        datesSet.add(dateStr)
        if (!grouped[dateStr]) {
            grouped[dateStr] = {}
            COLUMNS.forEach(col => { grouped[dateStr][col.id] = [] })
        }

        if (grouped[dateStr][e.category]) {
            grouped[dateStr][e.category].push(e)
        } else {
            grouped[dateStr]['عام'].push(e)
        }
    })

    const sortedDates = Array.from(datesSet).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())

    const calculateDailyTotal = (dateStr: string) => {
        return Object.values(grouped[dateStr])
            .flat()
            .filter(e => e.category !== 'سعر الصرف')
            .reduce((sum, e) => sum + e.amount, 0)
    }

    const calculateColumnTotal = (colId: string) => {
        if (colId === 'سعر الصرف') return 0
        let total = 0
        sortedDates.forEach(dateStr => {
            total += grouped[dateStr][colId]?.reduce((sum, e) => sum + e.amount, 0) || 0
        })
        return total
    }

    const calculateColumnTotalUSD = (colId: string) => {
        if (colId === 'سعر الصرف') return 0
        let totalUSD = 0
        sortedDates.forEach(dateStr => {
            const dailyRate = grouped[dateStr]['سعر الصرف']?.[0]?.amount || 0
            if (dailyRate > 0) {
                const dailyColumnSum = grouped[dateStr][colId]?.reduce((sum, e) => sum + e.amount, 0) || 0
                totalUSD += dailyColumnSum / dailyRate
            }
        })
        return totalUSD
    }

    const grandTotal = sortedDates.reduce((sum, d) => sum + calculateDailyTotal(d), 0)

    let grandTotalUSD = 0
    sortedDates.forEach(d => {
        const dailyRate = grouped[d]['سعر الصرف']?.[0]?.amount || 0
        if (dailyRate > 0) {
            grandTotalUSD += calculateDailyTotal(d) / dailyRate
        }
    })

    return (
        <WorkspaceShell printable maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
            {/* Compact Header + Inline Date Filters — Screen Only */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2.5">
                    <Link
                        href="/expenses"
                        className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                        <ArrowLeft size={14} />
                        <span>رجوع</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                            <FileText size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">تقرير المصروفات المفصل</h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                جدول يومي تفصيلي حسب البنود جاهز للطباعة الأفقية (Landscape)
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                        <span className="text-[11px] font-bold text-slate-500">من</span>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="bg-transparent text-xs font-bold text-slate-800 outline-none"
                        />
                        <span className="text-[11px] font-bold text-slate-400">إلى</span>
                        <input
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="bg-transparent text-xs font-bold text-slate-800 outline-none"
                        />
                    </div>
                    <Button
                        size="sm"
                        onClick={fetchExpenses}
                        className="h-8 px-3 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                        <Filter size={13} />
                        <span>عرض التقرير</span>
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={handlePrint}
                        className="h-8 px-3 border-slate-300 text-xs font-bold flex items-center gap-1.5"
                    >
                        <Printer size={13} />
                        <span>طباعة / PDF</span>
                    </Button>
                </div>
            </div>

            {/* Compact KPI Strip — Screen Only */}
            <div className="shrink-0 grid grid-cols-3 gap-2 print:hidden">
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500">إجمالي المصروفات بالفترة</span>
                    <span className="text-sm font-black font-mono text-rose-700">{grandTotal.toLocaleString()} ج.س</span>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500">المعادل بالدولار</span>
                    <span className="text-sm font-black font-mono text-emerald-700">
                        ${grandTotalUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500">الأيام والسجلات</span>
                    <span className="text-sm font-black font-mono text-slate-900">
                        {sortedDates.length} يوم · {expenses.length} قيد
                    </span>
                </div>
            </div>

            {/* Print Styles Content */}
            <style type="text/css" media="print">
                {`
                    @page { size: landscape; margin: 10mm; }
                    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .print-table th, .print-table td { border: 2px solid #1e293b !important; }
                `}
            </style>

            {/* Printable Document Area — Bounded Internal Scroll on Screen, Unwrapped on Print */}
            <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs flex flex-col overflow-hidden print:block print:border-none print:shadow-none print:overflow-visible print:p-0">
                {/* Document Header */}
                <div className="shrink-0 px-4 py-2 border-b border-slate-100 text-center print:border-none print:mb-4 print:p-0">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 underline underline-offset-4 decoration-2">
                        المدفوعات من تاريخ {new Date(startDate).toLocaleDateString('en-GB')} إلى {new Date(endDate).toLocaleDateString('en-GB')}
                    </h2>
                </div>

                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar p-2.5 sm:p-3 print:overflow-visible print:p-0">
                    {loading ? (
                        <div className="text-center py-16 text-slate-400 font-bold text-xs">جاري تحميل البيانات...</div>
                    ) : sortedDates.length === 0 ? (
                        <div className="text-center py-16 text-slate-400 font-bold text-xs">لا توجد سجلات في هذه الفترة.</div>
                    ) : (
                        <table className="w-full text-center border-collapse print-table text-xs sm:text-sm">
                            <thead className="sticky top-0 z-10 print:static">
                                <tr className="bg-slate-50 font-black text-slate-900 border-2 border-slate-800">
                                    <th className="py-2 px-2 border-2 border-slate-800 w-[12%]">الجملة</th>
                                    {COLUMNS.map(col => (
                                        <th key={col.id} className="py-2 px-2 border-2 border-slate-800 break-words">{col.label}</th>
                                    ))}
                                    <th className="py-2 px-2 border-2 border-slate-800 w-[8%]">التاريخ</th>
                                </tr>
                            </thead>
                            <tbody className="font-bold text-slate-800">
                                {sortedDates.map((dateStr) => {
                                    const dailyRate = grouped[dateStr]['سعر الصرف']?.[0]?.amount || 0
                                    const dailyTotal = calculateDailyTotal(dateStr)

                                    return (
                                        <tr key={dateStr} className="border-2 border-slate-800">
                                            <td className="py-2.5 px-2 border-2 border-slate-800 text-sm">
                                                <div className="flex flex-col items-center justify-center">
                                                    <span className="font-mono font-black">{dailyTotal.toLocaleString()}</span>
                                                    {dailyRate > 0 && dailyTotal > 0 && (
                                                        <span className="text-emerald-600 font-mono font-black text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                            ${(dailyTotal / dailyRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {COLUMNS.map(col => {
                                                if (col.id === 'سعر الصرف') {
                                                    return (
                                                        <td key={col.id} className="py-2.5 px-2 border-2 border-slate-800 bg-amber-50/50 text-amber-700 font-mono">
                                                            {dailyRate > 0 ? dailyRate.toLocaleString() : '-'}
                                                        </td>
                                                    )
                                                }

                                                const items = grouped[dateStr][col.id]

                                                return (
                                                    <td key={col.id} className="py-2 px-2 border-2 border-slate-800 align-top">
                                                        {items && items.length > 0 ? (
                                                            <div className="flex flex-col gap-1 text-xs leading-tight">
                                                                {items.map(item => (
                                                                    <div key={item.id} className="flex flex-col text-right">
                                                                        <span className="font-mono font-black text-slate-900">{item.amount.toLocaleString()}</span>
                                                                        <span className="text-slate-600 font-medium break-words text-[11px]">{item.description}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-slate-300">-</span>
                                                        )}
                                                    </td>
                                                )
                                            })}

                                            <td className="py-2.5 px-2 border-2 border-slate-800 whitespace-nowrap font-mono font-black">
                                                {new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })}
                                            </td>
                                        </tr>
                                    )
                                })}

                                {/* Grand Total Footer */}
                                <tr className="border-2 border-slate-800 bg-slate-50 font-black text-slate-900 text-sm">
                                    <td className="py-2.5 px-2 border-2 border-slate-800">
                                        <div className="flex flex-col items-center justify-center">
                                            <span className="font-mono">{grandTotal.toLocaleString()}</span>
                                            {grandTotalUSD > 0 && (
                                                <span className="text-emerald-600 font-mono font-black text-xs mt-0.5 block tracking-wider print:text-black">
                                                    ${grandTotalUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    {COLUMNS.map(col => {
                                        if (col.id === 'سعر الصرف') {
                                            return (
                                                <td key={col.id} className="py-2.5 px-2 border-2 border-slate-800">
                                                    -
                                                </td>
                                            )
                                        }
                                        const colTotal = calculateColumnTotal(col.id)
                                        const colTotalUSD = calculateColumnTotalUSD(col.id)
                                        return (
                                            <td key={col.id} className="py-2.5 px-2 border-2 border-slate-800">
                                                <div className="flex flex-col items-center justify-center">
                                                    <span className="font-mono">{colTotal.toLocaleString()}</span>
                                                    {colTotalUSD > 0 && (
                                                        <span className="text-emerald-600 font-mono font-black text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                            ${colTotalUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                        )
                                    })}
                                    <td className="py-2.5 px-2 border-2 border-slate-800">الجملة</td>
                                </tr>
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </WorkspaceShell>
    )
}
