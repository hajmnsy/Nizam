'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock, User, Layers, ShieldCheck, PlayCircle, Sparkles } from 'lucide-react'

export default function LoginPage() {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const router = useRouter()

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
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden font-sans" dir="rtl">
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl animate-pulse" />
                <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl animate-pulse" />
            </div>

            <div className="w-full max-w-md relative z-10 animate-fade-in-up">
                <div className="text-center mb-7 space-y-3">
                    <Link href="/welcome" className="inline-block">
                        <div className="mx-auto w-20 h-20 mb-3 rounded-3xl bg-gradient-to-tr from-indigo-600 via-blue-600 to-sky-400 p-0.5 shadow-2xl shadow-indigo-500/30 flex items-center justify-center">
                            <div className="w-full h-full bg-slate-900 rounded-[22px] flex flex-col items-center justify-center">
                                <Layers className="text-sky-400" size={38} strokeWidth={2.5} />
                            </div>
                        </div>
                    </Link>
                    <div>
                        <h1 className="text-3xl font-black text-white tracking-wide flex items-center justify-center gap-2">
                            <span>نِــظَــام كلاود</span>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono">
                                Cloud ERP
                            </span>
                        </h1>
                        <p className="text-slate-400 text-xs font-bold mt-1">
                            منصة إدارة المصانع والشركات متعددة الفروع
                        </p>
                    </div>
                </div>

                <div className="bg-slate-900/90 backdrop-blur-2xl rounded-3xl shadow-2xl border border-slate-800 p-7 space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                            <ShieldCheck className="text-indigo-400" size={19} />
                            <span>تسجيل الدخول لحساب منشأتك</span>
                        </h2>
                        <Link href="/welcome" className="text-[11px] font-bold text-sky-400 hover:underline">
                            عن المنصة
                        </Link>
                    </div>

                    {error && (
                        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-center">
                            <p className="text-rose-300 text-xs font-bold">{error}</p>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-slate-400 text-xs font-bold mb-1.5">اسم المستخدم</label>
                            <div className="relative">
                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500">
                                    <User size={17} />
                                </div>
                                <input
                                    type="text"
                                    value={username}
                                    onChange={e => setUsername(e.target.value)}
                                    className="w-full pr-11 pl-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 font-bold text-sm"
                                    placeholder="أدخل اسم المستخدم..."
                                    required
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-slate-400 text-xs font-bold mb-1.5">كلمة المرور</label>
                            <div className="relative">
                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500">
                                    <Lock size={17} />
                                </div>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    className="w-full pr-11 pl-4 py-3 bg-slate-950/80 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500 font-bold text-sm"
                                    placeholder="••••••••"
                                    required
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full py-3.5 bg-gradient-to-r from-indigo-600 via-blue-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-black text-sm rounded-xl shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
                        >
                            {loading ? 'جاري التحقق والدخول...' : 'دخول للنظام'}
                        </button>
                    </form>

                    <div className="pt-3 border-t border-slate-800 space-y-2.5">
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => performLogin('demo', '123456')}
                            className="w-full py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-black text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
                        >
                            <PlayCircle size={16} />
                            <span>دخول فوري للحساب التجريبي (demo / 123456)</span>
                        </button>

                        <Link
                            href="/register"
                            className="w-full py-2.5 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                        >
                            <Sparkles size={15} className="text-amber-300" />
                            <span>منشأة جديدة؟ أنشئ حسابك مجاناً لمدة 14 يوماً</span>
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    )
}
