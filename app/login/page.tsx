'use client'

import { useState } from 'react'
import { Lock, User, ShieldCheck, CheckCircle2 } from 'lucide-react'

export default function LoginPage() {
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setLoading(true)

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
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

    return (
        <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white font-sans" dir="rtl">
            {/* Right Form Column */}
            <div className="lg:col-span-6 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-10">
                <div className="w-full max-w-sm mx-auto space-y-6">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl border border-gray-200 bg-white p-1 flex items-center justify-center shadow-[0_1px_2px_rgba(15,23,42,0.06)] shrink-0">
                            <img
                                src="/malaysi_logo_square.png"
                                alt="المصنع السوداني الماليزي"
                                className="w-full h-full object-contain"
                            />
                        </div>
                        <div>
                            <div className="text-base font-bold text-slate-900">المصنع السوداني الماليزي</div>
                            <p className="text-slate-500 text-xs">نظام الإدارة التنفيذي والفروع المتعددة</p>
                        </div>
                    </div>

                    <div className="space-y-1 pt-2">
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">تسجيل الدخول</h1>
                        <p className="text-xs text-slate-500">
                            أدخل اسم المستخدم وكلمة المرور للوصول إلى لوحة إدارة المصنع والفروع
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

                    <p className="text-center text-slate-400 text-[11px] pt-4 border-t border-gray-100">
                        المصنع السوداني الماليزي © {new Date().getFullYear()} — جميع الحقوق محفوظة
                    </p>
                </div>
            </div>

            {/* Left Calm Architectural Panel */}
            <div className="hidden lg:flex lg:col-span-6 bg-[#f6f8fa] border-r border-gray-200 p-12 flex-col justify-between">
                <div className="space-y-6 max-w-md mx-auto my-auto">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-gray-200 text-blue-700 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <ShieldCheck size={14} />
                        <span>نظام إدارة المصنع، الفروع، والمخازن</span>
                    </div>

                    <h2 className="text-2xl font-bold text-slate-900 leading-snug tracking-tight">
                        إدارة متكاملة لسلسلة الإمداد، العربات، المبيعات، والرقابة المالية
                    </h2>

                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.08)] flex items-center gap-4">
                        <img
                            src="/malaysi_logo_square.png"
                            alt="المصنع السوداني الماليزي"
                            className="w-16 h-16 object-contain rounded-lg border border-gray-100 p-1 shrink-0"
                        />
                        <div className="space-y-1">
                            <div className="text-sm font-bold text-slate-900">المصنع السوداني الماليزي</div>
                            <div className="text-xs text-slate-500">
                                متابعة فورية للمبيعات، الأرباح المحققة وغير المحققة، الإشعارات البنكية، وحركة العربات.
                            </div>
                        </div>
                    </div>

                    <div className="space-y-2.5 text-xs font-medium text-slate-600">
                        {[
                            'رقابة فورية على إشعارات بنكك والتحويلات المباشرة للموردين',
                            'إدارة حركة العربات، النولون، فواتير الوارد المستلم، والإسكراب',
                            'تعدد العملات (جنيه، دولار، درهم) مع تسعير آجل متحرك بسعر السداد',
                            'تحويل مخزني بين الفروع + مرتبات بالدولار والنثريات والرقابة اليومية'
                        ].map(line => (
                            <div key={line} className="flex items-center gap-2">
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                <span>{line}</span>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="text-xs text-slate-400 border-t border-gray-200 pt-5 max-w-md mx-auto w-full flex justify-between">
                    <span>نظام الإدارة التنفيذي</span>
                    <span dir="ltr" className="font-mono">v2.5</span>
                </div>
            </div>
        </div>
    )
}
