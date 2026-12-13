'use client'

import { useState, useEffect } from 'react'
import Navbar from '@/components/Navbar'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    Crown,
    CheckCircle2,
    Clock,
    Building2,
    Users,
    Send,
    Loader2,
    AlertTriangle,
    ShieldCheck,
    CreditCard
} from 'lucide-react'
import type { SaasPlanConfig } from '@/lib/tenant'

export default function BillingPage() {
    const { refreshTenant } = useTenant()
    const [loading, setLoading] = useState(true)
    const [tenant, setTenant] = useState<any>(null)
    const [usage, setUsage] = useState({ branchCount: 0, userCount: 0 })
    const [plans, setPlans] = useState<SaasPlanConfig[]>([])
    const [payments, setPayments] = useState<any[]>([])

    const [selectedPlan, setSelectedPlan] = useState<'BASIC' | 'BUSINESS' | 'ENTERPRISE'>('BUSINESS')
    const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY')
    const [paymentMethod, setPaymentMethod] = useState('BANKK')
    const [bankRef, setBankRef] = useState('')
    const [senderName, setSenderName] = useState('')
    const [amountLocal, setAmountLocal] = useState('')
    const [notes, setNotes] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [feedback, setFeedback] = useState<{ type: '' | 'success' | 'error'; text: string }>({ type: '', text: '' })

    const loadBilling = async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/saas/billing', { cache: 'no-store' })
            const data = await res.json()
            if (res.ok) {
                setTenant(data.tenant)
                setUsage(data.usage || { branchCount: 0, userCount: 0 })
                setPlans(Array.isArray(data.plans) ? data.plans : [])
                setPayments(Array.isArray(data.payments) ? data.payments : [])
                if (data.tenant?.plan && data.tenant.plan !== 'TRIAL') {
                    setSelectedPlan(data.tenant.plan)
                }
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadBilling()
    }, [])

    const activePlanCfg = plans.find(p => p.key === selectedPlan)
    const calculatedUSD = activePlanCfg
        ? billingCycle === 'ANNUAL'
            ? activePlanCfg.annualUSD
            : activePlanCfg.monthlyUSD
        : 0

    const handleSubmitPayment = async (e: React.FormEvent) => {
        e.preventDefault()
        setFeedback({ type: '', text: '' })
        setSubmitting(true)
        try {
            const res = await fetch('/api/saas/billing', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    plan: selectedPlan,
                    billingCycle,
                    paymentMethod,
                    bankRef: bankRef.trim() || null,
                    senderName: senderName.trim() || null,
                    amountLocal: parseFloat(amountLocal || '0') || 0,
                    notes: notes.trim() || null
                })
            })
            const data = await res.json()
            if (!res.ok) {
                setFeedback({ type: 'error', text: data.error || 'تعذر إرسال طلب الاشتراك' })
            } else {
                setBankRef('')
                setNotes('')
                setAmountLocal('')
                setFeedback({
                    type: 'success',
                    text: '✅ تم إرسال إشعار السداد بنجاح! سيقوم فريق المنصة بمراجعته وتفعيل الباقة خلال دقائق.'
                })
                await loadBilling()
                await refreshTenant()
            }
        } catch {
            setFeedback({ type: 'error', text: 'تعذر الاتصال بالخادم' })
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <main className="min-h-screen bg-slate-50 font-sans pb-16">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-6xl space-y-6 animate-fade-in">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black text-slate-800 flex items-center gap-2.5">
                        <Crown className="text-amber-500" size={30} />
                        <span>إدارة الباقة والاشتراك</span>
                    </h1>
                    <p className="text-slate-500 text-sm font-medium mt-1">
                        تابع حالة اشتراك منشأتك، استهلاك الفروع والمستخدمين، وقدّم طلب الترقية أو التجديد بسهولة.
                    </p>
                </div>

                {loading ? (
                    <div className="py-20 flex justify-center">
                        <Loader2 className="animate-spin text-indigo-600" size={40} />
                    </div>
                ) : (
                    <>
                        {/* Current Subscription Summary Card */}
                        {tenant && (
                            <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-xl grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                                <div className="md:col-span-2 space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black">
                                            {tenant.planNameAr}
                                        </span>
                                        <span
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-black ${
                                                tenant.effectiveStatus === 'ACTIVE'
                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                                    : tenant.effectiveStatus === 'TRIAL'
                                                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                            }`}
                                        >
                                            {tenant.effectiveStatus === 'ACTIVE'
                                                ? '✓ اشتراك نشط'
                                                : tenant.effectiveStatus === 'TRIAL'
                                                ? '⏳ فترة تجريبية'
                                                : tenant.effectiveStatus === 'READ_ONLY'
                                                ? '🔒 وضع القراءة فقط'
                                                : '⛔ معلّق'}
                                        </span>
                                    </div>
                                    <h2 className="text-xl font-black">{tenant.name}</h2>
                                    <p className="text-xs text-slate-300 font-bold flex items-center gap-1.5">
                                        <Clock size={14} className="text-amber-300" />
                                        {tenant.expiryDate
                                            ? `متبقي ${tenant.daysLeft} يوم — حتى ${new Date(tenant.expiryDate).toLocaleDateString('ar-SD')}`
                                            : 'اشتراك مفعل'}
                                    </p>
                                </div>

                                <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
                                    <div className="text-[11px] text-slate-300 font-bold flex items-center gap-1.5">
                                        <Building2 size={14} className="text-sky-300" />
                                        <span>الفروع والمخازن</span>
                                    </div>
                                    <div className="text-2xl font-black font-mono mt-1">
                                        {usage.branchCount} <span className="text-sm text-slate-400">/ {tenant.maxBranches}</span>
                                    </div>
                                </div>

                                <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
                                    <div className="text-[11px] text-slate-300 font-bold flex items-center gap-1.5">
                                        <Users size={14} className="text-emerald-300" />
                                        <span>حسابات الموظفين</span>
                                    </div>
                                    <div className="text-2xl font-black font-mono mt-1">
                                        {usage.userCount} <span className="text-sm text-slate-400">/ {tenant.maxUsers}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {!tenant?.isWritable && (
                            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex items-center gap-3 text-rose-900 text-xs font-black">
                                <AlertTriangle size={22} className="text-rose-600 shrink-0" />
                                <span>
                                    حسابك حالياً في وضع القراءة والطباعة فقط — جميع بياناتك وفواتيرك محفوظة بأمان تام. أرسل إشعار التجديد بالأسفل ليتم فتح النظام فور الاعتماد.
                                </span>
                            </div>
                        )}

                        {/* Plan Selector Cards */}
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h3 className="text-base font-black text-slate-800">1) اختر الباقة ودورة الاشتراك:</h3>
                                <div className="inline-flex bg-white border border-slate-200 p-1 rounded-xl gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setBillingCycle('MONTHLY')}
                                        className={`px-4 py-1.5 rounded-lg text-xs font-black ${
                                            billingCycle === 'MONTHLY' ? 'bg-slate-900 text-white' : 'text-slate-600'
                                        }`}
                                    >
                                        شهري
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBillingCycle('ANNUAL')}
                                        className={`px-4 py-1.5 rounded-lg text-xs font-black ${
                                            billingCycle === 'ANNUAL' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                                        }`}
                                    >
                                        سنوي (وفر شهرين مجاناً)
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {plans.map(plan => {
                                    const isSelected = selectedPlan === plan.key
                                    const price = billingCycle === 'ANNUAL' ? plan.annualUSD : plan.monthlyUSD
                                    return (
                                        <button
                                            key={plan.key}
                                            type="button"
                                            onClick={() => setSelectedPlan(plan.key as any)}
                                            className={`text-right p-5 rounded-2xl border-2 transition-all flex flex-col justify-between gap-4 ${
                                                isSelected
                                                    ? 'bg-indigo-50/70 border-indigo-600 shadow-lg'
                                                    : 'bg-white border-slate-200 hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-black text-base text-slate-900">{plan.nameAr}</span>
                                                    {isSelected && <CheckCircle2 size={20} className="text-indigo-600" />}
                                                </div>
                                                <div className="flex items-baseline gap-1">
                                                    <span className="text-3xl font-black font-mono text-slate-900">{price}</span>
                                                    <span className="text-xs font-bold text-slate-600">
                                                        دولار / {billingCycle === 'ANNUAL' ? 'سنة' : 'شهر'}
                                                    </span>
                                                </div>
                                                <ul className="space-y-1.5 text-[11px] font-bold text-slate-700">
                                                    {plan.featuresAr.map((f, i) => (
                                                        <li key={i} className="flex items-start gap-1.5">
                                                            <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                                                            <span>{f}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        {/* Payment Proof Form + History */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <Card className="p-5 bg-white border border-slate-200 rounded-2xl space-y-4">
                                <h3 className="text-sm font-black text-slate-800 flex items-center gap-2 border-b pb-2.5">
                                    <CreditCard size={17} className="text-indigo-600" />
                                    <span>2) إرسال إشعار سداد للتفعيل الفوري</span>
                                </h3>

                                {feedback.text && (
                                    <div
                                        className={`p-3 rounded-xl text-xs font-bold border ${
                                            feedback.type === 'success'
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                                : 'bg-rose-50 border-rose-300 text-rose-800'
                                        }`}
                                    >
                                        {feedback.text}
                                    </div>
                                )}

                                <form onSubmit={handleSubmitPayment} className="space-y-3.5 text-xs">
                                    <div className="bg-slate-900 text-white p-3.5 rounded-xl flex items-center justify-between">
                                        <div>
                                            <div className="text-[10px] text-slate-400 font-bold">الباقة المختارة</div>
                                            <div className="font-black text-sm">
                                                {activePlanCfg?.nameAr} ({billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'})
                                            </div>
                                        </div>
                                        <div className="text-left">
                                            <div className="text-[10px] text-slate-400 font-bold">القيمة المطلوبة</div>
                                            <div className="font-mono font-black text-lg text-amber-300">{calculatedUSD} دولار</div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'BANKK', label: '🏦 بنكك (بنك الخرطوم)' },
                                            { id: 'FAWRY', label: '🏦 فوري (بنك فيصل)' },
                                            { id: 'BANK_TRANSFER', label: '🌍 تحويل بنكي / دولي' },
                                            { id: 'CASH', label: '💵 كاش / وكيل معتمد' }
                                        ].map(m => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setPaymentMethod(m.id)}
                                                className={`py-2.5 px-2 rounded-xl border text-[11px] font-black transition-all ${
                                                    paymentMethod === m.id
                                                        ? 'bg-indigo-600 text-white border-indigo-700'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200'
                                                }`}
                                            >
                                                {m.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">رقم الإشعار / المرجع *</label>
                                            <Input
                                                value={bankRef}
                                                onChange={e => setBankRef(e.target.value)}
                                                placeholder="مثال: 0482193"
                                                required={paymentMethod !== 'CASH'}
                                                className="font-mono font-black"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">اسم المحوّل / المرسل</label>
                                            <Input
                                                value={senderName}
                                                onChange={e => setSenderName(e.target.value)}
                                                placeholder="اسم صاحب الحساب المحول منه"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">المبلغ بالعملة المحلية (اختياري)</label>
                                            <Input
                                                type="number"
                                                value={amountLocal}
                                                onChange={e => setAmountLocal(e.target.value)}
                                                placeholder="مثال: 225000"
                                                className="font-mono font-bold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">ملاحظات إضافية</label>
                                            <Input
                                                value={notes}
                                                onChange={e => setNotes(e.target.value)}
                                                placeholder="أي تفاصيل للتأكيد..."
                                            />
                                        </div>
                                    </div>

                                    <Button
                                        type="submit"
                                        disabled={submitting}
                                        className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2"
                                    >
                                        <Send size={15} />
                                        <span>{submitting ? 'جاري الإرسال...' : 'إرسال طلب التفعيل ومراجعة الإشعار'}</span>
                                    </Button>
                                </form>
                            </Card>

                            {/* Payment History */}
                            <Card className="p-5 bg-white border border-slate-200 rounded-2xl space-y-3">
                                <h3 className="text-sm font-black text-slate-800 flex items-center gap-2 border-b pb-2.5">
                                    <ShieldCheck size={17} className="text-emerald-600" />
                                    <span>سجل طلبات وفواتير الاشتراك ({payments.length})</span>
                                </h3>

                                {payments.length === 0 ? (
                                    <div className="py-12 text-center text-xs font-bold text-slate-400">
                                        لا توجد طلبات دفع مسجلة حتى الآن.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
                                        {payments.map(p => (
                                            <div key={p.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs">
                                                <div>
                                                    <div className="font-black text-slate-900">
                                                        {p.plan} ({p.billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'}) — <span className="font-mono">{p.amountUSD} دولار</span>
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 font-bold mt-0.5">
                                                        {p.paymentMethod} {p.bankRef ? `• إشعار #${p.bankRef}` : ''} • {new Date(p.createdAt).toLocaleDateString('ar-SD')}
                                                    </div>
                                                </div>
                                                <span
                                                    className={`px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${
                                                        p.status === 'APPROVED'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : p.status === 'REJECTED'
                                                            ? 'bg-rose-100 text-rose-800'
                                                            : 'bg-amber-100 text-amber-900'
                                                    }`}
                                                >
                                                    {p.status === 'APPROVED' ? '✓ معتمد' : p.status === 'REJECTED' ? '✕ مرفوض' : '⏳ قيد المراجعة'}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>
                        </div>
                    </>
                )}
            </div>
        </main>
    )
}
