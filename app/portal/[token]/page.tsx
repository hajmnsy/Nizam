'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import {
    ShieldCheck,
    Printer,
    Receipt,
    Wallet,
    FileSpreadsheet,
    PackageCheck,
    Clock,
    Phone,
    MapPin,
    Loader2,
    AlertTriangle,
    CheckCircle2,
    Building2
} from 'lucide-react'

interface PortalData {
    tenant: {
        name: string
        tagline?: string | null
        logoUrl?: string | null
        primaryColor?: string | null
        phone?: string | null
        address?: string | null
        taxNumber?: string | null
        baseCurrency?: string
        baseCurrencySymbol?: string
        invoiceFooter?: string | null
    }
    branch: {
        name: string
        phone?: string | null
        address?: string | null
    }
    customer: {
        id: number
        name: string
        company?: string | null
        phone?: string | null
        address?: string | null
        creditLimit: number
    }
    summary: {
        totalDeposits: number
        totalBalanceUsed: number
        totalUnpaidCredit: number
        totalAccountDebits: number
        remainingBalance: number
        salesCount: number
        depositsCount: number
        pendingDeliveriesCount: number
    }
    sales: Array<{
        id: number
        invoiceNumber?: number | null
        deliveryCode?: string | null
        total: number
        paidAmount: number
        remainingAmount: number
        balanceAmount: number
        status: string
        paymentMethod: string
        currency: string
        deliveryStatus?: string | null
        deliveredAt?: string | null
        deliveredBy?: string | null
        createdAt: string
        branch?: { name: string }
        items: Array<{
            id: number
            quantity: number
            deliveredQuantity: number
            price: number
            product?: { name: string }
            dispatchBranch?: { name: string } | null
        }>
    }>
    deposits: Array<{
        id: number
        amount: number
        currency: string
        currencyRate: number
        paymentMethod: string
        bankName?: string | null
        bankRef?: string | null
        description?: string | null
        date: string
    }>
}

