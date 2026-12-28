'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    FolderLock,
    Plus,
    Download,
    RefreshCw,
    Search,
    CheckCircle2,
    AlertTriangle,
    Clock,
    Trash2,
    X,
    ExternalLink,
    CalendarPlus,
    Loader2
} from 'lucide-react'

const CAT_META: Record<string, { label: string; badge: string }> = {
    LEGAL: { label: 'قانوني وسجل تجاري', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    TAX: { label: 'ضرائب وزكاة', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    CONTRACT: { label: 'عقود وتوريد', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    FLEET: { label: 'شاحنات وتأمين', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
    QUALITY: { label: 'جودة ومعايرة', badge: 'bg-teal-50 text-teal-800 border-teal-200' },
    HR: { label: 'موارد بشرية', badge: 'bg-purple-50 text-purple-800 border-purple-200' }
}

export default function DocumentArchivePage() {
    const [loading, setLoading] = useState(true)
    const [docs, setDocs] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [catFilter, setCatFilter] = useState('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [busyId, setBusyId] = useState<number | null>(null)
    const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const [showNew, setShowNew] = useState(false)
    const [saving, setSaving] = useState(false)
    const [form, setForm] = useState({
        title: '',
        category: 'LEGAL',
        referenceNo: '',
        issuer: '',
        relatedEntity: '',
        issueDate: new Date().toISOString().slice(0, 10),
        expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
        fileUrl: '',
        notes: ''
    })

    const loadDocs = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/documents', { cache: 'no-store' })
            if (res.ok) {
                const json = await res.json()
                setDocs(Array.isArray(json.documents) ? json.documents : [])
                setSummary(json.summary || {})
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadDocs()
    }, [])

    const filteredDocs = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return docs.filter(d => {
            if (catFilter !== 'ALL' && d.category !== catFilter) return false
            if (!q) return true
            return (
                String(d.title || '').toLowerCase().includes(q) ||
                String(d.referenceNo || '').toLowerCase().includes(q) ||
                String(d.issuer || '').toLowerCase().includes(q) ||
                `doc-${String(d.docNumber).padStart(4, '0')}`.includes(q)
            )
        })
    }, [docs, catFilter, searchQuery])

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form.title.trim()) return
        setSaving(true)
        setToast(null)
        try {
            const res = await fetch('/api/documents', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(form)
            })
            const json = await res.json()
            if (res.ok) {
                setShowNew(false)
                setForm({
                    title: '',
                    category: 'LEGAL',
                    referenceNo: '',
                    issuer: '',
                    relatedEntity: '',
                    issueDate: new Date().toISOString().slice(0, 10),
                    expiryDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
                    fileUrl: '',
                    notes: ''
                })
                setToast({ type: 'success', text: `تمت أرشفة الوثيقة #DOC-${String(json.document.docNumber).padStart(4, '0')} بنجاح.` })
                await loadDocs()
            } else {
                setToast({ type: 'error', text: json.error || 'تعذرت الأرشفة' })
            }
        } finally {
            setSaving(false)
        }
    }

    const handleRenewOneYear = async (doc: any) => {
        setBusyId(doc.id)
        setToast(null)
        try {
            const baseMs = Math.max(Date.now(), doc.expiryDate ? new Date(doc.expiryDate).getTime() : Date.now())
            const nextDate = new Date(baseMs + 365 * 86400000).toISOString().slice(0, 10)
            const res = await fetch(`/api/documents/${doc.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ expiryDate: nextDate, status: 'ACTIVE' })
            })
            if (res.ok) {
                setToast({ type: 'success', text: `تم تجديد صلاحية «${doc.title}» حتى ${nextDate} وتوثيق التعديل في سجل التدقيق.` })
                await loadDocs()
            }
        } finally {
            setBusyId(null)
        }
    }

    const handleDelete = async (id: number) => {
        if (!confirm('حذف الوثيقة من الأرشيف؟')) return
        setBusyId(id)
        try {
            const res = await fetch(`/api/documents/${id}`, { method: 'DELETE' })
            if (res.ok) await loadDocs()
        } finally {
            setBusyId(null)
        }
    }

    const handleExportCsv = () => {
        downloadExcelCsv(
            `أرشيف_المستندات_والتراخيص_DMS_${new Date().toISOString().slice(0, 10)}.csv`,
            ['رقم الوثيقة', 'العنوان', 'التصنيف', 'الرقم المرجعي', 'الجهة المصدرة', 'الارتباط', 'تاريخ الانتهاء', 'الحالة'],
            filteredDocs.map(d => [
                `DOC-${String(d.docNumber).padStart(4, '0')}`,
                d.title,
                CAT_META[d.category]?.label || d.category,
                d.referenceNo || '-',
                d.issuer || '-',
                d.relatedEntity || '-',
                d.expiryDate ? new Date(d.expiryDate).toISOString().slice(0, 10) : 'غير محدد',
                d.expiryStatus === 'EXPIRED' ? 'منتهي' : d.expiryStatus === 'EXPIRING_SOON' ? 'يقترب الانتهاء' : 'ساري'
            ])
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 flex items-center justify-center shrink-0">
                            <FolderLock className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                أرشيف المستندات والتراخيص المؤسسي (Enterprise DMS Vault)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                حفظ السجلات التجارية، الشهادات الضريبية، رخص الشاحنات والعقود مع مراقبة الانتهاء التلقائية في الرادار الذكي
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel
                        </Button>
                        <Button size="sm" variant="secondary" onClick={loadDocs} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                        <Button size="sm" onClick={() => setShowNew(true)} className="h-8 px-3 text-xs">
                            <Plus className="w-3.5 h-3.5 ml-1" />
                            أرشفة مستند / ترخيص
                        </Button>
                    </div>
                </div>

                {toast && (
                    <div className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                        toast.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}>
                        <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />{toast.text}</span>
                        <button onClick={() => setToast(null)}><X className="w-3.5 h-3.5" /></button>
                    </div>
                )}

                {/* 4 KPI Cards */}
                <div className="shrink-0 grid grid-cols-4 gap-2">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">إجمالي الوثائق المؤرشفة</span>
                        <span className="text-base font-black font-mono text-slate-900">{summary.total || 0}</span>
                    </div>
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-800">وثائق سارية الصلاحية</span>
                        <span className="text-base font-black font-mono text-emerald-900">{summary.validCount || 0}</span>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-800">تنتهي خلال 30 يوماً</span>
                        <span className="text-base font-black font-mono text-amber-900">{summary.expiringSoonCount || 0}</span>
                    </div>
                    <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">منتهية الصلاحية</span>
                        <span className="text-base font-black font-mono text-rose-900">{summary.expiredCount || 0}</span>
                    </div>
                </div>

                {/* Main Table Card */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                    <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                        <div className="relative w-72">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث برقم الوثيقة، العنوان، أو الجهة المصدرة..."
                                className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                            />
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                            <button
                                onClick={() => setCatFilter('ALL')}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border ${catFilter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                            >
                                الكل
                            </button>
                            {Object.entries(CAT_META).map(([k, v]) => (
                                <button
                                    key={k}
                                    onClick={() => setCatFilter(k)}
                                    className={`px-2 py-1 rounded-md text-[11px] font-bold border ${catFilter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}`}
                                >
                                    {v.label}
                                </button>
                            ))}
                        </div>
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
                                        <th className="py-2 px-3 font-bold">رقم الوثيقة</th>
                                        <th className="py-2 px-3 font-bold">العنوان والجهة المصدرة</th>
                                        <th className="py-2 px-2 font-bold">التصنيف والارتباط</th>
                                        <th className="py-2 px-2 font-bold text-center">الرقم المرجعي</th>
                                        <th className="py-2 px-2 font-bold text-center">تاريخ الانتهاء والصلاحية</th>
                                        <th className="py-2 px-3 font-bold text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredDocs.map(doc => {
                                        const cm = CAT_META[doc.category] || CAT_META.LEGAL
                                        return (
                                            <tr key={doc.id} className={doc.expiryStatus === 'EXPIRED' ? 'bg-rose-50/30' : doc.expiryStatus === 'EXPIRING_SOON' ? 'bg-amber-50/30' : 'hover:bg-slate-50/80'}>
                                                <td className="py-2 px-3 font-mono font-black text-slate-900">
                                                    #DOC-{String(doc.docNumber).padStart(4, '0')}
                                                </td>
                                                <td className="py-2 px-3">
                                                    <div className="font-black text-slate-900">{doc.title}</div>
                                                    <div className="text-[10px] text-slate-500">{doc.issuer || 'وثيقة رسمية'}</div>
                                                </td>
                                                <td className="py-2 px-2">
                                                    <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${cm.badge}`}>{cm.label}</span>
                                                    {doc.relatedEntity && <div className="text-[10px] font-mono text-slate-500 mt-0.5">{doc.relatedEntity}</div>}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">{doc.referenceNo || '-'}</td>
                                                <td className="py-2 px-2 text-center">
                                                    <div className="font-mono font-bold text-slate-800">
                                                        {doc.expiryDate ? new Date(doc.expiryDate).toISOString().slice(0, 10) : 'دائم'}
                                                    </div>
                                                    {doc.expiryStatus === 'EXPIRED' ? (
                                                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-rose-100 text-rose-800 mt-0.5">
                                                            <AlertTriangle className="w-3 h-3" /> منتهي ({Math.abs(doc.daysLeft)} يوم)
                                                        </span>
                                                    ) : doc.expiryStatus === 'EXPIRING_SOON' ? (
                                                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9.5px] font-black bg-amber-100 text-amber-900 mt-0.5">
                                                            <Clock className="w-3 h-3" /> باقي {doc.daysLeft} يوم
                                                        </span>
                                                    ) : (
                                                        <span className="inline-block px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-50 text-emerald-700 mt-0.5">
                                                            ساري ✓ {doc.daysLeft != null ? `(${doc.daysLeft} يوم)` : ''}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3">
                                                    <div className="flex items-center justify-center gap-1">
                                                        <button
                                                            onClick={() => handleRenewOneYear(doc)}
                                                            disabled={busyId === doc.id}
                                                            className="px-2 py-1 rounded-md text-[10.5px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 inline-flex items-center gap-1"
                                                        >
                                                            <CalendarPlus className="w-3 h-3" />
                                                            تجديد +1 سنة
                                                        </button>
                                                        {doc.fileUrl && (
                                                            <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="p-1.5 text-blue-600 hover:bg-blue-50 rounded" title="فتح الرابط">
                                                                <ExternalLink className="w-3.5 h-3.5" />
                                                            </a>
                                                        )}
                                                        <button onClick={() => handleDelete(doc.id)} disabled={busyId === doc.id} className="p-1.5 text-rose-600 hover:bg-rose-50 rounded" title="حذف">
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>

            {/* New Document Modal */}
            {showNew && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900">أرشفة مستند / ترخيص رسمي جديد (DMS)</h2>
                            <button type="button" onClick={() => setShowNew(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <div className="p-4 space-y-2.5 text-xs">
                            <div className="grid grid-cols-3 gap-2.5">
                                <div className="col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">اسم المستند / الترخيص *</label>
                                    <Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required placeholder="مثال: رخصة السلامة الصناعية" className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التصنيف</label>
                                    <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                        {Object.entries(CAT_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                                    </select>
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الرقم المرجعي</label>
                                    <Input value={form.referenceNo} onChange={e => setForm({ ...form, referenceNo: e.target.value })} placeholder="CR-102940" className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الجهة المصدرة</label>
                                    <Input value={form.issuer} onChange={e => setForm({ ...form, issuer: e.target.value })} placeholder="وزارة التجارة / الضرائب" className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">كود الأصل / العقد</label>
                                    <Input value={form.relatedEntity} onChange={e => setForm({ ...form, relatedEntity: e.target.value })} placeholder="FA-0001 / #PRJ-0001" className="h-8 text-xs" />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ الإصدار</label>
                                    <Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ الانتهاء (للرادار)</label>
                                    <Input type="date" value={form.expiryDate} onChange={e => setForm({ ...form, expiryDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">رابط المستند السحابي (اختياري — Google Drive / PDF)</label>
                                <Input value={form.fileUrl} onChange={e => setForm({ ...form, fileUrl: e.target.value })} placeholder="https://..." className="h-8 text-xs" />
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowNew(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={saving}>{saving ? 'جاري الأرشفة...' : 'حفظ في الأرشيف'}</Button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </main>
    )
}
