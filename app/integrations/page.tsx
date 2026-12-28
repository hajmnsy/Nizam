'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Plug,
    Radar,
    KeyRound,
    Webhook,
    Plus,
    RefreshCw,
    AlertTriangle,
    CheckCircle2,
    Info,
    ArrowLeft,
    Copy,
    Trash2,
    Send,
    Loader2,
    Terminal,
    Shield,
    X
} from 'lucide-react'

const MODULE_COLORS: Record<string, string> = {
    'CO-OM': 'bg-rose-50 text-rose-800 border-rose-200',
    'FI-AA': 'bg-indigo-50 text-indigo-800 border-indigo-200',
    FD32: 'bg-purple-50 text-purple-800 border-purple-200',
    MRP: 'bg-amber-50 text-amber-800 border-amber-300',
    TREASURY: 'bg-sky-50 text-sky-800 border-sky-200',
    CRM: 'bg-blue-50 text-blue-800 border-blue-200',
    RFQ: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    WAREHOUSE: 'bg-slate-100 text-slate-700 border-slate-200',
    QM: 'bg-teal-50 text-teal-800 border-teal-200',
    PM: 'bg-orange-50 text-orange-800 border-orange-200',
    PS: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    'FI-BL': 'bg-sky-50 text-sky-900 border-sky-300',
    DMS: 'bg-violet-50 text-violet-800 border-violet-200'
}

