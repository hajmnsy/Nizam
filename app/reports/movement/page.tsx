'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Button from '@/components/ui/Button'
import { Printer, ArrowLeft, Calendar as CalendarIcon, Loader2, ChevronRight, ChevronLeft, Save } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

interface DailyData {
    date: string
    receipts: number
    expenses: number
    runningBalance: number
    exchangeRate: number
}

interface ReportData {
    openingBalance: number
    openingBalanceRate: number
    startDate: string
    endDate: string
    data: DailyData[]
    totals: {
        receipts: number
        expenses: number
    }
    error?: string
    details?: string
}

export default function CashFlowMovement() {
    const getTodayLocal = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const getFirstDayLocal = () => {
        const d = new Date()
        const firstDay = new Date(d.getFullYear(), d.getMonth(), 1)
        const offset = firstDay.getTimezoneOffset()
        const local = new Date(firstDay.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [startDate, setStartDate] = useState(getFirstDayLocal())
    const [endDate, setEndDate] = useState(getTodayLocal())
    const [reportData, setReportData] = useState<ReportData | null>(null)
    const [loading, setLoading] = useState(false)

    const changeStartDate = (days: number) => {
        if (!startDate) return
        const d = new Date(startDate)
        d.setDate(d.getDate() + days)
        setStartDate(d.toISOString().split('T')[0])
    }

    const changeEndDate = (days: number) => {
        if (!endDate) return
        const d = new Date(endDate)
        d.setDate(d.getDate() + days)
        setEndDate(d.toISOString().split('T')[0])
    }

    const [initialBalance, setInitialBalance] = useState<number>(0)
    const [initialBalanceDate, setInitialBalanceDate] = useState<string>('')
    const [savingBalance, setSavingBalance] = useState(false)
    const [balanceMessage, setBalanceMessage] = useState({ type: '', text: '' })
    const [exchangeRate, setExchangeRate] = useState<number>(0)

    const fetchReport = () => {
        setLoading(true)
        fetch(`/api/reports/movement?startDate=${startDate}&endDate=${endDate}`, { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                if (data.error) {
                    console.error('API Error:', data.error, data.details)
                    setReportData(null)
                } else {
                    setReportData(data)
                }
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }

    useEffect(() => {
        Promise.all([
            fetch('/api/settings', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(res => res.json())
        ])
            .then(([settingsData, exchangeRateData]) => {
                if (settingsData && !settingsData.error) {
                    setInitialBalance(settingsData.initialBalance || 0)
                    if (settingsData.initialBalanceDate) {
                        setInitialBalanceDate(new Date(settingsData.initialBalanceDate).toISOString().split('T')[0])
                    }
                }
                if (exchangeRateData && exchangeRateData.rate > 0) {
                    setExchangeRate(exchangeRateData.rate)
                }
            })
            .catch(console.error)

        fetchReport()
    }, []) // eslint-disable-line react-hooks/exhaustive-deps

    const handleSaveBalance = async () => {
        setSavingBalance(true)
        setBalanceMessage({ type: '', text: '' })
        try {
            const res = await fetch('/api/settings/balance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ initialBalance, initialBalanceDate })
            })
            if (res.ok) {
                setBalanceMessage({ type: 'success', text: 'تم الحفظ وتحديث التقرير' })
                setTimeout(() => setBalanceMessage({ type: '', text: '' }), 3000)
                fetchReport()
            } else {
                setBalanceMessage({ type: 'error', text: 'فشل الحفظ' })
            }
        } catch (error) {
            setBalanceMessage({ type: 'error', text: 'فشل الاتصال بالخادم' })
        }
        setSavingBalance(false)
    }

    const handlePrint = () => {
        window.print()
    }

    let grandTotalReceiptsUSD = 0
    let grandTotalExpensesUSD = 0
    if (reportData && !reportData.error && reportData.data) {
        reportData.data.forEach(day => {
            const rate = day.exchangeRate > 0 ? day.exchangeRate : exchangeRate
            if (rate > 0) {
                grandTotalReceiptsUSD += day.receipts / rate
                grandTotalExpensesUSD += day.expenses / rate
            }
        })
    }

    const finalBalance =
        reportData && reportData.data && reportData.data.length > 0
            ? reportData.data[reportData.data.length - 1].runningBalance
            : reportData?.openingBalance || 0

    const lastDay = reportData?.data && reportData.data.length > 0 ? reportData.data[reportData.data.length - 1] : null
    const lastRate = (lastDay?.exchangeRate || 0) > 0 ? lastDay!.exchangeRate : exchangeRate

    return (
        <WorkspaceShell printable maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
            {/* 1. Compact Header + Inline Date Controls — Screen Only */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-slate-800 rounded-xl px-3 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2.5">
                    <Link
                        href="/reports"
                        className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                    >
                        <ArrowLeft size={14} />
                        <span>التقارير</span>
                    </Link>
                    <div>
                        <h1 className="text-sm font-black text-slate-900 leading-tight">حركة المقبوضات والمصروفات اليومية</h1>
                        <p className="text-[10.5px] text-slate-500 font-medium">الرصيد المرحّل التراكمي — كشف يومي جاهز لطباعة A4</p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {/* Start Date stepper */}
                    <div className="flex items-center bg-slate-50 rounded-lg border border-slate-200 overflow-hidden h-8">
                        <button type="button" onClick={() => changeStartDate(1)} className="px-1.5 h-full text-slate-500 hover:bg-slate-200 border-l border-slate-200" title="اليوم التالي">
                            <ChevronRight size={14} />
                        </button>
                        <div className="flex items-center gap-1 px-2">
                            <CalendarIcon size={13} className="text-slate-400" />
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="bg-transparent border-none outline-none font-bold text-slate-700 text-xs"
                            />
                        </div>
                        <button type="button" onClick={() => changeStartDate(-1)} className="px-1.5 h-full text-slate-500 hover:bg-slate-200 border-r border-slate-200" title="اليوم السابق">
                            <ChevronLeft size={14} />
                        </button>
                    </div>

                    {/* End Date stepper */}
                    <div className="flex items-center bg-slate-50 rounded-lg border border-slate-200 overflow-hidden h-8">
                        <button type="button" onClick={() => changeEndDate(1)} className="px-1.5 h-full text-slate-500 hover:bg-slate-200 border-l border-slate-200" title="اليوم التالي">
                            <ChevronRight size={14} />
                        </button>
                        <div className="flex items-center gap-1 px-2">
                            <CalendarIcon size={13} className="text-slate-400" />
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="bg-transparent border-none outline-none font-bold text-slate-700 text-xs"
                            />
                        </div>
                        <button type="button" onClick={() => changeEndDate(-1)} className="px-1.5 h-full text-slate-500 hover:bg-slate-200 border-r border-slate-200" title="اليوم السابق">
                            <ChevronLeft size={14} />
                        </button>
                    </div>

                    <Button size="sm" onClick={fetchReport} disabled={loading} className="h-8 px-3 text-xs font-bold">
                        {loading ? <Loader2 className="animate-spin" size={14} /> : 'تحديث'}
                    </Button>
                    <Button size="sm" onClick={handlePrint} className="h-8 px-3 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5">
                        <Printer size={14} />
                        <span>طباعة PDF</span>
                    </Button>
                </div>
            </div>

            {/* 2. Compact Opening Balance Config + 3 KPIs Strip — Screen Only */}
            <div className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-2 print:hidden">
                {/* Opening Balance Inline Bar */}
                <div className="lg:col-span-5 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 flex-1 min-w-[130px]">
                        <span className="text-[11px] font-bold text-amber-900 whitespace-nowrap">افتتاحي:</span>
                        <input
                            type="number"
                            value={initialBalance}
                            onChange={(e) => setInitialBalance(parseFloat(e.target.value) || 0)}
                            className="w-full h-7 px-2 rounded-md border border-amber-300 bg-white text-xs font-mono font-bold text-slate-800 outline-none"
                        />
                    </div>
                    <input
                        type="date"
                        value={initialBalanceDate}
                        onChange={(e) => setInitialBalanceDate(e.target.value)}
                        className="h-7 px-2 rounded-md border border-amber-300 bg-white text-xs font-bold text-slate-800 outline-none"
                    />
                    <button
                        type="button"
                        onClick={handleSaveBalance}
                        disabled={savingBalance}
                        className="h-7 px-2.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0"
                    >
                        {savingBalance ? <Loader2 className="animate-spin" size={12} /> : <Save size={12} />}
                        <span>حفظ</span>
                    </button>
                    {balanceMessage.text && (
                        <span className={`text-[10.5px] font-bold w-full ${balanceMessage.type === 'error' ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {balanceMessage.text}
                        </span>
                    )}
                </div>

                {/* 3 Compact KPIs */}
                <div className="lg:col-span-7 grid grid-cols-3 gap-2">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-col justify-center">
                        <span className="text-[10.5px] font-bold text-slate-500">إجمالي المقبوضات</span>
                        <div className="flex items-baseline justify-between mt-0.5">
                            <span className="text-sm font-black font-mono text-emerald-700">
                                {reportData?.totals?.receipts ? reportData.totals.receipts.toLocaleString() : '0'}
                            </span>
                            {grandTotalReceiptsUSD > 0 && (
                                <span className="text-[10.5px] font-mono font-bold text-emerald-600">
                                    ${grandTotalReceiptsUSD.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-col justify-center">
                        <span className="text-[10.5px] font-bold text-slate-500">إجمالي المصروفات</span>
                        <div className="flex items-baseline justify-between mt-0.5">
                            <span className="text-sm font-black font-mono text-rose-700">
                                {reportData?.totals?.expenses ? reportData.totals.expenses.toLocaleString() : '0'}
                            </span>
                            {grandTotalExpensesUSD > 0 && (
                                <span className="text-[10.5px] font-mono font-bold text-rose-600">
                                    ${grandTotalExpensesUSD.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="bg-slate-900 rounded-xl px-3 py-1.5 flex flex-col justify-center">
                        <span className="text-[10.5px] font-bold text-slate-400">الرصيد النهائي</span>
                        <div className="flex items-baseline justify-between mt-0.5">
                            <span className="text-sm font-black font-mono text-white">
                                {finalBalance.toLocaleString()}
                            </span>
                            {lastRate > 0 && (
                                <span className="text-[10.5px] font-mono font-bold text-emerald-400">
                                    ${(finalBalance / lastRate).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. Printable Report Document — Bounded Scroll on Desktop, Full A4 on Print */}
            <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-auto custom-scrollbar p-4 sm:p-6 print:border-none print:shadow-none print:p-0 print:overflow-visible printable-doc">
                {loading && !reportData ? (
                    <div className="h-full flex items-center justify-center text-slate-400 text-xs font-bold gap-2">
                        <Loader2 className="animate-spin" size={18} /> جاري إعداد كشف الحركة...
                    </div>
                ) : reportData && !reportData.error && reportData.data ? (
                    <div className="max-w-3xl mx-auto">
                        {/* Title Section matching A4 formal voucher */}
                        <div className="text-center mb-4 flex flex-col items-center justify-center space-y-1.5 report-header">
                            <h4 className="text-base font-bold font-serif">بسم الله الرحمن الرحيم</h4>
                            <h2 className="text-lg sm:text-xl font-bold font-serif underline underline-offset-4">حركة المقبوضات والمصروفات</h2>

                            <h3 className="text-sm font-bold">
                                من يوم <span dir="ltr" className="inline-block font-mono">{new Date(startDate).toLocaleDateString('en-CA').replace(/-/g, '/')}</span> إلى{' '}
                                <span dir="ltr" className="inline-block font-mono">{new Date(endDate).toLocaleDateString('en-CA').replace(/-/g, '/')}</span>
                            </h3>

                            <h3 className="text-sm font-bold border-b border-black pb-1">
                                رصيد مرحل من يوم{' '}
                                <span dir="ltr" className="inline-block mx-1 font-mono">
                                    {(() => {
                                        const d = new Date(startDate)
                                        d.setDate(d.getDate() - 1)
                                        return d.toLocaleDateString('en-CA').replace(/-/g, '/')
                                    })()}
                                </span>
                                <span className="mr-6 font-mono">{reportData.openingBalance ? reportData.openingBalance.toLocaleString() : '0'} ج.س</span>
                                {(() => {
                                    const rate = reportData.openingBalanceRate > 0 ? reportData.openingBalanceRate : exchangeRate
                                    if (rate > 0 && reportData.openingBalance > 0) {
                                        return (
                                            <span className="mr-3 text-emerald-600 font-mono font-bold print:text-black">
                                                (${Math.round(reportData.openingBalance / rate).toLocaleString()})
                                            </span>
                                        )
                                    }
                                    return null
                                })()}
                            </h3>
                        </div>

                        {/* Classical Movement Table */}
                        <div className="flex justify-center mt-4">
                            <table className="report-table w-full text-center border-collapse text-xs sm:text-sm font-bold">
                                <thead className="sticky top-0 z-10 bg-slate-50 print:static print:bg-transparent">
                                    <tr>
                                        <th className="border border-black p-2">التاريخ</th>
                                        <th className="border border-black p-2">المقبوضات</th>
                                        <th className="border border-black p-2">المصروفات</th>
                                        <th className="border border-black p-2">رصيد مرحل</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reportData.data.map((row, idx) => {
                                        const rowRate = row.exchangeRate > 0 ? row.exchangeRate : exchangeRate
                                        return (
                                            <tr key={idx}>
                                                <td className="border border-black p-1.5 align-top font-mono" dir="ltr">{row.date.replace('-', '/')}</td>
                                                <td className="border border-black p-1.5 align-top">
                                                    <div className="flex flex-col items-center justify-center">
                                                        <span className="font-mono">{row.receipts > 0 ? row.receipts.toLocaleString() : '-'}</span>
                                                        {rowRate > 0 && row.receipts > 0 && (
                                                            <span className="text-emerald-600 font-mono font-bold text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                                ${(row.receipts / rowRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="border border-black p-1.5 align-top">
                                                    <div className="flex flex-col items-center justify-center">
                                                        <span className="font-mono">{row.expenses > 0 ? row.expenses.toLocaleString() : '-'}</span>
                                                        {rowRate > 0 && row.expenses > 0 && (
                                                            <span className="text-emerald-600 font-mono font-bold text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                                ${(row.expenses / rowRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="border border-black p-1.5 font-black align-top">
                                                    <div className="flex flex-col items-center justify-center">
                                                        <span className="font-mono">{row.runningBalance.toLocaleString()}</span>
                                                        {rowRate > 0 && (
                                                            <span className="text-emerald-600 font-mono font-black text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                                ${(row.runningBalance / rowRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}

                                    {/* Footer Row */}
                                    <tr className="border-t-[3px] border-t-black bg-slate-50 print:bg-transparent">
                                        <td className="border border-black p-2 font-black align-top">الجملة</td>
                                        <td className="border border-black p-2 font-black align-top">
                                            <div className="flex flex-col items-center justify-center">
                                                <span className="font-mono">{reportData.totals?.receipts ? reportData.totals.receipts.toLocaleString() : '0'}</span>
                                                {grandTotalReceiptsUSD > 0 && reportData.totals?.receipts > 0 && (
                                                    <span className="text-emerald-600 font-mono font-black text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                        ${grandTotalReceiptsUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="border border-black p-2 font-black align-top">
                                            <div className="flex flex-col items-center justify-center">
                                                <span className="font-mono">{reportData.totals?.expenses ? reportData.totals.expenses.toLocaleString() : '0'}</span>
                                                {grandTotalExpensesUSD > 0 && reportData.totals?.expenses > 0 && (
                                                    <span className="text-emerald-600 font-mono font-black text-[11px] mt-0.5 block tracking-wider print:text-black">
                                                        ${grandTotalExpensesUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="border border-black p-2 bg-gray-100 print:bg-transparent"></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div className="h-full flex items-center justify-center text-slate-400 text-xs font-bold">
                        لا توجد بيانات حركة للفترة المحددة.
                    </div>
                )}
            </div>

            <style jsx global>{`
                @media print {
                    @page {
                        size: A4 portrait;
                        margin: 20mm;
                    }
                    body {
                        background: white;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                    .printable-doc, .printable-doc * {
                        color: #000 !important;
                    }
                    .report-table th, .report-table td {
                        border-color: #000 !important;
                        border-width: 1px !important;
                    }
                }
            `}</style>
        </WorkspaceShell>
    )
}
