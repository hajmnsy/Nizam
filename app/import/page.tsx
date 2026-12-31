'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Upload,
    Download,
    Package,
    Users,
    Factory,
    UserCog,
    FileSpreadsheet,
    CheckCircle2,
    AlertTriangle,
    Sparkles,
    Loader2,
    ArrowUpLeft,
    Play,
    ShieldCheck
} from 'lucide-react'

type EntityKey = 'PRODUCTS' | 'CUSTOMERS' | 'SUPPLIERS' | 'EMPLOYEES'

interface EntityMeta {
    key: EntityKey
    label: string
    short: string
    icon: any
    targetHref: string
    targetLabel: string
    headersAr: string[]
    fields: string[]
    sampleRows: string[][]
}

const ENTITIES: EntityMeta[] = [
    {
        key: 'PRODUCTS',
        label: 'الأصناف والمخزون الافتتاحي',
        short: 'الأصناف',
        icon: Package,
        targetHref: '/inventory',
        targetLabel: 'فتح أرصدة المخزون',
        headersAr: ['اسم الصنف', 'الكود SKU', 'الفئة', 'الكمية', 'الحد الأدنى', 'سعر البيع', 'التكلفة USD'],
        fields: ['name', 'sku', 'categoryName', 'quantity', 'minStock', 'price', 'purchasePriceUSD'],
        sampleRows: [
            ['سيخ تسليح 14 ملم (4.5 لينية) — طن', 'STL-14MM', 'حديد تسليح (سيخ)', '45', '10', '2080000', '640'],
            ['ماسورة مجلفنة 2 بوصة (6 متر)', 'PIP-2IN', 'مواسير وعلب حديد', '120', '25', '48500', '14.5']
        ]
    },
    {
        key: 'CUSTOMERS',
        label: 'العملاء والسقوف الائتمانية',
        short: 'العملاء',
        icon: Users,
        targetHref: '/customers',
        targetLabel: 'فتح قائمة العملاء',
        headersAr: ['اسم العميل', 'الهاتف', 'الشركة', 'العنوان', 'السقف الائتماني', 'ملاحظات'],
        fields: ['name', 'phone', 'company', 'address', 'creditLimit', 'notes'],
        sampleRows: [
            ['مؤسسة الخرطوم الهندسية للمشاريع', '0912445566', 'الخرطوم الهندسية', 'الخرطوم بحري — المنطقة الصناعية', '20000000', 'عميل مقاولات معتمد'],
            ['شركة بورتسودان للتجارة والتوريد', '0912778899', 'بورتسودان للتجارة', 'بورتسودان — السوق الكبير', '12000000', 'توريدات دورية']
        ]
    },
    {
        key: 'SUPPLIERS',
        label: 'الموردين والمصانع',
        short: 'الموردين',
        icon: Factory,
        targetHref: '/suppliers',
        targetLabel: 'فتح قائمة الموردين',
        headersAr: ['اسم المورد', 'الهاتف', 'الشركة / المصنع', 'العنوان', 'ملاحظات'],
        fields: ['name', 'phone', 'company', 'address', 'notes'],
        sampleRows: [
            ['مصنع بربر للصناعات المعدنية', '0911556677', 'مجموعة بربر للصلب', 'عطبرة — المنطقة الصناعية', 'مورد سيخ ومواسير'],
            ['شركة البحر الأحمر للأسمنت', '0911889900', 'البحر الأحمر للأسمنت', 'بورتسودان', 'توريد بالطن']
        ]
    },
    {
        key: 'EMPLOYEES',
        label: 'الموظفين والرواتب (HCM)',
        short: 'الموظفين',
        icon: UserCog,
        targetHref: '/employees',
        targetLabel: 'فتح الموارد البشرية',
        headersAr: ['اسم الموظف', 'الكود الوظيفي', 'المسمى الوظيفي', 'القسم', 'الهاتف', 'الراتب USD', 'الراتب المحلي'],
        fields: ['name', 'employeeCode', 'jobTitle', 'department', 'phone', 'monthlySalaryUSD', 'monthlySalary'],
        sampleRows: [
            ['طارق عبد الرحمن الأمين', 'EMP-109', 'مشرف مبيعات الجملة', 'المبيعات', '0912331122', '550', '0'],
            ['مهند يوسف الطيب', 'EMP-110', 'أمين مستودع رئيسي', 'المخازن', '0912667788', '420', '0']
        ]
    }
]

