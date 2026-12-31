'use client'

import { useCallback, useEffect, useState } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import {
    Tag,
    Plus,
    RefreshCw,
    Users,
    Package,
    Percent,
    CheckCircle2,
    AlertTriangle,
    Trash2,
    UserPlus,
    X,
    Loader2,
    Lock,
    Award
} from 'lucide-react'

interface PriceListItem {
    id: number
    productId: number
    customPrice: number
    minQty: number
    product: {
        id: number
        sku?: string | null
        name: string
        price: number
        branch?: { name: string }
    }
}

interface PriceListCustomer {
    id: number
    name: string
    company?: string | null
    phone?: string | null
    creditLimit: number
    creditHold: boolean
}

interface PriceList {
    id: number
    code: string
    name: string
    tierType: string
    discountPct: number
    minOrderQty: number
    isDefault: boolean
    isActive: boolean
    notes?: string | null
    items: PriceListItem[]
    customers: PriceListCustomer[]
}

interface PriceListsPayload {
    currencySymbol: string
    summary: {
        activeListsCount: number
        totalListsCount: number
        totalAssignedCustomers: number
        totalCustomItems: number
        maxDiscountPct: number
    }
    priceLists: PriceList[]
    products: Array<{ id: number; sku?: string | null; name: string; price: number; branch?: { name: string } }>
    customers: Array<{ id: number; name: string; company?: string | null; phone?: string | null; priceListId?: number | null; creditHold: boolean }>
}

