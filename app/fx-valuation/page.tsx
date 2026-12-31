'use client'

import { useCallback, useEffect, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Coins,
    RefreshCw,
    Download,
    TrendingUp,
    TrendingDown,
    CheckCircle2,
    AlertTriangle,
    RotateCcw,
    BookOpen,
    Clock,
    Loader2,
    Scale
} from 'lucide-react'

export default function FxValuationPage() {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any | null>(null)
    const [usdRateInput, setUsdRateInput] = useState('')
    const [aedRateInput, setAedRateInput] = useState('')
    const [activeTab, setActiveTab] = useState<'EXPOSURES' | 'JOURNAL' | 'HISTORY'>('EXPOSURES')
    const [busy, setBusy] = useState(false)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const fetchValuation = useCallback(async (opts?: { usd?: string; aed?: string }) => {
        setLoading(true)
        try {
            const params = new URLSearchParams()
            if (opts?.usd && parseFloat(opts.usd) > 0) params.set('usdRate', opts.usd)
            if (opts?.aed && parseFloat(opts.aed) > 0) params.set('aedRate', opts.aed)
            const res = await fetch(`/api/accounting/fx-valuation?${params.toString()}`, { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) {
                setData(json)
                if (!opts?.usd) setUsdRateInput(String(json.rates?.appliedUsd || ''))
                if (!opts?.aed) setAedRateInput(String(json.rates?.appliedAed || ''))
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        fetchValuation()
    }, [fetchValuation])

    const handleSimulateRates = (e: React.FormEvent) => {
        e.preventDefault()
        setBanner(null)
        fetchValuation({ usd: usdRateInput, aed: aedRateInput })
    }

    const handlePostRevaluation = async () => {
        if (!data) return
        setBusy(true)
        setBanner(null)
        try {
            const res = await fetch('/api/accounting/fx-valuation', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    periodKey: data.periodKey,
                    usdRate: parseFloat(usdRateInput) || data.rates?.appliedUsd,
                    aedRate: parseFloat(aedRateInput) || data.rates?.appliedAed
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل ترحيل قيد إعادة التقييم')
            setBanner({
                type: 'success',
                text: `تم ترحيل قيد إعادة تقييم العملات الأجنبية (IAS 21) بنجاح #JV-${String(json.entry?.entryNumber || 0).padStart(5, '0')} للفترة ${data.periodKey}!`
            })
            await fetchValuation({ usd: usdRateInput, aed: aedRateInput })
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusy(false)
        }
    }

    const handleReverseRevaluation = async () => {
        if (!data) return
        setBusy(true)
        setBanner(null)
        try {
            const res = await fetch(`/api/accounting/fx-valuation?periodKey=${encodeURIComponent(data.periodKey)}`, {
                method: 'DELETE'
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل عكس القيد')
            setBanner({
                type: 'success',
                text: `تم عكس قيد إعادة التقييم #JV-${String(json.reversedEntryNumber || 0).padStart(5, '0')} للفترة ${data.periodKey} بنجاح.`
            })
            await fetchValuation({ usd: usdRateInput, aed: aedRateInput })
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusy(false)
        }
    }

    const handleExportCsv = () => {
        if (!data?.exposures) return
        downloadExcelCsv(
            `mizan-ias21-fx-valuation-${data.periodKey}`,
            ['الحساب', 'الطرف', 'المرجع', 'العملة', 'المبلغ الأجنبي', 'السعر التاريخي', 'سعر الإقفال', 'القيمة الدفترية', 'القيمة المعاد تقييمها', 'ربح/خسارة الصرف'],
            data.exposures.map((e: any) => [
                e.glAccountCode,
                e.partyName,
                e.reference,
                e.currency,
                e.foreignAmount,
                e.historicalRate,
                e.closingRate,
                e.bookValueLocal,
                e.revaluedLocal,
                e.fxGainLoss
            ])
        )
    }

    const cur = data?.currencySymbol || 'ج.س'
    const summary = data?.summary || {}

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header + Closing Rate Simulator */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-cyan-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-cyan-50 text-cyan-800 border border-cyan-200 shrink-0">
                            <Coins size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز إعادة تقييم العملات الأجنبية (SAP FAGL_FCV — IAS 21)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                احتساب فروقات الصرف غير المحققة للأرصدة المكشوفة (USD / AED) وترحيل قيودها آلياً إلى حسابي 4300 و5250.
                            </p>
                        </div>
                    </div>

                    <form onSubmit={handleSimulateRates} className="flex flex-wrap items-center gap-1.5">
                        <div className="flex items-center gap-1 bg-slate-50 border border-gray-300 rounded-lg px-2 h-8">
                            <span className="text-[10px] font-black text-slate-600">سعر إقفال USD:</span>
                            <input
                                type="number"
                                step="any"
                                value={usdRateInput}
                                onChange={e => setUsdRateInput(e.target.value)}
                                className="w-20 bg-transparent text-xs font-mono font-black text-cyan-900 outline-none"
                            />
                        </div>
                        <div className="flex items-center gap-1 bg-slate-50 border border-gray-300 rounded-lg px-2 h-8">
                            <span className="text-[10px] font-black text-slate-600">AED:</span>
                            <input
                                type="number"
                                step="any"
                                value={aedRateInput}
                                onChange={e => setAedRateInput(e.target.value)}
                                className="w-16 bg-transparent text-xs font-mono font-black text-cyan-900 outline-none"
                            />
                        </div>
                        <button
                            type="submit"
                            className="h-8 px-3 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-black flex items-center gap-1"
                        >
                            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                            <span>إعادة احتساب</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportCsv}
                            className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                        >
                            <Download size={13} />
                            <span>Excel</span>
                        </button>
                    </form>
                </div>

                {banner && (
                    <div
                        className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            {banner.type === 'success' ? (
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                            إغلاق
                        </button>
                    </div>
                )}

                {/* 4 Compact IAS 21 KPI Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="text-[11px] font-bold text-slate-500 truncate">الأرصدة الأجنبية المكشوفة ({summary.positionsCount || 0})</div>
                        <div className="flex flex-wrap items-baseline gap-2 mt-0.5 font-mono leading-tight">
                            <span className="text-base font-black text-slate-900" dir="ltr">
                                ${(summary.totalUsdExposure || 0).toLocaleString()} USD
                            </span>
                            <span className="text-xs font-bold text-purple-700" dir="ltr">
                                {(summary.totalAedExposure || 0).toLocaleString()} AED
                            </span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="text-[11px] font-bold text-slate-500 truncate">القيمة الدفترية ← المعاد تقييمها</div>
                        <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                            {(summary.totalRevaluedLocal || 0).toLocaleString()}{' '}
                            <span className="text-[10px] font-sans text-slate-400">{cur}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                            الدفتري: {(summary.totalBookLocal || 0).toLocaleString()} {cur}
                        </div>
                    </div>

                    <div
                        className={`rounded-xl px-3 py-2 border ${
                            (summary.netFxGainLoss || 0) >= 0
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : 'bg-rose-50/70 border-rose-200'
                        }`}
                    >
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>صافي فرق الصرف (IAS 21)</span>
                            {(summary.netFxGainLoss || 0) >= 0 ? (
                                <TrendingUp size={13} className="text-emerald-600" />
                            ) : (
                                <TrendingDown size={13} className="text-rose-600" />
                            )}
                        </div>
                        <div
                            className={`text-base font-black font-mono mt-0.5 leading-tight ${
                                (summary.netFxGainLoss || 0) >= 0 ? 'text-emerald-800' : 'text-rose-800'
                            }`}
                        >
                            {(summary.netFxGainLoss || 0) >= 0 ? '+' : ''}
                            {(summary.netFxGainLoss || 0).toLocaleString()} {cur}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                            أرباح 4300: {(summary.unrealizedGain || 0).toLocaleString()} | خسائر 5250: {(summary.unrealizedLoss || 0).toLocaleString()}
                        </div>
                    </div>

                    <div className="bg-cyan-50/70 border border-cyan-200 rounded-xl px-3 py-2 flex flex-col justify-between">
                        <div className="text-[11px] font-bold text-cyan-900">
                            حالة الترحيل للفترة ({data?.periodKey || '—'})
                        </div>
                        {data?.isPostedForPeriod ? (
                            <div className="flex items-center justify-between gap-2 mt-1">
                                <span className="text-xs font-black text-emerald-800 font-mono">
                                    #JV-{String(data.postedEntry?.entryNumber || 0).padStart(5, '0')} مرحّل
                                </span>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={handleReverseRevaluation}
                                    className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black flex items-center gap-1"
                                >
                                    <RotateCcw size={11} />
                                    <span>عكس القيد</span>
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                disabled={busy || (data?.proposedJournalLines?.length || 0) < 2}
                                onClick={handlePostRevaluation}
                                className="mt-1 h-8 px-3 rounded-lg bg-cyan-800 hover:bg-cyan-900 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5"
                            >
                                {busy ? <Loader2 size={13} className="animate-spin" /> : <Scale size={13} />}
                                <span>ترحيل قيد FAGL_FCV</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Main Workbench Tabs */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                    <div className="shrink-0 px-3.5 py-1.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            {[
                                { id: 'EXPOSURES', label: `المراكز الأجنبية المكشوفة (${data?.exposures?.length || 0})`, icon: Coins },
                                { id: 'JOURNAL', label: `معاينة قيد التقييم IAS 21 (${data?.proposedJournalLines?.length || 0})`, icon: BookOpen },
                                { id: 'HISTORY', label: `سجل أسعار الصرف والترحيل (${data?.rateHistory?.length || 0})`, icon: Clock }
                            ].map(t => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setActiveTab(t.id as any)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                        activeTab === t.id
                                            ? 'bg-cyan-800 text-white border-cyan-800 shadow-xs'
                                            : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                    }`}
                                >
                                    <t.icon size={13} />
                                    <span>{t.label}</span>
                                </button>
                            ))}
                        </div>
                        <span className="text-[11px] text-slate-500 font-bold">
                            سعر النظام الحالي: USD = <strong className="font-mono text-slate-800">{data?.rates?.systemUsd}</strong> • AED ={' '}
                            <strong className="font-mono text-slate-800">{data?.rates?.systemAed}</strong>
                        </span>
                    </div>

                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        {activeTab === 'EXPOSURES' && (
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0">
                                    <tr>
                                        <th className="p-2.5">الطرف والمرجع</th>
                                        <th className="p-2.5">حساب الأستاذ</th>
                                        <th className="p-2.5 text-center">المبلغ الأجنبي</th>
                                        <th className="p-2.5 text-center">التاريخي ← الإقفال</th>
                                        <th className="p-2.5 text-center">القيمة الدفترية</th>
                                        <th className="p-2.5 text-center">القيمة المعاد تقييمها</th>
                                        <th className="p-2.5 text-center">فرق الصرف (IAS 21)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {(data?.exposures || []).map((ex: any) => (
                                        <tr key={ex.id} className="hover:bg-slate-50">
                                            <td className="p-2.5">
                                                <div className="font-black text-slate-900">{ex.partyName}</div>
                                                <div className="text-[10px] text-slate-500">{ex.reference}</div>
                                            </td>
                                            <td className="p-2.5 text-[11px] font-bold text-slate-700">{ex.categoryLabel}</td>
                                            <td className="p-2.5 text-center font-mono font-black text-cyan-900" dir="ltr">
                                                {Number(ex.foreignAmount).toLocaleString()} {ex.currency}
                                            </td>
                                            <td className="p-2.5 text-center font-mono text-[11px] text-slate-600">
                                                {ex.historicalRate} ← <strong className="text-slate-900">{ex.closingRate}</strong>
                                            </td>
                                            <td className="p-2.5 text-center font-mono text-slate-600">
                                                {ex.bookValueLocal.toLocaleString()} {cur}
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-bold text-slate-900">
                                                {ex.revaluedLocal.toLocaleString()} {cur}
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-black">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] border ${
                                                        ex.fxGainLoss > 0
                                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                            : ex.fxGainLoss < 0
                                                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                            : 'bg-slate-100 text-slate-600 border-gray-200'
                                                    }`}
                                                >
                                                    {ex.fxGainLoss > 0 ? '+' : ''}
                                                    {ex.fxGainLoss.toLocaleString()} {cur}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {(data?.exposures || []).length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد أرصدة أجنبية مفتوحة (USD / AED) حالياً.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}

                        {activeTab === 'JOURNAL' && (
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0">
                                    <tr>
                                        <th className="p-2.5">الرمز</th>
                                        <th className="p-2.5">الحساب المحاسبي</th>
                                        <th className="p-2.5">البيان</th>
                                        <th className="p-2.5 text-center">مدين ({cur})</th>
                                        <th className="p-2.5 text-center">دائن ({cur})</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {(data?.proposedJournalLines || []).map((l: any, idx: number) => (
                                        <tr
                                            key={l.accountCode + idx}
                                            className={l.accountCode === '4300' || l.accountCode === '5250' ? 'bg-cyan-50/50 font-black' : ''}
                                        >
                                            <td className="p-2.5 font-mono font-bold text-cyan-800">{l.accountCode}</td>
                                            <td className="p-2.5 font-bold text-slate-900">{l.accountName}</td>
                                            <td className="p-2.5 text-slate-600 text-[11px]">{l.memo}</td>
                                            <td className="p-2.5 text-center font-mono font-bold text-slate-900">
                                                {l.debit > 0 ? l.debit.toLocaleString() : '—'}
                                            </td>
                                            <td className="p-2.5 text-center font-mono font-bold text-emerald-800">
                                                {l.credit > 0 ? l.credit.toLocaleString() : '—'}
                                            </td>
                                        </tr>
                                    ))}
                                    {(data?.proposedJournalLines || []).length === 0 && (
                                        <tr>
                                            <td colSpan={5} className="py-12 text-center text-xs text-slate-400">
                                                عدّل سعر الإقفال (USD / AED) بالأعلى لمعاينة قيد فروقات الصرف تلقائياً.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}

                        {activeTab === 'HISTORY' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-gray-200">
                                <div className="p-3 space-y-2">
                                    <h3 className="text-xs font-black text-slate-800">سجل قيود إعادة التقييم المرحّلة (FAGL_FCV)</h3>
                                    {(data?.pastRevals || []).length === 0 ? (
                                        <p className="text-xs text-slate-400 py-6 text-center">لم تُرحّل قيود إعادة تقييم بعد.</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {data.pastRevals.map((j: any) => (
                                                <div key={j.id} className="p-2 rounded-lg bg-slate-50 border border-gray-200 text-[11px] flex items-center justify-between gap-2">
                                                    <div>
                                                        <span className="font-mono font-black text-cyan-800">#JV-{String(j.entryNumber).padStart(5, '0')}</span>
                                                        <span className="mx-1.5 text-slate-600">{j.periodKey}</span>
                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${j.status === 'POSTED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                                                            {j.status === 'POSTED' ? 'مرحّل' : 'معكوس'}
                                                        </span>
                                                    </div>
                                                    <span className="font-mono font-bold text-slate-900">{Math.round(j.totalDebit).toLocaleString()} {cur}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                <div className="p-3 space-y-2">
                                    <h3 className="text-xs font-black text-slate-800">أحدث تحديثات أسعار الصرف بالنظام</h3>
                                    {(data?.rateHistory || []).length === 0 ? (
                                        <p className="text-xs text-slate-400 py-6 text-center">لا يوجد سجل تحديثات تاريخي.</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {data.rateHistory.slice(0, 8).map((r: any) => (
                                                <div key={r.id} className="p-2 rounded-lg bg-slate-50 border border-gray-200 text-[11px] flex items-center justify-between">
                                                    <span className="font-mono font-black text-slate-900">1 {r.currency} = {Number(r.rate).toLocaleString()} {cur}</span>
                                                    <span className="text-[10px] text-slate-500 font-mono">
                                                        {new Date(r.createdAt).toLocaleDateString('ar-SD')}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
        </WorkspaceShell>
    )
}