const HEADER_ALIASES: Record<string, string> = {
    'اسم الصنف': 'name',
    'الصنف': 'name',
    'الاسم': 'name',
    'اسم العميل': 'name',
    'اسم المورد': 'name',
    'اسم الموظف': 'name',
    'name': 'name',
    'الكود sku': 'sku',
    'sku': 'sku',
    'الكود': 'sku',
    'الفئة': 'categoryName',
    'التصنيف': 'categoryName',
    'category': 'categoryName',
    'categoryname': 'categoryName',
    'الكمية': 'quantity',
    'الرصيد': 'quantity',
    'quantity': 'quantity',
    'qty': 'quantity',
    'الحد الأدنى': 'minStock',
    'الحد الادنى': 'minStock',
    'minstock': 'minStock',
    'سعر البيع': 'price',
    'السعر': 'price',
    'price': 'price',
    'التكلفة usd': 'purchasePriceUSD',
    'التكلفة': 'purchasePriceUSD',
    'purchasepriceusd': 'purchasePriceUSD',
    'الهاتف': 'phone',
    'الجوال': 'phone',
    'phone': 'phone',
    'الشركة': 'company',
    'الشركة / المصنع': 'company',
    'المصنع': 'company',
    'company': 'company',
    'العنوان': 'address',
    'address': 'address',
    'السقف الائتماني': 'creditLimit',
    'الحد الائتماني': 'creditLimit',
    'creditlimit': 'creditLimit',
    'ملاحظات': 'notes',
    'notes': 'notes',
    'الكود الوظيفي': 'employeeCode',
    'employeecode': 'employeeCode',
    'المسمى الوظيفي': 'jobTitle',
    'الوظيفة': 'jobTitle',
    'jobtitle': 'jobTitle',
    'القسم': 'department',
    'department': 'department',
    'الراتب usd': 'monthlySalaryUSD',
    'monthlysalaryusd': 'monthlySalaryUSD',
    'الراتب المحلي': 'monthlySalary',
    'monthlysalary': 'monthlySalary'
}

function parseTabularInput(raw: string, expectedFields: string[]): Array<Record<string, string>> {
    const cleaned = raw.replace(/^\uFEFF/, '').trim()
    if (!cleaned) return []
    const lines = cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    if (lines.length === 0) return []

    // Auto-detect delimiter (Tab from Excel paste > Semicolon > Comma)
    const firstLine = lines[0]
    const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ','

    const splitLine = (line: string) => {
        const result: string[] = []
        let curr = ''
        let inQuotes = false
        for (let i = 0; i < line.length; i++) {
            const ch = line[i]
            if (ch === '"') {
                inQuotes = !inQuotes
            } else if (ch === delimiter && !inQuotes) {
                result.push(curr.trim())
                curr = ''
            } else {
                curr += ch
            }
        }
        result.push(curr.trim())
        return result
    }

    const firstCells = splitLine(lines[0])
    const mappedHeaders = firstCells.map(c => HEADER_ALIASES[c.toLowerCase().trim()] || null)
    const hasHeaderRow = mappedHeaders.filter(Boolean).length >= Math.min(2, firstCells.length)

    const startIdx = hasHeaderRow ? 1 : 0
    const colFields = hasHeaderRow
        ? mappedHeaders.map((m, idx) => m || expectedFields[idx] || `col_${idx}`)
        : expectedFields

    const rows: Array<Record<string, string>> = []
    for (let i = startIdx; i < lines.length; i++) {
        const cells = splitLine(lines[i])
        if (cells.every(c => !c)) continue
        const obj: Record<string, string> = {}
        for (let c = 0; c < colFields.length; c++) {
            obj[colFields[c]] = cells[c] ?? ''
        }
        rows.push(obj)
    }
    return rows
}

