'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    Landmark,
    Plus,
    RefreshCw,
    Search,
    Play,
    BookOpen,
    Trash2,
    Loader2,
    X,
    CheckCircle2,
    TrendingDown,
    Archive,
    Download
} from 'lucide-react'

const ASSET_CATEGORIES: Array<{ key: string; label: string }> = [
    { key: 'MACHINERY', label: 'آلات وخطوط إنتاج' },
    { key: 'VEHICLES', label: 'شاحنات وعربات' },
    { key: 'BUILDINGS', label: 'مباني ومستودعات' },
    { key: 'EQUIPMENT', label: 'موازين ومعدات' },
    { key: 'COMPUTERS', label: 'حواسيب وأنظمة' },
    { key: 'FURNITURE', label: 'أثاث وتجهيزات' }
]

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(ASSET_CATEGORIES.map(c => [c.key, c.label]))

export default function FixedAssetsPage() {
    const { tenant } = useTenant()
    const currencySymbol = tenant?.baseCurrencySymbol || 'ج.س'

    const [activeTab, setActiveTab] = useState<'ASSETS' | 'DEPRECIATIONS'>('ASSETS')
    const [loading, setLoading] = useState(true)
    const [assets, setAssets] = useState<any[]>([])
    const [depreciations, setDepreciations] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [runPeriodKey, setRunPeriodKey] = useState('')
    const [categoryFilter, setCategoryFilter] = useState('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [runningDep, setRunningDep] = useState(false)
    const [banner, setBanner] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    // Create Asset Modal
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [creating, setCreating] = useState(false)
    const [createForm, setCreateForm] = useState({
        assetCode: '',
        name: '',
        category: 'MACHINERY',
        branchId: '',
        serialNumber: '',
        location: '',
        purchaseDate: new Date().toISOString().split('T')[0],
        purchaseCost: '',
        salvageValue: '0',
        usefulLifeMonths: '60',
        fundingSource: 'OPENING_EQUITY',
        bankName: 'بنك الخرطوم (بنكك)',
        notes: ''
    })

    // Dispose Asset Modal
    const [disposeAsset, setDisposeAsset] = useState<any | null>(null)
    const [disposing, setDisposing] = useState(false)
    const [disposeForm, setDisposeForm] = useState({
        disposalAmount: '0',
        paymentMethod: 'CASH',
        bankName: 'بنك الخرطوم (بنكك)',
        notes: ''
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/assets', { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) {
                setAssets(Array.isArray(data.assets) ? data.assets : [])
                setDepreciations(Array.isArray(data.depreciations) ? data.depreciations : [])
                setBranches(Array.isArray(data.branches) ? data.branches : [])
                setSummary(data.summary || {})
                if (data.currentPeriodKey && !runPeriodKey) {
                    setRunPeriodKey(data.currentPeriodKey)
                }
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredAssets = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return assets.filter(a => {
            if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false
            if (!q) return true
            return (
                (a.name || '').toLowerCase().includes(q) ||
                (a.assetCode || '').toLowerCase().includes(q) ||
                (a.location || '').toLowerCase().includes(q) ||
                (a.serialNumber || '').toLowerCase().includes(q)
            )
        })
    }, [assets, categoryFilter, searchQuery])

    const createPreview = useMemo(() => {
        const cost = parseFloat(createForm.purchaseCost || '0') || 0
        const salvage = Math.max(0, parseFloat(createForm.salvageValue || '0') || 0)
        const months = Math.max(1, parseInt(createForm.usefulLifeMonths || '60', 10) || 60)
        const depreciable = Math.max(0, cost - salvage)
        const monthly = Math.round(depreciable / months)
        return { cost, salvage, months, depreciable, monthly }
    }, [createForm.purchaseCost, createForm.salvageValue, createForm.usefulLifeMonths])

    const handleCreateAsset = async (e: React.FormEvent) => {
        e.preventDefault()
        setCreating(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/assets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(createForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowCreateModal(false)
                setCreateForm({
                    assetCode: '',
                    name: '',
                    category: 'MACHINERY',
                    branchId: '',
                    serialNumber: '',
                    location: '',
                    purchaseDate: new Date().toISOString().split('T')[0],
                    purchaseCost: '',
                    salvageValue: '0',
                    usefulLifeMonths: '60',
                    fundingSource: 'OPENING_EQUITY',
                    bankName: 'بنك الخرطوم (بنكك)',
                    notes: ''
                })
                const jvText = data.journalEntryNumber ? ` وترحيل قيد الرسملة #JV-${String(data.journalEntryNumber).padStart(5, '0')}` : ''
                setBanner({
                    type: 'success',
                    text: `تم تسجيل الأصل الثابت (${data.asset?.assetCode} — ${data.asset?.name})${jvText} بنجاح!`
                })
                await loadAll()
            } else {
                alert(data.error || 'تعذر تسجيل الأصل')
            }
        } finally {
            setCreating(false)
        }
    }

    const handleRunMonthlyDepreciation = async () => {
        const targetPeriod = runPeriodKey || new Date().toISOString().slice(0, 7)
        if (!confirm(`تشغيل دورة الإهلاك الشهري (SAP AFAB) لفترة (${targetPeriod}) وترحيل قيود الإهلاك تلقائياً لدفتر الأستاذ؟`)) {
            return
        }
        setRunningDep(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch('/api/assets/depreciate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ periodKey: targetPeriod })
            })
            const data = await res.json()
            if (res.ok) {
                if (data.postedCount > 0) {
                    setBanner({
                        type: 'success',
                        text: `تم ترحيل إهلاك (${data.periodLabel}) لعدد ${data.postedCount} أصل بإجمالي ${Number(data.totalDepreciationAmount).toLocaleString()} ${currencySymbol} في دفتر الأستاذ (مدين 5260 ⇄ دائن 1290).`
                    })
                } else {
                    setBanner({
                        type: 'error',
                        text: `تم إهلاك جميع الأصول النشطة مسبقاً لفترة (${data.periodLabel}) — لا توجد أقساط جديدة مستحقة.`
                    })
                }
                await loadAll()
            } else {
                setBanner({ type: 'error', text: data.error || 'فشل تشغيل الإهلاك' })
            }
        } finally {
            setRunningDep(false)
        }
    }

    const handleDisposeAsset = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!disposeAsset) return
        setDisposing(true)
        setBanner({ type: '', text: '' })
        try {
            const res = await fetch(`/api/assets/${disposeAsset.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'DISPOSE',
                    disposalAmount: parseFloat(disposeForm.disposalAmount || '0') || 0,
                    paymentMethod: disposeForm.paymentMethod,
                    bankName: disposeForm.bankName,
                    notes: disposeForm.notes
                })
            })
            const data = await res.json()
            if (res.ok) {
                const jvText = data.journalEntryNumber ? ` وترحيل قيد الاستبعاد #JV-${String(data.journalEntryNumber).padStart(5, '0')}` : ''
                setBanner({
                    type: 'success',
                    text: `تم استبعاد الأصل (${disposeAsset.assetCode})${jvText} بنجاح.`
                })
                setDisposeAsset(null)
                await loadAll()
            } else {
                alert(data.error || 'فشل استبعاد الأصل')
            }
        } finally {
            setDisposing(false)
        }
    }

    const handleDeleteAsset = async (asset: any) => {
        if (!confirm(`حذف الأصل (${asset.assetCode} — ${asset.name})؟`)) return
        const res = await fetch(`/api/assets/${asset.id}`, { method: 'DELETE' })
        const data = await res.json()
        if (res.ok) {
            await loadAll()
        } else {
            alert(data.error || 'تعذر حذف الأصل')
        }
    }

    const handleExportAssetsExcel = () => {
        if (activeTab === 'DEPRECIATIONS') {
            downloadExcelCsv(
                `قيود-الاهلاك-الشهري.csv`,
                ['الفترة', 'كود الأصل', 'اسم الأصل', 'الفرع', 'قسط الإهلاك', 'مجمع الإهلاك بعد القيد', 'صافي القيمة الدفترية'],
                depreciations.map(d => [
                    d.periodKey,
                    d.asset?.assetCode || '',
                    d.asset?.name || '',
                    d.branch?.name || '',
                    Math.round(d.amount || 0),
                    Math.round(d.accumulatedAfter || 0),
                    Math.round(d.netBookValueAfter || 0)
                ])
            )
            return
        }
        downloadExcelCsv(
            `سجل-الأصول-الثابتة.csv`,
            ['كود الأصل', 'اسم الأصل', 'التصنيف', 'الفرع', 'تاريخ الشراء', 'التكلفة الأصلية', 'القيمة التخريدية', 'القسط الشهري', 'مجمع الإهلاك', 'صافي القيمة الدفترية', 'الحالة'],
            filteredAssets.map(a => [
                a.assetCode,
                a.name,
                CATEGORY_LABELS[a.category] || a.category,
                a.branch?.name || '',
                new Date(a.purchaseDate).toISOString().slice(0, 10),
                Math.round(a.purchaseCost || 0),
                Math.round(a.salvageValue || 0),
                Math.round(a.monthlyDepreciation || 0),
                Math.round(a.accumulatedDepreciation || 0),
                Math.round(a.netBookValue || 0),
                a.status
            ])
        )
    }

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2.5 lg:overflow-hidden">
                {/* Compact Header + Tabs + AFAB Depreciation Trigger */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Landmark size={15} />
                            </div>
                            <div>
                                <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                    الأصول الثابتة والإهلاك (SAP FI-AA)
                                </h1>
                                <p className="text-[10px] text-slate-500 hidden sm:block">
                                    سجل الآلات والشاحنات والمعدات، الإهلاك الشهري الآلي (AFAB)، والترحيل المباشر للميزانية العمومية
                                </p>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-200 hidden md:block" />

                        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-gray-200/80 gap-0.5">
                            <button
                                type="button"
                                onClick={() => setActiveTab('ASSETS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'ASSETS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <Landmark size={13} />
                                <span>سجل الأصول (AS01)</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-100 text-slate-700">{assets.length}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('DEPRECIATIONS')}
                                className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                    activeTab === 'DEPRECIATIONS' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <TrendingDown size={13} />
                                <span>قيود الإهلاك (AFAB)</span>
                                <span className="font-mono text-[10px] px-1.5 rounded bg-slate-100 text-slate-700">{depreciations.length}</span>
                            </button>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <input
                            type="month"
                            value={runPeriodKey}
                            onChange={e => setRunPeriodKey(e.target.value)}
                            className="h-8 px-2 text-xs font-mono font-bold border border-gray-200 rounded-lg bg-slate-50 outline-none"
                            title="شهر تشغيل الإهلاك"
                        />
                        <Button
                            onClick={handleRunMonthlyDepreciation}
                            disabled={runningDep}
                            size="sm"
                            className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                            {runningDep ? <Loader2 size={13} className="animate-spin" /> : <Play size={12} />}
                            <span>ترحيل إهلاك الشهر (AFAB)</span>
                        </Button>
                        <Button onClick={handleExportAssetsExcel} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Download size={13} />
                            <span>Excel</span>
                        </Button>
                        <Button onClick={loadAll} variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </Button>
                        <Button onClick={() => setShowCreateModal(true)} variant="primary" size="sm" className="h-8 px-3 text-xs">
                            <Plus size={13} />
                            <span>إضافة أصل ثابت</span>
                        </Button>
                    </div>
                </div>

                {banner.text && (
                    <div
                        className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                    >
                        <span>{banner.text}</span>
                        <button onClick={() => setBanner({ type: '', text: '' })} className="opacity-60 hover:opacity-100">
                            <X size={14} />
                        </button>
                    </div>
                )}

                {/* Compact 5-Card KPI Ribbon */}
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-slate-500">الأصول النشطة</div>
                            <div className="text-[10px] text-slate-400">الإجمالي: {summary.totalAssets || 0}</div>
                        </div>
                        <span className="text-lg font-black font-mono text-slate-900">{summary.activeCount || 0}</span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-slate-500">التكلفة الأصلية</div>
                            <div className="text-[10px] font-mono text-slate-400">GL-1210</div>
                        </div>
                        <span className="text-sm font-black font-mono text-slate-900">
                            {(summary.totalOriginalCost || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-rose-50/70 border border-rose-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-rose-800">مجمع الإهلاك</div>
                            <div className="text-[10px] font-mono text-rose-600">GL-1290</div>
                        </div>
                        <span className="text-sm font-black font-mono text-rose-800">
                            {(summary.totalAccumulatedDep || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-emerald-800">صافي القيمة الدفترية</div>
                            <div className="text-[10px] font-mono text-emerald-600">Net Book Value</div>
                        </div>
                        <span className="text-sm font-black font-mono text-emerald-900">
                            {(summary.totalNetBookValue || 0).toLocaleString()}
                        </span>
                    </div>
                    <div className="px-3 py-2 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl flex items-center justify-between">
                        <div>
                            <div className="text-[11px] font-bold text-blue-700">الإهلاك الشهري</div>
                            <div className="text-[10px] text-slate-500">
                                {(summary.eligibleThisMonthCount || 0) > 0
                                    ? `مستحق هذا الشهر: ${summary.eligibleThisMonthCount}`
                                    : 'مُرحّل بالكامل'}
                            </div>
                        </div>
                        <span className="text-sm font-black font-mono text-slate-900">
                            {(summary.monthlyRunRate || 0).toLocaleString()}
                        </span>
                    </div>
                </div>

                {/* Main Scrollable Workbench */}
                <div className="flex-1 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="shrink-0 px-3 py-2 border-b border-gray-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[200px] max-w-md">
                            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="بحث بكود الأصل، الاسم، الموقع أو الرقم التسلسلي..."
                                className="w-full h-8 pr-8 pl-3 text-xs font-medium border border-gray-200 rounded-lg bg-white focus:border-blue-600 outline-none"
                            />
                        </div>

                        {activeTab === 'ASSETS' && (
                            <div className="flex flex-wrap items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setCategoryFilter('ALL')}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                        categoryFilter === 'ALL'
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                    }`}
                                >
                                    الكل
                                </button>
                                {ASSET_CATEGORIES.map(c => (
                                    <button
                                        key={c.key}
                                        type="button"
                                        onClick={() => setCategoryFilter(c.key)}
                                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                                            categoryFilter === c.key
                                                ? 'bg-blue-700 text-white border-blue-700'
                                                : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-100'
                                        }`}
                                    >
                                        {c.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {loading ? (
                        <div className="flex-1 flex items-center justify-center py-12">
                            <Loader2 className="animate-spin text-blue-700" size={30} />
                        </div>
                    ) : activeTab === 'ASSETS' ? (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="px-3 py-2.5">الكود واسم الأصل</th>
                                        <th className="px-3 py-2.5">التصنيف والفرع</th>
                                        <th className="px-3 py-2.5 text-center">التكلفة الأصلية</th>
                                        <th className="px-3 py-2.5 text-center">مجمع الإهلاك / القسط الشهري</th>
                                        <th className="px-3 py-2.5 text-center">صافي القيمة الدفترية</th>
                                        <th className="px-3 py-2.5 text-center">الحالة</th>
                                        <th className="px-3 py-2.5 text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {filteredAssets.map(a => {
                                        const depreciableBase = Math.max(1, (a.purchaseCost || 0) - (a.salvageValue || 0))
                                        const depPct = Math.min(100, Math.round(((a.accumulatedDepreciation || 0) / depreciableBase) * 100))
                                        return (
                                            <tr key={a.id} className="hover:bg-blue-50/25">
                                                <td className="px-3 py-2">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-mono font-black text-blue-800">{a.assetCode}</span>
                                                        <span className="font-bold text-slate-900">{a.name}</span>
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        شراء: {new Date(a.purchaseDate).toLocaleDateString('ar-SD')} • عمر إنتاجي: {a.usefulLifeMonths} شهر
                                                        {a.location ? ` • ${a.location}` : ''}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-[11px]">
                                                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-gray-200 font-bold text-slate-700">
                                                        {CATEGORY_LABELS[a.category] || a.category}
                                                    </span>
                                                    <div className="text-[10px] text-slate-500 mt-0.5">{a.branch?.name}</div>
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono">
                                                    <div className="font-bold text-slate-900">
                                                        {Math.round(a.purchaseCost).toLocaleString()} {currencySymbol}
                                                    </div>
                                                    {a.salvageValue > 0 && (
                                                        <div className="text-[10px] text-slate-400">
                                                            تخريد: {Math.round(a.salvageValue).toLocaleString()}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <div className="font-mono text-[11px] font-bold text-rose-700">
                                                        {Math.round(a.accumulatedDepreciation || 0).toLocaleString()} ({depPct}%)
                                                    </div>
                                                    <div className="w-24 h-1.5 bg-gray-200 rounded-full mx-auto my-1 overflow-hidden">
                                                        <div className="h-full bg-rose-500 rounded-full" style={{ width: `${depPct}%` }} />
                                                    </div>
                                                    <div className="text-[10px] font-mono text-slate-500">
                                                        شهرياً: {Math.round(a.monthlyDepreciation || 0).toLocaleString()}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-center font-mono font-black text-emerald-800">
                                                    {Math.round(a.netBookValue || 0).toLocaleString()} {currencySymbol}
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                            a.status === 'ACTIVE'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : a.status === 'FULLY_DEPRECIATED'
                                                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                                                : 'bg-slate-100 text-slate-600 border-slate-300'
                                                        }`}
                                                    >
                                                        {a.status === 'ACTIVE'
                                                            ? 'نشط'
                                                            : a.status === 'FULLY_DEPRECIATED'
                                                            ? 'مهلك بالكامل'
                                                            : 'مستبعد'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    {a.status !== 'DISPOSED' ? (
                                                        <div className="flex items-center justify-center gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setDisposeAsset(a)
                                                                    setDisposeForm({
                                                                        disposalAmount: String(Math.round(a.netBookValue || 0)),
                                                                        paymentMethod: 'CASH',
                                                                        bankName: 'بنك الخرطوم (بنكك)',
                                                                        notes: ''
                                                                    })
                                                                }}
                                                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold flex items-center gap-1"
                                                            >
                                                                <Archive size={11} />
                                                                <span>استبعاد/بيع</span>
                                                            </button>
                                                            {(a.accumulatedDepreciation || 0) === 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteAsset(a)}
                                                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/80"
                                                                    title="حذف"
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400">
                                                            بيع: {Math.round(a.disposalAmount || 0).toLocaleString()}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                    {filteredAssets.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                                                لا توجد أصول ثابتة مسجلة حالياً. أضف أول أصل (آلة، شاحنة، ميزان، أو مبنى) لبدء متابعة الإهلاك والميزانية.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="flex-1 min-h-0 overflow-auto">
                            <table className="w-full text-right text-xs border-collapse">
                                <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                    <tr>
                                        <th className="px-3 py-2.5">الفترة المحاسبية</th>
                                        <th className="px-3 py-2.5">الأصل الثابت</th>
                                        <th className="px-3 py-2.5 text-center">قسط الإهلاك (5260 / 1290)</th>
                                        <th className="px-3 py-2.5 text-center">مجمع الإهلاك بعد القيد</th>
                                        <th className="px-3 py-2.5 text-center">صافي القيمة الدفترية</th>
                                        <th className="px-3 py-2.5 text-center">الترحيل المحاسبي</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-800">
                                    {depreciations.map(d => (
                                        <tr key={d.id} className="hover:bg-slate-50/70">
                                            <td className="px-3 py-2 font-mono font-bold text-blue-800">{d.periodKey}</td>
                                            <td className="px-3 py-2">
                                                <div className="font-bold text-slate-900">
                                                    {d.asset?.assetCode} — {d.asset?.name}
                                                </div>
                                                <div className="text-[10px] text-slate-500">
                                                    {d.branch?.name} • {new Date(d.postedAt).toLocaleDateString('ar-SD')}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono font-bold text-rose-700">
                                                {Math.round(d.amount).toLocaleString()} {currencySymbol}
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono text-slate-700">
                                                {Math.round(d.accumulatedAfter).toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2 text-center font-mono font-bold text-emerald-700">
                                                {Math.round(d.netBookValueAfter).toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2 text-center">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                                    <BookOpen size={11} />
                                                    <span>مُرحّل لدفتر الأستاذ</span>
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    {depreciations.length === 0 && (
                                        <tr>
                                            <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                                                لم يتم تشغيل أي دورة إهلاك شهري بعد. اضغط على «ترحيل إهلاك الشهر (AFAB)» بالأعلى.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal 1: Register New Fixed Asset (AS01) */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-xl bg-white rounded-xl p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Landmark className="text-blue-700" size={18} />
                                <span>تسجيل أصل ثابت جديد (AS01)</span>
                            </h3>
                            <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleCreateAsset} className="space-y-3 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div className="sm:col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">اسم الأصل الثابت *</label>
                                    <Input
                                        required
                                        value={createForm.name}
                                        onChange={e => setCreateForm(p => ({ ...p, name: e.target.value }))}
                                        placeholder="مثال: ماكينة درفلة وتشكيل مواسير أوتوماتيكية #2"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">كود الأصل (اختياري)</label>
                                    <Input
                                        dir="ltr"
                                        value={createForm.assetCode}
                                        onChange={e => setCreateForm(p => ({ ...p, assetCode: e.target.value }))}
                                        placeholder="تلقائي FA-0001"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التصنيف</label>
                                    <select
                                        value={createForm.category}
                                        onChange={e => setCreateForm(p => ({ ...p, category: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        {ASSET_CATEGORIES.map(c => (
                                            <option key={c.key} value={c.key}>{c.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الفرع / الموقع</label>
                                    <select
                                        value={createForm.branchId}
                                        onChange={e => setCreateForm(p => ({ ...p, branchId: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="">الفرع الحالي</option>
                                        {branches.map(b => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ الاقتناء</label>
                                    <Input
                                        type="date"
                                        value={createForm.purchaseDate}
                                        onChange={e => setCreateForm(p => ({ ...p, purchaseDate: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكلفة الشراء ({currencySymbol}) *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={createForm.purchaseCost}
                                        onChange={e => setCreateForm(p => ({ ...p, purchaseCost: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">القيمة التخريدية ({currencySymbol})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        value={createForm.salvageValue}
                                        onChange={e => setCreateForm(p => ({ ...p, salvageValue: e.target.value }))}
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">العمر الإنتاجي (بالأشهر) *</label>
                                    <Input
                                        type="number"
                                        min="1"
                                        required
                                        value={createForm.usefulLifeMonths}
                                        onChange={e => setCreateForm(p => ({ ...p, usefulLifeMonths: e.target.value }))}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">مصدر التمويل (القيد المحاسبي)</label>
                                    <select
                                        value={createForm.fundingSource}
                                        onChange={e => setCreateForm(p => ({ ...p, fundingSource: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                    >
                                        <option value="OPENING_EQUITY">أصل قائم / رأس مال (دائن 3100)</option>
                                        <option value="CASH">شراء نقدي من الصندوق (دائن 1110)</option>
                                        <option value="BANK">شراء بتحويل بنكي (دائن 1121)</option>
                                        <option value="CREDIT_PAYABLE">شراء بالآجل على الموردين (دائن 2110)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الموقع التفصيلي / الرقم التسلسلي</label>
                                    <Input
                                        value={createForm.location}
                                        onChange={e => setCreateForm(p => ({ ...p, location: e.target.value }))}
                                        placeholder="مثال: صالة الإنتاج الرئيسية — عنبر B"
                                    />
                                </div>
                            </div>

                            <div className="bg-blue-50/80 border border-blue-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 font-bold text-blue-900">
                                <span>القابل للإهلاك: {createPreview.depreciable.toLocaleString()} {currencySymbol}</span>
                                <span className="bg-white px-2 py-0.5 rounded border border-blue-200">
                                    القسط الشهري (قسط ثابت): {createPreview.monthly.toLocaleString()} {currencySymbol}/شهر
                                </span>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>إلغاء</Button>
                                <Button type="submit" disabled={creating} variant="primary">
                                    {creating ? 'جاري التسجيل...' : 'حفظ الأصل وترحيل قيد الرسملة'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Modal 2: Dispose / Sell Fixed Asset */}
            {disposeAsset && (
                <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
                    <Card className="w-full max-w-md bg-white rounded-xl p-5 shadow-2xl space-y-3.5">
                        <div className="flex items-center justify-between border-b pb-2.5">
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Archive className="text-amber-600" size={18} />
                                <span>استبعاد / بيع أصل: {disposeAsset.assetCode}</span>
                            </h3>
                            <button onClick={() => setDisposeAsset(null)} className="text-slate-400 hover:text-slate-800">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleDisposeAsset} className="space-y-3 text-xs">
                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-2.5 space-y-1 text-[11px]">
                                <div className="font-bold text-slate-900">{disposeAsset.name}</div>
                                <div className="flex justify-between">
                                    <span>التكلفة الأصلية:</span>
                                    <span className="font-mono font-bold">{Math.round(disposeAsset.purchaseCost).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>مجمع الإهلاك:</span>
                                    <span className="font-mono font-bold text-rose-700">{Math.round(disposeAsset.accumulatedDepreciation).toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between border-t pt-1">
                                    <span>صافي القيمة الدفترية (NBV):</span>
                                    <span className="font-mono font-black text-emerald-700">{Math.round(disposeAsset.netBookValue).toLocaleString()}</span>
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">قيمة البيع / الاسترداد (0 عند التخريد بدون مقابل)</label>
                                <Input
                                    type="number"
                                    min="0"
                                    value={disposeForm.disposalAmount}
                                    onChange={e => setDisposeForm(p => ({ ...p, disposalAmount: e.target.value }))}
                                />
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">طريقة استلام المبلغ</label>
                                <select
                                    value={disposeForm.paymentMethod}
                                    onChange={e => setDisposeForm(p => ({ ...p, paymentMethod: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-bold"
                                >
                                    <option value="CASH">نقداً للصندوق (1110)</option>
                                    <option value="BANK">تحويل بنكي (1121)</option>
                                </select>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t">
                                <Button type="button" variant="outline" onClick={() => setDisposeAsset(null)}>إلغاء</Button>
                                <Button type="submit" disabled={disposing} className="bg-amber-600 hover:bg-amber-700 text-white font-bold">
                                    {disposing ? 'جاري التنفيذ...' : 'تأكيد الاستبعاد وترحيل القيد'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </main>
    )
}
