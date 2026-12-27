'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import {
    Layers,
    Building2,
    User,
    Lock,
    Phone,
    Palette,
    Upload,
    Plus,
    Trash2,
    CheckCircle2,
    ArrowLeft,
    ArrowRight,
    Factory,
    Wheat,
    Package,
    Store
} from 'lucide-react'
import { BRAND_THEMES, CURRENCY_PRESETS, INDUSTRY_PRESETS, IndustryKey } from '@/lib/tenant'
import { MizanLogoMark } from '@/components/MizanLogo'

const INDUSTRY_ICON_MAP: Record<string, any> = {
    STEEL_FACTORY: Factory,
    BUILDING_MATERIALS: Building2,
    CROPS_CEMENT: Wheat,
    WHOLESALE: Package,
    GENERAL: Store
}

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
            img.onerror = () => reject(new Error('تعذر قراءة الصورة'))
            img.src = String(reader.result)
        }
        reader.onerror = () => reject(new Error('تعذر قراءة الملف'))
        reader.readAsDataURL(file)
    })
}

export default function RegisterTenantPage() {
    const [step, setStep] = useState<1 | 2 | 3>(1)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    // Step 1: Branding & Industry
    const [companyName, setCompanyName] = useState('')
    const [industryType, setIndustryType] = useState<IndustryKey>('STEEL_FACTORY')
    const [baseCurrency, setBaseCurrency] = useState('SDG')
    const [primaryColor, setPrimaryColor] = useState('#1d4ed8')
    const [logoUrl, setLogoUrl] = useState<string>('')
    const [address, setAddress] = useState('')

    // Step 2: Branches (1-3 in Trial)
    const [branchNames, setBranchNames] = useState<string[]>(['الفرع الرئيسي'])

    // Step 3: Admin Account
    const [ownerName, setOwnerName] = useState('')
    const [phone, setPhone] = useState('')
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [seedStarterData, setSeedStarterData] = useState(true)

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const ind = params.get('industry') as IndustryKey | null
        if (ind && ind in INDUSTRY_PRESETS) {
            setIndustryType(ind)
        }
    }, [])

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        try {
            const compressed = await compressLogoFile(file)
            setLogoUrl(compressed)
        } catch {
            setError('تعذر معالجة صورة الشعار — يرجى اختيار صورة PNG أو JPG صالحة')
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        if (!companyName.trim()) {
            setStep(1)
            return setError('يرجى إدخال اسم المنشأة أو النشاط التجاري')
        }
        if (!username.trim() || password.length < 6) {
            return setError('يرجى إدخال اسم مستخدم وكلمة مرور (6 أحرف على الأقل)')
        }

        setSubmitting(true)
        try {
            const res = await fetch('/api/saas/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    companyName: companyName.trim(),
                    industryType,
                    baseCurrency,
                    primaryColor,
                    logoUrl: logoUrl || null,
                    address: address.trim() || null,
                    branchNames: branchNames.map(b => b.trim()).filter(Boolean),
                    ownerName: ownerName.trim() || companyName.trim(),
                    phone: phone.trim() || null,
                    username: username.trim(),
                    password,
                    seedStarterData
                })
            })
            const data = await res.json()
            if (!res.ok) {
                setError(data.error || 'تعذر إنشاء الحساب')
                return
            }
            window.location.href = '/'
        } catch {
            setError('تعذر الاتصال بالخادم')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <div className="min-h-screen bg-[#f6f8fa] text-slate-900 py-8 px-4 font-sans" dir="rtl">
            <div className="max-w-3xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Link href="/welcome" className="flex items-center gap-2.5">
                        <MizanLogoMark size={36} className="shadow-[0_2px_6px_rgba(29,78,216,0.22)] rounded-lg" />
                        <div>
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                                <span>ميزان — تسجيل منشأة جديدة</span>
                                <span dir="ltr" className="text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 px-1.5 py-0.5 rounded">
                                    Mizan ERP
                                </span>
                            </div>
                            <div className="text-[11px] text-emerald-700 font-medium">تجربة مجانية شاملة لمدة 14 يوماً</div>
                        </div>
                    </Link>

                    <Link href="/login" className="text-xs font-semibold text-blue-700 hover:text-blue-800">
                        لديك حساب بالفعل؟ تسجيل الدخول
                    </Link>
                </div>

                {/* Clean Progress Stepper */}
                <div className="grid grid-cols-3 gap-2.5">
                    {[
                        { num: 1, title: '1. هوية نشاطك والعملة' },
                        { num: 2, title: '2. الفروع والمخازن' },
                        { num: 3, title: '3. حساب المدير والانطلاق' }
                    ].map(s => (
                        <button
                            key={s.num}
                            type="button"
                            onClick={() => setStep(s.num as 1 | 2 | 3)}
                            className={`p-3 rounded-lg border text-xs font-semibold transition-colors text-center ${
                                step === s.num
                                    ? 'bg-blue-700 border-blue-700 text-white shadow-[0_1px_2px_rgba(29,78,216,0.2)]'
                                    : step > s.num
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-white border-gray-200 text-slate-500 hover:border-gray-300'
                            }`}
                        >
                            {s.title}
                        </button>
                    ))}
                </div>

                {/* Main Wizard Card */}
                <form
                    onSubmit={handleSubmit}
                    className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-6"
                >
                    {error && (
                        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-lg text-xs font-semibold">
                            {error}
                        </div>
                    )}

                    {/* STEP 1 */}
                    {step === 1 && (
                        <div className="space-y-5 animate-fade-in">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                    اسم المنشأة / المصنع / الشركة (يظهر على الفواتير والنظام) *
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={companyName}
                                    onChange={e => setCompanyName(e.target.value)}
                                    placeholder="مثال: شركة الرواد للحديد ومواد البناء"
                                    className="w-full h-10 px-3.5 rounded-lg bg-white border border-gray-200 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none text-slate-900 font-medium text-sm transition-all"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-2">
                                    طبيعة النشاط التجاري (لتجهيز القالب والتصنيفات تلقائياً):
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {Object.values(INDUSTRY_PRESETS).map(ind => {
                                        const IconComp = INDUSTRY_ICON_MAP[ind.key] || Store
                                        const selected = industryType === ind.key
                                        return (
                                            <button
                                                key={ind.key}
                                                type="button"
                                                onClick={() => setIndustryType(ind.key)}
                                                className={`p-3.5 rounded-lg border text-right transition-colors flex items-start gap-3 ${
                                                    selected
                                                        ? 'bg-blue-50/70 border-blue-600 text-slate-900'
                                                        : 'bg-white border-gray-200 text-slate-600 hover:border-gray-300 hover:bg-gray-50/60'
                                                }`}
                                            >
                                                <div
                                                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                                        selected ? 'bg-blue-700 text-white' : 'bg-gray-100 text-slate-600'
                                                    }`}
                                                >
                                                    <IconComp size={17} />
                                                </div>
                                                <div>
                                                    <div className="text-xs font-bold text-slate-900">{ind.labelAr}</div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{ind.descriptionAr}</div>
                                                </div>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">العملة الأساسية للنشاط</label>
                                    <select
                                        value={baseCurrency}
                                        onChange={e => setBaseCurrency(e.target.value)}
                                        className="w-full h-10 px-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-medium text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                    >
                                        {CURRENCY_PRESETS.map(c => (
                                            <option key={c.code} value={c.code}>
                                                {c.nameAr} — ({c.symbol})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">العنوان / المدينة (اختياري)</label>
                                    <input
                                        type="text"
                                        value={address}
                                        onChange={e => setAddress(e.target.value)}
                                        placeholder="مثال: بورتسودان / الخرطوم / الرياض"
                                        className="w-full h-10 px-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-medium text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                    />
                                </div>
                            </div>

                            {/* Brand Color + Logo */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50/80 border border-gray-200 p-4 rounded-lg">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                                        <Palette size={14} className="text-blue-700" />
                                        <span>اللون الرئيسي لهوية نظامك</span>
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        {BRAND_THEMES.map(th => (
                                            <button
                                                key={th.hex}
                                                type="button"
                                                onClick={() => setPrimaryColor(th.hex)}
                                                title={th.nameAr}
                                                className={`w-7 h-7 rounded-md border-2 transition-transform ${
                                                    primaryColor === th.hex
                                                        ? 'border-blue-700 scale-110 ring-2 ring-blue-600/20'
                                                        : 'border-white opacity-85 hover:opacity-100'
                                                }`}
                                                style={{ backgroundColor: th.hex }}
                                            />
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                                        <Upload size={14} className="text-emerald-600" />
                                        <span>شعار الشركة (اختياري)</span>
                                    </label>
                                    <div className="flex items-center gap-3">
                                        {logoUrl ? (
                                            <img src={logoUrl} alt="Logo preview" className="w-10 h-10 rounded-lg object-contain bg-white p-1 border border-gray-200" />
                                        ) : (
                                            <div
                                                className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white text-sm"
                                                style={{ backgroundColor: primaryColor }}
                                            >
                                                {companyName.trim()?.[0] || 'ن'}
                                            </div>
                                        )}
                                        <label className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-100 border border-gray-200 text-slate-700 text-xs font-semibold cursor-pointer">
                                            <span>{logoUrl ? 'تغيير الشعار' : 'رفع صورة الشعار'}</span>
                                            <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                                        </label>
                                        {logoUrl && (
                                            <button
                                                type="button"
                                                onClick={() => setLogoUrl('')}
                                                className="text-rose-600 hover:text-rose-700 text-xs font-semibold"
                                            >
                                                حذف
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-end pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (!companyName.trim()) return setError('يرجى إدخال اسم المنشأة أولاً')
                                        setError('')
                                        setStep(2)
                                    }}
                                    className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs flex items-center gap-2 transition-colors"
                                >
                                    <span>التالي: تحديد الفروع والمخازن</span>
                                    <ArrowLeft size={14} />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 2 */}
                    {step === 2 && (
                        <div className="space-y-5 animate-fade-in">
                            <div className="space-y-1">
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                    <Building2 size={17} className="text-blue-700" />
                                    <span>حدد فروع ومخازن منشأتك</span>
                                </h3>
                                <p className="text-xs text-slate-500">
                                    تتيح لك الفترة التجريبية حتى 3 فروع ومخازن مستقلة مع تحويل مخزني بينها.
                                </p>
                            </div>

                            <div className="space-y-2.5">
                                {branchNames.map((bName, idx) => (
                                    <div key={idx} className="flex items-center gap-2">
                                        <span className="w-8 h-10 rounded-lg bg-gray-100 border border-gray-200 flex items-center justify-center font-mono text-xs font-semibold text-slate-600">
                                            {idx + 1}
                                        </span>
                                        <input
                                            type="text"
                                            value={bName}
                                            onChange={e =>
                                                setBranchNames(prev => prev.map((v, i) => (i === idx ? e.target.value : v)))
                                            }
                                            placeholder={idx === 0 ? 'مثال: الفرع الرئيسي — السوق' : `اسم الفرع / المخزن رقم ${idx + 1}`}
                                            className="flex-1 h-10 px-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-medium text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                        />
                                        {branchNames.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => setBranchNames(prev => prev.filter((_, i) => i !== idx))}
                                                className="p-2.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                                            >
                                                <Trash2 size={15} />
                                            </button>
                                        )}
                                    </div>
                                ))}

                                {branchNames.length < 3 && (
                                    <button
                                        type="button"
                                        onClick={() => setBranchNames(prev => [...prev, `فرع رقم ${prev.length + 1}`])}
                                        className="px-3.5 py-2 rounded-lg bg-gray-100 hover:bg-gray-200/80 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
                                    >
                                        <Plus size={14} />
                                        <span>إضافة فرع / مخزن آخر</span>
                                    </button>
                                )}
                            </div>

                            <div className="flex justify-between pt-2">
                                <button
                                    type="button"
                                    onClick={() => setStep(1)}
                                    className="px-4 py-2.5 rounded-lg bg-white hover:bg-gray-50 border border-gray-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5"
                                >
                                    <ArrowRight size={14} />
                                    <span>السابق</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStep(3)}
                                    className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs flex items-center gap-2"
                                >
                                    <span>التالي: إنشاء حساب المدير</span>
                                    <ArrowLeft size={14} />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 3 */}
                    {step === 3 && (
                        <div className="space-y-5 animate-fade-in">
                            <div className="bg-emerald-50/80 border border-emerald-200 p-3.5 rounded-lg space-y-2.5">
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3">
                                        {logoUrl ? (
                                            <img src={logoUrl} alt="Logo" className="w-10 h-10 rounded-lg bg-white p-1 object-contain border border-emerald-200" />
                                        ) : (
                                            <div
                                                className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white"
                                                style={{ backgroundColor: primaryColor }}
                                            >
                                                {companyName.trim()?.[0] || 'ن'}
                                            </div>
                                        )}
                                        <div>
                                            <div className="text-sm font-bold text-slate-900">{companyName}</div>
                                            <div className="text-[11px] text-emerald-700 font-medium">
                                                {branchNames.filter(b => b.trim()).length} فروع • العملة: {baseCurrency} • تجربة 14 يوماً شاملة
                                            </div>
                                        </div>
                                    </div>
                                    <CheckCircle2 className="text-emerald-600 shrink-0" size={18} />
                                </div>
                                <div className="text-[11px] text-emerald-800 bg-white/80 border border-emerald-200/80 rounded-md px-2.5 py-1.5 font-medium">
                                    يتم تلقائياً إنشاء شجرة الحسابات القياسية (28 حساباً) وفتح الفترة المحاسبية الحالية لتعمل المحاسبة والقوائم المالية من اللحظة الأولى.
                                </div>
                            </div>

                            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50/60 border border-blue-200/80 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={seedStarterData}
                                    onChange={e => setSeedStarterData(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 rounded border-blue-300 text-blue-700 focus:ring-blue-600"
                                />
                                <div className="text-xs">
                                    <div className="font-bold text-slate-900">
                                        تجهيز بيانات تجريبية أولية للتجربة الفورية (مُوصى به)
                                    </div>
                                    <div className="text-[11px] text-slate-600 mt-0.5">
                                        يضيف 3 أصناف متوافقة مع نشاطك + عميل + موظف + فاتورة مبيعات وقيد افتتاحي متوازن لتشاهد الميزان والتقارير واللوحة التنفيذية مباشرة.
                                    </div>
                                </div>
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم المدير / المالك *</label>
                                    <input
                                        type="text"
                                        required
                                        value={ownerName}
                                        onChange={e => setOwnerName(e.target.value)}
                                        placeholder="الاسم الكامل"
                                        className="w-full h-10 px-3.5 rounded-lg bg-white border border-gray-200 text-slate-900 font-medium text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">رقم الهاتف / واتساب</label>
                                    <div className="relative">
                                        <Phone size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            dir="ltr"
                                            value={phone}
                                            onChange={e => setPhone(e.target.value)}
                                            placeholder="0912345678"
                                            className="w-full h-10 pr-9 pl-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-mono font-medium text-xs text-left outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم المستخدم للدخول (فريد) *</label>
                                    <div className="relative">
                                        <User size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="text"
                                            dir="ltr"
                                            required
                                            value={username}
                                            onChange={e => setUsername(e.target.value)}
                                            placeholder="e.g. ahmed_admin"
                                            className="w-full h-10 pr-9 pl-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-mono font-medium text-xs text-left outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">كلمة المرور (6 أحرف فأكثر) *</label>
                                    <div className="relative">
                                        <Lock size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={password}
                                            onChange={e => setPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full h-10 pr-9 pl-3 rounded-lg bg-white border border-gray-200 text-slate-900 font-medium text-xs outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-between pt-2">
                                <button
                                    type="button"
                                    onClick={() => setStep(2)}
                                    className="px-4 py-2.5 rounded-lg bg-white hover:bg-gray-50 border border-gray-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5"
                                >
                                    <ArrowRight size={14} />
                                    <span>السابق</span>
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="px-6 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs flex items-center gap-2 shadow-[0_1px_2px_rgba(29,78,216,0.25)] disabled:opacity-50"
                                >
                                    <CheckCircle2 size={15} />
                                    <span>{submitting ? 'جاري إنشاء وتجهيز نظامك...' : 'إنشاء وتشغيل نظامي الآن'}</span>
                                </button>
                            </div>
                        </div>
                    )}
                </form>
            </div>
        </div>
    )
}
