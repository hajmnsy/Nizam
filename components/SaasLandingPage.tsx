'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
    Layers,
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
    TrendingUp
} from 'lucide-react'
import { INDUSTRY_PRESETS, SAAS_PLANS } from '@/lib/tenant'

const PREVIEW_PRESETS = [
    { name: 'مجموعة الرواد للحديد', color: '#0f172a', currency: 'ج.س', branch: 'المصنع الرئيسي — بحري', sales: '18,450,000', branches: '4 / 5' },
    { name: 'شركة الخليج لمواد البناء', color: '#065f46', currency: 'ر.س', branch: 'مستودع الرياض المركزي', sales: '142,800', branches: '3 / 5' },
    { name: 'توكيلات النيل للتوزيع', color: '#1e3a8a', currency: 'د.إ', branch: 'مركز دبي التجاري', sales: '96,300', branches: '5 / 10' }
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
        <div className="min-h-screen bg-white text-slate-900 font-sans selection:bg-slate-900 selection:text-white" dir="rtl">
            {/* Crisp Sticky Top Header */}
            <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
                <div className="container mx-auto max-w-7xl px-4 h-16 flex items-center justify-between gap-4">
                    <Link href="/welcome" className="flex items-center gap-2.5 group">
                        <div className="w-9 h-9 rounded-xl bg-slate-900 flex items-center justify-center text-white shadow-xs">
                            <Layers size={19} />
                        </div>
                        <div>
                            <div className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight flex items-center gap-1.5">
                                <span>نِــظَــام كلاود</span>
                                <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded-md">
                                    Cloud ERP
                                </span>
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium hidden sm:block">
                                منصة إدارة المصانع والشركات متعددة الفروع
                            </div>
                        </div>
                    </Link>

                    <nav className="hidden md:flex items-center gap-7 text-xs font-bold text-slate-600">
                        <a href="#features" className="hover:text-slate-900 transition-colors">المزايا المتقدمة</a>
                        <a href="#industries" className="hover:text-slate-900 transition-colors">الأنشطة المدعومة</a>
                        <a href="#whitelabel" className="hover:text-slate-900 transition-colors">تخصيص الهوية</a>
                        <a href="#pricing" className="hover:text-slate-900 transition-colors">الباقات والأسعار</a>
                    </nav>

                    <div className="flex items-center gap-2">
                        <Link
                            href="/login"
                            className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors border border-slate-200"
                        >
                            تسجيل الدخول
                        </Link>
                        <Link
                            href="/register"
                            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition-colors"
                        >
                            ابدأ تجربتك المجانية
                        </Link>
                    </div>
                </div>
            </header>

            {/* Split Architectural Hero Section */}
            <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-slate-50/50 to-white pt-12 pb-16 lg:pt-16 lg:pb-24 border-b border-slate-100">
                <div className="container mx-auto max-w-7xl px-4 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                    {/* Right Copy Column */}
                    <div className="lg:col-span-6 space-y-6 text-center lg:text-right">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-200 shadow-xs text-slate-700 text-xs font-bold">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span>نظام ERP متكامل بشعارك وهويتك الخاصة — جاهز خلال 60 ثانية</span>
                        </div>

                        <h1 className="text-3xl sm:text-4xl xl:text-5xl font-extrabold text-slate-900 leading-[1.2] tracking-tight">
                            أدِر مصنعك، مخازنك، فروعك، وعرباتك{' '}
                            <span className="text-indigo-600 block mt-1.5">
                                منصة واحدة متعددة العملات بهوية شركتك
                            </span>
                        </h1>

                        <p className="text-slate-600 text-sm sm:text-base leading-relaxed font-medium max-w-xl mx-auto lg:mx-0">
                            مُصمّم خصيصاً لواقع المصانع، تجار الحديد ومواد البناء، وشركات الجملة والتوزيع في السودان والمنطقة:
                            تذبذب العملات والربح غير المحقق، رقابة إشعارات بنكك، التحويل المباشر للموردين، اللوجستيات والميزان والإسكراب، والمرتبات بالدولار.
                        </p>

                        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                            <Link
                                href="/register"
                                className="px-6 py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow-sm flex items-center gap-2 transition-colors"
                            >
                                <span>أنشئ نظامك الآن مجاناً (14 يوماً)</span>
                                <ArrowLeft size={17} />
                            </Link>

                            <button
                                type="button"
                                onClick={handleInstantDemo}
                                disabled={demoLoading}
                                className="px-5 py-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-sm flex items-center gap-2 shadow-xs transition-colors"
                            >
                                <PlayCircle size={18} className="text-emerald-600" />
                                <span>{demoLoading ? 'جاري فتح الحساب التجريبي...' : 'معاينة حيّة فورية (حساب تجريبي)'}</span>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs font-semibold text-slate-500">
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                تجربة مجانية بدون بطاقة ائتمان
                            </span>
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                عزل تام 100% لبيانات كل شركة
                            </span>
                            <span className="flex items-center gap-1.5">
                                <CheckCircle2 size={14} className="text-emerald-600" />
                                دعم بنكك / فوري / تحويل بنكي
                            </span>
                        </div>
                    </div>

                    {/* Left Interactive ERP Mockup Column */}
                    <div className="lg:col-span-6">
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_20px_50px_rgba(15,23,42,0.08)] overflow-hidden">
                            {/* Mockup Browser Chrome & White-Label Interactive Switcher */}
                            <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                                    <span className="mr-2 text-[10px] font-mono text-slate-400">nizam-saas.vercel.app</span>
                                </div>
                                <div className="flex items-center gap-1">
                                    <span className="text-[10px] font-bold text-slate-500 ml-1">جرّب الهوية:</span>
                                    {PREVIEW_PRESETS.map((p, idx) => (
                                        <button
                                            key={p.name}
                                            type="button"
                                            onClick={() => setPreviewIdx(idx)}
                                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                                previewIdx === idx
                                                    ? 'bg-slate-900 text-white'
                                                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {p.currency}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Mockup ERP Interior (Sidebar + Main View) */}
                            <div className="grid grid-cols-12 min-h-[320px]">
                                {/* Mini Dark Sidebar */}
                                <div className="col-span-4 bg-slate-950 text-slate-300 p-3.5 space-y-3 border-l border-slate-800">
                                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-800">
                                        <div
                                            className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-extrabold text-xs shrink-0 transition-colors"
                                            style={{ backgroundColor: activePreview.color }}
                                        >
                                            {activePreview.name[0]}
                                        </div>
                                        <div className="min-w-0">
                                            <div className="text-[11px] font-bold text-white truncate">{activePreview.name}</div>
                                            <div className="text-[9px] text-slate-400 truncate">نظام خاص ومعزول</div>
                                        </div>
                                    </div>
                                    <div className="space-y-1 text-[10px] font-semibold">
                                        {['لوحة التحكم', 'الموردين والمشتريات', 'العربات واللوجستيات', 'فواتير الاستلام', 'المبيعات والباركود', 'الخزنة والبنوك', 'المرتبات والنثريات'].map((item, idx) => (
                                            <div
                                                key={item}
                                                className={`px-2 py-1.5 rounded-lg truncate ${
                                                    idx === 0 ? 'bg-white/10 text-white font-bold' : 'text-slate-400'
                                                }`}
                                            >
                                                {item}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Mini Content Area */}
                                <div className="col-span-8 bg-slate-50 p-4 space-y-3.5">
                                    <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between">
                                        <div>
                                            <div className="text-xs font-extrabold text-slate-900">{activePreview.name}</div>
                                            <div className="text-[10px] text-emerald-700 font-semibold mt-0.5 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                {activePreview.branch}
                                            </div>
                                        </div>
                                        <span
                                            className="px-2 py-1 rounded-lg text-[10px] font-bold text-white transition-colors"
                                            style={{ backgroundColor: activePreview.color }}
                                        >
                                            {activePreview.branches} فروع
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5">
                                        <div className="bg-white border border-slate-200 rounded-xl p-3">
                                            <div className="text-[10px] font-semibold text-slate-500">مبيعات الشهر</div>
                                            <div className="text-sm font-extrabold font-mono text-slate-900 mt-1">
                                                {activePreview.sales} <span className="text-[10px] font-sans text-slate-400">{activePreview.currency}</span>
                                            </div>
                                        </div>
                                        <div className="bg-white border border-emerald-200 rounded-xl p-3">
                                            <div className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                                                <TrendingUp size={11} />
                                                <span>صافي الربح المحقق</span>
                                            </div>
                                            <div className="text-sm font-extrabold font-mono text-emerald-700 mt-1">
                                                +24.8% <span className="text-[10px] font-sans text-emerald-500">فعلي</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Mini Cashflow Bars */}
                                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                                        <div className="flex justify-between items-center text-[10px] font-bold text-slate-600">
                                            <span>التدفق النقدي والتحصيل</span>
                                            <span className="text-emerald-600">إشعارات بنكك مفحوصة 100%</span>
                                        </div>
                                        <div className="flex items-end gap-1.5 h-14 pt-2">
                                            {[45, 70, 55, 85, 65, 92, 78, 96].map((h, i) => (
                                                <div key={i} className="flex-1 bg-slate-100 rounded-t-sm h-full flex items-end">
                                                    <div
                                                        className="w-full rounded-t-sm transition-all duration-300"
                                                        style={{ height: `${h}%`, backgroundColor: activePreview.color }}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 6 Practical Differentiators */}
            <section id="features" className="py-16 lg:py-20 bg-white">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">قدرات النظام</span>
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                            مزايا عملية لن تجدها في الأنظمة التقليدية
                        </h2>
                        <p className="text-slate-500 text-sm font-medium">
                            كل تفصيلة مبنية من واقع العمل الميداني اليومي لإغلاق ثغرات الخسارة والاحتيال وفروقات العملة.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {[
                            {
                                icon: Coins,
                                color: 'text-amber-700 bg-amber-50 border-amber-200/70',
                                title: 'تعدد العملات والربح المحقق وغير المحقق',
                                desc: 'تعامل بالجنيه والدولار والدرهم والريال، مع خيار البيع الآجل المتحرك بسعر يوم السداد وحساب فوري للربح المحقق والربح غير المحقق وفروقات الصرف.'
                            },
                            {
                                icon: ShieldCheck,
                                color: 'text-emerald-700 bg-emerald-50 border-emerald-200/70',
                                title: 'رقابة إشعارات بنكك وتوريد الموردين',
                                desc: 'فحص تلقائي لآخر 5 أرقام من إشعار التحويل البنكي لمنع استخدام نفس الإشعار مرتين، مع دعم تعدد الإشعارات وتوجيه تحويل الزبون مباشرةً لحساب موردك.'
                            },
                            {
                                icon: Truck,
                                color: 'text-sky-700 bg-sky-50 border-sky-200/70',
                                title: 'اللوجستيات، الوارد المستلم، والإسكراب',
                                desc: 'تتبع تحرك العربات والنولون والوقود والميزان وإذن الدخول والنثرية، ثم مطابقة فاتورة الوارد المستلم مع المشتريات وفصل الإسكراب وحساب تكلفة الطن.'
                            },
                            {
                                icon: Palette,
                                color: 'text-indigo-700 bg-indigo-50 border-indigo-200/70',
                                title: 'تخصيص كامل بهوية نشاطك (White-Label)',
                                desc: 'غيّر اسم الشركة، ارفع شعارك، اختر ألوانك وعملتك الأساسية، وفعّل أو أخفِ الوحدات حسب حجم نشاطك لتظهر هويتك على كل فاتورة A4 ورسالة واتساب.'
                            },
                            {
                                icon: Building2,
                                color: 'text-slate-700 bg-slate-100 border-slate-200',
                                title: 'فروع متعددة + تحويل مخزني + باركود',
                                desc: 'تحويل البضاعة بين المخازن مع قيد أجرة السائق الخارجي تحت العتالة والترحيل، وتسليم الفواتير بالباركود مع إمكانية صرف العميل من أي فرع متاح.'
                            },
                            {
                                icon: BarChart3,
                                color: 'text-rose-700 bg-rose-50 border-rose-200/70',
                                title: 'مرتبات بالدولار + رقابة وتقفيل يومي',
                                desc: 'حساب المرتبات بالدولار بسعر أول الشهر، صرف الأوفرتايم والحوافز تحت النثريات دون خصم من الراتب، تقفيل الوردية، الشيكات، والجرد الفعلي.'
                            }
                        ].map((f, i) => (
                            <div
                                key={i}
                                className="bg-slate-50/70 hover:bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-6 space-y-3 transition-all hover:shadow-sm"
                            >
                                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${f.color}`}>
                                    <f.icon size={21} />
                                </div>
                                <h3 className="text-base font-extrabold text-slate-900">{f.title}</h3>
                                <p className="text-xs text-slate-600 leading-relaxed font-medium">{f.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Industry Presets */}
            <section id="industries" className="py-16 bg-slate-50 border-y border-slate-200/80">
                <div className="container mx-auto max-w-7xl px-4 space-y-8">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">قوالب جاهزة لكل نشاط تجاري وصناعي</h2>
                        <p className="text-slate-500 text-sm font-medium">
                            اختر طبيعة نشاطك عند التسجيل ليقوم النظام بتهيئة التصنيفات والوحدات المناسبة لك تلقائياً.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                        {Object.values(INDUSTRY_PRESETS).map(ind => {
                            const IconComp = INDUSTRY_ICONS[ind.key] || Store
                            return (
                                <Link
                                    key={ind.key}
                                    href={`/register?industry=${ind.key}`}
                                    className="bg-white hover:border-slate-400 border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all group shadow-xs"
                                >
                                    <div className="space-y-3">
                                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 group-hover:bg-slate-900 group-hover:text-white flex items-center justify-center transition-colors">
                                            <IconComp size={20} />
                                        </div>
                                        <h3 className="text-sm font-extrabold text-slate-900">{ind.labelAr}</h3>
                                        <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                                            {ind.descriptionAr}
                                        </p>
                                    </div>
                                    <span className="text-[11px] font-bold text-indigo-600 group-hover:text-indigo-700 flex items-center gap-1">
                                        <span>ابدأ بهذا القالب</span>
                                        <ArrowLeft size={12} />
                                    </span>
                                </Link>
                            )
                        })}
                    </div>
                </div>
            </section>

            {/* White-Label Feature Band */}
            <section id="whitelabel" className="py-16 bg-slate-950 text-white">
                <div className="container mx-auto max-w-6xl px-4 grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
                    <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-sky-300 text-xs font-bold">
                            <Palette size={13} />
                            <span>نظامك بهويتك 100%</span>
                        </span>
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-white leading-snug">
                            اسمك، شعارك، ألوانك، وعملتك في كل شاشة وفاتورة
                        </h2>
                        <p className="text-sm text-slate-300 leading-relaxed font-medium">
                            من لوحة «استوديو التخصيص» داخل الإعدادات، يستطيع مدير الشركة تغيير الاسم التجاري ورفع الشعار واختيار اللون الرسمي وتفعيل أو إخفاء أي وحدة خلال ثوانٍ، فتظهر هوية شركتك فوراً على الفواتير المطبوعة ورسائل الواتساب وأذونات الاستلام.
                        </p>
                        <ul className="space-y-2.5 text-xs font-semibold text-slate-300 pt-1">
                            <li className="flex items-center gap-2">
                                <FileCheck2 size={15} className="text-sky-400 shrink-0" />
                                <span>ضغط ذكي تلقائي للشعار للحفاظ على أعلى سرعة للمنصة</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <Globe size={15} className="text-sky-400 shrink-0" />
                                <span>دعم عملات متعددة: ج.س، ر.س، د.إ، ج.م، ر.ق، دولار</span>
                            </li>
                            <li className="flex items-center gap-2">
                                <Lock size={15} className="text-sky-400 shrink-0" />
                                <span>بياناتك لا تُحذف أبداً — وضع القراءة والطباعة عند انتهاء الباقة</span>
                            </li>
                        </ul>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center font-extrabold text-white text-lg">
                                    ر
                                </div>
                                <div>
                                    <div className="text-sm font-bold text-white">شركة الرضا لمواد البناء</div>
                                    <div className="text-[11px] text-emerald-400 font-semibold">الشعار والألوان الخاصة بالمشترك</div>
                                </div>
                            </div>
                            <span className="text-[10px] font-mono bg-slate-800 text-slate-300 px-2.5 py-1 rounded-lg">
                                alrida.nizam-cloud
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-semibold">الفروع النشطة</div>
                                <div className="text-lg font-extrabold text-white font-mono mt-0.5">4 / 5</div>
                            </div>
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-semibold">العملة الأساسية</div>
                                <div className="text-lg font-extrabold text-emerald-400 font-mono mt-0.5">ج.س</div>
                            </div>
                            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-semibold">حالة العزل</div>
                                <div className="text-sm font-extrabold text-sky-400 mt-1">100% خاص</div>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {['المبيعات والباركود', 'المخازن والفروع', 'رقابة بنكك', 'العملات والربح', 'العربات واللوجستيات', 'المرتبات والنثريات'].map(m => (
                                <span
                                    key={m}
                                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-semibold"
                                >
                                    {m}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* Pricing Section */}
            <section id="pricing" className="py-20 bg-slate-50">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-3">
                        <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900">باقات مرنة تناسب حجم عملك</h2>
                        <p className="text-slate-500 text-sm font-medium">
                            ابدأ بتجربة مجانية كاملة لمدة 14 يوماً، ثم اختر الباقة المناسبة مع إمكانية الدفع عبر بنكك / فوري أو التحويل البنكي الدولي.
                        </p>

                        {/* Monthly / Annual Toggle */}
                        <div className="inline-flex items-center bg-white border border-slate-200 p-1 rounded-xl gap-1 mt-2 shadow-xs">
                            <button
                                type="button"
                                onClick={() => setBillingCycle('MONTHLY')}
                                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
                                    billingCycle === 'MONTHLY' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                اشتراك شهري
                            </button>
                            <button
                                type="button"
                                onClick={() => setBillingCycle('ANNUAL')}
                                className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                                    billingCycle === 'ANNUAL' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                <span>اشتراك سنوي</span>
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5 rounded font-bold">
                                    وفر شهرين مجاناً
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
                                    className={`rounded-2xl p-7 flex flex-col justify-between border transition-all relative ${
                                        plan.highlight
                                            ? 'bg-slate-950 text-white border-slate-900 shadow-xl lg:-translate-y-1'
                                            : 'bg-white text-slate-900 border-slate-200 shadow-xs'
                                    }`}
                                >
                                    {plan.badge && (
                                        <div className="absolute -top-3 left-6 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 shadow-xs">
                                            <Crown size={12} />
                                            <span>{plan.badge}</span>
                                        </div>
                                    )}

                                    <div className="space-y-5">
                                        <div>
                                            <h3 className={`text-xl font-extrabold ${plan.highlight ? 'text-white' : 'text-slate-900'}`}>
                                                {plan.nameAr}
                                            </h3>
                                            <p className={`text-xs font-medium mt-1 ${plan.highlight ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {plan.subtitleAr}
                                            </p>
                                        </div>

                                        <div className={`flex items-baseline gap-1.5 border-y py-4 ${plan.highlight ? 'border-slate-800' : 'border-slate-100'}`}>
                                            <span className={`text-4xl font-extrabold font-mono ${plan.highlight ? 'text-white' : 'text-slate-900'}`}>
                                                {price}
                                            </span>
                                            <span className={`text-sm font-bold ${plan.highlight ? 'text-slate-300' : 'text-slate-700'}`}>دولار</span>
                                            <span className={`text-xs font-semibold ${plan.highlight ? 'text-slate-400' : 'text-slate-500'}`}>
                                                / {billingCycle === 'ANNUAL' ? 'سنوياً' : 'شهرياً'}
                                            </span>
                                        </div>

                                        <ul className={`space-y-2.5 text-xs font-semibold ${plan.highlight ? 'text-slate-200' : 'text-slate-700'}`}>
                                            {plan.featuresAr.map((feat, idx) => (
                                                <li key={idx} className="flex items-start gap-2">
                                                    <CheckCircle2
                                                        size={15}
                                                        className={`${plan.highlight ? 'text-emerald-400' : 'text-emerald-600'} shrink-0 mt-0.5`}
                                                    />
                                                    <span>{feat}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="pt-6">
                                        <Link
                                            href={`/register?plan=${plan.key}`}
                                            className={`w-full py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                                                plan.highlight
                                                    ? 'bg-white hover:bg-slate-100 text-slate-900'
                                                    : 'bg-slate-900 hover:bg-slate-800 text-white'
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
            <footer className="border-t border-slate-200 py-8 bg-white">
                <div className="container mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 font-semibold">
                    <div className="flex items-center gap-2">
                        <Layers size={16} className="text-slate-900" />
                        <span>نِظام كلاود (Nizam Cloud ERP) © {new Date().getFullYear()} — جميع الحقوق محفوظة</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <Link href="/register" className="hover:text-slate-900 transition-colors">تسجيل منشأة جديدة</Link>
                        <Link href="/login" className="hover:text-slate-900 transition-colors">دخول المشتركين</Link>
                    </div>
                </div>
            </footer>
        </div>
    )
}
