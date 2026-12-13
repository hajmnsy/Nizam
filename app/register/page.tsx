'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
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
    Sparkles
} from 'lucide-react'
import { BRAND_THEMES, CURRENCY_PRESETS, INDUSTRY_PRESETS, IndustryKey } from '@/lib/tenant'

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
    const router = useRouter()
    const [step, setStep] = useState<1 | 2 | 3>(1)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    // Step 1: Branding & Industry
    const [companyName, setCompanyName] = useState('')
    const [industryType, setIndustryType] = useState<IndustryKey>('STEEL_FACTORY')
    const [baseCurrency, setBaseCurrency] = useState('SDG')
    const [primaryColor, setPrimaryColor] = useState('#0f172a')
    const [logoUrl, setLogoUrl] = useState<string>('')
    const [address, setAddress] = useState('')

    // Step 2: Branches (1-3 in Trial)
    const [branchNames, setBranchNames] = useState<string[]>(['الفرع الرئيسي'])

    // Step 3: Admin Account
    const [ownerName, setOwnerName] = useState('')
    const [phone, setPhone] = useState('')
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')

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
                    password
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
        <div className="min-h-screen bg-slate-950 text-slate-100 py-8 px-4 font-sans" dir="rtl">
            <div className="max-w-3xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <Link href="/welcome" className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-sky-400 p-0.5">
                            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                                <Layers className="text-sky-400" size={20} />
                            </div>
                        </div>
                        <div>
                            <div className="font-black text-white text-sm">نِظام كلاود — تسجيل منشأة جديدة</div>
                            <div className="text-[11px] text-emerald-400 font-bold">تجربة مجانية شاملة لمدة 14 يوماً</div>
                        </div>
                    </Link>

                    <Link href="/login" className="text-xs font-bold text-slate-400 hover:text-white">
                        لديك حساب بالفعل؟ تسجيل الدخول
                    </Link>
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-3 gap-2">
                    {[
                        { num: 1, title: '1. هوية نشاطك والعملة' },
                        { num: 2, title: '2. الفروع والمخازن' },
                        { num: 3, title: '3. حساب المدير والانطلاق' }
                    ].map(s => (
                        <button
                            key={s.num}
                            type="button"
                            onClick={() => setStep(s.num as 1 | 2 | 3)}
                            className={`p-3 rounded-xl border text-xs font-black transition-all text-center ${
                                step === s.num
                                    ? 'bg-indigo-600 border-indigo-400 text-white shadow-lg shadow-indigo-600/20'
                                    : step > s.num
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : 'bg-slate-900 border-slate-800 text-slate-500'
                            }`}
                        >
                            {s.title}
                        </button>
                    ))}
                </div>

                {/* Main Wizard Card */}
                <form
                    onSubmit={handleSubmit}
                    className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6"
                >
                    {error && (
                        <div className="bg-rose-500/15 border border-rose-500/40 text-rose-200 px-4 py-3 rounded-xl text-xs font-bold">
                            ⚠️ {error}
                        </div>
                    )}

                    {/* STEP 1 */}
                    {step === 1 && (
                        <div className="space-y-5 animate-fade-in">
                            <div>
                                <label className="block text-xs font-black text-slate-200 mb-1.5">
                                    اسم المنشأة / المصنع / الشركة (سيظهر على الفواتير والنظام) *
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={companyName}
                                    onChange={e => setCompanyName(e.target.value)}
                                    placeholder="مثال: شركة الرواد للحديد ومواد البناء"
                                    className="w-full h-12 px-4 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 outline-none text-white font-bold text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-black text-slate-200 mb-2">
                                    طبيعة النشاط التجاري (لتجهيز القالب والتصنيفات تلقائياً):
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    {Object.values(INDUSTRY_PRESETS).map(ind => (
                                        <button
                                            key={ind.key}
                                            type="button"
                                            onClick={() => setIndustryType(ind.key)}
                                            className={`p-3.5 rounded-xl border text-right transition-all flex items-start gap-2.5 ${
                                                industryType === ind.key
                                                    ? 'bg-indigo-600/20 border-indigo-400 text-white'
                                                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                                            }`}
                                        >
                                            <span className="text-xl">{ind.emoji}</span>
                                            <div>
                                                <div className="text-xs font-black text-white">{ind.labelAr}</div>
                                                <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{ind.descriptionAr}</div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-black text-slate-200 mb-1.5">العملة الأساسية للنشاط</label>
                                    <select
                                        value={baseCurrency}
                                        onChange={e => setBaseCurrency(e.target.value)}
                                        className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs outline-none"
                                    >
                                        {CURRENCY_PRESETS.map(c => (
                                            <option key={c.code} value={c.code}>
                                                {c.nameAr} — ({c.symbol})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-200 mb-1.5">العنوان / المدينة (اختياري)</label>
                                    <input
                                        type="text"
                                        value={address}
                                        onChange={e => setAddress(e.target.value)}
                                        placeholder="مثال: بورتسودان / الخرطوم / الرياض"
                                        className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs outline-none"
                                    />
                                </div>
                            </div>

                            {/* Brand Color + Logo */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950/60 border border-slate-800 p-4 rounded-2xl">
                                <div>
                                    <label className="block text-xs font-black text-slate-200 mb-2 flex items-center gap-1.5">
                                        <Palette size={14} className="text-sky-400" />
                                        <span>اللون الرئيسي لهوية نظامك</span>
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        {BRAND_THEMES.map(th => (
                                            <button
                                                key={th.hex}
                                                type="button"
                                                onClick={() => setPrimaryColor(th.hex)}
                                                title={th.nameAr}
                                                className={`w-9 h-9 rounded-xl border-2 transition-transform ${
                                                    primaryColor === th.hex
                                                        ? 'border-white scale-110 shadow-lg'
                                                        : 'border-slate-700 opacity-75 hover:opacity-100'
                                                }`}
                                                style={{ backgroundColor: th.hex }}
                                            />
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-200 mb-2 flex items-center gap-1.5">
                                        <Upload size={14} className="text-emerald-400" />
                                        <span>شعار الشركة (اختياري — يُضغط تلقائياً)</span>
                                    </label>
                                    <div className="flex items-center gap-3">
                                        {logoUrl ? (
                                            <img src={logoUrl} alt="Logo preview" className="w-12 h-12 rounded-xl object-contain bg-white p-1 border border-slate-700" />
                                        ) : (
                                            <div
                                                className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-white text-lg border border-slate-700"
                                                style={{ backgroundColor: primaryColor }}
                                            >
                                                {companyName.trim()?.[0] || 'ن'}
                                            </div>
                                        )}
                                        <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer">
                                            <span>{logoUrl ? 'تغيير الشعار' : 'رفع صورة الشعار'}</span>
                                            <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                                        </label>
                                        {logoUrl && (
                                            <button
                                                type="button"
                                                onClick={() => setLogoUrl('')}
                                                className="text-rose-400 hover:text-rose-300 text-xs font-bold"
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
                                    className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-2"
                                >
                                    <span>التالي: تحديد الفروع والمخازن</span>
                                    <ArrowLeft size={15} />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 2 */}
                    {step === 2 && (
                        <div className="space-y-5 animate-fade-in">
                            <div className="space-y-1">
                                <h3 className="text-base font-black text-white flex items-center gap-2">
                                    <Building2 size={18} className="text-sky-400" />
                                    <span>حدد فروع ومخازن منشأتك (يمكنك إضافة المزيد لاحقاً)</span>
                                </h3>
                                <p className="text-xs text-slate-400 font-medium">
                                    تتيح لك الفترة التجريبية حتى 3 فروع ومخازن مستقلة مع تحويل مخزني بينها.
                                </p>
                            </div>

                            <div className="space-y-2.5">
                                {branchNames.map((bName, idx) => (
                                    <div key={idx} className="flex items-center gap-2">
                                        <span className="w-8 h-11 rounded-xl bg-slate-800 flex items-center justify-center font-mono text-xs font-black text-slate-300">
                                            {idx + 1}
                                        </span>
                                        <input
                                            type="text"
                                            value={bName}
                                            onChange={e =>
                                                setBranchNames(prev => prev.map((v, i) => (i === idx ? e.target.value : v)))
                                            }
                                            placeholder={idx === 0 ? 'مثال: الفرع الرئيسي — السوق' : `اسم الفرع / المخزن رقم ${idx + 1}`}
                                            className="flex-1 h-11 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs outline-none focus:border-indigo-500"
                                        />
                                        {branchNames.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={() => setBranchNames(prev => prev.filter((_, i) => i !== idx))}
                                                className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        )}
                                    </div>
                                ))}

                                {branchNames.length < 3 && (
                                    <button
                                        type="button"
                                        onClick={() => setBranchNames(prev => [...prev, `فرع رقم ${prev.length + 1}`])}
                                        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs font-black flex items-center gap-1.5"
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
                                    className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5"
                                >
                                    <ArrowRight size={15} />
                                    <span>السابق</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStep(3)}
                                    className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-2"
                                >
                                    <span>التالي: إنشاء حساب المدير</span>
                                    <ArrowLeft size={15} />
                                </button>
                            </div>
                        </div>
                    )}

                    {/* STEP 3 */}
                    {step === 3 && (
                        <div className="space-y-5 animate-fade-in">
                            <div className="bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-2xl flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    {logoUrl ? (
                                        <img src={logoUrl} alt="Logo" className="w-11 h-11 rounded-xl bg-white p-1 object-contain" />
                                    ) : (
                                        <div
                                            className="w-11 h-11 rounded-xl flex items-center justify-center font-black text-white"
                                            style={{ backgroundColor: primaryColor }}
                                        >
                                            {companyName.trim()?.[0] || 'ن'}
                                        </div>
                                    )}
                                    <div>
                                        <div className="text-sm font-black text-white">{companyName}</div>
                                        <div className="text-[11px] text-emerald-300 font-bold">
                                            {branchNames.filter(b => b.trim()).length} فروع • العملة: {baseCurrency} • تجربة 14 يوماً شاملة
                                        </div>
                                    </div>
                                </div>
                                <Sparkles className="text-amber-300 shrink-0" size={20} />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-black text-slate-300 mb-1.5">اسم المدير / المالك *</label>
                                    <input
                                        type="text"
                                        required
                                        value={ownerName}
                                        onChange={e => setOwnerName(e.target.value)}
                                        placeholder="الاسم الكامل"
                                        className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs outline-none focus:border-indigo-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-black text-slate-300 mb-1.5">رقم الهاتف / واتساب</label>
                                    <div className="relative">
                                        <Phone size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                        <input
                                            type="text"
                                            dir="ltr"
                                            value={phone}
                                            onChange={e => setPhone(e.target.value)}
                                            placeholder="0912345678"
                                            className="w-full h-11 pr-9 pl-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs text-left outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-black text-slate-300 mb-1.5">اسم المستخدم للدخول (فريد) *</label>
                                    <div className="relative">
                                        <User size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                        <input
                                            type="text"
                                            dir="ltr"
                                            required
                                            value={username}
                                            onChange={e => setUsername(e.target.value)}
                                            placeholder="e.g. ahmed_admin"
                                            className="w-full h-11 pr-9 pl-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-xs text-left outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-black text-slate-300 mb-1.5">كلمة المرور (6 أحرف فأكثر) *</label>
                                    <div className="relative">
                                        <Lock size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={password}
                                            onChange={e => setPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full h-11 pr-9 pl-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs outline-none focus:border-indigo-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="flex justify-between pt-2">
                                <button
                                    type="button"
                                    onClick={() => setStep(2)}
                                    className="px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5"
                                >
                                    <ArrowRight size={15} />
                                    <span>السابق</span>
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="px-7 py-3.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm shadow-xl shadow-emerald-600/25 flex items-center gap-2 disabled:opacity-50"
                                >
                                    <CheckCircle2 size={18} />
                                    <span>{submitting ? 'جاري تجهيز نظامك...' : 'إنشاء وتشغيل نظامي الآن'}</span>
                                </button>
                            </div>
                        </div>
                    )}
                </form>
            </div>
        </div>
    )
}