export default function CustomerSelfServicePortalPage() {
    const params = useParams()
    const token = String(params?.token || '')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState<PortalData | null>(null)
    const [activeTab, setActiveTab] = useState<'INVOICES' | 'DEPOSITS' | 'STATEMENT'>('INVOICES')

    useEffect(() => {
        if (!token) return
        setLoading(true)
        fetch(`/api/portal/${encodeURIComponent(token)}`, { cache: 'no-store' })
            .then(async res => {
                const json = await res.json()
                if (!res.ok) throw new Error(json.error || 'الرابط غير صالح')
                setData(json)
                if (json?.tenant?.name) {
                    document.title = `بوابة العميل — ${json.customer?.name} | ${json.tenant.name}`
                }
            })
            .catch(err => setError(err?.message || 'تعذر تحميل بيانات البوابة'))
            .finally(() => setLoading(false))
    }, [token])

    const statementLedger = useMemo(() => {
        if (!data) return []
        const rows: Array<{
            date: string
            type: 'DEPOSIT' | 'INVOICE'
            ref: string
            description: string
            credit: number
            debit: number
        }> = []

        for (const d of data.deposits) {
            const rate = d.currency === 'SDG' ? 1 : d.currencyRate || 1
            const amtLocal = Math.round((d.amount || 0) * rate)
            rows.push({
                date: d.date,
                type: 'DEPOSIT',
                ref: d.bankRef ? `إشعار #${d.bankRef}` : `توريدة #${d.id}`,
                description:
                    d.description ||
                    `توريدة (${d.paymentMethod === 'BANK' ? d.bankName || 'تحويل بنكي' : d.paymentMethod === 'CASH' ? 'نقدي' : 'شيك'})${
                        d.currency !== 'SDG' ? ` — ${d.amount.toLocaleString()} ${d.currency}` : ''
                    }`,
                credit: amtLocal,
                debit: 0
            })
        }

        for (const s of data.sales) {
            const debited = Math.round((s.balanceAmount || 0) + (s.status === 'CREDIT' ? s.remainingAmount || 0 : 0))
            if (debited > 0) {
                rows.push({
                    date: s.createdAt,
                    type: 'INVOICE',
                    ref: `فاتورة #${s.invoiceNumber || s.id}`,
                    description: `مسحوبات / آجل فاتورة مبيعات (${s.items.length} أصناف)`,
                    credit: 0,
                    debit: debited
                })
            }
        }

        rows.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        let running = 0
        return rows.map(r => {
            running += r.credit - r.debit
            return { ...r, runningBalance: running }
        })
    }, [data])

    if (loading) {
        return (
            <div className="min-h-screen bg-[#f6f8fa] flex flex-col items-center justify-center gap-3 p-6 font-sans" dir="rtl">
                <Loader2 className="animate-spin text-blue-700" size={34} />
                <p className="text-xs font-bold text-slate-600">جاري تحميل بوابة كشف الحساب الخاصة بك...</p>
            </div>
        )
    }

    if (error || !data) {
        return (
            <div className="min-h-screen bg-[#f6f8fa] flex items-center justify-center p-6 font-sans" dir="rtl">
                <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-3 shadow-sm">
                    <AlertTriangle size={40} className="mx-auto text-amber-500" />
                    <h1 className="text-lg font-bold text-slate-900">تعذر فتح بوابة العميل</h1>
                    <p className="text-xs text-slate-500 leading-relaxed">
                        {error || 'رابط البوابة غير صالح أو تم تحديثه. يرجى طلب رابط جديد من قسم المبيعات.'}
                    </p>
                </div>
            </div>
        )
    }

    const { tenant, branch, customer, summary, sales, deposits } = data
    const brandColor = tenant.primaryColor && tenant.primaryColor !== '#0f172a' ? tenant.primaryColor : '#1d4ed8'
    const currencySymbol = tenant.baseCurrencySymbol || 'ج.س'

    return (
        <div className="min-h-screen bg-[#f6f8fa] text-slate-900 font-sans pb-12 print:bg-white print:pb-0" dir="rtl">
            {/* Branded Top Bar */}
            <header className="bg-white border-b border-gray-200 sticky top-0 z-30 print:static print:border-b-2 print:border-slate-900">
                <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        {tenant.logoUrl ? (
                            <img
                                src={tenant.logoUrl}
                                alt={tenant.name}
                                className="w-10 h-10 rounded-lg object-contain border border-gray-200 bg-white p-1"
                            />
                        ) : (
                            <div
                                className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-black text-base shadow-xs"
                                style={{ backgroundColor: brandColor }}
                            >
                                {(tenant.name || 'م').trim()[0]}
                            </div>
                        )}
                        <div>
                            <div className="font-bold text-sm sm:text-base text-slate-900">{tenant.name}</div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                    <ShieldCheck size={12} />
                                    <span>بوابة العميل الذاتية الآمنة</span>
                                </span>
                                {tenant.taxNumber && <span dir="ltr" className="font-mono text-[10px]">TIN: {tenant.taxNumber}</span>}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 print:hidden">
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                        >
                            <Printer size={14} />
                            <span>طباعة كشف الحساب A4</span>
                        </button>
                    </div>
                </div>
            </header>

            <div className="max-w-5xl mx-auto px-4 py-5 space-y-4">
                {/* Customer Banner + 4 KPI Cards */}
                <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
                        <div>
                            <span className="text-[11px] font-semibold text-slate-500">مرحباً بكم — حساب العميل المكرم:</span>
                            <h1 className="text-lg sm:text-xl font-black text-slate-900 mt-0.5">{customer.name}</h1>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                                {customer.company && (
                                    <span className="inline-flex items-center gap-1">
                                        <Building2 size={12} />
                                        <span>{customer.company}</span>
                                    </span>
                                )}
                                {customer.phone && (
                                    <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                                        <Phone size={12} />
                                        <span>{customer.phone}</span>
                                    </span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                    <MapPin size={12} />
                                    <span>الفرع: {branch.name}</span>
                                </span>
                            </div>
                        </div>
                        <div className="text-left text-[11px] text-slate-500">
                            <div>تاريخ التحديث المباشر</div>
                            <div className="font-mono font-bold text-slate-800 mt-0.5">
                                {new Date().toLocaleDateString('ar-SD')}
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        <div
                            className={`rounded-xl p-3.5 border ${
                                summary.remainingBalance > 0
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : summary.remainingBalance < 0
                                    ? 'bg-amber-50/80 border-amber-300'
                                    : 'bg-slate-50 border-gray-200'
                            }`}
                        >
                            <div className="text-[11px] font-bold text-slate-600">
                                {summary.remainingBalance > 0
                                    ? 'رصيد أمانات متاح (له)'
                                    : summary.remainingBalance < 0
                                    ? 'رصيد مستحق السداد (عليه)'
                                    : 'صافي الرصيد الحالي'}
                            </div>
                            <div
                                className={`text-lg sm:text-xl font-black font-mono mt-1 ${
                                    summary.remainingBalance > 0
                                        ? 'text-emerald-800'
                                        : summary.remainingBalance < 0
                                        ? 'text-amber-900'
                                        : 'text-slate-900'
                                }`}
                            >
                                {Math.abs(Math.round(summary.remainingBalance)).toLocaleString()}{' '}
                                <span className="text-xs font-sans font-semibold">{currencySymbol}</span>
                            </div>
                        </div>

                        <div className="rounded-xl p-3.5 bg-white border border-gray-200">
                            <div className="text-[11px] font-bold text-slate-500">إجمالي التوريدات ({summary.depositsCount})</div>
                            <div className="text-lg font-black font-mono text-emerald-700 mt-1">
                                {Math.round(summary.totalDeposits).toLocaleString()}{' '}
                                <span className="text-xs font-sans font-normal text-slate-400">{currencySymbol}</span>
                            </div>
                        </div>

                        <div className="rounded-xl p-3.5 bg-white border border-gray-200">
                            <div className="text-[11px] font-bold text-slate-500">المسحوبات والآجل ({summary.salesCount} فاتورة)</div>
                            <div className="text-lg font-black font-mono text-slate-900 mt-1">
                                {Math.round(summary.totalAccountDebits).toLocaleString()}{' '}
                                <span className="text-xs font-sans font-normal text-slate-400">{currencySymbol}</span>
                            </div>
                        </div>

                        <div className="rounded-xl p-3.5 bg-white border border-gray-200">
                            <div className="text-[11px] font-bold text-slate-500">حالة استلام البضاعة</div>
                            <div className="text-sm font-black mt-1.5 flex items-center gap-1.5">
                                {summary.pendingDeliveriesCount > 0 ? (
                                    <span className="text-amber-700 flex items-center gap-1">
                                        <Clock size={15} />
                                        <span>{summary.pendingDeliveriesCount} فواتير بانتظار الاستلام</span>
                                    </span>
                                ) : (
                                    <span className="text-emerald-700 flex items-center gap-1">
                                        <CheckCircle2 size={15} />
                                        <span>جميع البضائع مستلمة</span>
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Tab Switcher */}
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                    {[
                        { id: 'INVOICES', label: `الفواتير والاستلام (${sales.length})`, icon: Receipt },
                        { id: 'DEPOSITS', label: `التوريدات والإيداعات (${deposits.length})`, icon: Wallet },
                        { id: 'STATEMENT', label: 'كشف الحساب التفصيلي (A4)', icon: FileSpreadsheet }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id as any)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                activeTab === tab.id
                                    ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-50'
                            }`}
                        >
                            <tab.icon size={14} />
                            <span>{tab.label}</span>
                        </button>
                    ))}
                </div>

                {/* Tab 1: Invoices & Delivery Status */}
                {activeTab === 'INVOICES' && (
                    <div className="space-y-2.5">
                        {sales.map(s => (
                            <div
                                key={s.id}
                                className="bg-white border border-gray-200 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2.5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-mono font-black text-sm text-blue-800">
                                            فاتورة #{s.invoiceNumber || s.id}
                                        </span>
                                        <span className="text-[11px] font-mono text-slate-500">
                                            {new Date(s.createdAt).toLocaleDateString('ar-SD')}
                                        </span>
                                        {s.deliveryCode && (
                                            <span dir="ltr" className="px-2 py-0.5 rounded bg-slate-100 border border-gray-200 font-mono text-[10px] font-bold text-slate-700">
                                                {s.deliveryCode}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                s.status === 'PAID'
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                            }`}
                                        >
                                            {s.status === 'PAID' ? 'خالصة السداد' : `متبقي: ${Math.round(s.remainingAmount).toLocaleString()} ${currencySymbol}`}
                                        </span>
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                                                s.deliveryStatus === 'DELIVERED'
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    : 'bg-sky-50 text-sky-800 border-sky-200'
                                            }`}
                                        >
                                            {s.deliveryStatus === 'DELIVERED' ? <PackageCheck size={11} /> : <Clock size={11} />}
                                            <span>
                                                {s.deliveryStatus === 'DELIVERED'
                                                    ? 'تم الاستلام'
                                                    : s.deliveryStatus === 'PARTIAL'
                                                    ? 'استلام جزئي'
                                                    : 'بانتظار الاستلام'}
                                            </span>
                                        </span>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs">
                                    <div className="md:col-span-9 flex flex-wrap gap-1.5">
                                        {s.items.map(it => (
                                            <span
                                                key={it.id}
                                                className="px-2 py-1 rounded-lg bg-slate-50 border border-gray-200 text-[11px] font-semibold text-slate-800"
                                            >
                                                {it.product?.name} × <strong>{it.quantity}</strong>
                                                {it.dispatchBranch?.name ? ` (${it.dispatchBranch.name})` : ''}
                                            </span>
                                        ))}
                                    </div>
                                    <div className="md:col-span-3 text-left font-mono">
                                        <div className="text-sm font-black text-slate-900">
                                            {Math.round(s.total).toLocaleString()} {currencySymbol}
                                        </div>
                                        <div className="text-[10px] text-slate-500">
                                            المدفوع: {Math.round(s.paidAmount).toLocaleString()}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                        {sales.length === 0 && (
                            <div className="bg-white border border-gray-200 rounded-xl py-12 text-center text-xs text-slate-400">
                                لا توجد فواتير مسجلة لهذا الحساب حتى الآن.
                            </div>
                        )}
                    </div>
                )}

                {/* Tab 2: Deposits */}
                {activeTab === 'DEPOSITS' && (
                    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="p-3">التاريخ</th>
                                        <th className="p-3">الوسيلة والمرجع</th>
                                        <th className="p-3">البيان</th>
                                        <th className="p-3 text-center">المبلغ</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {deposits.map(d => (
                                        <tr key={d.id} className="hover:bg-slate-50/70">
                                            <td className="p-3 font-mono">{new Date(d.date).toLocaleDateString('ar-SD')}</td>
                                            <td className="p-3">
                                                <span className="font-bold">
                                                    {d.paymentMethod === 'BANK' ? d.bankName || 'تحويل بنكي' : d.paymentMethod === 'CASH' ? 'نقدي' : 'شيك'}
                                                </span>
                                                {d.bankRef && <span className="font-mono text-[11px] text-blue-700 mr-1.5">#{d.bankRef}</span>}
                                            </td>
                                            <td className="p-3 text-slate-600">{d.description || 'إيداع بالحساب'}</td>
                                            <td className="p-3 text-center font-mono font-bold text-emerald-700">
                                                {Number(d.amount).toLocaleString()} {d.currency === 'SDG' ? currencySymbol : d.currency}
                                            </td>
                                        </tr>
                                    ))}
                                    {deposits.length === 0 && (
                                        <tr>
                                            <td colSpan={4} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد توريدات مسجلة حتى الآن.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* Tab 3: Unified Running-Balance A4 Statement */}
                {activeTab === 'STATEMENT' && (
                    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="p-3.5 border-b border-gray-200 bg-slate-50 flex items-center justify-between">
                            <h2 className="text-xs font-bold text-slate-900">كشف الحساب الموحّد (تراكمي)</h2>
                            <span className="text-[11px] font-mono text-slate-500">{statementLedger.length} حركة</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="p-2.5">التاريخ</th>
                                        <th className="p-2.5">المرجع</th>
                                        <th className="p-2.5">البيان</th>
                                        <th className="p-2.5 text-center">له (توريد)</th>
                                        <th className="p-2.5 text-center">عليه (مسحوبات)</th>
                                        <th className="p-2.5 text-center">الرصيد التراكمي</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {statementLedger.map((r, idx) => (
                                        <tr key={idx} className="hover:bg-slate-50/70">
                                            <td className="p-2.5 font-mono">{new Date(r.date).toLocaleDateString('ar-SD')}</td>
                                            <td className="p-2.5 font-mono font-bold text-blue-800">{r.ref}</td>
                                            <td className="p-2.5">{r.description}</td>
                                            <td className="p-2.5 text-center font-mono font-bold text-emerald-700">
                                                {r.credit > 0 ? r.credit.toLocaleString() : '-'}
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-bold text-rose-700">
                                                {r.debit > 0 ? r.debit.toLocaleString() : '-'}
                                            </td>
                                            <td className={`p-2.5 text-center font-mono font-black ${r.runningBalance >= 0 ? 'text-emerald-800' : 'text-amber-800'}`}>
                                                {r.runningBalance.toLocaleString()} {currencySymbol}
                                            </td>
                                        </tr>
                                    ))}
                                    {statementLedger.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد حركات مسجلة في كشف الحساب.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                <footer className="text-center text-[11px] text-slate-400 pt-2">
                    {tenant.invoiceFooter ? `${tenant.invoiceFooter} • ` : ''}
                    بوابة عملاء آمنة ومحدّثة لحظياً عبر نظام ميزان (Mizan ERP)
                </footer>
            </div>
        </div>
    )
}