const TIER_LABELS: Record<string, { label: string; badge: string }> = {
    VIP_CONTRACT: { label: 'تعاقدي كبار العملاء (VIP)', badge: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
    CONTRACTOR: { label: 'مقاولون ومشاريع', badge: 'bg-purple-100 text-purple-900 border-purple-300' },
    WHOLESALE: { label: 'جملة وموزعون', badge: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
    RETAIL: { label: 'تجزئة قياسي', badge: 'bg-slate-100 text-slate-700 border-slate-300' }
}

export default function PriceListsPage() {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<PriceListsPayload | null>(null)
    const [selectedId, setSelectedId] = useState<number | null>(null)
    const [detailTab, setDetailTab] = useState<'CUSTOMERS' | 'ITEMS'>('CUSTOMERS')
    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
    const [busy, setBusy] = useState(false)

    // Assign customer state
    const [assignCustomerId, setAssignCustomerId] = useState('')
    // Upsert item override state
    const [overrideProductId, setOverrideProductId] = useState('')
    const [overridePrice, setOverridePrice] = useState('')
    const [overrideMinQty, setOverrideMinQty] = useState('1')

    // Create modal
    const [showCreateModal, setShowCreateModal] = useState(false)
    const [createForm, setCreateForm] = useState({
        code: '',
        name: '',
        tierType: 'CONTRACTOR',
        discountPct: '4',
        minOrderQty: '5',
        notes: ''
    })

    const loadData = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch('/api/price-lists', { cache: 'no-store' })
            const json = await res.json()
            if (res.ok) {
                setData(json)
                setSelectedId(prev => {
                    if (prev && json.priceLists?.some((p: PriceList) => p.id === prev)) return prev
                    return json.priceLists?.[0]?.id ?? null
                })
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        loadData()
    }, [loadData])

    const selectedList = data?.priceLists.find(p => p.id === selectedId) || null
    const cur = data?.currencySymbol || 'ج.س'

    const handleCreateList = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!createForm.name.trim()) return
        setBusy(true)
        setBanner(null)
        try {
            const res = await fetch('/api/price-lists', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(createForm)
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر إنشاء القائمة')
            setShowCreateModal(false)
            setCreateForm({ code: '', name: '', tierType: 'CONTRACTOR', discountPct: '4', minOrderQty: '5', notes: '' })
            setBanner({ type: 'success', text: `تم إنشاء قائمة الأسعار (${json.code} — ${json.name}) بنجاح.` })
            setSelectedId(json.id)
            await loadData()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusy(false)
        }
    }

    const handleAssignCustomer = async () => {
        if (!selectedList || !assignCustomerId) return
        setBusy(true)
        setBanner(null)
        try {
            const res = await fetch(`/api/price-lists/${selectedList.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'ASSIGN_CUSTOMER', customerId: parseInt(assignCustomerId, 10) })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'فشل ربط العميل')
            setAssignCustomerId('')
            setBanner({ type: 'success', text: `تم ربط العميل بقائمة (${selectedList.name}) وسيُطبّق التسعير تلقائياً في نقطة البيع.` })
            await loadData()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusy(false)
        }
    }

    const handleUnassignCustomer = async (customerId: number) => {
        if (!selectedList) return
        setBusy(true)
        try {
            await fetch(`/api/price-lists/${selectedList.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'UNASSIGN_CUSTOMER', customerId })
            })
            await loadData()
        } finally {
            setBusy(false)
        }
    }

    const handleUpsertItem = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!selectedList || !overrideProductId || !(parseFloat(overridePrice) > 0)) return
        setBusy(true)
        setBanner(null)
        try {
            const res = await fetch(`/api/price-lists/${selectedList.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'UPSERT_ITEM',
                    productId: parseInt(overrideProductId, 10),
                    customPrice: parseFloat(overridePrice),
                    minQty: parseInt(overrideMinQty, 10) || 1
                })
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || 'تعذر حفظ السعر المخصص')
            setOverrideProductId('')
            setOverridePrice('')
            setOverrideMinQty('1')
            setBanner({ type: 'success', text: `تم اعتماد السعر التعاقدي المخصص للصنف داخل (${selectedList.name}).` })
            await loadData()
        } catch (err: any) {
            setBanner({ type: 'error', text: err?.message || 'حدث خطأ' })
        } finally {
            setBusy(false)
        }
    }

    const handleRemoveItem = async (itemId: number) => {
        if (!selectedList) return
        setBusy(true)
        try {
            await fetch(`/api/price-lists/${selectedList.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'REMOVE_ITEM', itemId })
            })
            await loadData()
        } finally {
            setBusy(false)
        }
    }

    const availableCustomersToAssign = (data?.customers || []).filter(c => c.priceListId !== selectedList?.id)

    return (
        <WorkspaceShell maxWidthClass="max-w-[1460px]" bodyClassName="px-2.5 sm:px-3.5 py-1.5 gap-1.5">
                {/* Compact Header */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-indigo-600 rounded-xl px-3.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                        <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                            <Tag size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                قوائم الأسعار وشرائح العملاء التجارية (SAP SD Pricing)
                            </h1>
                            <p className="text-[10.5px] text-slate-500 font-medium">
                                تحديد شرائح الخصم التجاري والأسعار التعاقدية المخصصة لكل صنف وتطبيقها لحظياً داخل نقطة البيع (POS).
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setShowCreateModal(true)}
                            className="h-8 px-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black flex items-center gap-1.5 shadow-xs"
                        >
                            <Plus size={14} />
                            <span>قائمة أسعار جديدة</span>
                        </button>
                        <button
                            type="button"
                            onClick={loadData}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1"
                        >
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </button>
                    </div>
                </div>

                {banner && (
                    <div
                        className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold border flex items-center justify-between gap-2 ${
                            banner.type === 'success'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                : 'bg-rose-50 text-rose-900 border-rose-300'
                        }`}
                    >
                        <span className="flex items-center gap-2">
                            {banner.type === 'success' ? (
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            ) : (
                                <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                            )}
                            <span>{banner.text}</span>
                        </span>
                        <button type="button" onClick={() => setBanner(null)} className="text-[11px] underline opacity-75">
                            إغلاق
                        </button>
                    </div>
                )}

                {/* 4 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>قوائم الأسعار النشطة</span>
                            <Tag size={13} className="text-indigo-600" />
                        </div>
                        <div className="text-base font-black font-mono text-slate-900 mt-0.5 leading-tight">
                            {data?.summary.activeListsCount || 0}{' '}
                            <span className="text-[10.5px] font-sans font-bold text-slate-400">قائمة</span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>العملاء المرتبطون بشرائح</span>
                            <Users size={13} className="text-emerald-600" />
                        </div>
                        <div className="text-base font-black font-mono text-emerald-800 mt-0.5 leading-tight">
                            {data?.summary.totalAssignedCustomers || 0}{' '}
                            <span className="text-[10.5px] font-sans font-bold text-slate-400">عميل</span>
                        </div>
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>أسعار الأصناف التعاقدية</span>
                            <Package size={13} className="text-blue-600" />
                        </div>
                        <div className="text-base font-black font-mono text-blue-800 mt-0.5 leading-tight">
                            {data?.summary.totalCustomItems || 0}{' '}
                            <span className="text-[10.5px] font-sans font-bold text-slate-400">سعر مخصص</span>
                        </div>
                    </div>

                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800">
                            <span>أعلى شريحة خصم تجاري</span>
                            <Percent size={13} className="text-indigo-700" />
                        </div>
                        <div className="text-base font-black font-mono text-indigo-950 mt-0.5 leading-tight">
                            {data?.summary.maxDiscountPct || 0}%
                        </div>
                    </div>
                </div>

                {/* Master-Detail Workbench */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:overflow-hidden">
                    {/* Right Panel: Price Lists Selector */}
                    <div className="lg:col-span-4 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                        <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 text-xs font-black text-slate-800">
                            الشرائح وقوائم الأسعار ({data?.priceLists.length || 0})
                        </div>
                        <div className="flex-1 min-h-0 divide-y divide-gray-100 overflow-y-auto custom-scrollbar">
                            {loading && !data ? (
                                <div className="py-12 text-center text-xs text-slate-400">جاري التحميل...</div>
                            ) : (
                                (data?.priceLists || []).map(pl => {
                                    const active = pl.id === selectedId
                                    const tierMeta = TIER_LABELS[pl.tierType] || TIER_LABELS.WHOLESALE
                                    return (
                                        <button
                                            key={pl.id}
                                            type="button"
                                            onClick={() => setSelectedId(pl.id)}
                                            className={`w-full text-right p-3 transition-colors space-y-1.5 ${
                                                active ? 'bg-indigo-50/80 border-r-4 border-r-indigo-700' : 'hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-[11px] font-black text-indigo-800">{pl.code}</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${tierMeta.badge}`}>
                                                    خصم {pl.discountPct}%
                                                </span>
                                            </div>
                                            <div className="text-xs font-black text-slate-900">{pl.name}</div>
                                            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                                <span>{pl.customers.length} عميل مرتبط</span>
                                                <span>{pl.items.length} سعر مخصص</span>
                                            </div>
                                        </button>
                                    )
                                })
                            )}
                        </div>
                    </div>

                    {/* Left Panel: Selected Price List Customers & Product Overrides */}
                    <div className="lg:col-span-8 min-h-0 bg-white border border-gray-200 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
                        {selectedList ? (
                            <>
                                <div className="shrink-0 px-3.5 py-2 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono text-xs font-black px-2 py-0.5 rounded bg-indigo-100 text-indigo-900">
                                                {selectedList.code}
                                            </span>
                                            <h2 className="text-sm font-black text-slate-900">{selectedList.name}</h2>
                                        </div>
                                        <p className="text-[11px] text-slate-500 mt-0.5">
                                            الخصم العام: <strong className="text-indigo-800">{selectedList.discountPct}%</strong> • الحد الأدنى للطلب:{' '}
                                            <strong className="font-mono">{selectedList.minOrderQty}</strong>
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setDetailTab('CUSTOMERS')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                                                detailTab === 'CUSTOMERS'
                                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Users size={13} />
                                            <span>العملاء المرتبطون ({selectedList.customers.length})</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDetailTab('ITEMS')}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                                                detailTab === 'ITEMS'
                                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
                                            }`}
                                        >
                                            <Award size={13} />
                                            <span>أسعار أصناف مخصصة ({selectedList.items.length})</span>
                                        </button>
                                    </div>
                                </div>

                                {detailTab === 'CUSTOMERS' ? (
                                    <div className="flex-1 min-h-0 p-3 flex flex-col gap-2.5 overflow-hidden">
                                        {/* Assign Customer Inline Bar */}
                                        <div className="shrink-0 flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2">
                                            <select
                                                value={assignCustomerId}
                                                onChange={e => setAssignCustomerId(e.target.value)}
                                                className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none"
                                            >
                                                <option value="">-- اختر عميلاً لربطه بهذه القائمة --</option>
                                                {availableCustomersToAssign.map(c => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name} {c.company ? `(${c.company})` : ''}
                                                    </option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                disabled={!assignCustomerId || busy}
                                                onClick={handleAssignCustomer}
                                                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5"
                                            >
                                                <UserPlus size={14} />
                                                <span>ربط العميل بالقائمة</span>
                                            </button>
                                        </div>

                                        {/* Assigned Customers Table */}
                                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar border border-gray-200 rounded-xl">
                                            <table className="w-full text-right text-xs border-collapse">
                                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                                    <tr>
                                                        <th className="p-2.5">العميل</th>
                                                        <th className="p-2.5">الشركة والهاتف</th>
                                                        <th className="p-2.5 text-center">الحالة الائتمانية</th>
                                                        <th className="p-2.5 text-center">إجراء</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {selectedList.customers.map(c => (
                                                        <tr key={c.id} className="hover:bg-slate-50">
                                                            <td className="p-2.5 font-black text-slate-900">{c.name}</td>
                                                            <td className="p-2.5 text-slate-600 text-[11px]">
                                                                {c.company || '-'} {c.phone ? `• ${c.phone}` : ''}
                                                            </td>
                                                            <td className="p-2.5 text-center">
                                                                {c.creditHold ? (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-black">
                                                                        <Lock size={10} /> مجمّد ائتمانياً
                                                                    </span>
                                                                ) : (
                                                                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                                                        نشط — خصم {selectedList.discountPct}%
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="p-2.5 text-center">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleUnassignCustomer(c.id)}
                                                                    className="px-2 py-1 rounded text-rose-600 hover:bg-rose-50 text-[11px] font-bold"
                                                                >
                                                                    إلغاء الربط
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                    {selectedList.customers.length === 0 && (
                                                        <tr>
                                                            <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                                                                لم يتم ربط أي عميل بهذه القائمة بعد. اختر عميلاً من الأعلى لربطه فوراً.
                                                            </td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex-1 min-h-0 p-3 flex flex-col gap-2.5 overflow-hidden">
                                        {/* Upsert Custom Product Price Bar */}
                                        <form
                                            onSubmit={handleUpsertItem}
                                            className="shrink-0 grid grid-cols-1 sm:grid-cols-12 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2 items-end"
                                        >
                                            <div className="sm:col-span-5">
                                                <label className="block text-[10px] font-bold text-slate-600 mb-1">الصنف *</label>
                                                <select
                                                    value={overrideProductId}
                                                    onChange={e => {
                                                        const pid = e.target.value
                                                        setOverrideProductId(pid)
                                                        const p = data?.products.find(pr => String(pr.id) === pid)
                                                        if (p) {
                                                            const suggested = Math.round(p.price * (1 - (selectedList.discountPct || 0) / 100))
                                                            setOverridePrice(String(suggested))
                                                        }
                                                    }}
                                                    required
                                                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-slate-800 outline-none"
                                                >
                                                    <option value="">-- اختر الصنف --</option>
                                                    {(data?.products || []).map(p => (
                                                        <option key={p.id} value={p.id}>
                                                            {p.name}{p.branch?.name ? ` — ${p.branch.name}` : ''} ({p.price.toLocaleString()} {cur})
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="sm:col-span-3">
                                                <label className="block text-[10px] font-bold text-slate-600 mb-1">السعر التعاقدي ({cur}) *</label>
                                                <input
                                                    type="number"
                                                    step="any"
                                                    required
                                                    value={overridePrice}
                                                    onChange={e => setOverridePrice(e.target.value)}
                                                    placeholder="0"
                                                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold text-indigo-800 outline-none"
                                                />
                                            </div>
                                            <div className="sm:col-span-2">
                                                <label className="block text-[10px] font-bold text-slate-600 mb-1">أدنى كمية</label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={overrideMinQty}
                                                    onChange={e => setOverrideMinQty(e.target.value)}
                                                    className="w-full h-9 px-2.5 rounded-lg border border-gray-300 bg-white text-xs font-mono font-bold outline-none"
                                                />
                                            </div>
                                            <div className="sm:col-span-2">
                                                <button
                                                    type="submit"
                                                    disabled={busy}
                                                    className="w-full h-9 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black"
                                                >
                                                    اعتماد السعر
                                                </button>
                                            </div>
                                        </form>

                                        {/* Custom Overrides Table */}
                                        <div className="flex-1 min-h-0 overflow-auto custom-scrollbar border border-gray-200 rounded-xl">
                                            <table className="w-full text-right text-xs border-collapse">
                                                <thead className="bg-slate-100 text-slate-700 border-b border-gray-200 font-bold">
                                                    <tr>
                                                        <th className="p-2.5">الصنف</th>
                                                        <th className="p-2.5 text-center">سعر الكتالوج</th>
                                                        <th className="p-2.5 text-center">السعر التعاقدي</th>
                                                        <th className="p-2.5 text-center">الوفر %</th>
                                                        <th className="p-2.5 text-center">حذف</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {selectedList.items.map(it => {
                                                        const savePct =
                                                            it.product.price > 0
                                                                ? Number((((it.product.price - it.customPrice) / it.product.price) * 100).toFixed(1))
                                                                : 0
                                                        return (
                                                            <tr key={it.id} className="hover:bg-slate-50">
                                                                <td className="p-2.5">
                                                                    <div className="font-black text-slate-900">{it.product.name}</div>
                                                                    {it.product.branch?.name && (
                                                                        <div className="text-[10px] text-slate-500 font-bold">{it.product.branch.name}</div>
                                                                    )}
                                                                </td>
                                                                <td className="p-2.5 text-center font-mono text-slate-500 line-through">
                                                                    {it.product.price.toLocaleString()} {cur}
                                                                </td>
                                                                <td className="p-2.5 text-center font-mono font-black text-indigo-800">
                                                                    {it.customPrice.toLocaleString()} {cur}
                                                                </td>
                                                                <td className="p-2.5 text-center">
                                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black font-mono">
                                                                        -{savePct}%
                                                                    </span>
                                                                </td>
                                                                <td className="p-2.5 text-center">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleRemoveItem(it.id)}
                                                                        className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                                                                    >
                                                                        <Trash2 size={14} />
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        )
                                                    })}
                                                    {selectedList.items.length === 0 && (
                                                        <tr>
                                                            <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                                                                يُطبّق الخصم العام ({selectedList.discountPct}%) على جميع الأصناف ما لم يُحدد سعر تعاقدي خاص هنا.
                                                            </td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="py-16 text-center text-xs text-slate-400">اختر قائمة أسعار من اليمين لعرض تفاصيلها.</div>
                        )}
                    </div>
                </div>

            {/* Create New Price List Modal */}
            {showCreateModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <form
                        onSubmit={handleCreateList}
                        className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-5 shadow-2xl space-y-3.5"
                    >
                        <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
                            <h3 className="text-sm font-black text-slate-900">إنشاء قائمة أسعار تجارية جديدة (SAP SD)</h3>
                            <button
                                type="button"
                                onClick={() => setShowCreateModal(false)}
                                className="p-1 text-slate-400 hover:text-slate-800 rounded-full"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-1">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">الرمز</label>
                                <input
                                    type="text"
                                    placeholder="PL-GOV"
                                    value={createForm.code}
                                    onChange={e => setCreateForm(p => ({ ...p, code: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-mono font-bold uppercase"
                                />
                            </div>
                            <div className="col-span-2">
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">اسم قائمة الأسعار *</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="مثال: قائمة المشاريع الحكومية"
                                    value={createForm.name}
                                    onChange={e => setCreateForm(p => ({ ...p, name: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-bold"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">نوع الشريحة</label>
                                <select
                                    value={createForm.tierType}
                                    onChange={e => setCreateForm(p => ({ ...p, tierType: e.target.value }))}
                                    className="w-full h-9 px-2 rounded-xl border border-gray-300 text-xs font-bold bg-white"
                                >
                                    <option value="VIP_CONTRACT">كبار العملاء VIP</option>
                                    <option value="CONTRACTOR">مقاولون</option>
                                    <option value="WHOLESALE">جملة</option>
                                    <option value="RETAIL">تجزئة</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">نسبة الخصم %</label>
                                <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    max="50"
                                    value={createForm.discountPct}
                                    onChange={e => setCreateForm(p => ({ ...p, discountPct: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-mono font-bold"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">أدنى كمية</label>
                                <input
                                    type="number"
                                    min="1"
                                    value={createForm.minOrderQty}
                                    onChange={e => setCreateForm(p => ({ ...p, minOrderQty: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-xl border border-gray-300 text-xs font-mono font-bold"
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setShowCreateModal(false)}
                                className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-slate-700"
                            >
                                إلغاء
                            </button>
                            <button
                                type="submit"
                                disabled={busy}
                                className="px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-black flex items-center gap-1.5"
                            >
                                {busy && <Loader2 size={13} className="animate-spin" />}
                                <span>حفظ القائمة</span>
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </WorkspaceShell>
    )
}