export default function SmartImportHubPage() {
    const [entity, setEntity] = useState<EntityKey>('CUSTOMERS')
    const [branches, setBranches] = useState<Array<{ id: number; name: string }>>([])
    const [branchId, setBranchId] = useState<string>('')
    const [counts, setCounts] = useState<Record<EntityKey, number>>({ PRODUCTS: 0, CUSTOMERS: 0, SUPPLIERS: 0, EMPLOYEES: 0 })
    const [rawText, setRawText] = useState('')
    const [validating, setValidating] = useState(false)
    const [committing, setCommitting] = useState(false)
    const [preview, setPreview] = useState<any | null>(null)
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const activeMeta = ENTITIES.find(e => e.key === entity) || ENTITIES[0]

    const loadMeta = useCallback(async () => {
        try {
            const res = await fetch('/api/import', { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) {
                setBranches(json.branches || [])
                setBranchId(prev => prev || String(json.activeBranchId || json.branches?.[0]?.id || ''))
                if (json.counts) setCounts(json.counts)
            }
        } catch (err) {
            console.error(err)
        }
    }, [])

    useEffect(() => {
        loadMeta()
    }, [loadMeta])

    const handleSelectEntity = (key: EntityKey) => {
        setEntity(key)
        setRawText('')
        setPreview(null)
        setBanner(null)
    }

    const handleDownloadTemplate = () => {
        downloadExcelCsv(`mizan-template-${entity.toLowerCase()}`, activeMeta.headersAr, activeMeta.sampleRows)
    }

    const handleFillSample = () => {
        const csvLines = [activeMeta.headersAr.join(','), ...activeMeta.sampleRows.map(r => r.join(','))]
        setRawText(csvLines.join('\n'))
        setPreview(null)
        setBanner(null)
    }

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = ev => {
            setRawText(String(ev.target?.result || ''))
            setPreview(null)
            setBanner(null)
        }
        reader.readAsText(file, 'utf-8')
    }

    const handleDryRun = async () => {
        const parsed = parseTabularInput(rawText, activeMeta.fields)
        if (parsed.length === 0) {
            setBanner({ type: 'error', text: 'يرجى رفع ملف CSV أو لصق صفوف البيانات أولاً (يمكنك الضغط على "تعبئة مثال جاهز").' })
            return
        }
        setValidating(true)
        setBanner(null)
        try {
            const res = await fetch('/api/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    entity,
                    mode: 'PREVIEW',
                    branchId: branchId ? parseInt(branchId, 10) : undefined,
                    rows: parsed
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر فحص البيانات')
            setPreview(json)
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ أثناء الفحص' })
        } finally {
            setValidating(false)
        }
    }

    const handleCommitImport = async () => {
        const parsed = parseTabularInput(rawText, activeMeta.fields)
        if (parsed.length === 0) return
        setCommitting(true)
        setBanner(null)
        try {
            const res = await fetch('/api/import', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    entity,
                    mode: 'COMMIT',
                    branchId: branchId ? parseInt(branchId, 10) : undefined,
                    rows: parsed
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل الاستيراد')
            setBanner({
                type: 'success',
                text: `تم استيراد بيانات (${activeMeta.label}) بنجاح! إضافة ${json.createdCount} سجل جديد وتحديث ${json.updatedCount} سجل وتوثيق العملية في سجل التدقيق.`
            })
            setPreview(null)
            setRawText('')
            await loadMeta()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ أثناء الحفظ' })
        } finally {
            setCommitting(false)
        }
    }

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-emerald-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <FileSpreadsheet size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز استيراد وترحيل البيانات الذكي (Excel / CSV Onboarding)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                انقل الأصناف، العملاء، الموردين، أو الموظفين من Excel خلال ثوانٍ مع فحص استباقي للأخطاء والتكرار قبل الحفظ.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {branches.length > 0 && (
                            <select
                                value={branchId}
                                onChange={e => setBranchId(e.target.value)}
                                className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none"
                            >
                                {branches.map(b => (
                                    <option key={b.id} value={String(b.id)}>
                                        الفرع المستهدف: {b.name}
                                    </option>
                                ))}
                            </select>
                        )}
                        <button
                            type="button"
                            onClick={handleDownloadTemplate}
                            className="h-8 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-black flex items-center gap-1.5"
                        >
                            <Download size={13} />
                            <span>تحميل قالب Excel</span>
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
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <div className="flex items-center gap-3 shrink-0">
                            {banner.type === 'success' && (
                                <Link href={activeMeta.targetHref} className="underline text-indigo-800 font-black flex items-center gap-0.5">
                                    <span>{activeMeta.targetLabel}</span>
                                    <ArrowUpLeft size={12} />
                                </Link>
                            )}
                            <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                                إغلاق
                            </button>
                        </div>
                    </div>
                )}

                {/* 4 Entity Selector Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    {ENTITIES.map(ent => {
                        const active = entity === ent.key
                        return (
                            <button
                                key={ent.key}
                                type="button"
                                onClick={() => handleSelectEntity(ent.key)}
                                className={`text-right px-3 py-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                                    active
                                        ? 'bg-indigo-50/80 border-indigo-500 shadow-xs'
                                        : 'bg-white border-gray-200 hover:bg-slate-50'
                                }`}
                            >
                                <div>
                                    <div className={`text-xs font-black ${active ? 'text-indigo-950' : 'text-slate-900'}`}>
                                        {ent.label}
                                    </div>
                                    <div className="text-[10px] font-bold text-slate-500 mt-0.5 font-mono">
                                        المسجّل حالياً: {counts[ent.key] || 0}
                                    </div>
                                </div>
                                <div
                                    className={`p-1.5 rounded-lg shrink-0 ${
                                        active ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-600'
                                    }`}
                                >
                                    <ent.icon size={15} />
                                </div>
                            </button>
                        )
                    })}
                </div>

                {/* Split 12-Col Onboarding Workbench */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                    {/* Right Panel: Upload / Excel Paste Input */}
                    <div className="lg:col-span-5 min-h-0 bg-white border border-gray-200 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 overflow-hidden">
                        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                <Upload size={14} className="text-indigo-600" />
                                <span>1. رفع ملف CSV أو لصق من Excel ({activeMeta.short})</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={handleFillSample}
                                    className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-black flex items-center gap-1"
                                >
                                    <Sparkles size={11} />
                                    <span>تعبئة مثال جاهز</span>
                                </button>
                                <label className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-gray-300 text-[10px] font-black cursor-pointer">
                                    <span>اختيار ملف</span>
                                    <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileUpload} className="hidden" />
                                </label>
                            </div>
                        </div>

                        <div className="shrink-0 text-[10px] text-slate-500 font-bold bg-slate-50 border border-gray-200 rounded-lg px-2.5 py-1.5 truncate">
                            الأعمدة: <span className="text-slate-800">{activeMeta.headersAr.join(' | ')}</span>
                        </div>

                        <textarea
                            value={rawText}
                            onChange={e => {
                                setRawText(e.target.value)
                                setPreview(null)
                            }}
                            placeholder={`انسخ الصفوف من Excel والصقها هنا مباشرةً أو اضغط "تعبئة مثال جاهز"...`}
                            className="flex-1 min-h-[140px] w-full p-2.5 rounded-xl border border-gray-300 bg-slate-50/70 focus:bg-white text-[11px] font-mono text-slate-800 leading-relaxed outline-none focus:ring-2 focus:ring-indigo-500 resize-none custom-scrollbar"
                        />

                        <button
                            type="button"
                            disabled={validating || !rawText.trim()}
                            onClick={handleDryRun}
                            className="shrink-0 w-full h-9 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                        >
                            {validating ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} />}
                            <span>فحص ومعاينة البيانات قبل الحفظ (Dry-Run Validation)</span>
                        </button>
                    </div>

                    {/* Left Panel: Dry-Run Preview & 1-Click Commit */}
                    <div className="lg:col-span-7 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                    <ShieldCheck size={14} className="text-emerald-600" />
                                    <span>2. نتيجة الفحص الاستباقي والمعاينة الفورية</span>
                                </span>
                                {preview && (
                                    <div className="flex items-center gap-1.5 text-[10px] font-black font-mono">
                                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                                            جديد: {preview.summary.newCount}
                                        </span>
                                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900">
                                            تحديث: {preview.summary.updateCount}
                                        </span>
                                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900">
                                            أخطاء: {preview.summary.errorCount}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {!preview ? (
                                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
                                    <FileSpreadsheet size={34} className="mx-auto text-slate-300" />
                                    <p className="text-xs font-bold text-slate-500 max-w-md">
                                        قم بلصق بياناتك من Excel أو الضغط على «تعبئة مثال جاهز» ثم اضغط «فحص ومعاينة البيانات» لمراجعة النتيجة قبل أي تعديل على قاعدة البيانات.
                                    </p>
                                </div>
                            ) : (
                                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold sticky top-0">
                                            <tr>
                                                <th className="p-2 text-center w-10">#</th>
                                                <th className="p-2 text-center w-20">الحالة</th>
                                                <th className="p-2">السجل</th>
                                                <th className="p-2">التفاصيل</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {preview.previewRows.map((r: any) => (
                                                <tr key={r.rowIndex} className={r.status === 'ERROR' ? 'bg-rose-50/50' : 'hover:bg-slate-50'}>
                                                    <td className="p-2 text-center font-mono text-slate-400">{r.rowIndex}</td>
                                                    <td className="p-2 text-center">
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                                                r.status === 'NEW'
                                                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                                    : r.status === 'UPDATE'
                                                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                                                    : 'bg-rose-100 text-rose-900 border-rose-300'
                                                            }`}
                                                        >
                                                            {r.status === 'NEW' ? 'جديد' : r.status === 'UPDATE' ? 'تحديث' : 'خطأ'}
                                                        </span>
                                                    </td>
                                                    <td className="p-2">
                                                        <div className="font-black text-slate-900">{r.label}</div>
                                                        <div className="text-[10px] text-slate-500">{r.secondary}</div>
                                                    </td>
                                                    <td className="p-2 text-[11px] font-bold">
                                                        {r.error ? (
                                                            <span className="text-rose-700">{r.error}</span>
                                                        ) : (
                                                            <span className="text-slate-700 font-mono">{r.detail}</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        {preview && (
                            <div className="shrink-0 p-2.5 bg-slate-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-600">
                                    جاهز للاستيراد الآمن في <strong className="text-slate-900">{preview.branchName}</strong>:{' '}
                                    <strong className="text-emerald-700 font-mono">{preview.summary.validCount}</strong> صف صالح
                                </span>
                                <button
                                    type="button"
                                    disabled={committing || preview.summary.validCount === 0}
                                    onClick={handleCommitImport}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 shadow-xs"
                                >
                                    {committing ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                                    <span>اعتماد واستيراد ({preview.summary.validCount} صف) الآن</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
        </WorkspaceShell>
    )
}
