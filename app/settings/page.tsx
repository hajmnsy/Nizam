'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import WorkspaceShell from '@/components/WorkspaceShell'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Button from '@/components/ui/Button'
import {
    Save,
    Settings2,
    Palette,
    Sliders,
    Building2,
    Calculator,
    Upload,
    Trash2,
    Plus,
    Lock,
    CheckCircle2,
    Loader2,
    Crown,
    Check,
    Pencil
} from 'lucide-react'
import {
    BRAND_THEMES,
    CURRENCY_PRESETS,
    INDUSTRY_PRESETS,
    IndustryKey,
    MODULE_CATALOG,
    SAAS_PLANS,
    TenantModules
} from '@/lib/tenant'

async function compressLogoFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
            const img = new Image()
            img.onload = () => {
                const maxDim = 240
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
                const canvas = document.createElement('canvas')
                canvas.width = Math.max(1, Math.round(img.width * scale))
                canvas.height = Math.max(1, Math.round(img.height * scale))
                const ctx = canvas.getContext('2d')
                if (!ctx) return reject(new Error('Canvas error'))
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
                const dataUrl = canvas.toDataURL('image/webp', 0.85)
                resolve(dataUrl.length < 300000 ? dataUrl : canvas.toDataURL('image/jpeg', 0.8))
            }
            img.onerror = () => reject(new Error('Invalid image'))
            img.src = String(reader.result)
        }
        reader.onerror = () => reject(new Error('Read error'))
        reader.readAsDataURL(file)
    })
}

