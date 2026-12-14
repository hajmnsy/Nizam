'use client'

import { useState, useEffect } from 'react'
import Button from '@/components/ui/Button'
import {
    MessageSquareShare,
    X,
    Copy,
    Check,
    Calendar,
    RefreshCw,
    AlertTriangle,
    Truck,
    CreditCard,
    PackageCheck,
    ShieldAlert,
    Send
} from 'lucide-react'

interface DailyDigestModalProps {
    label?: string
    size?: 'sm' | 'md'
}

function getTodayDateStr(): string {
    const now = new Date(Date.now() + 2 * 60 * 60 * 1000)
    return now.toISOString().split('T')[0]
}

export default function DailyDigestModal({
    label = 'ملخص اليوم للواتساب',
    size = 'sm'
}: DailyDigestModalProps) {
    const [open, setOpen] = useState(false)
    const [date, setDate] = useState(getTodayDateStr())
    const [loading, setLoading] = useState(false)
    const [data, setData] = useState<any>(null)
    const [error, setError] = useState('')
    const [copied, setCopied] = useState(false)
    const [phone, setPhone] = useState('')

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('nizam_executive_wa_phone')
            if (saved) setPhone(saved)
        }
    }, [])

    const fetchDigest = async (targetDate: string) => {
        setLoading(true)
        setError('')
        try {
            const res = await fetch(`/api/executive/daily-digest?date=${encodeURIComponent(targetDate)}`, {
                cache: 'no-store'
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر تحميل التقرير اليومي')
            setData(json)
        } catch (err: any) {
            setError(err?.message || 'تعذر الاتصال بالخادم')
        } finally {
            setLoading(false)
        }
    }

    const handleOpen = () => {
        setOpen(true)
        fetchDigest(date)
    }

    const handleDateChange = (nextDate: string) => {
        setDate(nextDate)
        fetchDigest(nextDate)
    }

    const handleCopy = async () => {
        if (!data?.whatsappText) return
        try {
            await navigator.clipboard.writeText(data.whatsappText)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            alert('تعذر النسخ التلقائي — يمكنك تحديد النص ونسخه يدوياً')
        }
    }

    const handleWhatsAppSend = () => {
        if (!data?.whatsappText) return
        const cleanPhone = phone.replace(/\D/g, '')
        if (cleanPhone && typeof window !== 'undefined') {
            localStorage.setItem('nizam_executive_wa_phone', phone.trim())
        }
        const encoded = encodeURIComponent(data.whatsappText)
        const url = cleanPhone
            ? `https://wa.me/${cleanPhone}?text=${encoded}`
            : `https://wa.me/?text=${encoded}`
        window.open(url, '_blank', 'noopener,noreferrer')
    }

    const totals = data?.totals || {}
    const alerts = data?.alerts || {}

    return (
        <>
            <Button variant="secondary" size={size} onClick={handleOpen}>
                <MessageSquareShare size={14} className="text-emerald-600" />
                <span>{label}</span>
            </Button>

            {open && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 print:hidden"
                    onClick={() => setOpen(false)}
                >
                    <div
                        className="bg-white border border-gray-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="px-5 py-4 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3 bg-white">
                            <div>
                                <div className="flex items-center gap-2">
                                    <MessageSquareShare size={18} className="text-emerald-600" />
                                    <h3 className="text-base font-bold text-slate-900">
                                        الملخص التنفيذي اليومي للواتساب
                                    </h3>
                                </div>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    تقرير لحظي موحّد للمبيعات، السيولة، المنصرفات، والتنبيهات التشغيلية جاهز للإرسال للإدارة.
                                </p>
                            </div>

                            <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1.5 bg-slate-50 border border-gray-200 rounded-lg px-2.5 py-1.5">
                                    <Calendar size={13} className="text-slate-400" />
                                    <input
                                        type="date"
                                        value={date}
                                        onChange={e => handleDateChange(e.target.value)}
                                        className="bg-transparent text-xs font-mono font-semibold text-slate-800 outline-none"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => fetchDigest(date)}
                                    disabled={loading}
                                    className="p-2 rounded-lg border border-gray-200 text-slate-600 hover:bg-slate-50"
                                    title="تحديث البيانات"
                                >
                                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Body */}
                        <div className="p-5 overflow-y-auto space-y-4 flex-1 bg-[#f6f8fa]">
                            {error && (
                                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-semibold">
                                    {error}
                                </div>
                            )}

                            {loading && !data ? (
                                <div className="py-12 text-center text-xs text-slate-500">
                                    جاري تجميع إحصائيات الفروع وإعداد الملخص التنفيذي...
                                </div>
                            ) : data ? (
                                <>
                                    {/* 4 Mini KPI Cards */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        <div className="bg-white border border-gray-200 rounded-lg p-3">
                                            <span className="text-[11px] text-slate-500 block">إجمالي المبيعات</span>
                                            <strong className="text-sm sm:text-base font-mono font-bold text-slate-900 mt-0.5 block">
                                                {(totals.salesTotal || 0).toLocaleString('en-US')}{' '}
                                                <span className="text-[10px] font-sans font-normal text-slate-400">ج.س</span>
                                            </strong>
                                            <span className="text-[10px] text-slate-500">
                                                {totals.salesCount || 0} فاتورة · {totals.tonnageTons || 0} طن
                                            </span>
                                        </div>

                                        <div className="bg-white border border-gray-200 rounded-lg p-3">
                                            <span className="text-[11px] text-slate-500 block">التحصيل (كاش + بنك)</span>
                                            <strong className="text-sm sm:text-base font-mono font-bold text-emerald-700 mt-0.5 block">
                                                {(
                                                    (totals.cashSales || 0) +
                                                    (totals.cashDeposits || 0) +
                                                    (totals.bankSales || 0) +
                                                    (totals.bankDeposits || 0)
                                                ).toLocaleString('en-US')}{' '}
                                                <span className="text-[10px] font-sans font-normal text-slate-400">ج.س</span>
                                            </strong>
                                            <span className="text-[10px] text-slate-500">
                                                خزائن متوقعة: {(totals.expectedCashDrawer || 0).toLocaleString('en-US')}
                                            </span>
                                        </div>

                                        <div className="bg-white border border-gray-200 rounded-lg p-3">
                                            <span className="text-[11px] text-slate-500 block">منصرفات اليوم</span>
                                            <strong className="text-sm sm:text-base font-mono font-bold text-rose-700 mt-0.5 block">
                                                {(totals.totalExpenses || 0).toLocaleString('en-US')}{' '}
                                                <span className="text-[10px] font-sans font-normal text-slate-400">ج.س</span>
                                            </strong>
                                            <span className="text-[10px] text-slate-500">
                                                تحويلات داخلية: {alerts.transfersCount || 0}
                                            </span>
                                        </div>

                                        <div className="bg-white border border-gray-200 rounded-lg p-3">
                                            <span className="text-[11px] text-slate-500 block">أذونات البوابة والأسطول</span>
                                            <strong className="text-sm sm:text-base font-mono font-bold text-blue-700 mt-0.5 block">
                                                {alerts.dispatchesTodayCount || 0} إذن خروج
                                            </strong>
                                            <span className="text-[10px] text-slate-500">
                                                {alerts.activeTrucksCount || 0} عربة نشطة بالطريق
                                            </span>
                                        </div>
                                    </div>

                                    {/* Proactive Executive Alerts Pills */}
                                    <div className="flex flex-wrap gap-2 text-xs">
                                        {alerts.duplicateAttemptsToday > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                                                <ShieldAlert size={13} />
                                                <span>{alerts.duplicateAttemptsToday} محاولة إشعار مكرر اليوم</span>
                                            </span>
                                        )}
                                        {alerts.upcomingChequesCount > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                                                <CreditCard size={13} />
                                                <span>{alerts.upcomingChequesCount} شيك مستحق خلال 3 أيام</span>
                                            </span>
                                        )}
                                        {alerts.activeTrucksCount > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700 font-semibold">
                                                <Truck size={13} />
                                                <span>{alerts.activeTrucksCount} عربة قيد الترحيل أو التفريغ</span>
                                            </span>
                                        )}
                                        {alerts.lowStockCount > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-gray-200 text-slate-700 font-semibold">
                                                <AlertTriangle size={13} className="text-amber-600" />
                                                <span>{alerts.lowStockCount} صنف تحت الحد الأدنى</span>
                                            </span>
                                        )}
                                        {alerts.dispatchesTodayCount > 0 && (
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                                                <PackageCheck size={13} />
                                                <span>صرف {alerts.dispatchedPiecesToday} قطعة عبر البوابة</span>
                                            </span>
                                        )}
                                    </div>

                                    {/* WhatsApp Formatted Message Preview */}
                                    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                                        <div className="px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex items-center justify-between text-xs">
                                            <span className="font-semibold text-slate-700">معاينة رسالة الواتساب الجاهزة</span>
                                            <button
                                                type="button"
                                                onClick={handleCopy}
                                                className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-800 font-semibold"
                                            >
                                                {copied ? <Check size={13} /> : <Copy size={13} />}
                                                <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
                                            </button>
                                        </div>
                                        <pre
                                            dir="rtl"
                                            className="p-4 text-xs text-slate-800 font-sans whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto bg-white"
                                        >
                                            {data.whatsappText}
                                        </pre>
                                    </div>
                                </>
                            ) : null}
                        </div>

                        {/* Footer */}
                        <div className="px-5 py-3.5 bg-white border-t border-gray-200 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                                <input
                                    type="text"
                                    value={phone}
                                    onChange={e => setPhone(e.target.value)}
                                    placeholder="رقم واتساب المدير مع مفتاح الدولة (مثال: 249912345678)"
                                    dir="ltr"
                                    className="w-full h-9 px-3 rounded-lg border border-gray-200 text-xs font-mono text-right outline-none focus:border-blue-600"
                                />
                            </div>

                            <div className="flex items-center gap-2">
                                <Button variant="secondary" size="sm" onClick={handleCopy} disabled={!data}>
                                    {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                    <span>{copied ? 'تم النسخ' : 'نسخ الملخص'}</span>
                                </Button>
                                <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={handleWhatsAppSend}
                                    disabled={!data}
                                    className="bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white"
                                >
                                    <Send size={14} />
                                    <span>إرسال عبر واتساب</span>
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
