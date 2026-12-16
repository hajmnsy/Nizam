'use client'

import { useEffect, useState } from 'react'
import Navbar from '@/components/Navbar'
import { getDefaultCompanyBankFromCookie } from '@/lib/companyBanks'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    Recycle,
    DollarSign,
    Factory,
    Package,
    Plus,
    Trash2,
    RefreshCw,
    X,
    Scale
} from 'lucide-react'

export default function ScrapInventoryPage() {
    const [data, setData] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [branchFilter, setBranchFilter] = useState<string>('ALL')
    const [modalMode, setModalMode] = useState<'SALE' | 'SUPPLIER_CLAIM' | 'ADJUSTMENT' | null>(null)
    const [saving, setSaving] = useState(false)

    const [form, setForm] = useState({
        productId: '',
        productName: '',
        quantity: '',
        weightTons: '',
        totalAmount: '',
        paymentMethod: 'CASH',
        bankName: 'بنك السوق',
        bankRef: '',
        buyerName: '',
        supplierId: '',
        branchId: '',
        deductFromStock: false,
        notes: ''
    })

    const loadData = async (br = branchFilter) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/scrap?branchId=${br}`, { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) setData(json)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData(branchFilter)
    }, [branchFilter])

    const openActionModal = (mode: 'SALE' | 'SUPPLIER_CLAIM' | 'ADJUSTMENT', prefill?: any) => {
        setForm({
            productId: prefill?.productId ? String(prefill.productId) : '',
            productName: prefill?.productName || '',
            quantity: prefill?.availableQty ? String(Math.max(1, prefill.availableQty)) : '',
            weightTons: prefill?.availableTons ? String(Math.max(0, prefill.availableTons)) : '',
            totalAmount: '',
            paymentMethod: 'CASH',
            bankName: getDefaultCompanyBankFromCookie(),
            bankRef: '',
            buyerName: '',
            supplierId: '',
            branchId: prefill?.branchId ? String(prefill.branchId) : '',
            deductFromStock: false,
            notes: ''
        })
        setModalMode(mode)
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!modalMode) return
        setSaving(true)
        try {
            const res = await fetch('/api/scrap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: modalMode, ...form })
            })
            const json = await res.json()
            if (res.ok) {
                setModalMode(null)
                await loadData(branchFilter)
            } else {
                alert(json.error || 'فشل تنفيذ العملية')
            }
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async (m: any) => {
        if (!confirm(`هل تريد حذف حركة الإسكراب #${m.movementNumber}؟`)) return
        const res = await fetch(`/api/scrap?id=${m.id}`, { method: 'DELETE' })
        if (res.ok) loadData(branchFilter)
        else {
            const err = await res.json()
            alert(err.error || 'تعذر الحذف')
        }
    }

    const summary = data?.summary || {}
    const balances: any[] = data?.balances || []
    const movements: any[] = data?.movements || []

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16">
            <Navbar />

            <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6 animate-fade-in">
                {/* Header */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
                            <Recycle className="text-blue-700" size={22} />
                            <span>مخزن وحساب الإسكراب والتالف</span>
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 mt-1">
                            رصيد الإسكراب المتراكم من فواتير الاستلام والمخازن — بيعه لتجار الخردة أو خصمه كتعويض على حساب المصنع المورّد
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={() => openActionModal('ADJUSTMENT')}>
                            <Plus size={14} className="text-amber-600" />
                            <span>تسجيل تالف مخزني</span>
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openActionModal('SUPPLIER_CLAIM')}>
                            <Factory size={14} className="text-indigo-600" />
                            <span>خصم تعويض من مورد</span>
                        </Button>
                        <Button variant="primary" size="sm" onClick={() => openActionModal('SALE')}>
                            <DollarSign size={14} />
                            <span>بيع إسكراب (إيراد)</span>
                        </Button>
                    </div>
                </div>

                {/* 4 KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 border-t-2 border-t-amber-500">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">رصيد الإسكراب المتاح حالياً</span>
                            <Package size={17} className="text-amber-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-slate-900">
                            {(summary.totalAvailableQty || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">قطعة</span>
                        </div>
                    </Card>

                    <Card className="p-5">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">الوزن التقديري للإسكراب المتاح</span>
                            <Scale size={17} className="text-blue-700" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-slate-900">
                            {(summary.totalAvailableTons || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">طن</span>
                        </div>
                    </Card>

                    <Card className="p-5 border-t-2 border-t-emerald-600">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">إجمالي إيرادات بيع الإسكراب</span>
                            <DollarSign size={17} className="text-emerald-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-emerald-700">
                            {(summary.totalSalesSDG || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                    </Card>

                    <Card className="p-5 border-t-2 border-t-blue-700">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">تعويضات مخصومة من الموردين</span>
                            <Factory size={17} className="text-blue-700" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-blue-700">
                            {(summary.totalClaimsSDG || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                    </Card>
                </div>

                {/* Branch Filter + Available Scrap Balances */}
                <Card className="p-0 overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                        <h2 className="text-sm font-bold text-slate-900">أرصدة الإسكراب المتوفرة حسب الصنف والمخزن</h2>
                        <div className="flex items-center gap-2">
                            <select
                                value={branchFilter}
                                onChange={e => setBranchFilter(e.target.value)}
                                className="h-9 px-3 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-blue-600"
                            >
                                <option value="ALL">جميع المخازن والفروع</option>
                                {(data?.branches || []).map((b: any) => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                            <Button variant="secondary" size="sm" onClick={() => loadData(branchFilter)}>
                                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            </Button>
                        </div>
                    </div>

                    {balances.length === 0 ? (
                        <div className="p-10 text-center text-xs text-slate-400">
                            لا توجد أرصدة إسكراب مسجلة حالياً — تتجمع تلقائياً عند تسجيل أي إسكراب في فواتير الوارد المستلم.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="premium-table">
                                <thead>
                                    <tr>
                                        <th>الصنف</th>
                                        <th>المخزن / الفرع</th>
                                        <th>إجمالي الوارد</th>
                                        <th>مباع / مسوّى</th>
                                        <th>المتاح حالياً</th>
                                        <th>الوزن (طن)</th>
                                        <th>إجراءات التصرف</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {balances.map((b, i) => (
                                        <tr key={i}>
                                            <td className="font-semibold text-slate-900">{b.productName}</td>
                                            <td className="text-slate-600">{b.branchName}</td>
                                            <td className="font-mono">{b.inQty}</td>
                                            <td className="font-mono text-slate-500">{b.outQty}</td>
                                            <td>
                                                <span className={`font-mono font-bold px-2 py-0.5 rounded-full text-xs ${b.availableQty > 0 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-gray-100 text-slate-500'}`}>
                                                    {Math.max(0, b.availableQty)} قطعة
                                                </span>
                                            </td>
                                            <td className="font-mono text-slate-700">{Math.max(0, b.availableTons).toFixed(3)}</td>
                                            <td>
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => openActionModal('SALE', b)}
                                                        className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                                                    >
                                                        بيع
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openActionModal('SUPPLIER_CLAIM', b)}
                                                        className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold"
                                                    >
                                                        خصم من مورد
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>

                {/* Movements History */}
                <Card className="p-0 overflow-hidden">
                    <div className="px-5 py-4 border-b border-gray-100">
                        <h2 className="text-sm font-bold text-slate-900">سجل حركات الإسكراب والبيع والتعويضات ({movements.length})</h2>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="premium-table">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>التاريخ</th>
                                    <th>النوع</th>
                                    <th>الصنف</th>
                                    <th>الكمية</th>
                                    <th>القيمة المالية</th>
                                    <th>الجهة / التفاصيل</th>
                                    <th className="w-10" />
                                </tr>
                            </thead>
                            <tbody>
                                {movements.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-slate-400">
                                            لا توجد حركات مسجلة بعد
                                        </td>
                                    </tr>
                                ) : (
                                    movements.map((m: any) => (
                                        <tr key={m.id}>
                                            <td className="font-mono font-semibold text-slate-600">#{m.movementNumber}</td>
                                            <td className="font-mono text-slate-500 whitespace-nowrap">
                                                {new Date(m.date).toLocaleDateString('en-CA')}
                                            </td>
                                            <td>
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                                        m.type === 'SALE'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : m.type === 'SUPPLIER_CLAIM'
                                                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`}
                                                >
                                                    {m.type === 'RECEIPT_IN'
                                                        ? 'وارد استلام'
                                                        : m.type === 'SALE'
                                                        ? 'بيع خردة'
                                                        : m.type === 'SUPPLIER_CLAIM'
                                                        ? 'تعويض مورد'
                                                        : 'تالف مخزني'}
                                                </span>
                                            </td>
                                            <td className="font-semibold text-slate-900">{m.productName}</td>
                                            <td className="font-mono font-semibold">
                                                {m.quantity} {m.weightTons > 0 ? `(${m.weightTons} طن)` : ''}
                                            </td>
                                            <td className="font-mono font-bold text-slate-900">
                                                {m.totalAmount > 0 ? `${Math.round(m.totalAmount).toLocaleString('en-US')} ج.س` : '—'}
                                            </td>
                                            <td className="text-slate-600 text-xs">
                                                {m.buyerName || m.supplierName || m.notes || '—'}
                                            </td>
                                            <td>
                                                {m.type !== 'RECEIPT_IN' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(m)}
                                                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                                        title="حذف"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>

            {/* Action Modal */}
            {modalMode && (
                <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-gray-200 shadow-2xl w-full max-w-md p-6 space-y-4">
                        <div className="flex justify-between items-center border-b border-gray-100 pb-3">
                            <h3 className="text-sm font-bold text-slate-900">
                                {modalMode === 'SALE'
                                    ? 'بيع إسكراب / خردة (إيراد للخزنة أو البنك)'
                                    : modalMode === 'SUPPLIER_CLAIM'
                                    ? 'تسوية وخصم تعويض إسكراب من حساب المورد'
                                    : 'تسجيل صنف تالف / إسكراب مخزني'}
                            </h3>
                            <button type="button" onClick={() => setModalMode(null)} className="text-slate-400 hover:text-slate-700">
                                <X size={17} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">الصنف / وصف الإسكراب *</label>
                                <input
                                    type="text"
                                    required
                                    value={form.productName}
                                    onChange={e => setForm(p => ({ ...p, productName: e.target.value }))}
                                    placeholder="مثال: صاج تالف / قصاصات سيخ"
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600"
                                />
                            </div>

                            {modalMode === 'ADJUSTMENT' && (
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">ربط بصنف من المخزن (اختياري)</label>
                                    <select
                                        value={form.productId}
                                        onChange={e => {
                                            const pObj = (data?.products || []).find((pr: any) => String(pr.id) === e.target.value)
                                            setForm(p => ({ ...p, productId: e.target.value, productName: pObj?.name || p.productName }))
                                        }}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600"
                                    >
                                        <option value="">-- بدون ربط --</option>
                                        {(data?.products || []).map((pr: any) => (
                                            <option key={pr.id} value={pr.id}>{pr.name} (متاح: {pr.quantity})</option>
                                        ))}
                                    </select>
                                    {form.productId && (
                                        <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                                            <input
                                                type="checkbox"
                                                checked={form.deductFromStock}
                                                onChange={e => setForm(p => ({ ...p, deductFromStock: e.target.checked }))}
                                            />
                                            <span>خصم هذه الكمية تلقائياً من رصيد المخزن السليم</span>
                                        </label>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">الكمية (قطعة) *</label>
                                    <input
                                        type="number"
                                        required
                                        min="1"
                                        value={form.quantity}
                                        onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono font-semibold outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">الوزن بالطن (اختياري)</label>
                                    <input
                                        type="number"
                                        step="0.001"
                                        value={form.weightTons}
                                        onChange={e => setForm(p => ({ ...p, weightTons: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>

                            {modalMode !== 'ADJUSTMENT' && (
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">
                                        {modalMode === 'SALE' ? 'إجمالي مبلغ البيع (ج.س) *' : 'قيمة التعويض المخصوم من المورد (ج.س) *'}
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        min="1"
                                        value={form.totalAmount}
                                        onChange={e => setForm(p => ({ ...p, totalAmount: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono font-bold outline-none focus:border-blue-600"
                                    />
                                </div>
                            )}

                            {modalMode === 'SALE' && (
                                <>
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">اسم المشتري / تاجر الخردة</label>
                                        <input
                                            type="text"
                                            value={form.buyerName}
                                            onChange={e => setForm(p => ({ ...p, buyerName: e.target.value }))}
                                            placeholder="مثال: تاجر خردة — المنطقة الصناعية"
                                            className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">طريقة التحصيل</label>
                                            <select
                                                value={form.paymentMethod}
                                                onChange={e => setForm(p => ({ ...p, paymentMethod: e.target.value }))}
                                                className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600"
                                            >
                                                <option value="CASH">كاش (خزنة الفرع)</option>
                                                <option value="BANK">تحويل بنكي (بنكك / فوري)</option>
                                            </select>
                                        </div>
                                        {form.paymentMethod === 'BANK' && (
                                            <div>
                                                <label className="block font-semibold text-slate-700 mb-1">رقم الإشعار</label>
                                                <input
                                                    type="text"
                                                    value={form.bankRef}
                                                    onChange={e => setForm(p => ({ ...p, bankRef: e.target.value }))}
                                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono outline-none focus:border-blue-600"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}

                            {modalMode === 'SUPPLIER_CLAIM' && (
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">اختر المصنع / المورد *</label>
                                    <select
                                        required
                                        value={form.supplierId}
                                        onChange={e => setForm(p => ({ ...p, supplierId: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600"
                                    >
                                        <option value="">-- اختر المورد --</option>
                                        {(data?.suppliers || []).map((s: any) => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">ملاحظات</label>
                                <input
                                    type="text"
                                    value={form.notes}
                                    onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setModalMode(null)}>
                                    إلغاء
                                </Button>
                                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                                    {saving ? 'جاري الحفظ...' : 'اعتماد العملية'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}
