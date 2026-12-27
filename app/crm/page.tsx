'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import { buildWhatsAppUrl } from '@/lib/whatsapp'
import {
    Handshake,
    Plus,
    RefreshCw,
    Search,
    Download,
    MessageCircle,
    ArrowLeft,
    ShoppingCart,
    LayoutGrid,
    List,
    Clock,
    CheckCircle2,
    Trash2,
    Loader2,
    X,
    Building2,
    Phone
} from 'lucide-react'

const STAGES = [
    { key: 'LEAD', label: 'عميل محتمل', short: 'جديد', color: 'border-t-slate-500', badge: 'bg-slate-100 text-slate-700 border-slate-200', next: 'QUOTED' },
    { key: 'QUOTED', label: 'تم إرسال عرض سعر', short: 'عرض سعر', color: 'border-t-blue-600', badge: 'bg-blue-50 text-blue-800 border-blue-200', next: 'NEGOTIATION' },
    { key: 'NEGOTIATION', label: 'مرحلة التفاوض', short: 'تفاوض', color: 'border-t-amber-500', badge: 'bg-amber-50 text-amber-800 border-amber-300', next: 'WON' },
    { key: 'WON', label: 'صفقة ناجحة (فوز)', short: 'مربوحة', color: 'border-t-emerald-600', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', next: null }
]

const SOURCE_LABELS: Record<string, string> = {
    DIRECT: 'تواصل مباشر',
    WHATSAPP: 'واتساب',
    TENDER: 'مناقصة / مشروع',
    REFERRAL: 'توصية عميل',
    WEBSITE: 'الموقع'
}

export default function CrmPipelinePage() {
    const router = useRouter()
    const { tenant } = useTenant()
    const currencySymbol = tenant?.baseCurrencySymbol || 'ج.س'

    const [viewMode, setViewMode] = useState<'KANBAN' | 'TABLE'>('KANBAN')
    const [loading, setLoading] = useState(true)
    const [leads, setLeads] = useState<any[]>([])
    const [customers, setCustomers] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [searchQuery, setSearchQuery] = useState('')
    const [busyId, setBusyId] = useState<string | null>(null)
    const [banner, setBanner] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    // Create Lead Modal
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [form, setForm] = useState({
        title: '',
        contactName: '',
        company: '',
        phone: '',
        customerId: '',
        stage: 'LEAD',
        source: 'DIRECT',
        expectedValue: '',
        probability: '30',
        nextFollowUp: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
        notes: ''
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/crm', { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) {
                setLeads(Array.isArray(data.leads) ? data.leads : [])
                setCustomers(Array.isArray(data.customers) ? data.customers : [])
                setSummary(data.summary || {})
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredLeads = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return leads
        return leads.filter(
            l =>
                (l.title || '').toLowerCase().includes(q) ||
                (l.contactName || '').toLowerCase().includes(q) ||
                (l.company || '').toLowerCase().includes(q) ||
                (l.phone || '').includes(q)
        )
    }, [leads, searchQuery])

    const handleCreateLead = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/crm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form)
            })
            const data = await res.json()
            if (res.ok) {
                setShowCreateModal(false)
                setForm({
                    title: '',
                    contactName: '',
                    company: '',
                    phone: '',
                    customerId: '',
                    stage: 'LEAD',
                    source: 'DIRECT',
                    expectedValue: '',
                    probability: '30',
                    nextFollowUp: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
                    notes: ''
                })
                setBanner({ type: 'success', text: `تمت إضافة الفرصة البيعية #CRM-${String(data.leadNumber).padStart(4, '0')} بنجاح.` })
                await loadAll()
            } else {
                alert(data.error || 'تعذر حفظ الفرصة')
            }
        } finally {
            setSaving(false)
        }
    }

    const handleMoveStage = async (lead: any, nextStage: string) => {
        setBusyId(`mv-${lead.id}`)
        try {
            const res = await fetch(`/api/crm/${lead.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ stage: nextStage })
            })
            if (res.ok) await loadAll()
        } finally {
            setBusyId(null)
        }
    }

    const handleConvertToInvoice = async (lead: any) => {
        setBusyId(`cv-${lead.id}`)
        try {
            const res = await fetch(`/api/crm/${lead.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'CONVERT_TO_CUSTOMER' })
            })
            const data = await res.json()
            if (res.ok && data.salesNewUrl) {
                router.push(data.salesNewUrl)
            } else {
                alert(data.error || 'تعذر تحويل الفرصة')
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleDeleteLead = async (lead: any) => {
        if (!confirm(`حذف الفرصة البيعية (${lead.title})؟`)) return
        const res = await fetch(`/api/crm/${lead.id}`, { method: 'DELETE' })
        if (res.ok) await loadAll()
    }

    const handleExportExcel = () => {
        downloadExcelCsv(
            `الفرص-البيعية-CRM.csv`,
            ['الرقم', 'الفرصة', 'العميل / التواصل', 'الشركة', 'الهاتف', 'المرحلة', 'المصدر', 'القيمة المتوقعة', 'احتمال الفوز %', 'تاريخ المتابعة', 'المسؤول'],
            filteredLeads.map(l => [
                `CRM-${String(l.leadNumber).padStart(4, '0')}`,
                l.title,
                l.contactName,
                l.company || '',
                l.phone || '',
                l.stage,
                SOURCE_LABELS[l.source] || l.source,
                Math.round(l.expectedValue || 0),
                `${l.probability}%`,
                l.nextFollowUp ? new Date(l.nextFollowUp).toISOString().slice(0, 10) : '',
                l.assignedToName || ''
            ])
        )
    }

    const nowMs = Date.now()

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + View Toggle + Actions */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Handshake size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    الفرص البيعية ومتابعة العملاء (SAP SD / CRM)
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    خط أنابيب المبيعات (Kanban)، توقع الإيراد المرجّح، متابعة واتساب، والتحويل المباشر لفاتورة
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200/80 gap-0.5">
                            <button
                                type="button"
                                onClick={() => setViewMode('KANBAN')}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${
                                    viewMode === 'KANBAN' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                                }`}
                            >
                                <LayoutGrid size={12} />
                                <span>كانبان</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode('TABLE')}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1 ${
                                    viewMode === 'TABLE' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                                }`}
                            >
                                <List size={12} />
                                <span>جدول ({leads.length})</span>
                            </button>
                        </div>

                        <div className="relative min-w-[180px] hidden sm:block">
                            <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث بالفرصة أو العميل..."
                                className="w-full h-8 pr-8 pl-2.5 text-xs font-medium border border-gray-200 rounded-lg bg-slate-50 focus:bg-white outline-none"
                            />
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button onClick={handleExportExcel} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Download size={13} />
                            <span>Excel</span>
                        </Button>
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                        <Button onClick={() => setShowCreateModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                            <Plus size={13} />
                            <span>فرصة جديدة</span>
                        </Button>
                    </div>
                </div>

                {banner.text && (
                    <div className="shrink-0 px-3 py-1.5 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between">
                        <span>{banner.text}</span>
                        <button onClick={() => setBanner({ type: '', text: '' })}><X size={14} /></button>
                    </div>
                )}

                {/* Compact 5-Card KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">فرص مفتوحة</span>
                        <span className="text-lg font-black font-mono text-slate-900">{summary.openCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-blue-800">قيمة خط المبيعات</div>
                            <div className="text-[10px] text-blue-600">Open Pipeline</div>
                        </div>
                        <span className="text-sm font-black font-mono text-blue-950">
                            {(summary.openPipelineValue || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-blue-700">الإيراد المرجّح</div>
                            <div className="text-[10px] text-slate-400">Weighted Forecast</div>
                        </div>
                        <span className="text-sm font-black font-mono text-slate-900">
                            {(summary.weightedForecastValue || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-emerald-800">صفقات ناجحة ({summary.wonCount || 0})</div>
                            <div className="text-[10px] text-emerald-700 font-mono">إغلاق: {summary.conversionRatePct || 0}%</div>
                        </div>
                        <span className="text-sm font-black font-mono text-emerald-900">
                            {(summary.wonValue || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-amber-50/80 border border-amber-300 rounded-xl flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-900">متابعات مستحقة</span>
                        <span className="text-lg font-black font-mono text-amber-900">{summary.overdueFollowUps || 0}</span>
                    </div>
                </div>

                {/* Main Kanban or Table Workbench */}
                {loading ? (
                    <div className="flex-1 flex items-center justify-center bg-white border border-gray-200 rounded-xl">
                        <Loader2 className="animate-spin text-blue-700" size={30} />
                    </div>
                ) : viewMode === 'KANBAN' ? (
                    <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 lg:overflow-hidden">
                        {STAGES.map(stage => {
                            const colLeads = filteredLeads.filter(l => l.stage === stage.key)
                            const colSum = colLeads.reduce((s, l) => s + (l.expectedValue || 0), 0)
                            return (
                                <div
                                    key={stage.key}
                                    className={`bg-white border border-gray-200 border-t-2 ${stage.color} rounded-xl flex flex-col min-h-0 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]`}
                                >
                                    <div className="shrink-0 px-3 py-2 border-b border-gray-100 bg-slate-50/70 flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-xs font-bold text-slate-900">{stage.label}</span>
                                            <span className="px-1.5 py-0.2 rounded bg-white border border-gray-200 font-mono text-[10px] font-bold text-slate-600">
                                                {colLeads.length}
                                            </span>
                                        </div>
                                        <span className="text-[10px] font-mono font-bold text-blue-800">
                                            {Math.round(colSum).toLocaleString()}
                                        </span>
                                    </div>

                                    <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
                                        {colLeads.map(lead => {
                                            const isOverdue =
                                                lead.stage !== 'WON' &&
                                                lead.stage !== 'LOST' &&
                                                lead.nextFollowUp &&
                                                new Date(lead.nextFollowUp).getTime() < nowMs
                                            return (
                                                <div
                                                    key={lead.id}
                                                    className="p-2.5 rounded-lg bg-slate-50/70 hover:bg-white border border-gray-200 hover:border-blue-300 transition-all space-y-1.5"
                                                >
                                                    <div className="flex items-start justify-between gap-1.5">
                                                        <div className="font-bold text-xs text-slate-900 leading-snug">{lead.title}</div>
                                                        <span className="font-mono text-[9px] text-slate-400 shrink-0">
                                                            #{lead.leadNumber}
                                                        </span>
                                                    </div>

                                                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                        <span className="font-semibold text-slate-800">{lead.contactName}</span>
                                                        {lead.company && (
                                                            <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500">
                                                                <Building2 size={10} />
                                                                {lead.company}
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center justify-between pt-1 border-t border-gray-200/70">
                                                        <span className="font-mono font-black text-xs text-blue-800">
                                                            {Math.round(lead.expectedValue || 0).toLocaleString()}{' '}
                                                            <span className="text-[9px] font-sans font-normal text-slate-400">{currencySymbol}</span>
                                                        </span>
                                                        <span className="px-1.5 py-0.2 rounded bg-white border border-gray-200 font-mono text-[10px] font-bold text-slate-600">
                                                            {lead.probability}%
                                                        </span>
                                                    </div>

                                                    {lead.nextFollowUp && (
                                                        <div
                                                            className={`text-[10px] font-semibold flex items-center gap-1 ${
                                                                isOverdue ? 'text-rose-600' : 'text-slate-500'
                                                            }`}
                                                        >
                                                            <Clock size={10} />
                                                            <span>
                                                                متابعة: {new Date(lead.nextFollowUp).toLocaleDateString('ar-SD')}
                                                                {isOverdue ? ' (متأخرة)' : ''}
                                                            </span>
                                                        </div>
                                                    )}

                                                    <div className="flex items-center justify-between gap-1 pt-1">
                                                        <div className="flex items-center gap-1">
                                                            {lead.phone && (
                                                                <a
                                                                    href={buildWhatsAppUrl(
                                                                        lead.phone,
                                                                        `مرحباً أ/ ${lead.contactName}، نتواصل معكم من ${tenant?.name || 'إدارة المبيعات'} بخصوص (${lead.title}).`
                                                                    )}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="p-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200"
                                                                    title="مراسلة واتساب"
                                                                >
                                                                    <MessageCircle size={12} />
                                                                </a>
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `cv-${lead.id}`}
                                                                onClick={() => handleConvertToInvoice(lead)}
                                                                className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-bold flex items-center gap-1"
                                                                title="تحويل إلى عميل وإصدار فاتورة أو عرض سعر"
                                                            >
                                                                <ShoppingCart size={10} />
                                                                <span>فاتورة/عرض</span>
                                                            </button>
                                                        </div>

                                                        {stage.next ? (
                                                            <button
                                                                type="button"
                                                                disabled={busyId === `mv-${lead.id}`}
                                                                onClick={() => handleMoveStage(lead, stage.next!)}
                                                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-bold flex items-center gap-0.5"
                                                                title="نقل للمرحلة التالية"
                                                            >
                                                                <span>التالي</span>
                                                                <ArrowLeft size={10} />
                                                            </button>
                                                        ) : (
                                                            <span className="text-emerald-700 text-[10px] font-bold flex items-center gap-0.5">
                                                                <CheckCircle2 size={11} />
                                                                <span>مكتملة</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            )
                                        })}
                                        {colLeads.length === 0 && (
                                            <div className="py-8 text-center text-[11px] text-slate-400">لا توجد فرص</div>
                                        )}
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-auto">
                        <table className="w-full text-right text-xs border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                <tr>
                                    <th className="px-3 py-2.5">الفرصة البيعية</th>
                                    <th className="px-3 py-2.5">جهة التواصل</th>
                                    <th className="px-3 py-2.5 text-center">المرحلة</th>
                                    <th className="px-3 py-2.5 text-center">القيمة والاحتمال</th>
                                    <th className="px-3 py-2.5 text-center">تاريخ المتابعة</th>
                                    <th className="px-3 py-2.5 text-center">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredLeads.map(l => (
                                    <tr key={l.id} className="hover:bg-blue-50/25">
                                        <td className="px-3 py-2">
                                            <div className="font-bold text-slate-900">{l.title}</div>
                                            <div className="text-[10px] text-slate-500">
                                                #CRM-{String(l.leadNumber).padStart(4, '0')} • {SOURCE_LABELS[l.source] || l.source}
                                            </div>
                                        </td>
                                        <td className="px-3 py-2 text-[11px]">
                                            <div className="font-semibold text-slate-800">{l.contactName}</div>
                                            <div className="text-slate-500 font-mono">{l.phone || '-'}</div>
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                            <select
                                                value={l.stage}
                                                onChange={e => handleMoveStage(l, e.target.value)}
                                                className="h-7 px-2 rounded-md border border-gray-200 bg-white text-[11px] font-bold"
                                            >
                                                {STAGES.map(s => (
                                                    <option key={s.key} value={s.key}>{s.label}</option>
                                                ))}
                                                <option value="LOST">مفقودة (LOST)</option>
                                            </select>
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono">
                                            <div className="font-bold text-blue-800">{Math.round(l.expectedValue).toLocaleString()} {currencySymbol}</div>
                                            <div className="text-[10px] text-slate-500">{l.probability}%</div>
                                        </td>
                                        <td className="px-3 py-2 text-center font-mono text-[11px]">
                                            {l.nextFollowUp ? new Date(l.nextFollowUp).toLocaleDateString('ar-SD') : '-'}
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => handleConvertToInvoice(l)}
                                                    className="px-2 py-1 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold"
                                                >
                                                    فاتورة/عرض
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteLead(l)}
                                                    className="p-1.5 rounded bg-rose-50 text-rose-600"
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Create CRM Lead Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-lg bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Handshake className="text-blue-700" size={18} />
                                <span>إضافة فرصة بيعية جديدة (CRM)</span>
                            </h3>
                            <button onClick={() => setShowCreateModal(false)}><X size={18} /></button>
                        </div>

                        <form onSubmit={handleCreateLead} className="space-y-3 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">عنوان الفرصة / الصفقة *</label>
                                <Input
                                    required
                                    value={form.title}
                                    onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                                    placeholder="مثال: توريد 50 طن حديد تسليح لمشروع برج السلام"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم جهة التواصل *</label>
                                    <Input
                                        required
                                        value={form.contactName}
                                        onChange={e => setForm(p => ({ ...p, contactName: e.target.value }))}
                                        placeholder="م. خالد المنصور"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الشركة / المقاول</label>
                                    <Input
                                        value={form.company}
                                        onChange={e => setForm(p => ({ ...p, company: e.target.value }))}
                                        placeholder="شركة الإعمار الهندسية"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رقم الهاتف / واتساب</label>
                                    <div className="relative">
                                        <Phone size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <Input
                                            dir="ltr"
                                            value={form.phone}
                                            onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
                                            placeholder="0912345678"
                                            className="pr-8"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ربط بعميل حالي (اختياري)</label>
                                    <select
                                        value={form.customerId}
                                        onChange={e => {
                                            const c = customers.find(x => String(x.id) === e.target.value)
                                            setForm(p => ({
                                                ...p,
                                                customerId: e.target.value,
                                                contactName: c ? c.name : p.contactName,
                                                company: c?.company || p.company,
                                                phone: c?.phone || p.phone
                                            }))
                                        }}
                                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="">عميل محتمل جديد</option>
                                        {customers.map(c => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">القيمة المتوقعة ({currencySymbol}) *</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        required
                                        value={form.expectedValue}
                                        onChange={e => setForm(p => ({ ...p, expectedValue: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">احتمال الإغلاق (%)</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max="100"
                                        value={form.probability}
                                        onChange={e => setForm(p => ({ ...p, probability: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">المرحلة</label>
                                    <select
                                        value={form.stage}
                                        onChange={e => setForm(p => ({ ...p, stage: e.target.value }))}
                                        className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        {STAGES.map(s => (
                                            <option key={s.key} value={s.key}>{s.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ المتابعة القادم</label>
                                    <Input
                                        type="date"
                                        value={form.nextFollowUp}
                                        onChange={e => setForm(p => ({ ...p, nextFollowUp: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={saving} variant="primary">
                                    {saving ? 'جاري الحفظ...' : 'إضافة الفرصة البيعية'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
