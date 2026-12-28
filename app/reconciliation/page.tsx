'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { useTenant } from '@/components/TenantProvider'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Landmark,
    Wand2,
    Plus,
    Download,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    BookOpen,
    Trash2,
    X,
    Loader2,
    Unlink
} from 'lucide-react'

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function BankReconciliationPage() {
    const { tenant } = useTenant()
    const cur = tenant?.baseCurrencySymbol || 'ج.س'

    const [accountCode, setAccountCode] = useState('1121')
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any>(null)
    const [autoMatching, setAutoMatching] = useState(false)
    const [busyId, setBusyId] = useState<number | null>(null)
    const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Add / Import Statement Lines Modal
    const [showAddModal, setShowAddModal] = useState(false)
    const [addMode, setAddMode] = useState<'SINGLE' | 'CSV'>('SINGLE')
    const [savingAdd, setSavingAdd] = useState(false)
    const [singleForm, setSingleForm] = useState({
        statementDate: new Date().toISOString().slice(0, 10),
        reference: '',
        description: '',
        type: 'CREDIT' as 'DEBIT' | 'CREDIT',
        amount: ''
    })
    const [csvText, setCsvText] = useState('')

    const loadData = async (acc = accountCode) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/reconciliation?accountCode=${encodeURIComponent(acc)}`, { cache: 'no-store' })
            if (res.ok) setData(await res.json())
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(accountCode)
    }, [accountCode])

    const handleAutoMatch = async () => {
        setAutoMatching(true)
        setToast(null)
        try {
            const res = await fetch('/api/reconciliation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'AUTO_MATCH', accountCode })
            })
            const json = await res.json()
            if (res.ok) {
                setToast({
                    type: 'success',
                    text: json.matchedNow > 0
                        ? `تمت المطابقة التلقائية بنجاح لـ ${json.matchedNow} سطر مع قيود دفتر الأستاذ (${accountCode}).`
                        : 'لا توجد سطور متطابقة إضافية حالياً — يمكنك ترحيل الفروقات والعمولات كقيود تسوية.'
                })
                await loadData(accountCode)
            } else {
                setToast({ type: 'error', text: json.error || 'تعذر تشغيل المطابقة التلقائية' })
            }
        } finally {
            setAutoMatching(false)
        }
    }

    const handlePostAdjustment = async (line: any) => {
        setBusyId(line.id)
        setToast(null)
        try {
            const res = await fetch(`/api/reconciliation/${line.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'POST_ADJUSTMENT',
                    contraAccountCode: line.credit > 0 ? '5240' : '4200'
                })
            })
            const json = await res.json()
            if (res.ok) {
                setToast({
                    type: 'success',
                    text: `تم ترحيل قيد التسوية البنكية #JV-${String(json.journalEntryNumber).padStart(5, '0')} ومطابقة السطر تلقائياً.`
                })
                await loadData(accountCode)
            } else {
                setToast({ type: 'error', text: json.error || 'فشل ترحيل قيد التسوية' })
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleUnmatch = async (id: number) => {
        setBusyId(id)
        try {
            const res = await fetch(`/api/reconciliation/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'UNMATCH' })
            })
            if (res.ok) await loadData(accountCode)
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteLine = async (id: number) => {
        if (!confirm('حذف سطر كشف البنك؟')) return
        setBusyId(id)
        try {
            const res = await fetch(`/api/reconciliation/${id}`, { method: 'DELETE' })
            if (res.ok) await loadData(accountCode)
        } finally {
            setBusyId(null)
        }
    }

    const handleAddLines = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingAdd(true)
        setToast(null)
        try {
            let lines: any[] = []
            if (addMode === 'SINGLE') {
                const amt = Number(singleForm.amount) || 0
                lines = [
                    {
                        statementDate: singleForm.statementDate,
                        reference: singleForm.reference,
                        description: singleForm.description,
                        debit: singleForm.type === 'DEBIT' ? amt : 0,
                        credit: singleForm.type === 'CREDIT' ? amt : 0
                    }
                ]
            } else {
                lines = csvText
                    .split(/\r?\n/)
                    .map(row => row.trim())
                    .filter(Boolean)
                    .map(row => {
                        const [statementDate, reference, description, debit, credit] = row.split(',').map(s => s.trim())
                        return {
                            statementDate: statementDate || new Date().toISOString().slice(0, 10),
                            reference: reference || '',
                            description: description || 'حركة كشف بنك',
                            debit: Number(debit) || 0,
                            credit: Number(credit) || 0
                        }
                    })
            }

            const res = await fetch('/api/reconciliation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'ADD_LINES', accountCode, lines })
            })
            const json = await res.json()
            if (res.ok) {
                setShowAddModal(false)
                setSingleForm({ statementDate: new Date().toISOString().slice(0, 10), reference: '', description: '', type: 'CREDIT', amount: '' })
                setCsvText('')
                setToast({ type: 'success', text: `تم استيراد ${json.insertedCount} سطر إلى كشف البنك (${accountCode}).` })
                await loadData(accountCode)
            } else {
                setToast({ type: 'error', text: json.error || 'تعذر الاستيراد' })
            }
        } finally {
            setSavingAdd(false)
        }
    }

    const handleExportCsv = () => {
        const list: any[] = data?.statementLines || []
        downloadExcelCsv(
            `التسوية_البنكية_${accountCode}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['التاريخ', 'المرجع', 'البيان', 'إيداع (مدين)', 'سحب/عمولة (دائن)', 'الحالة', 'القيد المطابق'],
            list.map(l => [
                new Date(l.statementDate).toISOString().slice(0, 10),
                l.reference || '-',
                l.description,
                l.debit,
                l.credit,
                l.status,
                l.matchedEntryNumber ? `JV-${String(l.matchedEntryNumber).padStart(5, '0')}` : '-'
            ])
        )
    }

    const sum = data?.summary || {}
    const statementLines: any[] = data?.statementLines || []
    const glLines: any[] = data?.glLines || []
    const bankAccounts: any[] = data?.bankAccounts || []

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 flex items-center justify-center shrink-0">
                            <Landmark className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                التسوية البنكية الذكية (SAP FI-BL — Bank Reconciliation)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                مطابقة كشوف الحسابات البنكية مع قيود دفتر الأستاذ (1121–1129) وترحيل العمولات والفروقات تلقائياً
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        <select
                            value={accountCode}
                            onChange={e => setAccountCode(e.target.value)}
                            className="h-8 border border-slate-200 rounded-lg px-2.5 text-xs font-bold bg-white max-w-[260px]"
                        >
                            {bankAccounts.length === 0 ? (
                                <option value="1121">1121 — الحساب البنكي الرئيسي</option>
                            ) : (
                                bankAccounts.map(acc => (
                                    <option key={acc.code} value={acc.code}>
                                        {acc.code} — {acc.name} ({fmt(acc.glBalance)})
                                    </option>
                                ))
                            )}
                        </select>
                        <Button size="sm" onClick={handleAutoMatch} disabled={autoMatching} className="h-8 px-3 text-xs bg-blue-700 hover:bg-blue-800 text-white">
                            <Wand2 className={`w-3.5 h-3.5 ml-1 ${autoMatching ? 'animate-spin' : ''}`} />
                            مطابقة تلقائية
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setShowAddModal(true)} className="h-8 px-2.5 text-xs">
                            <Plus className="w-3.5 h-3.5 ml-1" />
                            سطر كشف / CSV
                        </Button>
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2 text-xs">
                            <Download className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => loadData(accountCode)} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                    </div>
                </div>

                {toast && (
                    <div className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                        toast.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}>
                        <span className="flex items-center gap-1.5">
                            {toast.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                            {toast.text}
                        </span>
                        <button onClick={() => setToast(null)}><X className="w-3.5 h-3.5" /></button>
                    </div>
                )}

                {/* 5 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-5 gap-2">
                    <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-blue-800">رصيد البنك بالدفاتر ({accountCode})</span>
                        <span className="text-sm font-black font-mono text-blue-950">{fmt(sum.glBalance)} {cur}</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">سطور كشف البنك</span>
                        <span className="text-base font-black font-mono text-slate-900">{sum.totalStatementLines || 0}</span>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">متطابقة / مسوّاة (GL)</span>
                        <span className="text-base font-black font-mono text-emerald-900">{(sum.matchedCount || 0) + (sum.adjustedCount || 0)}</span>
                    </div>
                    <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">فروقات غير مطابقة</span>
                        <span className="text-base font-black font-mono text-rose-900">{sum.unmatchedStatementCount || 0}</span>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-800">قيود GL مفتوحة</span>
                        <span className="text-base font-black font-mono text-amber-900">{sum.unmatchedGlCount || 0}</span>
                    </div>
                </div>

                {/* Split Dual-Ledger Panels (Internal Scroll Only) */}
                <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 overflow-hidden">
                    {/* Right Panel (7 cols): Bank Statement Lines */}
                    <div className="col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                        <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                            <span className="text-xs font-black text-slate-900">1. سطور كشف حساب البنك المستورد ({statementLines.length})</span>
                            <span className="text-[10.5px] font-bold text-slate-500">صافي الفروقات المعلقة: {fmt(sum.unmatchedStatementNet)} {cur}</span>
                        </div>
                        <div className="flex-1 min-h-0 overflow-auto">
                            {loading ? (
                                <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
                                    <Loader2 className="w-4 h-4 animate-spin" /> جاري التحميل...
                                </div>
                            ) : (
                                <table className="w-full text-right text-xs">
                                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                        <tr>
                                            <th className="py-2 px-2.5 font-bold">التاريخ والمرجع</th>
                                            <th className="py-2 px-2.5 font-bold">بيان كشف البنك</th>
                                            <th className="py-2 px-2 font-bold text-center">إيداع / سحب</th>
                                            <th className="py-2 px-2 font-bold text-center">الحالة والقيد</th>
                                            <th className="py-2 px-2.5 font-bold text-center">إجراء</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {statementLines.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-10 text-center text-slate-400">
                                                    لا توجد سطور في كشف البنك — اضغط «سطر كشف / CSV» لاستيراد حركات البنك.
                                                </td>
                                            </tr>
                                        ) : (
                                            statementLines.map(line => (
                                                <tr key={line.id} className={line.status === 'UNMATCHED' ? 'bg-amber-50/20 hover:bg-amber-50/40' : 'hover:bg-slate-50/80'}>
                                                    <td className="py-2 px-2.5 whitespace-nowrap">
                                                        <div className="font-mono text-[10.5px] font-bold text-slate-800">
                                                            {new Date(line.statementDate).toISOString().slice(0, 10)}
                                                        </div>
                                                        <div className="text-[10px] font-mono text-slate-400">{line.reference || '-'}</div>
                                                    </td>
                                                    <td className="py-2 px-2.5 font-bold text-slate-900">{line.description}</td>
                                                    <td className="py-2 px-2 text-center font-mono font-black whitespace-nowrap">
                                                        {line.debit > 0 ? (
                                                            <span className="text-emerald-700">+{fmt(line.debit)}</span>
                                                        ) : (
                                                            <span className="text-rose-700">-{fmt(line.credit)}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-2 text-center">
                                                        {line.status === 'MATCHED' ? (
                                                            <div>
                                                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                                                    متطابق ✓
                                                                </span>
                                                                {line.matchedEntryNumber && (
                                                                    <div className="text-[10px] font-mono text-indigo-700 font-bold mt-0.5">
                                                                        <Link href="/accounting" className="hover:underline">#JV-{String(line.matchedEntryNumber).padStart(5, '0')}</Link>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : line.status === 'ADJUSTED' ? (
                                                            <div>
                                                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                                                                    تسوية GL ✓
                                                                </span>
                                                                {line.matchedEntryNumber && (
                                                                    <div className="text-[10px] font-mono text-indigo-700 font-bold mt-0.5">
                                                                        <Link href="/accounting" className="hover:underline">#JV-{String(line.matchedEntryNumber).padStart(5, '0')}</Link>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                                                غير مطابق
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-center">
                                                        {line.status === 'UNMATCHED' ? (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    onClick={() => handlePostAdjustment(line)}
                                                                    disabled={busyId === line.id}
                                                                    className="px-2 py-1 rounded-md text-[10.5px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1"
                                                                >
                                                                    <BookOpen className="w-3 h-3" />
                                                                    ترحيل تسوية GL
                                                                </button>
                                                                <button
                                                                    onClick={() => handleDeleteLine(line.id)}
                                                                    disabled={busyId === line.id}
                                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                                                    title="حذف"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </button>
                                                            </div>
                                                        ) : line.status === 'MATCHED' ? (
                                                            <button
                                                                onClick={() => handleUnmatch(line.id)}
                                                                disabled={busyId === line.id}
                                                                className="p-1 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded"
                                                                title="فك المطابقة"
                                                            >
                                                                <Unlink className="w-3.5 h-3.5" />
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] text-emerald-700 font-bold">مقفل ✓</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>

                    {/* Left Panel (5 cols): Live GL Bank Account Ledger */}
                    <div className="col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                        <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                            <span className="text-xs font-black text-slate-900">2. حركات دفتر الأستاذ ({accountCode})</span>
                            <span className="text-[10.5px] font-mono font-bold text-blue-800">{glLines.length} قيد مرحّل</span>
                        </div>
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-[11.5px]">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                    <tr>
                                        <th className="py-2 px-2.5 font-bold">القيد والتاريخ</th>
                                        <th className="py-2 px-2 font-bold">البيان</th>
                                        <th className="py-2 px-2 font-bold text-center">المبلغ</th>
                                        <th className="py-2 px-2 font-bold text-center">التسوية</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {glLines.map(gl => (
                                        <tr key={gl.id} className="hover:bg-slate-50/80">
                                            <td className="py-1.5 px-2.5 whitespace-nowrap">
                                                <div className="font-mono font-black text-indigo-800 text-[10.5px]">
                                                    #JV-{String(gl.entryNumber).padStart(5, '0')}
                                                </div>
                                                <div className="text-[9.5px] font-mono text-slate-400">
                                                    {new Date(gl.entryDate).toISOString().slice(0, 10)}
                                                </div>
                                            </td>
                                            <td className="py-1.5 px-2 text-slate-700 font-bold line-clamp-2">{gl.description}</td>
                                            <td className="py-1.5 px-2 text-center font-mono font-black whitespace-nowrap">
                                                {gl.debit > 0 ? (
                                                    <span className="text-emerald-700">+{fmt(gl.debit)}</span>
                                                ) : (
                                                    <span className="text-rose-700">-{fmt(gl.credit)}</span>
                                                )}
                                            </td>
                                            <td className="py-1.5 px-2 text-center">
                                                {gl.reconciled ? (
                                                    <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        مطابق ✓
                                                    </span>
                                                ) : (
                                                    <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-slate-100 text-slate-500">
                                                        مفتوح
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>

            {/* Add / CSV Import Modal */}
            {showAddModal && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <form onSubmit={handleAddLines} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900">إضافة / استيراد سطور كشف البنك ({accountCode})</h2>
                            <button type="button" onClick={() => setShowAddModal(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-4 space-y-3 text-xs">
                            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                                <button type="button" onClick={() => setAddMode('SINGLE')} className={`flex-1 py-1 rounded-md font-bold ${addMode === 'SINGLE' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}>إدخال سطر واحد</button>
                                <button type="button" onClick={() => setAddMode('CSV')} className={`flex-1 py-1 rounded-md font-bold ${addMode === 'CSV' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}>لصق كشف CSV متعدد</button>
                            </div>

                            {addMode === 'SINGLE' ? (
                                <div className="space-y-2.5">
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">التاريخ</label>
                                            <Input type="date" value={singleForm.statementDate} onChange={e => setSingleForm({ ...singleForm, statementDate: e.target.value })} className="h-8 text-xs" />
                                        </div>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">المرجع / رقم الإشعار</label>
                                            <Input value={singleForm.reference} onChange={e => setSingleForm({ ...singleForm, reference: e.target.value })} placeholder="BNK-2026-99" className="h-8 text-xs" />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">بيان الحركة في كشف البنك *</label>
                                        <Input value={singleForm.description} onChange={e => setSingleForm({ ...singleForm, description: e.target.value })} required placeholder="مثال: عمولة تحويل بنكي شهري" className="h-8 text-xs" />
                                    </div>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">نوع الحركة</label>
                                            <select value={singleForm.type} onChange={e => setSingleForm({ ...singleForm, type: e.target.value as any })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                                <option value="CREDIT">سحب / عمولة بنكية (-)</option>
                                                <option value="DEBIT">إيداع / وارد للحساب (+)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">المبلغ ({cur}) *</label>
                                            <Input type="number" min="1" value={singleForm.amount} onChange={e => setSingleForm({ ...singleForm, amount: e.target.value })} required className="h-8 text-xs font-bold" />
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الصق سطور CSV بصيغة: التاريخ,المرجع,البيان,إيداع,سحب</label>
                                    <textarea
                                        rows={5}
                                        dir="ltr"
                                        value={csvText}
                                        onChange={e => setCsvText(e.target.value)}
                                        placeholder="2026-12-28,REF01,Bank Wire Fee,0,25000&#10;2026-12-28,REF02,Customer Transfer,1500000,0"
                                        className="w-full p-2.5 rounded-lg border border-slate-200 font-mono text-[11px]"
                                    />
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowAddModal(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingAdd}>{savingAdd ? 'جاري الاستيراد...' : 'استيراد لكشف البنك'}</Button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
