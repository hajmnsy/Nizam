'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    CheckCircle2,
    ShieldCheck,
    Truck,
    Coins,
    Building2,
    ArrowLeft,
    Palette,
    BarChart3,
    FileCheck2,
    Lock,
    PlayCircle,
    Crown,
    Globe,
    Factory,
    Package,
    Wheat,
    Store,
    TrendingUp,
    BookOpen,
    Users,
    Scale,
    Sparkles
} from 'lucide-react'
import { INDUSTRY_PRESETS, SAAS_PLANS } from '@/lib/tenant'
import { MizanLogoMark, MizanWordmark } from './MizanLogo'

const PREVIEW_PRESETS = [
    {
        name: 'شركة النيل للحديد ومواد البناء',
        color: '#1d4ed8',
        softBg: '#eff6ff',
        currency: 'ج.س',
        code: 'SDG',
        branch: 'الفرع الرئيسي — السوق',
        sales: '48,750,000',
        profit: '11,420,000',
        branches: '2 / 5'
    },
    {
        name: 'مجموعة الخليج للإنشاءات',
        color: '#047857',
        softBg: '#ecfdf5',
        currency: 'ر.س',
        code: 'SAR',
        branch: 'مستودع الرياض المركزي',
        sales: '284,600',
        profit: '68,900',
        branches: '3 / 5'
    },
    {
        name: 'توكيلات الإمارات للتوزيع',
        color: '#4338ca',
        softBg: '#eef2ff',
        currency: 'د.إ',
        code: 'AED',
        branch: 'مركز دبي التجاري',
        sales: '196,300',
        profit: '44,150',
        branches: '5 / 10'
    }
]

const INDUSTRY_ICONS: Record<string, any> = {
    STEEL_FACTORY: Factory,
    BUILDING_MATERIALS: Building2,
    CROPS_CEMENT: Wheat,
    WHOLESALE: Package,
    GENERAL: Store
}

