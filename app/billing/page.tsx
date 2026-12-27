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
    CreditCard,
    Landmark,
    Globe,
    Banknote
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
                    text: 'تم إرسال إشعار السداد بنجاح. سيقوم فريق المنصة بمراجعته وتفعيل الباقة خلال دقائق.'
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

    const branchPct = tenant?.maxBranches ? Math.min(100, Math.round((usage.branchCount / tenant.maxBranches) * 100)) : 0
    const userPct = tenant?.maxUsers ? Math.min(100, Math.round((usage.userCount / tenant.maxUsers) * 100)) : 0

    return (
        <main className="min-h-screen bg-[#f6f8fa] font-sans pb-16">
            <Navbar />

            <div className="container mx-auto p-4 md:p-6 max-w-6xl space-y-6 animate-fade-in">
                {/* Clean Page Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                            <Crown className="text-blue-700" size={22} />
                            <span>إدارة الباقة والاشتراك</span>
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-1">
                            تابع حالة اشتراك منشأتك، حدود الفروع والموظفين، وقدّم طلب الترقية أو التجديد.
                        </p>
                    </div>
                </div>

                {loading ? (
                    <div className="py-20 flex justify-center">
                        <Loader2 className="animate-spin text-blue-700" size={32} />
                    </div>
                ) : (
                    <>
                        {/* Current Subscription Summary Card — Clean White Architectural Layout */}
                        {tenant && (
                            <Card variant="enterprise" className="p-5 sm:p-6 border-t-2 border-t-blue-700">
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-5 items-center">
                                    <div className="md:col-span-2 space-y-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-semibold">
                                                {tenant.planNameAr}
                                            </span>
                                            <span
                                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                                                    tenant.effectiveStatus === 'ACTIVE'
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : tenant.effectiveStatus === 'TRIAL'
                                                        ? 'bg-sky-50 text-sky-700 border-sky-200'
                                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                                }`}
                                            >
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                        tenant.effectiveStatus === 'ACTIVE'
                                                            ? 'bg-emerald-500'
                                                            : tenant.effectiveStatus === 'TRIAL'
                                                            ? 'bg-sky-500'
                                                            : 'bg-rose-500'
                                                    }`}
                                                />
                                                {tenant.effectiveStatus === 'ACTIVE'
                                                    ? 'اشتراك نشط'
                                                    : tenant.effectiveStatus === 'TRIAL'
                                                    ? 'فترة تجريبية'
                                                    : tenant.effectiveStatus === 'READ_ONLY'
                                                    ? 'وضع القراءة فقط'
                                                    : 'معلّق'}
                                            </span>
                                        </div>
                                        <h2 className="text-lg font-bold text-slate-900">{tenant.name}</h2>
                                        <p className="text-xs text-slate-500 flex items-center gap-1.5">
                                            <Clock size={13} className="text-slate-400" />
                                            {tenant.expiryDate
                                                ? `متبقي ${tenant.daysLeft} يوم — حتى ${new Date(tenant.expiryDate).toLocaleDateString('ar-SD')}`
                                                : 'اشتراك مفعل'}
                                        </p>
                                        <div className="flex flex-wrap gap-1.5 pt-1">
                                            {tenant.enabledModules?.accounting && (
                                                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold">
                                                    المحاسبة والقوائم FI/CO
                                                </span>
                                            )}
                                            {tenant.enabledModules?.payroll && (
                                                <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200/80 text-[10px] font-bold">
                                                    الموارد البشرية HCM
                                                </span>
                                            )}
                                            {tenant.enabledModules?.approvals && (
                                                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/80 text-[10px] font-bold">
                                                    الاعتمادات وسقف الائتمان FD32
                                                </span>
                                            )}
                                            {tenant.enabledModules?.manufacturing && (
                                                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 text-[10px] font-bold">
                                                    التصنيع وأوامر الإنتاج PP/BOM
                                                </span>
                                            )}
                                            {tenant.enabledModules?.logistics && (
                                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                                    العربات والوارد والإسكراب
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="bg-gray-50/90 rounded-lg p-3.5 border border-gray-200/80 space-y-2">
                                        <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between">
                                            <span className="flex items-center gap-1.5">
                                                <Building2 size={13} className="text-blue-700" />
                                                <span>الفروع والمخازن</span>
                                            </span>
                                            <span className="font-mono font-semibold text-slate-900">
                                                {usage.branchCount} / {tenant.maxBranches}
                                            </span>
                                        </div>
                                        <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                            <div className="h-full bg-blue-700 rounded-full" style={{ width: `${branchPct}%` }} />
                                        </div>
                                    </div>

                                    <div className="bg-gray-50/90 rounded-lg p-3.5 border border-gray-200/80 space-y-2">
                                        <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between">
                                            <span className="flex items-center gap-1.5">
                                                <Users size={13} className="text-emerald-600" />
                                                <span>حسابات الموظفين</span>
                                            </span>
                                            <span className="font-mono font-semibold text-slate-900">
                                                {usage.userCount} / {tenant.maxUsers}
                                            </span>
                                        </div>
                                        <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                            <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${userPct}%` }} />
                                        </div>
                                    </div>
                                </div>
                            </Card>
                        )}

                        {!tenant?.isWritable && (
                            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center gap-3 text-rose-900 text-xs font-medium">
                                <AlertTriangle size={18} className="text-rose-600 shrink-0" />
                                <span>
                                    حسابك حالياً في وضع القراءة والطباعة فقط — جميع بياناتك وفواتيرك محفوظة بأمان. أرسل إشعار التجديد بالأسفل ليتم تفعيل النظام فور الاعتماد.
                                </span>
                            </div>
                        )}

                        {/* Plan Selector Cards */}
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <h3 className="text-sm font-bold text-slate-900">1. اختر الباقة ودورة الاشتراك</h3>
                                <div className="inline-flex bg-white border border-gray-200 p-1 rounded-lg gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setBillingCycle('MONTHLY')}
                                        className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                            billingCycle === 'MONTHLY' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        شهري
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBillingCycle('ANNUAL')}
                                        className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                                            billingCycle === 'ANNUAL' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        سنوي (وفر شهرين)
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
                                            className={`text-right p-5 rounded-xl border transition-all flex flex-col justify-between gap-4 bg-white ${
                                                isSelected
                                                    ? 'border-blue-700 ring-2 ring-blue-700/15 shadow-sm'
                                                    : 'border-gray-200 hover:border-gray-300'
                                            }`}
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-bold text-base text-slate-900">{plan.nameAr}</span>
                                                    {isSelected && <CheckCircle2 size={18} className="text-blue-700" />}
                                                </div>
                                                <div className="flex items-baseline gap-1.5 border-y border-gray-100 py-3">
                                                    <span className="text-3xl font-bold font-mono text-slate-900">{price}</span>
                                                    <span className="text-xs font-medium text-slate-500">
                                                        دولار / {billingCycle === 'ANNUAL' ? 'سنة' : 'شهر'}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-1">
                                                    {plan.entitledModules?.bankReceipts && (
                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-bold">
                                                            رقابة بنكك
                                                        </span>
                                                    )}
                                                    {plan.entitledModules?.payroll && (
                                                        <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200/70 text-[10px] font-bold">
                                                            HCM
                                                        </span>
                                                    )}
                                                    {plan.entitledModules?.approvals && (
                                                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 text-[10px] font-bold">
                                                            FD32
                                                        </span>
                                                    )}
                                                    {plan.entitledModules?.accounting && (
                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[10px] font-bold">
                                                            FI/CO
                                                        </span>
                                                    )}
                                                    {plan.entitledModules?.manufacturing && (
                                                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/70 text-[10px] font-bold">
                                                            PP/BOM
                                                        </span>
                                                    )}
                                                    {plan.entitledModules?.logistics && (
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                                                            اللوجستيات والإسكراب
                                                        </span>
                                                    )}
                                                </div>
                                                <ul className="space-y-2 text-xs text-slate-600">
                                                    {plan.featuresAr.map((f, i) => (
                                                        <li key={i} className="flex items-start gap-2">
                                                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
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
                            <Card variant="enterprise" className="p-5 space-y-4">
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <CreditCard size={16} className="text-blue-700" />
                                    <span>2. إرسال إشعار سداد للتفعيل</span>
                                </h3>

                                {feedback.text && (
                                    <div
                                        className={`p-3 rounded-lg text-xs font-medium border ${
                                            feedback.type === 'success'
                                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                                : 'bg-rose-50 border-rose-200 text-rose-800'
                                        }`}
                                    >
                                        {feedback.text}
                                    </div>
                                )}

                                <form onSubmit={handleSubmitPayment} className="space-y-3.5 text-xs">
                                    <div className="bg-blue-50/70 border border-blue-200/80 p-3.5 rounded-lg flex items-center justify-between">
                                        <div>
                                            <div className="text-[11px] text-slate-500 font-medium">الباقة المختارة</div>
                                            <div className="font-bold text-sm text-slate-900 mt-0.5">
                                                {activePlanCfg?.nameAr} ({billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'})
                                            </div>
                                        </div>
                                        <div className="text-left">
                                            <div className="text-[11px] text-slate-500 font-medium">القيمة المطلوبة</div>
                                            <div className="font-mono font-bold text-lg text-blue-700">{calculatedUSD} دولار</div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'BANKK', label: 'بنكك (بنك الخرطوم)', icon: Landmark },
                                            { id: 'FAWRY', label: 'فوري (بنك فيصل)', icon: Landmark },
                                            { id: 'BANK_TRANSFER', label: 'تحويل بنكي دولي', icon: Globe },
                                            { id: 'CASH', label: 'كاش / وكيل معتمد', icon: Banknote }
                                        ].map(m => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                onClick={() => setPaymentMethod(m.id)}
                                                className={`py-2.5 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                                                    paymentMethod === m.id
                                                        ? 'bg-blue-700 text-white border-blue-700'
                                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-50'
                                                }`}
                                            >
                                                <m.icon size={13} />
                                                <span>{m.label}</span>
                                            </button>
                                        ))}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">رقم الإشعار / المرجع *</label>
                                            <Input
                                                value={bankRef}
                                                onChange={e => setBankRef(e.target.value)}
                                                placeholder="مثال: 0482193"
                                                required={paymentMethod !== 'CASH'}
                                                className="font-mono font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">اسم المحوّل / المرسل</label>
                                            <Input
                                                value={senderName}
                                                onChange={e => setSenderName(e.target.value)}
                                                placeholder="اسم صاحب الحساب"
                                            />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">المبلغ بالعملة المحلية (اختياري)</label>
                                            <Input
                                                type="number"
                                                value={amountLocal}
                                                onChange={e => setAmountLocal(e.target.value)}
                                                placeholder="مثال: 225000"
                                                className="font-mono font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">ملاحظات إضافية</label>
                                            <Input
                                                value={notes}
                                                onChange={e => setNotes(e.target.value)}
                                                placeholder="أي تفاصيل للتأكيد..."
                                            />
                                        </div>
                                    </div>

                                    <Button type="submit" disabled={submitting} variant="primary" className="w-full h-10">
                                        <Send size={14} />
                                        <span>{submitting ? 'جاري الإرسال...' : 'إرسال طلب التفعيل ومراجعة الإشعار'}</span>
                                    </Button>
                                </form>
                            </Card>

                            {/* Payment History */}
                            <Card variant="enterprise" className="p-5 space-y-3">
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-gray-100 pb-3">
                                    <ShieldCheck size={16} className="text-emerald-600" />
                                    <span>سجل طلبات وفواتير الاشتراك ({payments.length})</span>
                                </h3>

                                {payments.length === 0 ? (
                                    <div className="py-12 text-center text-xs text-slate-400">
                                        لا توجد طلبات دفع مسجلة حتى الآن.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
                                        {payments.map(p => (
                                            <div key={p.id} className="p-3 rounded-lg border border-gray-200 bg-gray-50/70 flex items-center justify-between gap-2 text-xs">
                                                <div>
                                                    <div className="font-semibold text-slate-900">
                                                        {p.plan} ({p.billingCycle === 'ANNUAL' ? 'سنوي' : 'شهري'}) —{' '}
                                                        <span className="font-mono">{p.amountUSD} دولار</span>
                                                    </div>
                                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                                        {p.paymentMethod} {p.bankRef ? `• إشعار #${p.bankRef}` : ''} •{' '}
                                                        {new Date(p.createdAt).toLocaleDateString('ar-SD')}
                                                    </div>
                                                </div>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${
                                                        p.status === 'APPROVED'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : p.status === 'REJECTED'
                                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`}
                                                >
                                                    {p.status === 'APPROVED' ? 'معتمد' : p.status === 'REJECTED' ? 'مرفوض' : 'قيد المراجعة'}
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