export default function SettingsPage() {
    const router = useRouter()
    const { refreshTenant } = useTenant()
    const [activeTab, setActiveTab] = useState<'BRANDING' | 'MODULES' | 'BRANCHES' | 'PRICING'>('BRANDING')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    const [tenantInfo, setTenantInfo] = useState<any>(null)
    const [usage, setUsage] = useState<{ branchCount: number; userCount: number; salesCount: number }>({
        branchCount: 0,
        userCount: 0,
        salesCount: 0
    })
    const [branches, setBranches] = useState<any[]>([])
    const [categories, setCategories] = useState<any[]>([])
    const [savingCategory, setSavingCategory] = useState<number | null>(null)
    const [exchangeRate, setExchangeRate] = useState(0)

    // Tab 1: Branding State
    const [brandForm, setBrandForm] = useState({
        name: '',
        tagline: '',
        logoUrl: '',
        primaryColor: '#0f172a',
        phone: '',
        address: '',
        taxNumber: '',
        invoiceFooter: '',
        industryType: 'STEEL_FACTORY' as IndustryKey,
        baseCurrency: 'SDG',
        baseCurrencySymbol: 'ج.س',
        enabledCurrencies: ['SDG', 'USD', 'AED'] as string[]
    })

    // Tab 2: Modules State
    const [modulesForm, setModulesForm] = useState<TenantModules>({
        logistics: true,
        goodsReceipts: true,
        transfers: true,
        payroll: true,
        cheques: true,
        stocktake: true,
        multiCurrency: true,
        scrap: true,
        weighbridge: true,
        bankReceipts: true,
        accounting: true,
        approvals: true,
        manufacturing: true
    })

    // Tab 3: New / Edit Branch
    const [newBranch, setNewBranch] = useState({ name: '', code: '', address: '', phone: '' })
    const [addingBranch, setAddingBranch] = useState(false)
    const [editingBranch, setEditingBranch] = useState<{ id: number; name: string; address: string; phone: string } | null>(null)

    // Tab 4: Branch Pricing Settings
    const [pricingForm, setPricingForm] = useState({
        vatRate: 0,
        fixedMonthlyExpenses: 0,
        expectedMonthlySupplyTons: 0,
        targetNetProfitMargin: 0,
        transportCostUSD: 15
    })

    const loadAll = async () => {
        setLoading(true)
        try {
            const meRes = await fetch('/api/auth/me', { cache: 'no-store' })
            const me = await meRes.json()
            if (!meRes.ok || (!me.isAdmin && me.role !== 'ADMIN' && me.role !== 'SUPER_ADMIN')) {
                router.push('/')
                return
            }

            const [tenantRes, settingsRes, catsRes, rateRes] = await Promise.all([
                fetch('/api/saas/tenant', { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/settings', { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/categories', { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => r.json())
            ])

            if (tenantRes && tenantRes.tenant) {
                const t = tenantRes.tenant
                setTenantInfo(t)
                setUsage(tenantRes.usage || { branchCount: 0, userCount: 0, salesCount: 0 })
                setBranches(Array.isArray(tenantRes.branches) ? tenantRes.branches : [])
                setBrandForm({
                    name: t.name || '',
                    tagline: t.tagline || '',
                    logoUrl: t.logoUrl || '',
                    primaryColor: t.primaryColor || '#0f172a',
                    phone: t.phone || '',
                    address: t.address || '',
                    taxNumber: t.taxNumber || '',
                    invoiceFooter: t.invoiceFooter || '',
                    industryType: t.industryType || 'STEEL_FACTORY',
                    baseCurrency: t.baseCurrency || 'SDG',
                    baseCurrencySymbol: t.baseCurrencySymbol || 'ج.س',
                    enabledCurrencies: Array.isArray(t.enabledCurrencies) ? t.enabledCurrencies : ['SDG', 'USD', 'AED']
                })
                if (t.enabledModules) setModulesForm(t.enabledModules)
            }

            if (settingsRes && !settingsRes.error) {
                setPricingForm({
                    vatRate: settingsRes.vatRate || 0,
                    fixedMonthlyExpenses: settingsRes.fixedMonthlyExpenses || 0,
                    expectedMonthlySupplyTons: settingsRes.expectedMonthlySupplyTons || 0,
                    targetNetProfitMargin: settingsRes.targetNetProfitMargin || 0,
                    transportCostUSD: settingsRes.transportCostUSD || 15
                })
            }

            if (Array.isArray(catsRes)) setCategories(catsRes)
            if (rateRes?.rate) setExchangeRate(rateRes.rate)
        } catch (err) {
            console.error(err)
            setMessage({ type: 'error', text: 'فشل تحميل إعدادات المنشأة' })
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        try {
            const compressed = await compressLogoFile(file)
            setBrandForm(prev => ({ ...prev, logoUrl: compressed }))
        } catch {
            setMessage({ type: 'error', text: 'تعذر معالجة صورة الشعار — يرجى اختيار صورة PNG أو JPG صالحة' })
        }
    }

    const handleSaveBranding = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setMessage({ type: '', text: '' })
        try {
            const res = await fetch('/api/saas/tenant', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(brandForm)
            })
            const data = await res.json()
            if (!res.ok) {
                setMessage({ type: 'error', text: data.error || 'تعذر حفظ التخصيص' })
            } else {
                setTenantInfo(data.tenant)
                await refreshTenant()
                setMessage({ type: 'success', text: 'تم حفظ الهوية البصرية وتعميمها فوراً على النظام والفواتير!' })
            }
        } catch {
            setMessage({ type: 'error', text: 'تعذر الاتصال بالخادم' })
        } finally {
            setSaving(false)
        }
    }

    const handleSaveModules = async () => {
        setSaving(true)
        setMessage({ type: '', text: '' })
        try {
            const res = await fetch('/api/saas/tenant', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enabledModules: modulesForm })
            })
            const data = await res.json()
            if (!res.ok) {
                setMessage({ type: 'error', text: data.error || 'تعذر حفظ الوحدات' })
            } else {
                setTenantInfo(data.tenant)
                setModulesForm(data.tenant.enabledModules)
                await refreshTenant()
                setMessage({ type: 'success', text: 'تم تحديث الوحدات المفعّلة وتحديث الشريط العلوي فوراً!' })
            }
        } catch {
            setMessage({ type: 'error', text: 'تعذر الاتصال بالخادم' })
        } finally {
            setSaving(false)
        }
    }

    const handleAddBranch = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!newBranch.name.trim()) return
        setAddingBranch(true)
        setMessage({ type: '', text: '' })
        try {
            const res = await fetch('/api/branches', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newBranch)
            })
            const data = await res.json()
            if (!res.ok) {
                setMessage({ type: 'error', text: data.error || 'تعذر إضافة الفرع' })
            } else {
                setNewBranch({ name: '', code: '', address: '', phone: '' })
                await loadAll()
                await refreshTenant()
                setMessage({ type: 'success', text: `تم إنشاء الفرع الجديد (${data.name}) وتجهيز إعداداته بنجاح!` })
            }
        } catch {
            setMessage({ type: 'error', text: 'تعذر الاتصال بالخادم' })
        } finally {
            setAddingBranch(false)
        }
    }

    const handleSaveBranchEdit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingBranch) return
        setSaving(true)
        try {
            const res = await fetch('/api/branches', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(editingBranch)
            })
            const data = await res.json()
            if (res.ok) {
                setEditingBranch(null)
                await loadAll()
                await refreshTenant()
                setMessage({ type: 'success', text: 'تم تعديل اسم الفرع وتوحيده تلقائياً في شجرة الحسابات والبنوك والقيود المحاسبية!' })
            } else {
                setMessage({ type: 'error', text: data.error || 'تعذر تعديل الفرع' })
            }
        } finally {
            setSaving(false)
        }
    }

    const handleSavePricing = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        setMessage({ type: '', text: '' })
        try {
            const res = await fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(pricingForm)
            })
            const data = await res.json()
            if (res.ok) {
                setMessage({ type: 'success', text: 'تم حفظ إعدادات التسعير والفرع بنجاح!' })
            } else {
                setMessage({ type: 'error', text: data.error || 'فشل الحفظ' })
            }
        } finally {
            setSaving(false)
        }
    }

    const handleCategoryPriceSave = async (catId: number, newPriceUSD: number) => {
        setSavingCategory(catId)
        try {
            const res = await fetch(`/api/categories/${catId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sellingPricePerTonUSD: newPriceUSD })
            })
            if (res.ok) {
                setCategories(prev => prev.map(c => (c.id === catId ? { ...c, sellingPricePerTonUSD: newPriceUSD } : c)))
            }
        } finally {
            setSavingCategory(null)
        }
    }

    const planEntitled = tenantInfo ? SAAS_PLANS[tenantInfo.plan as keyof typeof SAAS_PLANS]?.entitledModules : null
    const overheadPerTonSDG =
        pricingForm.expectedMonthlySupplyTons > 0
            ? pricingForm.fixedMonthlyExpenses / pricingForm.expectedMonthlySupplyTons
            : 0
    const overheadPerTonUSD = exchangeRate > 0 ? overheadPerTonSDG / exchangeRate : 0

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header + Tabs Bar */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                            <Settings2 size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                استوديو التخصيص وإعدادات المنشأة
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                اسم الشركة، الشعار، الألوان، العملة، الوحدات المفعّلة، والفروع بمرونة تامة.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                        {[
                            { id: 'BRANDING', label: 'الهوية والألوان', icon: Palette },
                            { id: 'MODULES', label: 'الوحدات المفعّلة', icon: Sliders },
                            { id: 'BRANCHES', label: `الفروع (${usage.branchCount}/${tenantInfo?.maxBranches || 1})`, icon: Building2 },
                            { id: 'PRICING', label: 'التسعير والفرع', icon: Calculator }
                        ].map(tab => {
                            const Icon = tab.icon
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTab(tab.id as any)
                                        setMessage({ type: '', text: '' })
                                    }}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                                        activeTab === tab.id
                                            ? 'bg-blue-700 text-white shadow-2xs'
                                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                                    }`}
                                >
                                    <Icon size={12} />
                                    <span>{tab.label}</span>
                                </button>
                            )
                        })}
                    </div>

                    <Link href="/billing">
                        <Button variant="secondary" size="sm" className="h-8 px-2.5 text-xs">
                            <Crown size={13} className="text-blue-700" />
                            <span>{tenantInfo?.planNameAr || '...'} — الاشتراك</span>
                        </Button>
                    </Link>
                </div>

                {message.text && (
                    <div
                        className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-black border ${
                            message.type === 'success'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                : 'bg-rose-50 border-rose-300 text-rose-800'
                        }`}
                    >
                        {message.text}
                    </div>
                )}

                {loading ? (
                    <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex items-center justify-center">
                        <Loader2 className="animate-spin text-indigo-600" size={32} />
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5 space-y-2.5">
                        {/* TAB 1: WHITE-LABEL BRANDING */}
                        {activeTab === 'BRANDING' && (
                            <form onSubmit={handleSaveBranding} className="space-y-2.5">
                                {/* Live Header & Invoice Preview (Calm Architectural Card) */}
                                <div className="rounded-xl px-4 py-2.5 bg-white border border-gray-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-r-4" style={{ borderRightColor: brandForm.primaryColor }}>
                                    <div className="flex items-center gap-3">
                                        <div
                                            className="w-10 h-10 rounded-xl border border-gray-200 flex items-center justify-center overflow-hidden p-1 shrink-0"
                                            style={!brandForm.logoUrl ? { backgroundColor: brandForm.primaryColor, borderColor: brandForm.primaryColor } : { backgroundColor: '#ffffff' }}
                                        >
                                            {brandForm.logoUrl ? (
                                                <img src={brandForm.logoUrl} alt="Logo" className="w-full h-full object-contain bg-white rounded-lg" />
                                            ) : (
                                                <span className="text-lg font-bold text-white">{brandForm.name.trim()[0] || 'ن'}</span>
                                            )}
                                        </div>
                                        <div>
                                            <span className="text-[10px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded">معاينة حية لهوية نظامك وفواتيرك</span>
                                            <h2 className="text-base font-bold text-slate-900 leading-tight mt-0.5">{brandForm.name || 'اسم منشأتك'}</h2>
                                            <p className="text-[11px] text-slate-500">{brandForm.tagline || 'الوصف التعريفي للنشاط'}</p>
                                        </div>
                                    </div>
                                    <div className="text-xs text-left space-y-0.5 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200 text-slate-600">
                                        <div>العملة الأساسية: <strong dir="ltr" className="font-mono text-slate-900">{brandForm.baseCurrency} ({brandForm.baseCurrencySymbol})</strong></div>
                                        {brandForm.phone && <div dir="ltr" className="font-mono text-slate-700">{brandForm.phone}</div>}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                                    <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
                                        <h3 className="text-sm font-black text-slate-800 border-b pb-2.5">بيانات المنشأة والفواتير</h3>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الشركة / المصنع / المحل *</label>
                                            <Input
                                                value={brandForm.name}
                                                onChange={e => setBrandForm(p => ({ ...p, name: e.target.value }))}
                                                required
                                                className="font-bold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">الشعار النصي / وصف النشاط</label>
                                            <Input
                                                value={brandForm.tagline}
                                                onChange={e => setBrandForm(p => ({ ...p, tagline: e.target.value }))}
                                                placeholder="مثال: لتجارة الحديد ومواد البناء بالجملة والتجزئة"
                                            />
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف الرسمي</label>
                                                <Input
                                                    value={brandForm.phone}
                                                    onChange={e => setBrandForm(p => ({ ...p, phone: e.target.value }))}
                                                    placeholder="0912345678"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">الرقم الضريبي / السجل التجاري</label>
                                                <Input
                                                    value={brandForm.taxNumber}
                                                    onChange={e => setBrandForm(p => ({ ...p, taxNumber: e.target.value }))}
                                                    placeholder="اختياري"
                                                />
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">العنوان الرئيسي</label>
                                            <Input
                                                value={brandForm.address}
                                                onChange={e => setBrandForm(p => ({ ...p, address: e.target.value }))}
                                                placeholder="المدينة — المنطقة الصناعية"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">تذييل الفواتير المطبوعة (شروط الاسترجاع / رسالة الشكر)</label>
                                            <Input
                                                value={brandForm.invoiceFooter}
                                                onChange={e => setBrandForm(p => ({ ...p, invoiceFooter: e.target.value }))}
                                                placeholder="شكراً لتعاملكم معنا..."
                                            />
                                        </div>
                                    </Card>

                                    <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                                        <h3 className="text-sm font-black text-slate-800 border-b pb-2.5">الشعار، الألوان، والعملة</h3>

                                        {/* Logo Upload */}
                                        <div className="space-y-2">
                                            <label className="block text-xs font-bold text-slate-700">شعار المنشأة (Logo)</label>
                                            <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                                                {brandForm.logoUrl ? (
                                                    <img src={brandForm.logoUrl} alt="Logo" className="w-14 h-14 rounded-xl object-contain bg-white border p-1" />
                                                ) : (
                                                    <div
                                                        className="w-14 h-14 rounded-xl flex items-center justify-center text-white font-black text-xl"
                                                        style={{ backgroundColor: brandForm.primaryColor }}
                                                    >
                                                        {brandForm.name.trim()[0] || 'ن'}
                                                    </div>
                                                )}
                                                <div className="flex flex-wrap gap-2">
                                                    <label className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer flex items-center gap-1.5">
                                                        <Upload size={14} />
                                                        <span>{brandForm.logoUrl ? 'تغيير الشعار' : 'رفع شعار الشركة'}</span>
                                                        <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                                                    </label>
                                                    {brandForm.logoUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setBrandForm(p => ({ ...p, logoUrl: '' }))}
                                                            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1"
                                                        >
                                                            <Trash2 size={14} />
                                                            <span>إزالة</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Color Picker */}
                                        <div className="space-y-2">
                                            <label className="block text-xs font-bold text-slate-700">اللون الرئيسي للنظام</label>
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                {BRAND_THEMES.map(th => (
                                                    <button
                                                        key={th.hex}
                                                        type="button"
                                                        onClick={() => setBrandForm(p => ({ ...p, primaryColor: th.hex }))}
                                                        title={th.nameAr}
                                                        className={`w-10 h-10 rounded-xl border-2 transition-all flex items-center justify-center ${
                                                            brandForm.primaryColor === th.hex
                                                                ? 'border-slate-900 scale-110 shadow-md'
                                                                : 'border-slate-200'
                                                        }`}
                                                        style={{ backgroundColor: th.hex }}
                                                    >
                                                        {brandForm.primaryColor === th.hex && <Check size={16} className="text-white" />}
                                                    </button>
                                                ))}
                                                <input
                                                    type="color"
                                                    value={brandForm.primaryColor}
                                                    onChange={e => setBrandForm(p => ({ ...p, primaryColor: e.target.value }))}
                                                    className="w-10 h-10 rounded-xl border border-slate-300 cursor-pointer p-0.5 bg-white"
                                                    title="اختيار لون مخصص"
                                                />
                                            </div>
                                        </div>

                                        {/* Industry & Currency */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">طبيعة النشاط</label>
                                                <select
                                                    value={brandForm.industryType}
                                                    onChange={e => setBrandForm(p => ({ ...p, industryType: e.target.value as IndustryKey }))}
                                                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                                                >
                                                    {Object.values(INDUSTRY_PRESETS).map(ind => (
                                                        <option key={ind.key} value={ind.key}>{ind.emoji} {ind.labelAr}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">العملة الأساسية</label>
                                                <select
                                                    value={brandForm.baseCurrency}
                                                    onChange={e => {
                                                        const preset = CURRENCY_PRESETS.find(c => c.code === e.target.value)
                                                        setBrandForm(p => ({
                                                            ...p,
                                                            baseCurrency: e.target.value,
                                                            baseCurrencySymbol: preset?.symbol || e.target.value
                                                        }))
                                                    }}
                                                    className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                                                >
                                                    {CURRENCY_PRESETS.map(c => (
                                                        <option key={c.code} value={c.code}>{c.nameAr} — ({c.symbol})</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="pt-2">
                                            <Button
                                                type="submit"
                                                disabled={saving}
                                                className="w-full h-11 bg-slate-900 hover:bg-indigo-600 text-white font-black text-sm rounded-xl flex items-center justify-center gap-2"
                                            >
                                                <Save size={17} />
                                                <span>{saving ? 'جاري الحفظ...' : 'حفظ وتعميم هوية المنشأة فوراً'}</span>
                                            </Button>
                                        </div>
                                    </Card>
                                </div>
                            </form>
                        )}

                        {/* TAB 2: FEATURE MODULES */}
                        {activeTab === 'MODULES' && (
                            <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                                    <div>
                                        <h3 className="text-base font-black text-slate-800">تخصيص وحدات النظام النشطة</h3>
                                        <p className="text-xs text-slate-500 font-medium">
                                            أخفِ أي وحدة لا يحتاجها نشاطك لتبسيط القوائم لموظفيك (الوحدات المقفلة تتطلب ترقية الباقة).
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        onClick={handleSaveModules}
                                        disabled={saving}
                                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-5 py-2.5 rounded-xl"
                                    >
                                        {saving ? 'جاري الحفظ...' : 'حفظ تفضيلات الوحدات'}
                                    </Button>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {MODULE_CATALOG.map(mod => {
                                        const isEntitled = planEntitled ? Boolean(planEntitled[mod.key]) : true
                                        const checked = Boolean(modulesForm[mod.key])
                                        return (
                                            <div
                                                key={mod.key}
                                                className={`p-4 rounded-2xl border flex items-start justify-between gap-3 transition-all ${
                                                    !isEntitled
                                                        ? 'bg-slate-50 border-slate-200 opacity-75'
                                                        : checked
                                                        ? 'bg-emerald-50/40 border-emerald-300'
                                                        : 'bg-white border-slate-200'
                                                }`}
                                            >
                                                <div className="space-y-1">
                                                    <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                                                        <span>{mod.label}</span>
                                                        {!isEntitled && (
                                                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black flex items-center gap-0.5">
                                                                <Lock size={10} />
                                                                <span>{SAAS_PLANS[mod.minPlan].nameAr}</span>
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] text-slate-500 font-medium">{mod.description}</p>
                                                </div>

                                                {isEntitled ? (
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={e =>
                                                            setModulesForm(prev => ({ ...prev, [mod.key]: e.target.checked }))
                                                        }
                                                        className="w-5 h-5 accent-emerald-600 rounded cursor-pointer mt-0.5 shrink-0"
                                                    />
                                                ) : (
                                                    <Link
                                                        href="/billing"
                                                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10px] font-black shrink-0"
                                                    >
                                                        ترقية
                                                    </Link>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </Card>
                        )}

                        {/* TAB 3: BRANCHES MANAGEMENT */}
                        {activeTab === 'BRANCHES' && (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                                    <div className="flex items-center justify-between border-b pb-2.5">
                                        <h3 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                                            <Plus size={16} className="text-indigo-600" />
                                            <span>إضافة فرع / مخزن جديد</span>
                                        </h3>
                                        <span className="text-[11px] font-mono font-black bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-lg">
                                            {usage.branchCount} / {tenantInfo?.maxBranches || 1}
                                        </span>
                                    </div>

                                    <form onSubmit={handleAddBranch} className="space-y-3">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">اسم الفرع / المخزن *</label>
                                            <Input
                                                value={newBranch.name}
                                                onChange={e => setNewBranch(p => ({ ...p, name: e.target.value }))}
                                                placeholder={`مثال: الفرع ${branches.length + 1}`}
                                                required
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">رمز مختصر (اختياري)</label>
                                            <Input
                                                value={newBranch.code}
                                                onChange={e => setNewBranch(p => ({ ...p, code: e.target.value }))}
                                                placeholder={`مثال: BR${branches.length + 1}`}
                                                dir="ltr"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">العنوان</label>
                                            <Input
                                                value={newBranch.address}
                                                onChange={e => setNewBranch(p => ({ ...p, address: e.target.value }))}
                                                placeholder="موقع الفرع..."
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">هاتف الفرع</label>
                                            <Input
                                                value={newBranch.phone}
                                                onChange={e => setNewBranch(p => ({ ...p, phone: e.target.value }))}
                                                placeholder="0912345678"
                                            />
                                        </div>
                                        <Button
                                            type="submit"
                                            disabled={addingBranch}
                                            className="w-full h-10 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl"
                                        >
                                            {addingBranch ? 'جاري الإنشاء...' : '+ إنشاء الفرع وتجهيزه'}
                                        </Button>
                                    </form>
                                </Card>

                                <Card noPadding className="lg:col-span-2 p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                                        <h3 className="text-sm font-black text-slate-800">فروع ومخازن منشأتك ({branches.length} / {tenantInfo?.maxBranches || 1})</h3>
                                        <span className="text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg">
                                            تعديل اسم أي فرع يوحّده تلقائياً في البنوك والخزائن وشجرة الحسابات والقيود
                                        </span>
                                    </div>
                                    <div className="space-y-2.5">
                                        {branches.map(b => (
                                            <div key={b.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                                                {editingBranch?.id === b.id ? (
                                                    <form onSubmit={handleSaveBranchEdit} className="w-full flex flex-wrap items-center gap-2">
                                                        <Input
                                                            value={editingBranch?.name || ''}
                                                            onChange={e => setEditingBranch(prev => prev ? { ...prev, name: e.target.value } : null)}
                                                            className="flex-1 min-w-[160px] h-9 text-xs font-bold bg-white"
                                                            required
                                                        />
                                                        <Input
                                                            value={editingBranch?.address || ''}
                                                            onChange={e => setEditingBranch(prev => prev ? { ...prev, address: e.target.value } : null)}
                                                            placeholder="العنوان"
                                                            className="flex-1 min-w-[140px] h-9 text-xs bg-white"
                                                        />
                                                        <Button type="submit" size="sm" className="bg-emerald-600 text-white text-xs font-black">حفظ</Button>
                                                        <Button type="button" size="sm" variant="outline" onClick={() => setEditingBranch(null)} className="text-xs">إلغاء</Button>
                                                    </form>
                                                ) : (
                                                    <>
                                                        <div>
                                                            <div className="font-black text-sm text-slate-900 flex flex-wrap items-center gap-2">
                                                                <span>{b.name}</span>
                                                                <span className="font-mono text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded">{b.code}</span>
                                                                <span className="text-[10.5px] font-bold bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded">
                                                                    الحساب البنكي: {b.name.startsWith('بنك') ? b.name : `بنك ${b.name}`}
                                                                </span>
                                                            </div>
                                                            <div className="text-[11px] text-slate-500 font-bold mt-0.5">
                                                                {b.address || 'بدون عنوان'} {b.phone ? `• ${b.phone}` : ''}
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingBranch({ id: b.id, name: b.name, address: b.address || '', phone: b.phone || '' })}
                                                            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:text-indigo-700 hover:border-indigo-300 text-xs font-bold inline-flex items-center gap-1"
                                                            title="تعديل اسم وبيانات الفرع وتوحيده في كامل النظام"
                                                        >
                                                            <Pencil size={13} />
                                                            <span>تعديل الاسم</span>
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </Card>
                            </div>
                        )}

                        {/* TAB 4: BRANCH PRICING & CATEGORIES */}
                        {activeTab === 'PRICING' && (
                            <div className="space-y-3">
                                <form onSubmit={handleSavePricing} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                                        <h3 className="text-sm font-black text-slate-800 border-b pb-2.5">المعايير التشغيلية للفرع النشط</h3>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">نسبة الضريبة (VAT %)</label>
                                                <Input
                                                    type="number"
                                                    step="0.1"
                                                    value={pricingForm.vatRate}
                                                    onChange={e => setPricingForm(p => ({ ...p, vatRate: parseFloat(e.target.value) || 0 }))}
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">هامش الربح المستهدف (%)</label>
                                                <Input
                                                    type="number"
                                                    step="0.5"
                                                    value={pricingForm.targetNetProfitMargin}
                                                    onChange={e => setPricingForm(p => ({ ...p, targetNetProfitMargin: parseFloat(e.target.value) || 0 }))}
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">المصروفات الشهرية الثابتة</label>
                                                <Input
                                                    type="number"
                                                    value={pricingForm.fixedMonthlyExpenses}
                                                    onChange={e => setPricingForm(p => ({ ...p, fixedMonthlyExpenses: parseFloat(e.target.value) || 0 }))}
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-slate-700 mb-1">متوسط التوريد الشهري (طن)</label>
                                                <Input
                                                    type="number"
                                                    value={pricingForm.expectedMonthlySupplyTons}
                                                    onChange={e => setPricingForm(p => ({ ...p, expectedMonthlySupplyTons: parseFloat(e.target.value) || 0 }))}
                                                />
                                            </div>
                                        </div>
                                        {overheadPerTonSDG > 0 && (
                                            <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-xl text-xs font-bold text-indigo-900">
                                                نصيب الطن من المصروفات الثابتة: <strong className="font-mono">{Math.round(overheadPerTonSDG).toLocaleString()}</strong> ({overheadPerTonUSD.toFixed(2)} دولار)
                                            </div>
                                        )}
                                        <Button type="submit" disabled={saving} className="w-full bg-slate-900 text-white font-black text-xs h-10 rounded-xl">
                                            {saving ? 'جاري الحفظ...' : 'حفظ معايير التسعير'}
                                        </Button>
                                    </Card>

                                    <Card noPadding className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                                        <h3 className="text-sm font-black text-slate-800 border-b pb-2.5">تسعير التصنيفات (بالدولار للطن)</h3>
                                        <div className="space-y-2 max-h-[300px] overflow-y-auto">
                                            {categories.map(cat => (
                                                <div key={cat.id} className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                                                    <span className="text-xs font-black text-slate-800">{cat.name}</span>
                                                    <div className="flex items-center gap-1.5">
                                                        <input
                                                            type="number"
                                                            defaultValue={cat.sellingPricePerTonUSD || 0}
                                                            id={`cat-price-${cat.id}`}
                                                            className="w-24 h-8 px-2 text-center font-mono font-black text-xs border border-slate-300 rounded-lg bg-white"
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={savingCategory === cat.id}
                                                            onClick={() => {
                                                                const inp = document.getElementById(`cat-price-${cat.id}`) as HTMLInputElement
                                                                handleCategoryPriceSave(cat.id, parseFloat(inp?.value || '0') || 0)
                                                            }}
                                                            className="px-2.5 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                                                        >
                                                            {savingCategory === cat.id ? '...' : <CheckCircle2 size={14} />}
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </Card>
                                </form>
                            </div>
                        )}
                    </div>
                )}
        </WorkspaceShell>
    )
}