export default function SaasLandingPage() {
    const router = useRouter()
    const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY')
    const [demoLoading, setDemoLoading] = useState(false)
    const [previewIdx, setPreviewIdx] = useState(0)

    const paidPlans = [SAAS_PLANS.BASIC, SAAS_PLANS.BUSINESS, SAAS_PLANS.ENTERPRISE]
    const activePreview = PREVIEW_PRESETS[previewIdx]

    const handleInstantDemo = async () => {
        setDemoLoading(true)
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: 'demo', password: '123456' })
            })
            if (res.ok) {
                window.location.href = '/'
            } else {
                router.push('/login')
            }
        } catch {
            router.push('/login')
        } finally {
            setDemoLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-blue-700 selection:text-white" dir="rtl">
            {/* Clean Stripe/Qoyod Top Header */}
            <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-gray-200/90">
                <div className="container mx-auto max-w-7xl px-4 h-16 flex items-center justify-between gap-4">
                    <Link href="/welcome">
                        <MizanWordmark size={36} />
                    </Link>

                    <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
                        <a href="#features" className="hover:text-blue-700 transition-colors">القدرات المؤسسية</a>
                        <a href="#comparison" className="hover:text-blue-700 transition-colors">لماذا ميزان؟</a>
                        <a href="#industries" className="hover:text-blue-700 transition-colors">القطاعات</a>
                        <a href="#whitelabel" className="hover:text-blue-700 transition-colors">تخصيص الهوية</a>
                        <a href="#pricing" className="hover:text-blue-700 transition-colors">الباقات والأسعار</a>
                    </nav>

                    <div className="flex items-center gap-2">
                        <Link
                            href="/login"
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-gray-100 transition-colors border border-gray-200"
                        >
                            تسجيل الدخول
                        </Link>
                        <Link
                            href="/register"
                            className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white shadow-[0_1px_2px_rgba(29,78,216,0.25)] transition-colors"
                        >
                            ابدأ تجربتك المجانية
                        </Link>
                    </div>
                </div>
            </header>

            {/* Split Architectural Hero Section */}
            <section className="bg-gradient-to-b from-[#f6f8fa] via-[#f8fafc] to-white pt-12 pb-16 lg:pt-16 lg:pb-24 border-b border-gray-200/80">
                <div className="container mx-auto max-w-7xl px-4 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                    {/* Right Copy Column */}
                    <div className="lg:col-span-6 space-y-5 text-center lg:text-right">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-gray-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] text-slate-700 text-xs font-medium">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span>منصة ERP سحابية بمعمارية مؤسسية — جاهزة بهويتك خلال 60 ثانية</span>
                        </div>

                        <h1 className="text-3xl sm:text-4xl xl:text-[42px] font-bold text-slate-900 leading-[1.24] tracking-tight">
                            أدِر مصنعك، محاسبتك، مواردك البشرية وفروعك
                            <span className="text-blue-700 block mt-1.5">
                                من منصة ERP واحدة متعددة العملات
                            </span>
                        </h1>

                        <p className="text-slate-600 text-sm sm:text-[15px] leading-relaxed max-w-xl mx-auto lg:mx-0">
                            قوة المحاسبة المؤسسية (قيد مزدوج آلي، قوائم مالية، قفل فترات، موارد بشرية HCM، سقوف ائتمان FD32، وتوقعات سيولة BI/MRP)
                            مبنية خصيصاً لواقع المصانع والتجارة العربية: رقابة إشعارات بنكك، تعدد العملات، العربات، الوارد المستلم، والإسكراب.
                        </p>

                        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                            <Link
                                href="/register"
                                className="px-6 py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm shadow-[0_2px_6px_rgba(29,78,216,0.22)] flex items-center gap-2 transition-colors"
                            >
                                <span>أنشئ نظامك مجاناً (14 يوماً)</span>
                                <ArrowLeft size={16} />
                            </Link>

                            <button
                                type="button"
                                onClick={handleInstantDemo}
                                disabled={demoLoading}
                                className="px-5 py-3 rounded-lg bg-white hover:bg-gray-50 border border-gray-200 text-slate-800 font-semibold text-sm flex items-center gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors"
                            >
                                <PlayCircle size={17} className="text-emerald-600" />
                                <span>{demoLoading ? 'جاري فتح الحساب التجريبي...' : 'معاينة حيّة فورية'}</span>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs text-slate-500">
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                <span>تجربة كاملة بدون بطاقة ائتمان</span>
                            </span>
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                <span>عزل تام لبيانات كل منشأة</span>
                            </span>
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                <span>جاهز للعمل خلال 60 ثانية</span>
                            </span>
                        </div>
                    </div>

                    {/* Left Interactive Light-ERP Product Preview (Matches actual Qoyod/Stripe redesign) */}
                    <div className="lg:col-span-6">
                        <div className="bg-white rounded-xl border border-gray-200/95 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.12)] overflow-hidden">
                            {/* Window Chrome + Interactive Brand Switcher */}
                            <div className="bg-gray-50/90 border-b border-gray-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
                                    <span dir="ltr" className="mr-2 text-[11px] font-mono text-slate-400">
                                        nizam-saas.vercel.app
                                    </span>
                                </div>
                                <div className="flex items-center gap-1">
                                    <span className="text-[11px] font-medium text-slate-500 ml-1">جرّب الهوية:</span>
                                    {PREVIEW_PRESETS.map((p, idx) => (
                                        <button
                                            key={p.name}
                                            type="button"
                                            onClick={() => setPreviewIdx(idx)}
                                            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                                                previewIdx === idx
                                                    ? 'text-white'
                                                    : 'bg-white text-slate-600 border border-gray-200 hover:bg-gray-100'
                                            }`}
                                            style={previewIdx === idx ? { backgroundColor: p.color } : undefined}
                                        >
                                            {p.currency}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Crisp Light-Sidebar ERP Mockup Interior */}
                            <div className="grid grid-cols-12 min-h-[340px]">
                                {/* Mini Light Architectural Sidebar */}
                                <div className="col-span-4 bg-white p-3 space-y-3 border-l border-gray-200">
                                    <div className="flex items-center gap-2 pb-2.5 border-b border-gray-100">
                                        <div
                                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0 transition-colors"
                                            style={{ backgroundColor: activePreview.color }}
                                        >
                                            {activePreview.name[0]}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-[11px] font-bold text-slate-900 truncate">{activePreview.name}</div>
                                            <div className="text-[9px] text-slate-400 truncate">مساحة عمل معزولة</div>
                                        </div>
                                    </div>
                                    <div className="space-y-0.5 text-[10px] font-medium">
                                        {[
                                            'لوحة القيادة BI / MRP',
                                            'المحاسبة والقوائم FI/CO',
                                            'التصنيع والإنتاج PP/BOM',
                                            'الموارد البشرية HCM',
                                            'مركز الاعتمادات FD32',
                                            'المبيعات و ZATCA QR',
                                            'العربات والوارد والإسكراب'
                                        ].map((item, idx) => (
                                            <div
                                                key={item}
                                                className={`px-2 py-1.5 rounded-md truncate transition-colors ${
                                                    idx === 0 ? 'font-semibold' : 'text-slate-500'
                                                }`}
                                                style={
                                                    idx === 0
                                                        ? { backgroundColor: activePreview.softBg, color: activePreview.color }
                                                        : undefined
                                                }
                                            >
                                                {item}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Mini Content Area */}
                                <div className="col-span-8 bg-[#f6f8fa] p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-xs font-bold text-slate-900">{activePreview.name}</div>
                                            <div className="text-[10px] text-emerald-700 font-medium mt-0.5 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                <span>{activePreview.branch}</span>
                                            </div>
                                        </div>
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white border border-gray-200 text-slate-600">
                                            {activePreview.branches} فروع
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div className="bg-white border border-gray-200/90 rounded-lg p-3">
                                            <div className="text-[10px] text-slate-500">مبيعات الشهر</div>
                                            <div className="text-sm font-bold font-mono text-slate-900 mt-1">
                                                {activePreview.sales}{' '}
                                                <span className="text-[10px] font-sans font-normal text-slate-400">{activePreview.currency}</span>
                                            </div>
                                        </div>
                                        <div className="bg-white border border-gray-200/90 border-t-2 border-t-emerald-600 rounded-lg p-3">
                                            <div className="text-[10px] text-emerald-700 font-medium flex items-center gap-1">
                                                <TrendingUp size={11} />
                                                <span>الربح المحقق</span>
                                            </div>
                                            <div className="text-sm font-bold font-mono text-emerald-700 mt-1">
                                                {activePreview.profit}{' '}
                                                <span className="text-[10px] font-sans font-normal text-slate-400">{activePreview.currency}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Smooth SVG Area Sparkline Preview */}
                                    <div className="bg-white border border-gray-200/90 rounded-lg p-3 space-y-1.5">
                                        <div className="flex justify-between items-center text-[10px] font-medium text-slate-500">
                                            <span>توقع السيولة 30 يوماً (BI/MRP)</span>
                                            <span className="text-emerald-700 font-semibold">ميزان المراجعة: متوازن 100%</span>
                                        </div>
                                        <svg viewBox="0 0 320 76" className="w-full h-16">
                                            <defs>
                                                <linearGradient id="heroPreviewGrad" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor={activePreview.color} stopOpacity="0.18" />
                                                    <stop offset="100%" stopColor={activePreview.color} stopOpacity="0.01" />
                                                </linearGradient>
                                            </defs>
                                            <line x1="0" y1="22" x2="320" y2="22" stroke="#f1f5f9" strokeWidth="1" />
                                            <line x1="0" y1="48" x2="320" y2="48" stroke="#f1f5f9" strokeWidth="1" />
                                            <path
                                                d="M 4 58 C 30 50, 50 38, 76 42 C 102 46, 122 24, 154 28 C 186 32, 208 16, 238 20 C 268 24, 290 10, 316 12 L 316 74 L 4 74 Z"
                                                fill="url(#heroPreviewGrad)"
                                            />
                                            <path
                                                d="M 4 58 C 30 50, 50 38, 76 42 C 102 46, 122 24, 154 28 C 186 32, 208 16, 238 20 C 268 24, 290 10, 316 12"
                                                fill="none"
                                                stroke={activePreview.color}
                                                strokeWidth="2.2"
                                                strokeLinecap="round"
                                            />
                                            <circle cx="316" cy="12" r="3.5" fill={activePreview.color} />
                                        </svg>
                                        <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-gray-100 text-[9px] font-semibold text-slate-500">
                                            <span>قيد مزدوج آلي (FI/CO)</span>
                                            <span>رقابة سقف ائتمان (FD32)</span>
                                            <span className="text-blue-700">إشعارات بنكك مفحوصة</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 8 Enterprise ERP Pillars */}
            <section id="features" className="py-16 lg:py-20 bg-white">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <span className="text-xs font-semibold text-blue-700">معمارية ERP مؤسسية شاملة</span>
                        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            ثماني منظومات مترابطة تعمل كقلب مالي واحد
                        </h2>
                        <p className="text-slate-500 text-sm">
                            كل فاتورة بيع أو مشتريات أو سلفة أو شحنة تترحّل تلقائياً إلى دفتر الأستاذ العام، مراكز التكلفة، وتوقعات السيولة.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        {[
                            {
                                icon: BookOpen,
                                badge: 'FI / CO + AA',
                                color: 'text-blue-700 bg-blue-50',
                                title: 'المحاسبة، القوائم، والأصول الثابتة',
                                desc: 'شجرة حسابات من 31 حساباً، قيد مزدوج، قفل فترات (OB52)، ميزان مراجعة، ميزانية عمومية، وسجل الأصول والإهلاك الشهري (FI-AA).'
                            },
                            {
                                icon: Users,
                                badge: 'HCM',
                                color: 'text-teal-700 bg-teal-50',
                                title: 'الموارد البشرية والرواتب الشاملة',
                                desc: 'رواتب بالدولار بسعر أول الشهر، حضور وانصراف، إجازات، سلف مجدولة (GL-1170)، عهد، نهاية الخدمة، وقسيمة A4 وواتساب.'
                            },
                            {
                                icon: Scale,
                                badge: 'FD32',
                                color: 'text-rose-700 bg-rose-50',
                                title: 'الاعتمادات وسقوف الائتمان',
                                desc: 'حماية سقف ائتمان العميل والحد الأدنى للربح، موافقة المدير الفورية والتنفيذ التلقائي، ومطابقة المشتريات الثلاثية (3-Way Match).'
                            },
                            {
                                icon: BarChart3,
                                badge: 'BI / MRP',
                                color: 'text-amber-700 bg-amber-50',
                                title: 'الذكاء التنفيذي وتخطيط المخزون',
                                desc: 'توقعات السيولة لـ 30 يوماً مباشرة من دفاتر الأستاذ، اقتراحات إعادة الطلب وتوازن الفروع، وتحليل ربحية الأصناف (ABC).'
                            },
                            {
                                icon: Coins,
                                badge: 'Multi-FX',
                                color: 'text-indigo-700 bg-indigo-50',
                                title: 'تعدد العملات والربح غير المحقق',
                                desc: 'الجنيه والدولار والدرهم والريال مع بيع آجل متحرك بسعر يوم السداد وفصل فوري للربح المحقق عن غير المحقق.'
                            },
                            {
                                icon: ShieldCheck,
                                badge: 'Anti-Fraud',
                                color: 'text-emerald-700 bg-emerald-50',
                                title: 'رقابة إشعارات بنكك وتوريد المورد',
                                desc: 'فحص تلقائي لآخر 5 أرقام لمنع تكرار الإشعار، تعدد الإشعارات، وتوجيه تحويل الزبون مباشرةً لحساب المورد.'
                            },
                            {
                                icon: Truck,
                                badge: 'PP / BOM',
                                color: 'text-slate-700 bg-gray-100',
                                title: 'التصنيع والإنتاج، العربات والإسكراب',
                                desc: 'قوائم مواد (BOM) وأوامر إنتاج بصرف خامات آلي وترحيل محاسبي، مع تتبع العربات والوارد المستلم وفصل الإسكراب.'
                            },
                            {
                                icon: Palette,
                                badge: 'ZATCA + Portal',
                                color: 'text-violet-700 bg-violet-50',
                                title: 'ZATCA QR، بوابة العميل، وهوية كاملة',
                                desc: 'فوترة إلكترونية ZATCA، رابط بوابة عميل ذاتية لكشف الحساب والاستلام عبر واتساب، وهويتك وشعارك على كل شاشة.'
                            }
                        ].map((f, i) => (
                            <div
                                key={i}
                                className="bg-white hover:border-blue-300 border border-gray-200/90 rounded-xl p-5 space-y-3 transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_6px_16px_-6px_rgba(15,23,42,0.08)]"
                            >
                                <div className="flex items-center justify-between">
                                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${f.color}`}>
                                        <f.icon size={18} />
                                    </div>
                                    <span dir="ltr" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-50 text-slate-500 border border-gray-200">
                                        {f.badge}
                                    </span>
                                </div>
                                <h3 className="text-sm font-bold text-slate-900">{f.title}</h3>
                                <p className="text-xs text-slate-600 leading-relaxed">{f.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Executive Comparison: Mizan ERP vs Legacy Heavy ERPs */}
            <section id="comparison" className="py-14 bg-[#f6f8fa] border-t border-gray-200/80">
                <div className="container mx-auto max-w-6xl px-4 space-y-8">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                            <Sparkles size={13} />
                            <span>قيمة مؤسسية بدون تعقيد أو استشارات بملايين</span>
                        </span>
                        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            لماذا تختار الشركات ميزان ERP؟
                        </h2>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-gray-200 text-slate-700 font-bold">
                                        <th className="p-3.5 w-[26%]">المعيار التشغيلي والمالي</th>
                                        <th className="p-3.5 w-[37%] bg-blue-50/70 text-blue-900 border-x border-blue-100">ميزان (Mizan ERP)</th>
                                        <th className="p-3.5 w-[37%] text-slate-500">الأنظمة المؤسسية التقليدية</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-slate-700">
                                    {[
                                        {
                                            label: 'زمن التشغيل والانطلاق',
                                            mizan: '60 ثانية — تجهيز آلي لشجرة الحسابات (28 حساباً) والفروع والقالب',
                                            legacy: '6 إلى 18 شهراً مع فرق تنفيذ واستشارات مطوّلة'
                                        },
                                        {
                                            label: 'تكلفة الترخيص والتنفيذ',
                                            mizan: 'اشتراك سحابي شفاف يبدأ من 29 دولاراً شهرياً بدون رسوم خفية',
                                            legacy: 'تراخيص وتنفيذ وصيانة سنوية بمئات الآلاف أو الملايين'
                                        },
                                        {
                                            label: 'واقع السوق المحلي والبنوك',
                                            mizan: 'بنكك وفوري، البيع الآجل المتحرك، العربات والميزان والإسكراب جاهزة مسبقاً',
                                            legacy: 'تتطلب برمجة وتخصيصاً خارجياً مكلفاً لكل تفصيلة محلية'
                                        },
                                        {
                                            label: 'سرعة الاستخدام اليومي',
                                            mizan: 'واجهات مبسطة بدون تمرير (Zero-Scroll) يتقنها الموظف في أول يوم',
                                            legacy: 'شاشات معقدة تتطلب دورات تدريبية طويلة لكل مستخدم'
                                        },
                                        {
                                            label: 'الضبط المالي والرقابة',
                                            mizan: 'قيد مزدوج، قفل فترات OB52، سقوف ائتمان FD32، وتوقعات سيولة BI',
                                            legacy: 'متوفرة لكنها مجزأة كوحدات إضافية بتكاليف منفصلة'
                                        }
                                    ].map((row, idx) => (
                                        <tr key={idx} className="hover:bg-slate-50/50">
                                            <td className="p-3.5 font-bold text-slate-900">{row.label}</td>
                                            <td className="p-3.5 bg-blue-50/25 border-x border-blue-100/70 font-semibold text-slate-900">
                                                <span className="inline-flex items-start gap-2">
                                                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                                                    <span>{row.mizan}</span>
                                                </span>
                                            </td>
                                            <td className="p-3.5 text-slate-500">{row.legacy}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </section>

            {/* Industry Presets */}
            <section id="industries" className="py-16 bg-[#f6f8fa] border-y border-gray-200/80">
                <div className="container mx-auto max-w-7xl px-4 space-y-8">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            قوالب جاهزة لكل نشاط تجاري وصناعي
                        </h2>
                        <p className="text-slate-500 text-sm">
                            اختر طبيعة نشاطك عند التسجيل ليقوم النظام بتهيئة التصنيفات والوحدات المناسبة تلقائياً.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                        {Object.values(INDUSTRY_PRESETS).map(ind => {
                            const IconComp = INDUSTRY_ICONS[ind.key] || Store
                            return (
                                <Link
                                    key={ind.key}
                                    href={`/register?industry=${ind.key}`}
                                    className="bg-white hover:border-blue-400 border border-gray-200 rounded-xl p-5 flex flex-col justify-between gap-4 transition-all group shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                                >
                                    <div className="space-y-3">
                                        <div className="w-9 h-9 rounded-lg bg-gray-100 text-slate-700 group-hover:bg-blue-700 group-hover:text-white flex items-center justify-center transition-colors">
                                            <IconComp size={18} />
                                        </div>
                                        <h3 className="text-sm font-bold text-slate-900">{ind.labelAr}</h3>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            {ind.descriptionAr}
                                        </p>
                                    </div>
                                    <span className="text-xs font-semibold text-blue-700 flex items-center gap-1">
                                        <span>ابدأ بهذا القالب</span>
                                        <ArrowLeft size={13} />
                                    </span>
                                </Link>
                            )
                        })}
                    </div>
                </div>
            </section>

            {/* Calm Architectural White-Label Feature Band (Light Canvas, No Black Slab) */}
            <section id="whitelabel" className="py-16 lg:py-20 bg-white border-b border-gray-200/80">
                <div className="container mx-auto max-w-6xl px-4 grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
                    <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 text-xs font-semibold">
                            <Palette size={13} />
                            <span>نظامك بهويتك 100%</span>
                        </span>
                        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-snug tracking-tight">
                            اسمك، شعارك، ألوانك، وعملتك في كل شاشة وفاتورة
                        </h2>
                        <p className="text-sm text-slate-600 leading-relaxed">
                            من لوحة «استوديو التخصيص» داخل الإعدادات، يستطيع مدير الشركة تغيير الاسم التجاري ورفع الشعار واختيار اللون الرسمي وتفعيل أو إخفاء أي وحدة خلال ثوانٍ، فتظهر هوية شركتك فوراً على الفواتير المطبوعة وأذونات الاستلام.
                        </p>
                        <ul className="space-y-2.5 text-xs font-medium text-slate-700 pt-1">
                            <li className="flex items-center gap-2">
                                <FileCheck2 size={15} className="text-blue-700 shrink-0" />
                                <span>ضغط ذكي تلقائي للشعار للحفاظ على أعلى سرعة للمنصة</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <Globe size={15} className="text-blue-700 shrink-0" />
                                <span>دعم عملات متعددة: ج.س، ر.س، د.إ، ج.م، ر.ق، دولار</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <Lock size={15} className="text-blue-700 shrink-0" />
                                <span>بياناتك محفوظة دائماً — وضع القراءة والطباعة عند انتهاء الباقة</span>
                            </li>
                        </ul>
                    </div>

                    <div className="bg-[#f6f8fa] border border-gray-200 rounded-xl p-6 space-y-4">
                        <div className="bg-white border border-gray-200 rounded-xl p-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-emerald-700 flex items-center justify-center font-bold text-white text-base">
                                    ر
                                </div>
                                <div>
                                    <div className="text-sm font-bold text-slate-900">شركة الرضا لمواد البناء</div>
                                    <div className="text-[11px] text-emerald-700 font-medium">هوية وشعار المشترك</div>
                                </div>
                            </div>
                            <span dir="ltr" className="text-[11px] font-mono bg-gray-100 text-slate-600 px-2.5 py-1 rounded-md border border-gray-200">
                                alrida.mizan-erp
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                            <div className="bg-white border border-gray-200 rounded-lg p-3">
                                <div className="text-[11px] text-slate-500">الفروع النشطة</div>
                                <div className="text-base font-bold text-slate-900 font-mono mt-0.5">4 / 5</div>
                            </div>
                            <div className="bg-white border border-gray-200 rounded-lg p-3">
                                <div className="text-[11px] text-slate-500">العملة الأساسية</div>
                                <div className="text-base font-bold text-emerald-700 mt-0.5">ج.س</div>
                            </div>
                            <div className="bg-white border border-gray-200 rounded-lg p-3">
                                <div className="text-[11px] text-slate-500">عزل البيانات</div>
                                <div className="text-sm font-bold text-blue-700 mt-1">100% خاص</div>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {['المبيعات والباركود', 'المخازن والفروع', 'رقابة بنكك', 'العملات والربح', 'العربات واللوجستيات', 'المرتبات والنثريات'].map(m => (
                                <span
                                    key={m}
                                    className="px-2.5 py-1 rounded-md bg-white border border-gray-200 text-slate-600 text-[11px] font-medium"
                                >
                                    {m}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* Pricing Section (Crisp Stripe-Grade Light Cards + Royal Blue Highlight) */}
            <section id="pricing" className="py-20 bg-[#f6f8fa]">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-3">
                        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                            باقات شفافة تناسب حجم نشاطك
                        </h2>
                        <p className="text-slate-500 text-sm">
                            ابدأ بتجربة مجانية كاملة لمدة 14 يوماً، ثم اختر الباقة المناسبة مع الدفع عبر بنكك / فوري أو التحويل البنكي.
                        </p>

                        {/* Monthly / Annual Toggle */}
                        <div className="inline-flex items-center bg-white border border-gray-200 p-1 rounded-lg gap-1 mt-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                            <button
                                type="button"
                                onClick={() => setBillingCycle('MONTHLY')}
                                className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                    billingCycle === 'MONTHLY' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                اشتراك شهري
                            </button>
                            <button
                                type="button"
                                onClick={() => setBillingCycle('ANNUAL')}
                                className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                                    billingCycle === 'ANNUAL' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <span>اشتراك سنوي</span>
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] px-1.5 py-0.5 rounded font-semibold">
                                    وفر شهرين
                                </span>
                            </button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                        {paidPlans.map(plan => {
                            const price = billingCycle === 'ANNUAL' ? plan.annualUSD : plan.monthlyUSD
                            return (
                                <div
                                    key={plan.key}
                                    className={`bg-white rounded-xl p-7 flex flex-col justify-between transition-all relative ${
                                        plan.highlight
                                            ? 'border-2 border-blue-700 shadow-[0_14px_34px_-12px_rgba(29,78,216,0.2)]'
                                            : 'border border-gray-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                                    }`}
                                >
                                    {plan.badge && (
                                        <div className="absolute -top-3 left-6 px-3 py-0.5 rounded-full bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 shadow-xs">
                                            <Crown size={11} />
                                            <span>{plan.badge}</span>
                                        </div>
                                    )}

                                    <div className="space-y-5">
                                        <div>
                                            <h3 className="text-lg font-bold text-slate-900">{plan.nameAr}</h3>
                                            <p className="text-xs text-slate-500 mt-1">{plan.subtitleAr}</p>
                                        </div>

                                        <div className="flex items-baseline gap-1.5 border-y border-gray-100 py-4">
                                            <span className="text-3xl font-bold font-mono text-slate-900">{price}</span>
                                            <span className="text-sm font-semibold text-slate-700">دولار</span>
                                            <span className="text-xs text-slate-400">
                                                / {billingCycle === 'ANNUAL' ? 'سنوياً' : 'شهرياً'}
                                            </span>
                                        </div>

                                        <ul className="space-y-2.5 text-xs text-slate-700">
                                            {plan.featuresAr.map((feat, idx) => (
                                                <li key={idx} className="flex items-start gap-2">
                                                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                                                    <span>{feat}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="pt-6">
                                        <Link
                                            href={`/register?plan=${plan.key}`}
                                            className={`w-full py-2.5 rounded-lg font-semibold text-xs flex items-center justify-center gap-2 transition-colors ${
                                                plan.highlight
                                                    ? 'bg-blue-700 hover:bg-blue-800 text-white shadow-[0_1px_2px_rgba(29,78,216,0.2)]'
                                                    : 'bg-white hover:bg-gray-50 text-slate-800 border border-gray-300'
                                            }`}
                                        >
                                            <span>ابدأ تجربة 14 يوماً مجاناً</span>
                                            <ArrowLeft size={14} />
                                        </Link>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-gray-200 py-7 bg-white">
                <div className="container mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
                    <div className="flex items-center gap-2 font-medium">
                        <MizanLogoMark size={20} />
                        <span>ميزان (Mizan ERP) © {new Date().getFullYear()} — جميع الحقوق محفوظة</span>
                    </div>
                    <div className="flex items-center gap-5 font-medium">
                        <Link href="/register" className="hover:text-blue-700 transition-colors">تسجيل منشأة جديدة</Link>
                        <Link href="/login" className="hover:text-blue-700 transition-colors">دخول المشتركين</Link>
                    </div>
                </div>
            </footer>
        </div>
    )
}
