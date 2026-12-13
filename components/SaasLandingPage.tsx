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
    Sparkles,
    ArrowLeft,
    Palette,
    BarChart3,
    FileCheck2,
    Lock,
    PlayCircle,
    Crown,
    Globe
} from 'lucide-react'
import { INDUSTRY_PRESETS, SAAS_PLANS } from '@/lib/tenant'

export default function SaasLandingPage() {
    const router = useRouter()
    const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY')
    const [demoLoading, setDemoLoading] = useState(false)

    const paidPlans = [SAAS_PLANS.BASIC, SAAS_PLANS.BUSINESS, SAAS_PLANS.ENTERPRISE]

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
        <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white" dir="rtl">
            {/* Sticky Top Bar */}
            <header className="sticky top-0 z-40 bg-slate-950/85 backdrop-blur-xl border-b border-slate-800/80">
                <div className="container mx-auto max-w-7xl px-4 h-16 flex items-center justify-between gap-4">
                    <Link href="/welcome" className="flex items-center gap-2.5 group">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-sky-400 p-0.5 shadow-lg shadow-indigo-600/30">
                            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                                <Layers className="text-sky-400" size={22} />
                            </div>
                        </div>
                        <div>
                            <div className="font-black text-base text-white tracking-wide flex items-center gap-1.5">
                                <span>نِــظَــام كلاود</span>
                                <span className="text-[10px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-1.5 py-0.5 rounded-full">
                                    SaaS ERP
                                </span>
                            </div>
                            <div className="text-[10px] text-slate-400 font-bold">
                                منصة إدارة المصانع والشركات متعددة الفروع
                            </div>
                        </div>
                    </Link>

                    <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-slate-300">
                        <a href="#features" className="hover:text-white transition-colors">المزايا الفريدة</a>
                        <a href="#industries" className="hover:text-white transition-colors">الأنشطة المدعومة</a>
                        <a href="#whitelabel" className="hover:text-white transition-colors">تخصيص الهوية</a>
                        <a href="#pricing" className="hover:text-white transition-colors">الباقات والأسعار</a>
                    </nav>

                    <div className="flex items-center gap-2">
                        <Link
                            href="/login"
                            className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-200 hover:text-white hover:bg-slate-800 transition-colors border border-slate-800"
                        >
                            تسجيل الدخول
                        </Link>
                        <Link
                            href="/register"
                            className="px-4 py-2 rounded-xl text-xs font-black bg-gradient-to-l from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white shadow-lg shadow-indigo-600/25 transition-all"
                        >
                            ابدأ تجربتك المجانية
                        </Link>
                    </div>
                </div>
            </header>

            {/* Hero Section */}
            <section className="relative overflow-hidden pt-16 pb-20 md:pt-24 md:pb-28">
                <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute -top-24 right-1/4 w-[500px] h-[500px] bg-indigo-600/20 rounded-full blur-3xl" />
                    <div className="absolute bottom-0 left-1/4 w-[450px] h-[450px] bg-sky-500/15 rounded-full blur-3xl" />
                </div>

                <div className="container mx-auto max-w-6xl px-4 relative z-10 text-center space-y-6">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 text-xs font-black">
                        <Sparkles size={14} className="text-amber-300" />
                        <span>نظام ERP متكامل بشعارك وهويتك الخاصة — جاهز للعمل خلال 60 ثانية</span>
                    </div>

                    <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white leading-tight max-w-4xl mx-auto">
                        أدِر مصنعك، مخازنك، فروعك، وعرباتك
                        <span className="block mt-2 bg-gradient-to-l from-sky-400 via-indigo-400 to-emerald-400 bg-clip-text text-transparent">
                            منصة واحدة متعددة العملات بهوية شركتك
                        </span>
                    </h1>

                    <p className="text-slate-300 text-sm sm:text-base md:text-lg max-w-3xl mx-auto leading-relaxed font-medium">
                        مُصمّم خصيصاً لواقع المصانع، تجار الحديد ومواد البناء، وشركات الجملة والتوزيع في السودان والمنطقة:
                        تذبذب العملات والربح غير المحقق، رقابة إشعارات بنكك، التحويل المباشر للموردين، اللوجستيات والميزان والإسكراب، والمرتبات بالدولار.
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <Link
                            href="/register"
                            className="px-7 py-4 rounded-2xl bg-gradient-to-l from-indigo-600 via-blue-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-black text-sm sm:text-base shadow-2xl shadow-indigo-600/30 flex items-center gap-2 transition-all active:scale-[0.98]"
                        >
                            <span>أنشئ نظامك الآن مجاناً (14 يوماً)</span>
                            <ArrowLeft size={18} />
                        </Link>

                        <button
                            type="button"
                            onClick={handleInstantDemo}
                            disabled={demoLoading}
                            className="px-6 py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-black text-sm sm:text-base flex items-center gap-2 transition-all"
                        >
                            <PlayCircle size={19} className="text-emerald-400" />
                            <span>{demoLoading ? 'جاري فتح الحساب التجريبي...' : 'معاينة حيّة فورية (حساب تجريبي)'}</span>
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-4 text-xs font-bold text-slate-400">
                        <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> بدون بطاقة ائتمان للتجربة</span>
                        <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> عزل تام لبيانات كل شركة</span>
                        <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> دعم الدفع عبر بنكك / فوري / تحويل دولي</span>
                        <span className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> نسخة احتياطية بضغطة زر في أي وقت</span>
                    </div>
                </div>
            </section>

            {/* 6 Rare Killer Features */}
            <section id="features" className="py-16 bg-slate-900/60 border-y border-slate-800/80">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <h2 className="text-2xl sm:text-3xl font-black text-white">
                            مزايا عملية لن تجدها في الأنظمة التقليدية
                        </h2>
                        <p className="text-slate-400 text-sm font-medium">
                            كل تفصيلة مبنية من واقع العمل الميداني اليومي لإغلاق ثغرات الخسارة والاحتيال وفروقات العملة.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {[
                            {
                                icon: Coins,
                                color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                                title: 'تعدد العملات والربح المحقق وغير المحقق',
                                desc: 'تعامل بالجنيه والدولار والدرهم والريال، مع خيار البيع الآجل المتحرك بسعر يوم السداد وحساب فوري للربح المحقق والربح غير المحقق وفروقات الصرف.'
                            },
                            {
                                icon: ShieldCheck,
                                color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                                title: 'رقابة إشعارات بنكك وتوريد الموردين',
                                desc: 'فحص تلقائي لآخر 5 أرقام من إشعار التحويل البنكي لمنع استخدام نفس الإشعار مرتين، مع دعم تعدد الإشعارات وتوجيه تحويل الزبون مباشرةً لحساب موردك.'
                            },
                            {
                                icon: Truck,
                                color: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
                                title: 'اللوجستيات، الوارد المستلم، والإسكراب',
                                desc: 'تتبع تحرك العربات والنولون والوقود والميزان وإذن الدخول والنثرية، ثم مطابقة فاتورة الوارد المستلم مع المشتريات وفصل الإسكراب وحساب تكلفة الطن.'
                            },
                            {
                                icon: Palette,
                                color: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
                                title: 'تخصيص كامل بهوية نشاطك (White-Label)',
                                desc: 'غيّر اسم الشركة، ارفع شعارك، اختر ألوانك وعملتك الأساسية، وفعّل أو أخفِ الوحدات حسب حجم نشاطك لتظهر هويتك على كل فاتورة A4 ورسالة واتساب.'
                            },
                            {
                                icon: Building2,
                                color: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
                                title: 'فروع متعددة + تحويل مخزني + باركود',
                                desc: 'تحويل البضاعة بين المخازن مع قيد أجرة السائق الخارجي تحت العتالة والترحيل، وتسليم الفواتير بالباركود مع إمكانية صرف العميل من أي فرع متاح.'
                            },
                            {
                                icon: BarChart3,
                                color: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
                                title: 'مرتبات بالدولار + رقابة وتقفيل يومي',
                                desc: 'حساب المرتبات بالدولار بسعر أول الشهر، صرف الأوفرتايم والحوافز تحت النثريات دون خصم من الراتب، تقفيل الوردية، الشيكات، والجرد الفعلي.'
                            }
                        ].map((f, i) => (
                            <div
                                key={i}
                                className="bg-slate-950/80 border border-slate-800 hover:border-indigo-500/40 rounded-2xl p-6 space-y-3 transition-all"
                            >
                                <div className={`w-12 h-12 rounded-xl border flex items-center justify-center ${f.color}`}>
                                    <f.icon size={24} />
                                </div>
                                <h3 className="text-base font-black text-white">{f.title}</h3>
                                <p className="text-xs text-slate-400 leading-relaxed font-medium">{f.desc}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Industry Presets */}
            <section id="industries" className="py-16">
                <div className="container mx-auto max-w-7xl px-4 space-y-8">
                    <div className="text-center max-w-2xl mx-auto space-y-2">
                        <h2 className="text-2xl sm:text-3xl font-black text-white">قوالب جاهزة لكل نشاط تجاري وصناعي</h2>
                        <p className="text-slate-400 text-sm font-medium">
                            اختر طبيعة نشاطك عند التسجيل ليقوم النظام بتهيئة التصنيفات والوحدات المناسبة لك تلقائياً.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                        {Object.values(INDUSTRY_PRESETS).map(ind => (
                            <Link
                                key={ind.key}
                                href={`/register?industry=${ind.key}`}
                                className="bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/50 rounded-2xl p-5 flex flex-col justify-between gap-3 transition-all group"
                            >
                                <div className="space-y-2">
                                    <div className="text-3xl">{ind.emoji}</div>
                                    <h3 className="text-sm font-black text-white group-hover:text-sky-300 transition-colors">
                                        {ind.labelAr}
                                    </h3>
                                    <p className="text-[11px] text-slate-400 leading-relaxed font-medium">
                                        {ind.descriptionAr}
                                    </p>
                                </div>
                                <span className="text-[11px] font-black text-indigo-400 flex items-center gap-1">
                                    <span>ابدأ بهذا القالب</span>
                                    <ArrowLeft size={12} />
                                </span>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            {/* White-Label Preview Band */}
            <section id="whitelabel" className="py-14 bg-gradient-to-l from-indigo-950/70 via-slate-900 to-slate-950 border-y border-slate-800">
                <div className="container mx-auto max-w-6xl px-4 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                    <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-black">
                            <Palette size={13} />
                            <span>نظامك بهويتك 100%</span>
                        </span>
                        <h2 className="text-2xl sm:text-3xl font-black text-white leading-snug">
                            اسمك، شعارك، ألوانك، وعملتك في كل شاشة وفاتورة
                        </h2>
                        <p className="text-sm text-slate-300 leading-relaxed font-medium">
                            من لوحة «استوديو التخصيص» داخل الإعدادات، يستطيع مدير الشركة تغيير الاسم التجاري ورفع الشعار واختيار اللون الرسمي وتفعيل أو إخفاء أي وحدة خلال ثوانٍ، فتظهر هوية شركتك فوراً على الفواتير المطبوعة ورسائل الواتساب وأذونات الاستلام.
                        </p>
                        <ul className="space-y-2 text-xs font-bold text-slate-300">
                            <li className="flex items-center gap-2"><FileCheck2 size={15} className="text-sky-400" /> ضغط ذكي تلقائي للشعار للحفاظ على أعلى سرعة للمنصة</li>
                            <li className="flex items-center gap-2"><Globe size={15} className="text-sky-400" /> دعم عملات متعددة: ج.س، ر.س، د.إ، ج.م، ر.ق، دولار</li>
                            <li className="flex items-center gap-2"><Lock size={15} className="text-sky-400" /> بياناتك لا تُحذف أبداً — وضع القراءة والطباعة عند انتهاء الباقة</li>
                        </ul>
                    </div>

                    <div className="bg-slate-950 border border-slate-700 rounded-3xl p-6 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                            <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center font-black text-white text-lg">
                                    ش
                                </div>
                                <div>
                                    <div className="text-sm font-black text-white">شركة الرضا لمواد البناء</div>
                                    <div className="text-[10px] text-emerald-400 font-bold">الشعار والألوان الخاصة بالمشترك</div>
                                </div>
                            </div>
                            <span className="text-[10px] font-mono bg-slate-800 text-slate-300 px-2 py-1 rounded-lg">
                                alrida.nizam-cloud
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-bold">الفروع النشطة</div>
                                <div className="text-lg font-black text-white font-mono mt-0.5">4 / 5</div>
                            </div>
                            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-bold">العملة الأساسية</div>
                                <div className="text-lg font-black text-emerald-400 font-mono mt-0.5">ج.س</div>
                            </div>
                            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                                <div className="text-[10px] text-slate-400 font-bold">حالة العزل</div>
                                <div className="text-sm font-black text-sky-400 mt-1">100% خاص</div>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {['المبيعات والباركود', 'المخازن والفروع', 'رقابة بنكك', 'العملات والربح', 'العربات واللوجستيات', 'المرتبات والنثريات'].map(m => (
                                <span key={m} className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-[10px] font-bold">
                                    ✓ {m}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* Pricing Section */}
            <section id="pricing" className="py-20">
                <div className="container mx-auto max-w-7xl px-4 space-y-10">
                    <div className="text-center max-w-2xl mx-auto space-y-3">
                        <h2 className="text-2xl sm:text-4xl font-black text-white">باقات مرنة تناسب حجم عملك</h2>
                        <p className="text-slate-400 text-sm font-medium">
                            ابدأ بتجربة مجانية كاملة لمدة 14 يوماً، ثم اختر الباقة المناسبة مع إمكانية الدفع عبر بنكك / فوري أو التحويل البنكي الدولي.
                        </p>

                        {/* Monthly / Annual Toggle */}
                        <div className="inline-flex items-center bg-slate-900 border border-slate-800 p-1.5 rounded-2xl gap-1 mt-2">
                            <button
                                type="button"
                                onClick={() => setBillingCycle('MONTHLY')}
                                className={`px-5 py-2 rounded-xl text-xs font-black transition-all ${
                                    billingCycle === 'MONTHLY' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                اشتراك شهري
                            </button>
                            <button
                                type="button"
                                onClick={() => setBillingCycle('ANNUAL')}
                                className={`px-5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                                    billingCycle === 'ANNUAL' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                <span>اشتراك سنوي</span>
                                <span className="bg-amber-400 text-slate-950 text-[10px] px-1.5 py-0.5 rounded-md font-black">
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
                                    className={`rounded-3xl p-7 flex flex-col justify-between border transition-all relative ${
                                        plan.highlight
                                            ? 'bg-gradient-to-b from-indigo-950/90 to-slate-900 border-indigo-500 shadow-2xl shadow-indigo-600/20 scale-[1.01]'
                                            : 'bg-slate-900/80 border-slate-800'
                                    }`}
                                >
                                    {plan.badge && (
                                        <div className="absolute -top-3 left-6 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black flex items-center gap-1 shadow">
                                            <Crown size={12} />
                                            <span>{plan.badge}</span>
                                        </div>
                                    )}

                                    <div className="space-y-5">
                                        <div>
                                            <h3 className="text-xl font-black text-white">{plan.nameAr}</h3>
                                            <p className="text-xs text-slate-400 font-medium mt-1">{plan.subtitleAr}</p>
                                        </div>

                                        <div className="flex items-baseline gap-1.5 border-y border-slate-800 py-4">
                                            <span className="text-4xl font-black font-mono text-white">{price}</span>
                                            <span className="text-sm font-bold text-slate-300">دولار</span>
                                            <span className="text-xs text-slate-400 font-bold">
                                                / {billingCycle === 'ANNUAL' ? 'سنوياً' : 'شهرياً'}
                                            </span>
                                        </div>

                                        <ul className="space-y-2.5 text-xs font-bold text-slate-200">
                                            {plan.featuresAr.map((feat, idx) => (
                                                <li key={idx} className="flex items-start gap-2">
                                                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                                                    <span>{feat}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>

                                    <div className="pt-6">
                                        <Link
                                            href={`/register?plan=${plan.key}`}
                                            className={`w-full py-3.5 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all ${
                                                plan.highlight
                                                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30'
                                                    : 'bg-slate-800 hover:bg-slate-700 text-white'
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
            <footer className="border-t border-slate-800 py-8 bg-slate-950">
                <div className="container mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 font-bold">
                    <div className="flex items-center gap-2">
                        <Layers size={16} className="text-indigo-400" />
                        <span>نِظام كلاود (Nizam Cloud ERP) © {new Date().getFullYear()} — جميع الحقوق محفوظة</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <Link href="/register" className="hover:text-white transition-colors">تسجيل منشأة جديدة</Link>
                        <Link href="/login" className="hover:text-white transition-colors">دخول المشتركين</Link>
                    </div>
                </div>
            </footer>
        </div>
    )
}
