'use client'

import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    FileText,
    Printer,
    Download,
    MessageCircle,
    Users,
    Factory,
    Calendar,
    RefreshCw,
    CheckCircle2
} from 'lucide-react'

function StatementsContent() {
    const searchParams = useSearchParams()
    const [partyType, setPartyType] = useState<'CUSTOMER' | 'SUPPLIER'>(
        (searchParams.get('type') || '').toUpperCase() === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER'
    )
    const [selectedId, setSelectedId] = useState<string>(searchParams.get('id') || '')
    const [startDate, setStartDate] = useState<string>('')
    const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0])

    const [directory, setDirectory] = useState<{ customers: any[]; suppliers: any[] }>({ customers: [], suppliers: [] })
    const [statement, setStatement] = useState<any>(null)
    const [loading, setLoading] = useState(false)
    const [copied, setCopied] = useState(false)

    useEffect(() => {
        fetch('/api/statements', { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (data) {
                    setDirectory({
                        customers: Array.isArray(data.customers) ? data.customers : [],
                        suppliers: Array.isArray(data.suppliers) ? data.suppliers : []
                    })
                }
            })
            .catch(console.error)
    }, [])

    const loadStatement = async (t = partyType, id = selectedId, s = startDate, e = endDate) => {
        if (!id) {
            setStatement(null)
            return
        }
        setLoading(true)
        try {
            const qs = new URLSearchParams({ type: t, id })
            if (s) qs.set('startDate', s)
            if (e) qs.set('endDate', e)
            const res = await fetch(`/api/statements?${qs.toString()}`, { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) setStatement(data)
            else alert(data.error || 'تعذر تحميل كشف الحساب')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (selectedId) loadStatement()
    }, [selectedId, partyType, startDate, endDate])

    const list = partyType === 'CUSTOMER' ? directory.customers : directory.suppliers

    const handlePreset = (preset: 'MONTH' | '90D' | 'ALL') => {
        const now = new Date()
        const today = now.toISOString().split('T')[0]
        if (preset === 'ALL') {
            setStartDate('')
            setEndDate(today)
        } else if (preset === 'MONTH') {
            setStartDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`)
            setEndDate(today)
        } else {
            const d = new Date(now)
            d.setDate(d.getDate() - 90)
            setStartDate(d.toISOString().split('T')[0])
            setEndDate(today)
        }
    }

    const handleExportCSV = () => {
        if (!statement) return
        const rows = [
            ['التاريخ', 'المرجع', 'البيان', 'العملة', 'مدين (ج.س)', 'دائن (ج.س)', 'الرصيد التراكمي (ج.س)'],
            ['', 'افتتاحي', 'الرصيد الافتتاحي قبل الفترة', 'SDG', '', '', String(statement.summary.openingBalance)],
            ...(statement.entries || []).map((e: any) => [
                new Date(e.date).toLocaleDateString('en-CA'),
                e.reference,
                `"${String(e.description || '').replace(/"/g, '""')}"`,
                e.currency,
                String(e.debit || 0),
                String(e.credit || 0),
                String(e.runningBalance || 0)
            ])
        ]
        const csv = '\uFEFF' + rows.map(r => r.join(',')).join('\n')
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `statement_${partyType.toLowerCase()}_${statement.party?.name || selectedId}.csv`
        a.click()
    }

    const handleWhatsApp = () => {
        if (!statement?.whatsappText) return
        const rawPhone = String(statement.party?.phone || '').replace(/\D/g, '')
        const intlPhone = rawPhone
            ? rawPhone.startsWith('0')
                ? `249${rawPhone.slice(1)}`
                : rawPhone
            : ''
        const url = intlPhone
            ? `https://wa.me/${intlPhone}?text=${encodeURIComponent(statement.whatsappText)}`
            : `https://wa.me/?text=${encodeURIComponent(statement.whatsappText)}`
        window.open(url, '_blank')
    }

    const handleCopySummary = async () => {
        if (!statement?.whatsappText) return
        try {
            await navigator.clipboard.writeText(statement.whatsappText)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {}
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16 print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6 animate-fade-in">
                {/* Screen Controls Bar */}
                <div className="print:hidden space-y-4">
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div>
                            <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                                <FileText className="text-blue-700" size={22} />
                                <span>كشوفات الحساب التفصيلية (عملاء وموردين)</span>
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500 mt-1">
                                كشف حساب زمني متسلسل (مدين / دائن / رصيد تراكمي) متعدد العملات مع طباعة A4 وإرسال عبر واتساب
                            </p>
                        </div>

                        {statement && (
                            <div className="flex flex-wrap items-center gap-2">
                                <Button variant="secondary" size="sm" onClick={handleExportCSV}>
                                    <Download size={14} className="text-emerald-600" />
                                    <span>Excel CSV</span>
                                </Button>
                                <Button variant="secondary" size="sm" onClick={handleCopySummary}>
                                    <CheckCircle2 size={14} className="text-blue-600" />
                                    <span>{copied ? 'تم النسخ' : 'نسخ الملخص'}</span>
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={handleWhatsApp}
                                    className="bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white"
                                >
                                    <MessageCircle size={14} />
                                    <span>إرسال واتساب</span>
                                </Button>
                                <Button variant="primary" size="sm" onClick={() => window.print()}>
                                    <Printer size={14} />
                                    <span>طباعة A4</span>
                                </Button>
                            </div>
                        )}
                    </div>

                    {/* Filters Card */}
                    <Card className="p-4 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                            {/* Toggle Customer / Supplier */}
                            <div className="md:col-span-3">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">نوع الحساب</label>
                                <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-lg border border-gray-200 gap-1">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPartyType('CUSTOMER')
                                            setSelectedId('')
                                            setStatement(null)
                                        }}
                                        className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                                            partyType === 'CUSTOMER' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        <Users size={13} />
                                        <span>عميل</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setPartyType('SUPPLIER')
                                            setSelectedId('')
                                            setStatement(null)
                                        }}
                                        className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                                            partyType === 'SUPPLIER' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        <Factory size={13} />
                                        <span>مورد</span>
                                    </button>
                                </div>
                            </div>

                            {/* Party Dropdown */}
                            <div className="md:col-span-4">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                    اختر {partyType === 'CUSTOMER' ? 'العميل' : 'المورد'}
                                </label>
                                <select
                                    value={selectedId}
                                    onChange={e => setSelectedId(e.target.value)}
                                    className="w-full h-10 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                                >
                                    <option value="">-- اختر من القائمة ({list.length}) --</option>
                                    {list.map((p: any) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} {p.phone ? `(${p.phone})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* Date Range */}
                            <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">من تاريخ</label>
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={e => setStartDate(e.target.value)}
                                    className="w-full h-10 px-2.5 rounded-lg border border-gray-200 bg-white text-xs font-mono outline-none focus:border-blue-600"
                                />
                            </div>
                            <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">إلى تاريخ</label>
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={e => setEndDate(e.target.value)}
                                    className="w-full h-10 px-2.5 rounded-lg border border-gray-200 bg-white text-xs font-mono outline-none focus:border-blue-600"
                                />
                            </div>

                            <div className="md:col-span-1 flex justify-end">
                                <Button variant="secondary" size="sm" className="h-10 w-full" onClick={() => loadStatement()}>
                                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                            <span className="text-slate-400 flex items-center gap-1">
                                <Calendar size={12} />
                                <span>فترة سريعة:</span>
                            </span>
                            <button type="button" onClick={() => handlePreset('MONTH')} className="px-2.5 py-1 rounded-md bg-gray-100 hover:bg-gray-200 text-slate-700 font-medium">
                                هذا الشهر
                            </button>
                            <button type="button" onClick={() => handlePreset('90D')} className="px-2.5 py-1 rounded-md bg-gray-100 hover:bg-gray-200 text-slate-700 font-medium">
                                آخر 90 يوماً
                            </button>
                            <button type="button" onClick={() => handlePreset('ALL')} className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold">
                                منذ البداية (كامل السجل)
                            </button>
                        </div>
                    </Card>
                </div>

                {/* Printable Statement Sheet */}
                {!selectedId ? (
                    <Card className="p-14 text-center space-y-2 print:hidden">
                        <FileText size={32} className="mx-auto text-slate-300" />
                        <div className="text-sm font-bold text-slate-700">اختر عميلاً أو مورداً لعرض كشف الحساب التفصيلي</div>
                        <p className="text-xs text-slate-400">يمكنك أيضاً فتح كشف الحساب مباشرة من صفحة العملاء أو الموردين.</p>
                    </Card>
                ) : loading ? (
                    <Card className="p-12 text-center text-xs text-slate-500">جاري تجهيز كشف الحساب...</Card>
                ) : statement ? (
                    <div className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.04)] print:border-0 print:shadow-none print:p-6 space-y-6">
                        {/* Official Letterhead */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-5 border-b border-gray-200">
                            <div className="flex items-center gap-3.5">
                                <img
                                    src="/malaysi_logo_square.png"
                                    alt={statement.companyName}
                                    className="w-14 h-14 object-contain rounded-lg border border-gray-200 p-1"
                                />
                                <div>
                                    <h2 className="text-lg font-bold text-slate-900">{statement.companyName}</h2>
                                    <p className="text-xs text-slate-500">
                                        {statement.companyAddress || 'المصنع السوداني الماليزي'} {statement.companyPhone ? `• ${statement.companyPhone}` : ''}
                                    </p>
                                </div>
                            </div>

                            <div className="text-right sm:text-left space-y-1">
                                <span className="inline-block px-3 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                                    كشف حساب {partyType === 'CUSTOMER' ? 'عميل' : 'مورد'} (Statement of Account)
                                </span>
                                <div className="text-xs text-slate-500">
                                    تاريخ الإصدار: <span className="font-mono font-semibold text-slate-800">{new Date().toLocaleDateString('en-CA')}</span>
                                </div>
                                <div dir="ltr" className="text-[11px] font-mono text-slate-500">
                                    1 USD = {(statement.rates?.usdRate || 0).toLocaleString('en-US')} SDG
                                    {statement.rates?.aedRate ? ` | 1 AED = ${statement.rates.aedRate.toLocaleString('en-US')} SDG` : ''}
                                </div>
                            </div>
                        </div>

                        {/* Party Info & Period */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/90 border border-gray-200 rounded-lg p-4 text-xs">
                            <div className="space-y-1">
                                <div className="text-slate-400">بيانات {partyType === 'CUSTOMER' ? 'العميل' : 'المورد'}</div>
                                <div className="text-sm font-bold text-slate-900">{statement.party?.name}</div>
                                {statement.party?.company && <div className="text-slate-600">{statement.party.company}</div>}
                                {statement.party?.phone && <div dir="ltr" className="font-mono text-slate-600 inline-block">{statement.party.phone}</div>}
                            </div>
                            <div className="space-y-1 sm:text-left">
                                <div className="text-slate-400">نطاق الكشف</div>
                                <div className="font-semibold text-slate-800">
                                    من: <span className="font-mono">{statement.period?.startDate || 'بداية التعامل'}</span> — إلى:{' '}
                                    <span className="font-mono">{statement.period?.endDate || 'اليوم'}</span>
                                </div>
                                <div className="font-bold text-blue-700 pt-1">{statement.summary?.balanceStatusText}</div>
                            </div>
                        </div>

                        {/* Summary Strip */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            <div className="border border-gray-200 rounded-lg p-3.5">
                                <div className="text-[11px] text-slate-500">الرصيد الافتتاحي</div>
                                <div className="text-lg font-bold font-mono text-slate-800 mt-0.5">
                                    {(statement.summary?.openingBalance || 0).toLocaleString('en-US')} <span className="text-[11px] font-sans font-normal text-slate-400">ج.س</span>
                                </div>
                            </div>
                            <div className="border border-gray-200 rounded-lg p-3.5">
                                <div className="text-[11px] text-slate-500">إجمالي المدين (خلال الفترة)</div>
                                <div className="text-lg font-bold font-mono text-rose-700 mt-0.5">
                                    {(statement.summary?.periodDebit || 0).toLocaleString('en-US')} <span className="text-[11px] font-sans font-normal text-slate-400">ج.س</span>
                                </div>
                            </div>
                            <div className="border border-gray-200 rounded-lg p-3.5">
                                <div className="text-[11px] text-slate-500">إجمالي الدائن (خلال الفترة)</div>
                                <div className="text-lg font-bold font-mono text-emerald-700 mt-0.5">
                                    {(statement.summary?.periodCredit || 0).toLocaleString('en-US')} <span className="text-[11px] font-sans font-normal text-slate-400">ج.س</span>
                                </div>
                            </div>
                            <div className="border border-blue-200 bg-blue-50/50 rounded-lg p-3.5">
                                <div className="text-[11px] text-blue-700 font-semibold">الرصيد الختامي الصافي</div>
                                <div className="text-lg font-bold font-mono text-blue-900 mt-0.5">
                                    {(statement.summary?.closingBalance || 0).toLocaleString('en-US')} <span className="text-[11px] font-sans font-normal text-blue-700">ج.س</span>
                                </div>
                            </div>
                        </div>

                        {/* Multi-Currency Breakdown pills (if USD or AED activity exists) */}
                        {(statement.summary?.currencyBreakdown?.USD?.debit !== 0 ||
                            statement.summary?.currencyBreakdown?.USD?.credit !== 0 ||
                            statement.summary?.currencyBreakdown?.AED?.debit !== 0 ||
                            statement.summary?.currencyBreakdown?.AED?.credit !== 0) && (
                            <div className="flex flex-wrap gap-3 text-xs bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5">
                                <span className="font-semibold text-slate-600">ملخص العملات الأجنبية:</span>
                                {(statement.summary.currencyBreakdown.USD.debit !== 0 || statement.summary.currencyBreakdown.USD.credit !== 0) && (
                                    <span dir="ltr" className="font-mono font-semibold text-blue-700 bg-white border border-blue-200 px-2.5 py-0.5 rounded">
                                        USD Net: {statement.summary.currencyBreakdown.USD.net.toLocaleString('en-US')} $
                                    </span>
                                )}
                                {(statement.summary.currencyBreakdown.AED.debit !== 0 || statement.summary.currencyBreakdown.AED.credit !== 0) && (
                                    <span dir="ltr" className="font-mono font-semibold text-teal-700 bg-white border border-teal-200 px-2.5 py-0.5 rounded">
                                        AED Net: {statement.summary.currencyBreakdown.AED.net.toLocaleString('en-US')} AED
                                    </span>
                                )}
                            </div>
                        )}

                        {/* Chronological Running-Balance Table */}
                        <div className="overflow-x-auto border border-gray-200 rounded-lg">
                            <table className="premium-table">
                                <thead>
                                    <tr>
                                        <th>التاريخ</th>
                                        <th>المرجع</th>
                                        <th>البيان التفصيلي</th>
                                        <th>العملة</th>
                                        <th>مدين (ج.س)</th>
                                        <th>دائن (ج.س)</th>
                                        <th>الرصيد التراكمي</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr className="bg-gray-50/80 font-semibold">
                                        <td className="font-mono text-slate-500">{statement.period?.startDate || '—'}</td>
                                        <td className="text-slate-600">رصيد سابق</td>
                                        <td className="text-slate-700">الرصيد الافتتاحي المرحّل</td>
                                        <td className="font-mono text-slate-500">SDG</td>
                                        <td className="font-mono text-slate-400">—</td>
                                        <td className="font-mono text-slate-400">—</td>
                                        <td className="font-mono font-bold text-slate-900">
                                            {(statement.summary?.openingBalance || 0).toLocaleString('en-US')}
                                        </td>
                                    </tr>

                                    {(statement.entries || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="p-8 text-center text-slate-400">
                                                لا توجد حركات مسجلة خلال الفترة المختارة
                                            </td>
                                        </tr>
                                    ) : (
                                        statement.entries.map((e: any) => (
                                            <tr key={e.id}>
                                                <td className="font-mono text-slate-600 whitespace-nowrap">
                                                    {new Date(e.date).toLocaleDateString('en-CA')}
                                                </td>
                                                <td className="font-semibold text-slate-800 whitespace-nowrap">{e.reference}</td>
                                                <td className="text-slate-700">{e.description}</td>
                                                <td className="font-mono text-xs text-slate-500">
                                                    {e.currency !== 'SDG' ? (
                                                        <span dir="ltr" className="inline-block bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-semibold">
                                                            {Number(e.originalAmount).toLocaleString('en-US')} {e.currency}
                                                        </span>
                                                    ) : (
                                                        'SDG'
                                                    )}
                                                </td>
                                                <td className="font-mono font-semibold text-rose-700 whitespace-nowrap">
                                                    {e.debit > 0 ? e.debit.toLocaleString('en-US') : '—'}
                                                </td>
                                                <td className="font-mono font-semibold text-emerald-700 whitespace-nowrap">
                                                    {e.credit > 0 ? e.credit.toLocaleString('en-US') : '—'}
                                                </td>
                                                <td className="font-mono font-bold text-slate-900 whitespace-nowrap">
                                                    {e.runningBalance.toLocaleString('en-US')}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Print Signatures Footer */}
                        <div className="hidden print:grid grid-cols-3 gap-8 pt-10 text-center text-xs text-slate-600">
                            <div className="border-t border-slate-400 pt-2">توقيع المحاسب</div>
                            <div className="border-t border-slate-400 pt-2">اعتماد الإدارة المالية</div>
                            <div className="border-t border-slate-400 pt-2">مصادقة {partyType === 'CUSTOMER' ? 'العميل' : 'المورد'}</div>
                        </div>
                    </div>
                ) : null}
            </div>
        </main>
    )
}

export default function StatementsPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-[#f6f8fa] flex items-center justify-center text-xs text-slate-500">جاري التحميل...</div>}>
            <StatementsContent />
        </Suspense>
    )
}
