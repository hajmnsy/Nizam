'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import {
    ShieldCheck,
    RefreshCw,
    Download,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Database,
    Activity,
    HardDrive,
    Lock,
    ArrowUpLeft,
    Loader2,
    Clock
} from 'lucide-react'

export default function SystemHealthPage() {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<any | null>(null)
    const [downloading, setDownloading] = useState(false)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const runDiagnostics = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/system-health', { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) setData(json)
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        runDiagnostics()
    }, [runDiagnostics])

    const handleDownloadSovereignBackup = async () => {
        setDownloading(true)
        setBanner(null)
        try {
            const res = await fetch('/api/backup', { cache: 'no-store' })
            if (!res.ok) {
                const err = await res.json().catch(() => ({}))
                throw new Error(err.error || 'تعذر تنزيل النسخة الاحتياطية')
            }
            const blob = await res.blob()
            const textPreview = await blob.text()
            let checksumShort = ''
            let tablesCount = 34
            try {
                const parsed = JSON.parse(textPreview)
                checksumShort = String(parsed?.meta?.sha256Checksum || '').slice(0, 12)
                tablesCount = parsed?.meta?.counts?.tablesExported || 34
            } catch {}

            const url = URL.createObjectURL(new Blob([textPreview], { type: 'application/json;charset=utf-8' }))
            const a = document.createElement('a')
            a.href = url
            a.download = `${data?.tenantSlug || 'mizan'}-sovereign-backup-${new Date().toISOString().slice(0, 10)}.json`
            document.body.appendChild(a)
            a.click()
            a.remove()
            URL.revokeObjectURL(url)

            setBanner({
                type: 'success',
                text: `تم تنزيل النسخة الاحتياطية السيادية الكاملة (${tablesCount} جدولاً • SHA-256: ${checksumShort}) وتوثيق العملية في سجل التدقيق!`
            })
            await runDiagnostics()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ أثناء التنزيل' })
        } finally {
            setDownloading(false)
        }
    }

    const score = data?.readinessScore ?? 0

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-emerald-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <ShieldCheck size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز الجاهزية السيادية وفحص سلامة النظام والنسخ الاحتياطي
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                فحص تكامل فوري عبر 8 نقاط سيادية (الأستاذ العام، العزل، المخزون، البنوك، التراخيص) وتصدير نسخة احتياطية مشفّرة بـ SHA-256.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            disabled={downloading}
                            onClick={handleDownloadSovereignBackup}
                            className="h-8 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 shadow-xs"
                        >
                            {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                            <span>تنزيل نسخة احتياطية سيادية (SHA-256)</span>
                        </button>
                        <button
                            type="button"
                            onClick={runDiagnostics}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                        >
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>إعادة الفحص</span>
                        </button>
                    </div>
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

                {/* 4 Top Sovereign KPI Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div
                        className={`rounded-xl px-3 py-2 border ${
                            score >= 90 ? 'bg-emerald-50/70 border-emerald-300' : 'bg-amber-50/70 border-amber-300'
                        }`}
                    >
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>مؤشر الجاهزية السيادية</span>
                            <ShieldCheck size={13} className="text-emerald-700" />
                        </div>
                        <div className="text-base font-black font-mono text-emerald-900 mt-0.5 flex items-baseline gap-2 leading-tight">
                            <span>{score} / {data?.maxScore || 100}</span>
                            <span className="text-[10px] font-sans font-bold text-emerald-700">
                                ({data?.passCount || 0} سليم • {data?.warnCount || 0} تنبيه)
                            </span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>الأستاذ العام والقيود المعتمدة</span>
                            <Activity size={13} className="text-blue-600" />
                        </div>
                        <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                            {data?.inventory?.postedJournals || 0}{' '}
                            <span className="text-[10.5px] font-sans font-bold text-emerald-700">قيد متوازن</span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>استجابة Neon Postgres السحابية</span>
                            <Database size={13} className="text-indigo-600" />
                        </div>
                        <div className="text-base font-black font-mono text-indigo-900 mt-0.5 leading-tight">
                            {data?.dbLatencyMs || 0} <span className="text-xs font-sans text-slate-400">ms</span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>تغطية النسخة الاحتياطية الكاملة</span>
                            <HardDrive size={13} className="text-emerald-600" />
                        </div>
                        <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                            {data?.inventory?.tablesCoveredInBackup || 34}{' '}
                            <span className="text-[10.5px] font-sans font-bold text-slate-500">جدولاً • SHA-256</span>
                        </div>
                    </div>
                </div>

                {/* Split 12-Col Workbench */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                    {/* Right: 8-Point Live Enterprise Diagnostics Grid */}
                    <div className="lg:col-span-8 min-h-0 bg-white border border-gray-200 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 overflow-hidden">
                        <div className="shrink-0 flex items-center justify-between border-b border-gray-100 pb-1.5">
                            <h2 className="text-xs font-black text-slate-900">فحص سلامة وتكامل المنظومة (8 نقاط سيادية)</h2>
                            <span className="text-[10px] font-mono text-slate-500">
                                {data?.checkedAt ? `آخر فحص: ${new Date(data.checkedAt).toLocaleTimeString('ar-SD')}` : ''}
                            </span>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
                        {loading && !data ? (
                            <div className="py-12 text-center text-xs text-slate-400">جاري فحص نقاط السلامة الثمانية...</div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                {(data?.checks || []).map((c: any) => (
                                    <div
                                        key={c.id}
                                        className={`rounded-xl p-2.5 border flex flex-col justify-between gap-1.5 ${
                                            c.status === 'PASS'
                                                ? 'bg-slate-50/70 border-gray-200'
                                                : c.status === 'WARN'
                                                ? 'bg-amber-50/60 border-amber-300'
                                                : 'bg-rose-50/60 border-rose-300'
                                        }`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-1.5">
                                                {c.status === 'PASS' ? (
                                                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                                                ) : c.status === 'WARN' ? (
                                                    <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                                                ) : (
                                                    <XCircle size={14} className="text-rose-600 shrink-0" />
                                                )}
                                                <span className="text-[11.5px] font-black text-slate-900">{c.title}</span>
                                            </div>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black shrink-0 ${
                                                    c.status === 'PASS'
                                                        ? 'bg-emerald-100 text-emerald-900'
                                                        : c.status === 'WARN'
                                                        ? 'bg-amber-100 text-amber-900'
                                                        : 'bg-rose-100 text-rose-900'
                                                }`}
                                            >
                                                {c.metric}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[10.5px] text-slate-600 leading-snug">{c.detail}</p>
                                            <Link
                                                href={c.href}
                                                className="text-[10px] font-black text-indigo-700 hover:underline shrink-0 inline-flex items-center gap-0.5"
                                            >
                                                <span>فحص</span>
                                                <ArrowUpLeft size={10} />
                                            </Link>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        </div>
                    </div>

                    {/* Left: Sovereign Data Inventory & Backup Audit Log */}
                    <div className="lg:col-span-4 min-h-0 bg-white border border-gray-200 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-2 overflow-hidden">
                        <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                            <div className="shrink-0 flex items-center justify-between border-b border-gray-100 pb-1.5">
                                <h2 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                    <Lock size={13} className="text-emerald-700" />
                                    <span>خزنة النسخ الاحتياطي السيادي</span>
                                </h2>
                                <span className="text-[10px] font-mono font-bold text-slate-500">{data?.tenantSlug}</span>
                            </div>

                            <div className="shrink-0 grid grid-cols-3 gap-1.5 text-center">
                                {[
                                    { label: 'الفواتير', val: data?.inventory?.sales || 0 },
                                    { label: 'الأصناف', val: data?.inventory?.products || 0 },
                                    { label: 'العملاء', val: data?.inventory?.customers || 0 },
                                    { label: 'الموردين', val: data?.inventory?.suppliers || 0 },
                                    { label: 'الأصول', val: data?.inventory?.fixedAssets || 0 },
                                    { label: 'العقود', val: data?.inventory?.projectContracts || 0 }
                                ].map(item => (
                                    <div key={item.label} className="rounded-lg bg-slate-50 border border-gray-200 p-1.5">
                                        <div className="text-[10px] text-slate-500 font-bold">{item.label}</div>
                                        <div className="text-sm font-black font-mono text-slate-900">{item.val}</div>
                                    </div>
                                ))}
                            </div>

                            <div className="flex-1 min-h-0 flex flex-col gap-1 pt-0.5 overflow-hidden">
                                <div className="shrink-0 text-[11px] font-black text-slate-700 flex items-center gap-1">
                                    <Clock size={12} className="text-slate-500" />
                                    <span>أحدث النسخ الاحتياطية المسجّلة في التدقيق</span>
                                </div>
                                {(data?.recentBackups || []).length === 0 ? (
                                    <div className="text-[11px] text-slate-400 bg-slate-50 border border-dashed border-gray-300 rounded-lg p-3 text-center">
                                        لم يتم تنزيل نسخة احتياطية بعد — اضغط الزر بالأسفل لأول نسخة موثّقة.
                                    </div>
                                ) : (
                                    <div className="flex-1 min-h-0 space-y-1 overflow-y-auto custom-scrollbar">
                                        {data.recentBackups.map((b: any) => (
                                            <div key={b.id} className="p-2 rounded-lg bg-emerald-50/50 border border-emerald-200 text-[10px]">
                                                <div className="font-bold text-emerald-950 truncate">{b.summary}</div>
                                                <div className="text-slate-500 font-mono mt-0.5">
                                                    {b.username} • {new Date(b.createdAt).toLocaleString('ar-SD')}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <button
                            type="button"
                            disabled={downloading}
                            onClick={handleDownloadSovereignBackup}
                            className="shrink-0 w-full h-9 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs"
                        >
                            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                            <span>تصدير النسخة الكاملة الآن (JSON + SHA-256)</span>
                        </button>
                    </div>
                </div>
        </WorkspaceShell>
    )
}
