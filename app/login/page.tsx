'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Lock, User, Layers, ShieldCheck, PlayCircle, Sparkles, CheckCircle2, ArrowLeft } from 'lucide-react'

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
                <div className="w-full max-w-md mx-auto space-y-6">
                    <div className="flex items-center justify-between">
                        <Link href="/welcome" className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center text-white shadow-xs">
                                <Layers size={20} />
                            </div>
                            <div>
                                <h1 className="text-lg font-extrabold text-slate-900 flex items-center gap-1.5">
                                    <span>نِــظَــام كلاود</span>
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-mono">
                                        Cloud ERP
                                    </span>
                                </h1>
                                <p className="text-slate-500 text-[11px] font-medium">منصة إدارة المصانع والشركات متعددة الفروع</p>
                            </div>
                        </Link>
                        <Link href="/welcome" className="text-xs font-bold text-indigo-600 hover:text-indigo-700">
                            عن المنصة
                        </Link>
                    </div>

                    <div className="space-y-1.5 pt-2">
                        <h2 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
                            <ShieldCheck className="text-indigo-600" size={22} />
                            <span>تسجيل الدخول لحساب منشأتك</span>
                        </h2>
                        <p className="text-xs text-slate-500 font-medium">
                            أدخل بيانات حسابك للوصول إلى لوحة تحكم شركتك وفروعك
                        </p>
                    </div>

                    {error && (
                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center">
                            <p className="text-rose-700 text-xs font-bold">{error}</p>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-slate-700 text-xs font-bold mb-1.5">اسم المستخدم</label>
                            <div className="relative">
                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                    <User size={16} />
                                </div>
                                <input
                                    type="text"
                                    value={username}
                                    onChange={e => setUsername(e.target.value)}
                                    className="w-full pr-10 pl-4 py-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900 font-semibold text-sm transition-colors"
                                    placeholder="أدخل اسم المستخدم..."
                                    required
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-slate-700 text-xs font-bold mb-1.5">كلمة المرور</label>
                            <div className="relative">
                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                    <Lock size={16} />
                                </div>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    className="w-full pr-10 pl-4 py-3 bg-slate-50 focus:bg-white border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-900 font-semibold text-sm transition-colors"
                                    placeholder="••••••••"
                                    required
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-xl shadow-xs transition-colors disabled:opacity-50"
                        >
                            {loading ? 'جاري التحقق والدخول...' : 'دخول للنظام'}
                        </button>
                    </form>

                    <div className="pt-4 border-t border-slate-200 space-y-2.5">
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => performLogin('demo', '123456')}
                            className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
                        >
                            <PlayCircle size={16} className="text-emerald-600" />
                            <span>دخول فوري للحساب التجريبي (demo / 123456)</span>
                        </button>

                        <Link
                            href="/register"
                            className="w-full py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                        >
                            <Sparkles size={15} className="text-indigo-600" />
                            <span>منشأة جديدة؟ أنشئ حسابك مجاناً لمدة 14 يوماً</span>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Left Architectural Showcase Column */}
            <div className="hidden lg:flex lg:col-span-6 bg-slate-950 text-white p-12 flex-col justify-between relative overflow-hidden">
                <div className="space-y-6 max-w-lg my-auto relative z-10">
                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-sky-300 text-xs font-bold">
                        بنية سحابية متعددة الشركات ومعزولة بالكامل
                    </span>
                    <h3 className="text-3xl font-extrabold leading-snug">
                        تحكم كامل في المبيعات، المخازن، العملات، واللوجستيات من مكان واحد
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed font-medium">
                        كل شركة تمتلك بيئة معزولة بالكامل بشعارها وألوانها وفواتيرها، مع رقابة دقيقة على إشعارات بنكك وحساب لحظي للربح المحقق وغير المحقق.
                    </p>
                    <div className="space-y-3 pt-2 text-xs font-semibold text-slate-200">
                        {[
                            'فحص تلقائي لتكرار الإشعارات البنكية (آخر 5 أرقام)',
                            'تحويلات مباشرة من العميل لحساب المورد وخصمها آلياً',
                            'إدارة حركة العربات والنولون والوارد المستلم والإسكراب',
                            'مرتبات بالدولار بسعر أول الشهر + نثريات وحوافز'
                        ].map(line => (
                            <div key={line} className="flex items-center gap-2.5">
                                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                                <span>{line}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 border-t border-slate-800 pt-5">
                    <span>نظام كلاود — Cloud ERP Platform</span>
                    <Link href="/welcome" className="text-white hover:underline flex items-center gap-1 font-bold">
                        <span>استكشف المزايا والباقات</span>
                        <ArrowLeft size={13} />
                    </Link>
                </div>
            </div>
        </div>
    )
}
