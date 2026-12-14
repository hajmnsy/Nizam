'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Lock, User, Layers, PlayCircle, CheckCircle2, ArrowLeft, TrendingUp, ShieldCheck } from 'lucide-react'

export default function LoginPage() {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const performLogin = async (u: string, p: string) => {
        setError('')
        setLoading(true)
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: u, password: p })
            })
            const data = await res.json()
            if (!res.ok) {
                setError(data.error || 'اسم المستخدم أو كلمة المرور غير صحيحة')
                return
            }
            if (data?.user?.role === 'WAREHOUSE') {
                window.location.href = '/warehouse'
            } else {
                window.location.href = '/'
            }
        } catch {
            setError('خطأ في الاتصال بالخادم')
        } finally {
            setLoading(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        await performLogin(username, password)
    }

    return (
        <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white font-sans" dir="rtl">
            {/* Right Form Column */}
            <div className="lg:col-span-6 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-10">
                <div className="w-full max-w-sm mx-auto space-y-6">
                    <div className="flex items-center justify-between">
                        <Link href="/welcome" className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg bg-blue-700 flex items-center justify-center text-white shadow-[0_1px_2px_rgba(29,78,216,0.25)]">
                                <Layers size={18} />
                            </div>
                            <div>
                                <div className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                                    <span>نظام كلاود</span>
                                    <span dir="ltr" className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80 font-mono">
                                        Cloud ERP
                                    </span>
                                </div>
                                <p className="text-slate-500 text-[11px]">إدارة المصانع والشركات متعددة الفروع</p>
                            </div>
                        </Link>
                        <Link href="/welcome" className="text-xs font-semibold text-blue-700 hover:text-blue-800">
                            عن المنصة
                        </Link>
                    </div>

                    <div className="space-y-1 pt-2">
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                            تسجيل الدخول
                        </h1>
                        <p className="text-xs text-slate-500">
                            أدخل بيانات حسابك للوصول إلى مساحة عمل منشأتك
                        </p>
                    </div>

                    {error && (
                        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-center">
                            <p className="text-rose-700 text-xs font-semibold">{error}</p>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-slate-700 text-xs font-semibold mb-1.5">اسم المستخدم</label>
                            <div className="relative">
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                                    <User size={15} />
                                </div>
                                <input
                                    type="text"
                                    value={username}
                                    onChange={e => setUsername(e.target.value)}
                                    className="w-full pr-9 pl-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 font-medium text-sm transition-all"
                                    placeholder="أدخل اسم المستخدم..."
                                    required
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-slate-700 text-xs font-semibold mb-1.5">كلمة المرور</label>
                            <div className="relative">
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                                    <Lock size={15} />
                                </div>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    className="w-full pr-9 pl-3.5 py-2.5 bg-white border border-gray-200 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 font-medium text-sm transition-all"
                                    placeholder="••••••••"
                                    required
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm rounded-lg shadow-[0_1px_2px_rgba(29,78,216,0.25)] transition-colors disabled:opacity-50"
                        >
                            {loading ? 'جاري التحقق والدخول...' : 'دخول للنظام'}
                        </button>
                    </form>

                    <div className="pt-4 border-t border-gray-200 space-y-2.5">
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => performLogin('demo', '123456')}
                            className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 text-emerald-800 font-semibold text-xs rounded-lg flex items-center justify-center gap-2 transition-colors"
                        >
                            <PlayCircle size={15} className="text-emerald-600" />
                            <span>دخول فوري للحساب التجريبي</span>
                            <span dir="ltr" className="font-mono text-[11px] opacity-80">(demo / 123456)</span>
                        </button>

                        <Link
                            href="/register"
                            className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 border border-gray-200 text-slate-700 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                        >
                            <span>منشأة جديدة؟ ابدأ تجربة مجانية لمدة 14 يوماً</span>
                            <ArrowLeft size={13} className="text-blue-700" />
                        </Link>
                    </div>
                </div>
            </div>

            {/* Left Calm Architectural Showcase Panel (Stripe/Mercury Style — crisp light surface, no black slab) */}
            <div className="hidden lg:flex lg:col-span-6 bg-[#f6f8fa] border-r border-gray-200 p-12 flex-col justify-between">
                <div className="space-y-6 max-w-md mx-auto my-auto">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200 text-blue-700 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <ShieldCheck size={14} />
                        <span>بنية سحابية متعددة المنشآت ومعزولة بالكامل</span>
                    </div>

                    <h2 className="text-2xl font-bold text-slate-900 leading-snug tracking-tight">
                        رؤية مالية واضحة للمبيعات، المخازن، واللوجستيات في لحظة واحدة
                    </h2>

                    {/* Mini Live Executive Metric Preview Card */}
                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)] space-y-4">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <div>
                                <div className="text-[11px] text-slate-500">صافي الربح الشهري المحقق</div>
                                <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                                    11,420,000 <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                                </div>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
                                <TrendingUp size={13} />
                                <span>+24.8%</span>
                            </span>
                        </div>
                        <svg viewBox="0 0 320 64" className="w-full h-14">
                            <defs>
                                <linearGradient id="loginPreviewGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.16" />
                                    <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.01" />
                                </linearGradient>
                            </defs>
                            <path
                                d="M 4 50 C 40 42, 68 30, 102 34 C 136 38, 166 18, 204 22 C 242 26, 276 8, 316 10 L 316 62 L 4 62 Z"
                                fill="url(#loginPreviewGrad)"
                            />
                            <path
                                d="M 4 50 C 40 42, 68 30, 102 34 C 136 38, 166 18, 204 22 C 242 26, 276 8, 316 10"
                                fill="none"
                                stroke="#1d4ed8"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                            />
                        </svg>
                    </div>

                    <div className="space-y-2.5 text-xs font-medium text-slate-600">
                        {[
                            'فحص تلقائي لتكرار الإشعارات البنكية (آخر 5 أرقام)',
                            'توجيه تحويل العميل مباشرة لحساب المورد وخصمه آلياً',
                            'تتبع العربات والنولون وفواتير الوارد المستلم والإسكراب',
                            'مرتبات بالدولار بسعر أول الشهر مع بند النثريات والحوافز'
                        ].map(line => (
                            <div key={line} className="flex items-center gap-2">
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                <span>{line}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 border-t border-gray-200 pt-5 max-w-md mx-auto w-full">
                    <span>نظام كلاود — Cloud ERP</span>
                    <Link href="/welcome" className="text-blue-700 hover:underline flex items-center gap-1 font-semibold">
                        <span>استكشف المزايا والباقات</span>
                        <ArrowLeft size={13} />
                    </Link>
                </div>
            </div>
        </div>
    )
}