export default function IntegrationsAndRadarPage() {
    const [activeTab, setActiveTab] = useState<'RADAR' | 'API_KEYS' | 'WEBHOOKS'>('RADAR')
    const [loading, setLoading] = useState(true)
    const [radarAlerts, setRadarAlerts] = useState<any[]>([])
    const [radarCounts, setRadarCounts] = useState({ total: 0, critical: 0, warning: 0, info: 0 })
    const [apiKeys, setApiKeys] = useState<any[]>([])
    const [webhooks, setWebhooks] = useState<any[]>([])
    const [busyId, setBusyId] = useState<string | null>(null)

    // Newly revealed secret banner (shown once on creation)
    const [revealedKey, setRevealedKey] = useState<{ rawKey: string; name: string; copied?: boolean } | null>(null)
    const [apiTestResult, setApiTestResult] = useState<{ loading?: boolean; status?: number; json?: string } | null>(null)

    // Create API Key Modal
    const [showKeyModal, setShowKeyModal] = useState(false)
    const [newKeyName, setNewKeyName] = useState('')
    const [creatingKey, setCreatingKey] = useState(false)

    // Create Webhook Modal
    const [showWebhookModal, setShowWebhookModal] = useState(false)
    const [webhookForm, setWebhookForm] = useState({
        name: '',
        targetUrl: '',
        events: 'sale.created,production.completed,rfq.awarded,depreciation.posted'
    })
    const [creatingWebhook, setCreatingWebhook] = useState(false)

    const loadAll = async () => {
        setLoading(true)
        try {
            const [radRes, intRes] = await Promise.all([
                fetch('/api/alerts/radar', { cache: 'no-store' }),
                fetch('/api/integrations', { cache: 'no-store' })
            ])
            const radData = await radRes.json()
            if (radRes.ok) {
                setRadarAlerts(Array.isArray(radData.alerts) ? radData.alerts : [])
                setRadarCounts(radData.counts || { total: 0, critical: 0, warning: 0, info: 0 })
            }
            if (intRes.ok) {
                const intData = await intRes.json()
                setApiKeys(Array.isArray(intData.apiKeys) ? intData.apiKeys : [])
                setWebhooks(Array.isArray(intData.webhooks) ? intData.webhooks : [])
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const handleCreateApiKey = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newKeyName.trim()) return
        setCreatingKey(true)
        try {
            const res = await fetch('/api/integrations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'API_KEY', name: newKeyName.trim() })
            })
            const data = await res.json()
            if (res.ok && data.rawKey) {
                setShowKeyModal(false)
                setNewKeyName('')
                setRevealedKey({ rawKey: data.rawKey, name: data.apiKey?.name || 'API Key' })
                setApiTestResult(null)
                setActiveTab('API_KEYS')
                await loadAll()
            } else {
                alert(data.error || 'تعذر إنشاء مفتاح الـ API')
            }
        } finally {
            setCreatingKey(false)
        }
    }

    const handleLiveTestApi = async (rawKey: string) => {
        setApiTestResult({ loading: true })
        try {
            const res = await fetch('/api/v1/summary', {
                headers: { 'X-API-Key': rawKey },
                cache: 'no-store'
            })
            const data = await res.json()
            setApiTestResult({
                loading: false,
                status: res.status,
                json: JSON.stringify(data, null, 2)
            })
            await loadAll()
        } catch (err: any) {
            setApiTestResult({ loading: false, status: 0, json: err?.message || 'Error' })
        }
    }

    const handleCreateWebhook = async (e: React.FormEvent) => {
        e.preventDefault()
        setCreatingWebhook(true)
        try {
            const res = await fetch('/api/integrations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kind: 'WEBHOOK',
                    name: webhookForm.name,
                    targetUrl: webhookForm.targetUrl,
                    events: webhookForm.events.split(',').map(s => s.trim()).filter(Boolean)
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowWebhookModal(false)
                setWebhookForm({
                    name: '',
                    targetUrl: '',
                    events: 'sale.created,production.completed,rfq.awarded,depreciation.posted'
                })
                setActiveTab('WEBHOOKS')
                await loadAll()
            } else {
                alert(data.error || 'تعذر إنشاء Webhook')
            }
        } finally {
            setCreatingWebhook(false)
        }
    }

    const handleTestWebhook = async (wh: any) => {
        setBusyId(`ping-${wh.id}`)
        try {
            const res = await fetch(`/api/integrations/${wh.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'WEBHOOK', action: 'TEST_PING' })
            })
            const data = await res.json()
            await loadAll()
            alert(data.ok ? `تم الإرسال بنجاح (HTTP ${data.statusCode})` : `نتيجة الاختبار: ${data.error || `HTTP ${data.statusCode}`}`)
        } finally {
            setBusyId(null)
        }
    }

    const handleToggleItem = async (kind: 'API_KEY' | 'WEBHOOK', id: number, isActive: boolean) => {
        setBusyId(`${kind}-${id}`)
        try {
            await fetch(`/api/integrations/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind, isActive: !isActive })
            })
            await loadAll()
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteItem = async (kind: 'API_KEY' | 'WEBHOOK', id: number) => {
        if (!confirm('تأكيد الحذف النهائي؟')) return
        await fetch(`/api/integrations/${id}?kind=${kind}`, { method: 'DELETE' })
        await loadAll()
    }

    const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://nizam-saas.vercel.app'

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + 3 Tabs + Actions */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Plug size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    رادار التنبيهات الذكية ومركز التكاملات (API / Webhooks)
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    مراقبة المخاطر التشغيلية عبر منظومات ERP الـ 12 + الربط البرمجي الخارجي (Power BI / REST API)
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200/80 gap-0.5">
                            <button
                                type="button"
                                onClick={() => setActiveTab('RADAR')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 ${
                                    activeTab === 'RADAR' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                                }`}
                            >
                                <Radar size={13} />
                                <span>الرادار الذكي</span>
                                <span
                                    className={`font-mono text-[10px] px-1.5 rounded ${
                                        radarCounts.critical > 0 ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-700'
                                    }`}
                                >
                                    {radarCounts.total}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('API_KEYS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 ${
                                    activeTab === 'API_KEYS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                                }`}
                            >
                                <KeyRound size={13} />
                                <span>مفاتيح REST API</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-200 text-slate-700">{apiKeys.length}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('WEBHOOKS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 ${
                                    activeTab === 'WEBHOOKS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                                }`}
                            >
                                <Webhook size={13} />
                                <span>Webhooks</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-200 text-slate-700">{webhooks.length}</span>
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                        <Button onClick={() => setShowWebhookModal(true)} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Webhook size={13} />
                            <span>+ Webhook</span>
                        </Button>
                        <Button onClick={() => setShowKeyModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                            <Plus size={13} />
                            <span>إنشاء مفتاح API</span>
                        </Button>
                    </div>
                </div>

                {/* Compact 5-Card KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-rose-50/80 border border-rose-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">تنبيهات حرجة</span>
                        <span className="text-lg font-black font-mono text-rose-800">{radarCounts.critical}</span>
                    </div>
                    <div className="px-3 py-2 bg-amber-50/80 border border-amber-300 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-900">تحذيرات تشغيلية</span>
                        <span className="text-lg font-black font-mono text-amber-900">{radarCounts.warning}</span>
                    </div>
                    <div className="px-3 py-2 bg-sky-50/70 border border-sky-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-sky-800">معلومات ومتابعة</span>
                        <span className="text-lg font-black font-mono text-sky-800">{radarCounts.info}</span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-600">مفاتيح API نشطة</span>
                        <span className="text-lg font-black font-mono text-blue-800">
                            {apiKeys.filter(k => k.isActive).length}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-emerald-600 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-700">Webhooks مفعّلة</span>
                        <span className="text-lg font-black font-mono text-emerald-800">
                            {webhooks.filter(w => w.isActive).length}
                        </span>
                    </div>
                </div>

                {/* Main Tab Content (Scrollable inside zero-scroll shell) */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    {loading ? (
                        <div className="flex-1 flex items-center justify-center py-12">
                            <Loader2 className="animate-spin text-blue-700" size={30} />
                        </div>
                    ) : activeTab === 'RADAR' ? (
                        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
                            {radarAlerts.length === 0 ? (
                                <div className="py-16 text-center space-y-2">
                                    <CheckCircle2 size={38} className="mx-auto text-emerald-500" />
                                    <div className="text-sm font-bold text-slate-900">كل المنظومات تعمل بانتظام تام!</div>
                                    <div className="text-xs text-slate-500">لا توجد تجاوزات موازنة أو نواقص مخزون أو اعتمادات متأخرة حالياً.</div>
                                </div>
                            ) : (
                                radarAlerts.map(al => (
                                    <div
                                        key={al.id}
                                        className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                                            al.severity === 'CRITICAL'
                                                ? 'bg-rose-50/60 border-rose-200'
                                                : al.severity === 'WARNING'
                                                ? 'bg-amber-50/50 border-amber-200'
                                                : 'bg-slate-50/80 border-gray-200'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <div
                                                className={`p-2 rounded-lg shrink-0 ${
                                                    al.severity === 'CRITICAL'
                                                        ? 'bg-rose-600 text-white'
                                                        : al.severity === 'WARNING'
                                                        ? 'bg-amber-500 text-white'
                                                        : 'bg-blue-600 text-white'
                                                }`}
                                            >
                                                {al.severity === 'INFO' ? <Info size={16} /> : <AlertTriangle size={16} />}
                                            </div>
                                            <div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        dir="ltr"
                                                        className={`px-1.5 py-0.2 rounded border font-mono text-[10px] font-bold ${
                                                            MODULE_COLORS[al.module] || 'bg-slate-100 text-slate-700 border-gray-200'
                                                        }`}
                                                    >
                                                        {al.module}
                                                    </span>
                                                    <span className="font-bold text-sm text-slate-900">{al.title}</span>
                                                </div>
                                                <p className="text-xs text-slate-600 mt-0.5">{al.detail}</p>
                                            </div>
                                        </div>

                                        <Link
                                            href={al.href}
                                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold flex items-center gap-1 shrink-0 shadow-2xs"
                                        >
                                            <span>انتقال للمعالجة</span>
                                            <ArrowLeft size={13} />
                                        </Link>
                                    </div>
                                ))
                            )}
                        </div>
                    ) : activeTab === 'API_KEYS' ? (
                        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
                            {revealedKey && (
                                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                                            <Shield size={15} className="text-emerald-700" />
                                            <span>تم إنشاء مفتاح الـ API ({revealedKey.name}) — انسخه الآن فلن يظهر مجدداً:</span>
                                        </span>
                                        <button onClick={() => setRevealedKey(null)}><X size={15} /></button>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 bg-white border border-emerald-200 rounded-lg p-2">
                                        <code dir="ltr" className="flex-1 font-mono text-xs font-bold text-slate-900 select-all break-all">
                                            {revealedKey.rawKey}
                                        </code>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                navigator.clipboard?.writeText(revealedKey.rawKey)
                                                setRevealedKey(p => (p ? { ...p, copied: true } : null))
                                            }}
                                            className="px-2.5 py-1.5 rounded bg-slate-900 text-white font-bold text-[11px] flex items-center gap-1"
                                        >
                                            <Copy size={12} />
                                            <span>{revealedKey.copied ? 'تم النسخ ✓' : 'نسخ'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleLiveTestApi(revealedKey.rawKey)}
                                            className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1"
                                        >
                                            <Terminal size={12} />
                                            <span>اختبار /api/v1/summary الآن</span>
                                        </button>
                                    </div>
                                    {apiTestResult && (
                                        <div className="bg-slate-950 text-emerald-300 rounded-lg p-2.5 font-mono text-[11px] overflow-x-auto" dir="ltr">
                                            <div className="text-slate-400 mb-1">
                                                {apiTestResult.loading ? 'Calling GET /api/v1/summary...' : `HTTP ${apiTestResult.status} Response:`}
                                            </div>
                                            {apiTestResult.json && <pre className="whitespace-pre-wrap">{apiTestResult.json}</pre>}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Live API Quick Reference */}
                            <div className="bg-slate-50 border border-gray-200 rounded-xl p-3 text-xs space-y-1.5">
                                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                    <Terminal size={14} className="text-blue-700" />
                                    <span>نقطة التكامل الخارجية المباشرة (Power BI / Excel / External Apps):</span>
                                </div>
                                <code dir="ltr" className="block bg-slate-900 text-sky-300 px-3 py-2 rounded-lg font-mono text-[11px] overflow-x-auto">
                                    {`curl -H "X-API-Key: mz_live_YOUR_KEY" "${originUrl}/api/v1/summary"`}
                                </code>
                            </div>

                            {/* Keys Table */}
                            <div className="border border-gray-200 rounded-xl overflow-hidden">
                                <table className="w-full text-right text-xs border-collapse">
                                    <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                        <tr>
                                            <th className="px-3 py-2.5">اسم التكامل</th>
                                            <th className="px-3 py-2.5">بادئة المفتاح</th>
                                            <th className="px-3 py-2.5 text-center">عدد الطلبات</th>
                                            <th className="px-3 py-2.5 text-center">آخر استخدام</th>
                                            <th className="px-3 py-2.5 text-center">الحالة</th>
                                            <th className="px-3 py-2.5 text-center">إجراءات</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {apiKeys.map(k => (
                                            <tr key={k.id} className="hover:bg-slate-50">
                                                <td className="px-3 py-2 font-bold text-slate-900">{k.name}</td>
                                                <td className="px-3 py-2 font-mono text-blue-800" dir="ltr">{k.keyPrefix}••••••••</td>
                                                <td className="px-3 py-2 text-center font-mono font-bold">{k.requestCount}</td>
                                                <td className="px-3 py-2 text-center font-mono text-[11px] text-slate-500">
                                                    {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString('ar-SD') : 'لم يُستخدم بعد'}
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            k.isActive
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : 'bg-rose-50 text-rose-700 border-rose-200'
                                                        }`}
                                                    >
                                                        {k.isActive ? 'نشط' : 'موقوف'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            disabled={busyId === `API_KEY-${k.id}`}
                                                            onClick={() => handleToggleItem('API_KEY', k.id, k.isActive)}
                                                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold"
                                                        >
                                                            {k.isActive ? 'إيقاف' : 'تفعيل'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteItem('API_KEY', k.id)}
                                                            className="p-1.5 rounded bg-rose-50 text-rose-600"
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {apiKeys.length === 0 && (
                                            <tr>
                                                <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                                                    لا توجد مفاتيح API منشأة حتى الآن. اضغط «إنشاء مفتاح API» للربط مع Power BI أو أي تطبيق خارجي.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
                            <div className="border border-gray-200 rounded-xl overflow-hidden">
                                <table className="w-full text-right text-xs border-collapse">
                                    <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                        <tr>
                                            <th className="px-3 py-2.5">الاسم والرابط (HTTPS)</th>
                                            <th className="px-3 py-2.5">الأحداث المشتركة</th>
                                            <th className="px-3 py-2.5 text-center">التوقيع السري</th>
                                            <th className="px-3 py-2.5 text-center">آخر حالة تسليم</th>
                                            <th className="px-3 py-2.5 text-center">إجراءات</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {webhooks.map(w => (
                                            <tr key={w.id} className="hover:bg-slate-50">
                                                <td className="px-3 py-2">
                                                    <div className="font-bold text-slate-900">{w.name}</div>
                                                    <div dir="ltr" className="font-mono text-[10px] text-blue-700 truncate max-w-xs text-right">
                                                        {w.targetUrl}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-[10px] font-mono text-slate-600">{w.events}</td>
                                                <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-500" dir="ltr">
                                                    {w.secretPreview}
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono text-[11px]">
                                                    {w.lastStatusCode ? (
                                                        <span className={w.lastStatusCode < 300 ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                                                            HTTP {w.lastStatusCode}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400">لم يُختبر</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            disabled={busyId === `ping-${w.id}`}
                                                            onClick={() => handleTestWebhook(w)}
                                                            className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-bold flex items-center gap-1"
                                                        >
                                                            <Send size={10} />
                                                            <span>اختبار Ping</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteItem('WEBHOOK', w.id)}
                                                            className="p-1.5 rounded bg-rose-50 text-rose-600"
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {webhooks.length === 0 && (
                                            <tr>
                                                <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                                                    لا توجد روابط Webhooks مسجلة. أضف رابط HTTPS لاستقبال أحداث الفواتير والإنتاج والترسية فورياً.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal: Create API Key */}
            {showKeyModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <KeyRound className="text-blue-700" size={18} />
                                <span>إنشاء مفتاح REST API جديد</span>
                            </h3>
                            <button onClick={() => setShowKeyModal(false)}><X size={18} /></button>
                        </div>
                        <form onSubmit={handleCreateApiKey} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اسم التطبيق / الربط الخارجي *</label>
                                <Input
                                    required
                                    value={newKeyName}
                                    onChange={e => setNewKeyName(e.target.value)}
                                    placeholder="مثال: لوحة Power BI التنفيذية / متجر ويب"
                                />
                            </div>
                            <p className="text-[11px] text-slate-500">
                                يتم تخزين بصمة التشفير (SHA-256) فقط في قاعدة البيانات ولا يمكن استرجاع المفتاح بعد إغلاق هذه الشاشة.
                            </p>
                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowKeyModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creatingKey} variant="primary">
                                    {creatingKey ? 'جاري الإنشاء...' : 'توليد المفتاح الآن'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Modal: Create Webhook */}
            {showWebhookModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Webhook className="text-blue-700" size={18} />
                                <span>إضافة Webhook جديد (HMAC-SHA256)</span>
                            </h3>
                            <button onClick={() => setShowWebhookModal(false)}><X size={18} /></button>
                        </div>
                        <form onSubmit={handleCreateWebhook} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اسم التكامل *</label>
                                <Input
                                    required
                                    value={webhookForm.name}
                                    onChange={e => setWebhookForm(p => ({ ...p, name: e.target.value }))}
                                    placeholder="مثال: بوت تنبيهات واتساب / Zapier"
                                />
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">رابط الاستقبال (HTTPS فقط) *</label>
                                <Input
                                    required
                                    dir="ltr"
                                    type="url"
                                    value={webhookForm.targetUrl}
                                    onChange={e => setWebhookForm(p => ({ ...p, targetUrl: e.target.value }))}
                                    placeholder="https://example.com/webhooks/mizan"
                                />
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">الأحداث</label>
                                <Input
                                    dir="ltr"
                                    value={webhookForm.events}
                                    onChange={e => setWebhookForm(p => ({ ...p, events: e.target.value }))}
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowWebhookModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creatingWebhook} variant="primary">
                                    {creatingWebhook ? 'جاري الحفظ...' : 'حفظ Webhook'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
