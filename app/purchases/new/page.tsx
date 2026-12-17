'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { getUnitWeightKg } from '@/lib/tonnage'
import { searchSteelProducts } from '@/lib/steelSearch'
import { COMPANY_BANKS, getDefaultCompanyBankFromCookie } from '@/lib/companyBanks'
import {
    Plus,
    Trash2,
    Save,
    ArrowLeft,
    Loader2,
    Calendar,
    Wallet,
    Building2,
    Search,
    RotateCcw,
    Banknote,
    Landmark,
    CheckCircle2
} from 'lucide-react'

interface Product {
    id: number
    sku?: string | null
    name: string
    quantity: number
    type?: string | null
    thickness?: number | null
    weightPerUnit?: number | null
    purchasePriceUSD: number
    price: number
    category?: {
        id: number
        name: string
        sellingPricePerTonUSD?: number
    }
}

interface PurchaseRow {
    rowId: number
    productId: number | null
    name: string
    searchQuery: string
    thickness?: number | null
    quantity: number
    price: number // SDG unit price
    purchasePriceCurrency: number // unit price in selected currency
    sellingPrice: number // suggested selling price in SDG
}

function getTodaySudanStr() {
    return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

function createEmptyPurchaseRow(seed = 0): PurchaseRow {
    return {
        rowId: Date.now() + Math.floor(Math.random() * 100000) + seed,
        productId: null,
        name: '',
        searchQuery: '',
        thickness: null,
        quantity: 1,
        price: 0,
        purchasePriceCurrency: 0,
        sellingPrice: 0
    }
}

export default function NewPurchaseVoucherPage() {
    const router = useRouter()

    const [products, setProducts] = useState<Product[]>([])
    const [suppliersList, setSuppliersList] = useState<any[]>([])
    const [defaultBranchBank, setDefaultBranchBank] = useState<string>('بنك السوق')
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)

    // Live rates
    const [liveUsdRate, setLiveUsdRate] = useState<number>(0)
    const [liveAedRate, setLiveAedRate] = useState<number>(0)

    // Header state
    const [invoiceNumber, setInvoiceNumber] = useState('')
    const [supplier, setSupplier] = useState('')
    const [supplierId, setSupplierId] = useState('')
    const [date, setDate] = useState(getTodaySudanStr())
    const [currency, setCurrency] = useState<'USD' | 'AED' | 'SDG'>('USD')
    const [currencyRate, setCurrencyRate] = useState<string>('')

    // Payment state
    const [paymentMethod, setPaymentMethod] = useState<'DEPOSIT_DEDUCTION' | 'BANK' | 'CASH' | 'CREDIT'>('DEPOSIT_DEDUCTION')
    const [bankName, setBankName] = useState<string>('بنك السوق')
    const [bankRef, setBankRef] = useState<string>('')
    const [updateSellingPrices, setUpdateSellingPrices] = useState<boolean>(true)

    // Rows & smart floating picker
    const [rows, setRows] = useState<PurchaseRow[]>([
        createEmptyPurchaseRow(1),
        createEmptyPurchaseRow(2),
        createEmptyPurchaseRow(3)
    ])
    const [openRowDropdownId, setOpenRowDropdownId] = useState<number | null>(null)
    const [dropdownCoords, setDropdownCoords] = useState<{
        top: number
        left: number
        width: number
        openUpward: boolean
    } | null>(null)
    const [highlightedOptionIdx, setHighlightedOptionIdx] = useState<number>(0)
    const searchInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
    const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({})

    useEffect(() => {
        Promise.all([
            fetch('/api/products', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
            fetch('/api/branches', { cache: 'no-store' }).then(r => r.json()).catch(() => [])
        ])
            .then(([productsData, suppliersData, rateData, branchesData]) => {
                if (Array.isArray(productsData)) setProducts(productsData)
                if (Array.isArray(suppliersData)) setSuppliersList(suppliersData)
                if (rateData?.rate > 0) {
                    setLiveUsdRate(Number(rateData.rate))
                    setCurrencyRate(String(rateData.rate))
                }
                if (rateData?.aedRate > 0) {
                    setLiveAedRate(Number(rateData.aedRate))
                }
                const resolvedBank = getDefaultCompanyBankFromCookie(
                    Array.isArray(branchesData) ? branchesData : []
                )
                setDefaultBranchBank(resolvedBank)
                setBankName(resolvedBank)
            })
            .finally(() => setLoading(false))
    }, [])

    const rateVal = useMemo(() => {
        if (currency === 'SDG') return 1
        const parsed = parseFloat(currencyRate)
        if (Number.isFinite(parsed) && parsed > 0) return parsed
        if (currency === 'USD' && liveUsdRate > 0) return liveUsdRate
        if (currency === 'AED' && liveAedRate > 0) return liveAedRate
        return 1
    }, [currency, currencyRate, liveUsdRate, liveAedRate])

    const isForeignCurrency = currency !== 'SDG' && rateVal > 0

    const formatForeign = (val: number) => {
        const s = val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        return currency === 'USD' ? `$${s}` : `${s} د.إ`
    }

    const handleCurrencyChange = (nextCur: 'USD' | 'AED' | 'SDG') => {
        setCurrency(nextCur)
        let nextRate = 1
        if (nextCur === 'SDG') {
            setCurrencyRate('1')
        } else if (nextCur === 'USD') {
            nextRate = liveUsdRate > 0 ? liveUsdRate : 1
            setCurrencyRate(liveUsdRate > 0 ? String(liveUsdRate) : '')
        } else {
            nextRate = liveAedRate > 0 ? liveAedRate : 1
            setCurrencyRate(liveAedRate > 0 ? String(liveAedRate) : '')
        }
        setRows(prev =>
            prev.map(r => {
                if (!r.productId) return r
                if (nextCur === 'SDG') {
                    return { ...r, purchasePriceCurrency: r.price }
                }
                return {
                    ...r,
                    price: Math.round((r.purchasePriceCurrency || 0) * nextRate)
                }
            })
        )
    }

    const handleRateChange = (val: string) => {
        setCurrencyRate(val)
        const nextRate = parseFloat(val)
        if (currency !== 'SDG' && Number.isFinite(nextRate) && nextRate > 0) {
            setRows(prev =>
                prev.map(r =>
                    r.productId
                        ? { ...r, price: Math.round((r.purchasePriceCurrency || 0) * nextRate) }
                        : r
                )
            )
        }
    }

    const selectedSupplierObj = useMemo(
        () => (supplierId ? suppliersList.find(s => String(s.id) === supplierId) || null : null),
        [suppliersList, supplierId]
    )

    const availableAdvance = selectedSupplierObj?.advanceBalanceByCurrency?.[currency] || 0

    const handleSupplierChange = (id: string) => {
        setSupplierId(id)
        const found = suppliersList.find(s => String(s.id) === id)
        if (found) {
            setSupplier(found.name)
            const adv = found.advanceBalanceByCurrency?.[currency] || 0
            if (adv > 0) setPaymentMethod('DEPOSIT_DEDUCTION')
        } else {
            setSupplier('')
        }
    }

    // Floating product picker positioning
    const updateDropdownPosition = useCallback((rowId: number) => {
        const el = searchInputRefs.current[rowId]
        if (!el) return
        const rect = el.getBoundingClientRect()
        const spaceBelow = window.innerHeight - rect.bottom
        const openUpward = spaceBelow < 250 && rect.top > 260
        const width = Math.min(Math.max(rect.width, 360), Math.max(320, rect.right - 12))
        const left = Math.max(12, rect.right - width)
        setDropdownCoords({
            top: openUpward ? rect.top - 4 : rect.bottom + 4,
            left,
            width,
            openUpward
        })
    }, [])

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            const target = e.target as HTMLElement
            if (!target.closest('[data-purchase-picker="true"]') && !target.closest('[data-purchase-dropdown="true"]')) {
                setOpenRowDropdownId(null)
            }
        }
        function handleResize() {
            if (openRowDropdownId !== null) updateDropdownPosition(openRowDropdownId)
        }
        document.addEventListener('mousedown', handleClickOutside)
        window.addEventListener('resize', handleResize)
        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
            window.removeEventListener('resize', handleResize)
        }
    }, [openRowDropdownId, updateDropdownPosition])

    const activeDropdownRow = useMemo(
        () => (openRowDropdownId !== null ? rows.find(r => r.rowId === openRowDropdownId) || null : null),
        [openRowDropdownId, rows]
    )

    const activeDropdownMatches = useMemo(() => {
        if (!activeDropdownRow) return []
        return searchSteelProducts(products, activeDropdownRow.searchQuery, 18)
    }, [activeDropdownRow, products])

    const openRowPicker = (rowId: number) => {
        setOpenRowDropdownId(rowId)
        setHighlightedOptionIdx(0)
        updateDropdownPosition(rowId)
    }

    const selectProductForRow = (rowId: number, prod: Product) => {
        const initialCurr =
            currency === 'USD'
                ? Number(prod.purchasePriceUSD || 0)
                : currency === 'SDG'
                ? Number(prod.price || 0)
                : rateVal > 0 && prod.purchasePriceUSD && liveUsdRate > 0
                ? Number(((prod.purchasePriceUSD * liveUsdRate) / rateVal).toFixed(2))
                : 0
        const initialSDG = currency === 'SDG' ? Math.round(initialCurr) : Math.round(initialCurr * rateVal)
        const suggestedSell = prod.price || Math.round(initialSDG * 1.15)

        setRows(prev => {
            const updated = prev.map(r =>
                r.rowId === rowId
                    ? {
                          ...r,
                          productId: prod.id,
                          name: prod.name,
                          searchQuery: prod.name,
                          thickness: prod.thickness ?? null,
                          quantity: r.quantity > 0 ? r.quantity : 1,
                          purchasePriceCurrency: initialCurr,
                          price: initialSDG,
                          sellingPrice: suggestedSell
                      }
                    : r
            )
            const last = updated[updated.length - 1]
            if (last && last.productId !== null) {
                return [...updated, createEmptyPurchaseRow(updated.length + 1)]
            }
            return updated
        })
        setOpenRowDropdownId(null)
        setTimeout(() => {
            qtyInputRefs.current[rowId]?.focus()
            qtyInputRefs.current[rowId]?.select()
        }, 25)
    }

    const updateRow = (rowId: number, patch: Partial<PurchaseRow>) => {
        setRows(prev => prev.map(r => (r.rowId === rowId ? { ...r, ...patch } : r)))
    }

    const addRow = () => {
        const fresh = createEmptyPurchaseRow(rows.length + 1)
        setRows(prev => [...prev, fresh])
        setTimeout(() => searchInputRefs.current[fresh.rowId]?.focus(), 30)
    }

    const removeRow = (rowId: number) => {
        setRows(prev => {
            const next = prev.filter(r => r.rowId !== rowId)
            return next.length === 0 ? [createEmptyPurchaseRow(1)] : next
        })
    }

    const validItems = useMemo(
        () => rows.filter(r => r.productId !== null && r.quantity > 0),
        [rows]
    )
    const totalUnits = useMemo(() => validItems.reduce((s, r) => s + r.quantity, 0), [validItems])
    const totalInCurrency = useMemo(
        () =>
            validItems.reduce(
                (s, r) => s + (currency === 'SDG' ? r.price : r.purchasePriceCurrency) * r.quantity,
                0
            ),
        [validItems, currency]
    )
    const totalInSDG = useMemo(
        () => validItems.reduce((s, r) => s + Math.round(r.price * r.quantity), 0),
        [validItems]
    )
    const purchaseTotalTons = useMemo(() => {
        let totalKg = 0
        for (const it of validItems) {
            const pObj = products.find(p => p.id === it.productId)
            totalKg += getUnitWeightKg(pObj) * it.quantity
        }
        return Number((totalKg / 1000).toFixed(3))
    }, [validItems, products])

    const handleReset = () => {
        if (validItems.length > 0 && !confirm('تفريغ فاتورة المشتريات الحالية والبدء من جديد؟')) return
        setInvoiceNumber('')
        setSupplier('')
        setSupplierId('')
        setDate(getTodaySudanStr())
        setBankName(defaultBranchBank)
        setBankRef('')
        setRows([createEmptyPurchaseRow(1), createEmptyPurchaseRow(2), createEmptyPurchaseRow(3)])
    }

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault()
        if (validItems.length === 0) {
            alert('يرجى إضافة صنف واحد على الأقل في جدول المشتريات')
            return
        }

        setSubmitting(true)
        const finalDepositDeducted = paymentMethod === 'DEPOSIT_DEDUCTION' ? totalInCurrency : 0

        try {
            const res = await fetch('/api/purchases', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    invoiceNumber,
                    supplier: supplier.trim() || 'مورد عام',
                    supplierId: supplierId || null,
                    currency,
                    currencyRate: rateVal,
                    paymentMethod,
                    bankName: paymentMethod === 'BANK' ? bankName : null,
                    bankRef: paymentMethod === 'BANK' ? bankRef.trim() || null : null,
                    depositDeducted: finalDepositDeducted,
                    createdAt: date,
                    items: validItems.map(it => ({
                        productId: String(it.productId),
                        quantity: it.quantity,
                        price: it.price,
                        purchasePriceCurrency: it.purchasePriceCurrency,
                        sellingPrice: updateSellingPrices ? it.sellingPrice : null
                    }))
                })
            })

            if (res.ok) {
                router.push('/purchases')
                router.refresh()
            } else {
                const data = await res.json().catch(() => ({}))
                alert(data.error || 'حدث خطأ أثناء حفظ فاتورة المشتريات')
                setSubmitting(false)
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
            setSubmitting(false)
        }
    }

    if (loading) {
        return (
            <main className="min-h-screen bg-[#f6f8fa] flex flex-col">
                <Navbar />
                <div className="flex-1 flex items-center justify-center gap-2 text-slate-500">
                    <Loader2 className="animate-spin text-blue-700" size={24} />
                    <span className="text-sm font-semibold">جاري تحميل الأصناف والموردين...</span>
                </div>
            </main>
        )
    }

    return (
        <>
            <main className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#f6f8fa] flex flex-col">
                <Navbar />

                <form
                    onSubmit={handleSubmit}
                    className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2.5 sm:px-4 py-2 gap-2"
                >
                    {/* 1. ULTRA-SLIM SINGLE-ROW HEADER (بيانات فاتورة المشتريات) */}
                    <section className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
                            {/* Back + Date + Invoice No */}
                            <div className="lg:col-span-3 flex items-center gap-1.5">
                                <Link
                                    href="/purchases"
                                    className="w-8 h-8 rounded-lg border border-gray-200 text-slate-600 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center shrink-0 transition-colors"
                                    title="سجل المشتريات"
                                >
                                    <ArrowLeft size={15} />
                                </Link>
                                <div className="relative flex-1">
                                    <Calendar
                                        size={12}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                    />
                                    <input
                                        type="date"
                                        value={date}
                                        onChange={e => setDate(e.target.value)}
                                        required
                                        title="تاريخ الشراء"
                                        className="w-full h-8 pr-6 pl-1.5 rounded-lg border border-gray-300 bg-white text-[11px] font-mono font-semibold text-slate-800 outline-none focus:border-blue-600"
                                    />
                                </div>
                                <input
                                    type="text"
                                    value={invoiceNumber}
                                    onChange={e => setInvoiceNumber(e.target.value)}
                                    placeholder="رقم الفاتورة"
                                    className="w-24 h-8 px-2 rounded-lg border border-gray-300 bg-white text-[11px] font-mono font-semibold text-slate-800 outline-none focus:border-blue-600"
                                />
                            </div>

                            {/* Supplier Dropdown + Custom Name */}
                            <div className="lg:col-span-4 flex items-center gap-1.5">
                                <div className="relative flex-1">
                                    <Building2
                                        size={13}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-700 pointer-events-none"
                                    />
                                    <select
                                        value={supplierId}
                                        onChange={e => handleSupplierChange(e.target.value)}
                                        className="w-full h-8 pr-7 pl-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                    >
                                        <option value="">-- اختر المصنع / المورد --</option>
                                        {suppliersList.map(s => (
                                            <option key={s.id} value={s.id}>
                                                {s.name} {s.company ? `(${s.company})` : ''}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                {!supplierId && (
                                    <input
                                        type="text"
                                        value={supplier}
                                        onChange={e => setSupplier(e.target.value)}
                                        placeholder="أو اكتب اسم مورد..."
                                        className="w-36 h-8 px-2 rounded-lg border border-gray-300 bg-white text-xs text-slate-800 outline-none focus:border-blue-600"
                                    />
                                )}
                            </div>

                            {/* Live Supplier Advance Balance Chip */}
                            <div className="lg:col-span-2 flex items-center">
                                {selectedSupplierObj ? (
                                    <div
                                        className={`w-full h-8 px-2.5 rounded-lg border flex items-center justify-between text-[11px] ${
                                            availableAdvance > 0
                                                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                : 'bg-slate-50 border-gray-200 text-slate-500'
                                        }`}
                                        title={`وديعتنا المسبقة لدى ${selectedSupplierObj.name}`}
                                    >
                                        <span className="text-[10px] font-semibold">وديعتنا:</span>
                                        <span dir="ltr" className="font-mono font-bold tabular-nums">
                                            {currency === 'USD' ? '$' : ''}
                                            {Number(availableAdvance).toLocaleString('en-US')}
                                            {currency === 'AED' ? ' د.إ' : currency === 'SDG' ? ' ج.س' : ''}
                                        </span>
                                    </div>
                                ) : (
                                    <div className="w-full h-8 px-2 rounded-lg border border-dashed border-gray-200 bg-slate-50/60 flex items-center justify-center text-[11px] text-slate-400">
                                        فاتورة مشتريات
                                    </div>
                                )}
                            </div>

                            {/* Currency + Exchange Rate */}
                            <div className="lg:col-span-3 flex items-center gap-1.5">
                                <select
                                    value={currency}
                                    onChange={e => handleCurrencyChange(e.target.value as any)}
                                    title="عملة الشراء"
                                    className="flex-1 h-8 px-2 rounded-lg border border-gray-300 bg-white text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-600"
                                >
                                    <option value="USD">دولار (USD)</option>
                                    <option value="AED">درهم (AED)</option>
                                    <option value="SDG">جنيه (SDG)</option>
                                </select>
                                <input
                                    type="number"
                                    step="any"
                                    dir="ltr"
                                    title="سعر الصرف"
                                    value={currency === 'SDG' ? '1.00' : currencyRate}
                                    readOnly={currency === 'SDG'}
                                    onChange={e => handleRateChange(e.target.value)}
                                    className={`w-24 h-8 px-2 rounded-lg border text-[11px] font-mono font-bold text-center tabular-nums outline-none ${
                                        currency === 'SDG'
                                            ? 'bg-slate-50 border-gray-200 text-slate-500'
                                            : 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                    }`}
                                />
                            </div>
                        </div>
                    </section>

                    {/* 2. FLEXIBLE MIDDLE ITEMS TABLE (Progressive Smart Steel Search!) */}
                    <section className="flex-1 min-h-[190px] bg-white border border-gray-200 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col overflow-hidden">
                        <div className="shrink-0 px-3 py-1.5 border-b border-gray-100 flex items-center justify-between gap-2 bg-slate-50/40">
                            <div className="flex items-center gap-2">
                                <h2 className="text-xs font-bold text-slate-900">أصناف فاتورة المشتريات</h2>
                                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                                    {validItems.length} صنف · {totalUnits} قطعة
                                    {purchaseTotalTons > 0 ? ` · ${purchaseTotalTons} طن` : ''}
                                </span>
                                <span className="hidden lg:inline text-[11px] text-slate-400">
                                    تُعتمد الكميات في المخزون عند الاستلام الفعلي في «فواتير الاستلام»
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={addRow}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-gray-200 hover:border-blue-200 text-[11px] font-semibold transition-colors"
                            >
                                <Plus size={13} />
                                <span>إضافة سطر</span>
                            </button>
                        </div>

                        <div
                            className="flex-1 min-h-0 overflow-y-auto overflow-x-auto"
                            onScroll={() => {
                                if (openRowDropdownId !== null) updateDropdownPosition(openRowDropdownId)
                            }}
                        >
                            <table className="w-full text-right border-collapse min-w-[760px]">
                                <thead className="sticky top-0 z-10 bg-slate-50 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                    <tr>
                                        <th className="py-1.5 px-2 text-center w-9">#</th>
                                        <th className="py-1.5 px-2">الصنف (بحث تدريجي ذكي)</th>
                                        <th className="py-1.5 px-2 text-center w-24">الكمية</th>
                                        <th className="py-1.5 px-2 text-center w-36">
                                            سعر الشراء ({currency === 'USD' ? 'USD' : currency === 'AED' ? 'AED' : 'ج.س'})
                                        </th>
                                        <th className="py-1.5 px-2 text-center w-32">سعر البيع (ج.س)</th>
                                        <th className="py-1.5 px-3 text-left w-36">
                                            {isForeignCurrency ? `الإجمالي (${currency} / ج.س)` : 'الإجمالي (ج.س)'}
                                        </th>
                                        <th className="py-1.5 px-1.5 text-center w-9"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-xs">
                                    {rows.map((row, idx) => {
                                        const lineCurr =
                                            row.productId !== null
                                                ? (currency === 'SDG' ? row.price : row.purchasePriceCurrency) * row.quantity
                                                : 0
                                        const lineSDG =
                                            row.productId !== null ? Math.round(row.price * row.quantity) : 0
                                        const isPickerOpen = openRowDropdownId === row.rowId

                                        return (
                                            <tr key={row.rowId} className="hover:bg-slate-50/60">
                                                <td className="py-1.5 px-2 text-center font-mono text-[11px] text-slate-400">
                                                    {idx + 1}
                                                </td>

                                                <td className="py-1.5 px-2" data-purchase-picker="true">
                                                    <div className="relative">
                                                        <input
                                                            ref={el => {
                                                                searchInputRefs.current[row.rowId] = el
                                                            }}
                                                            type="text"
                                                            value={row.searchQuery}
                                                            onFocus={() => openRowPicker(row.rowId)}
                                                            onChange={e => {
                                                                const val = e.target.value
                                                                updateRow(row.rowId, {
                                                                    searchQuery: val,
                                                                    ...(row.productId && val !== row.name
                                                                        ? { productId: null, name: '', price: 0, purchasePriceCurrency: 0 }
                                                                        : {})
                                                                })
                                                                openRowPicker(row.rowId)
                                                            }}
                                                            onKeyDown={e => {
                                                                if (!isPickerOpen) {
                                                                    if (e.key === 'ArrowDown') openRowPicker(row.rowId)
                                                                    return
                                                                }
                                                                if (e.key === 'ArrowDown') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i =>
                                                                        Math.min(activeDropdownMatches.length - 1, i + 1)
                                                                    )
                                                                } else if (e.key === 'ArrowUp') {
                                                                    e.preventDefault()
                                                                    setHighlightedOptionIdx(i => Math.max(0, i - 1))
                                                                } else if (e.key === 'Enter' && activeDropdownMatches.length > 0) {
                                                                    e.preventDefault()
                                                                    const chosen =
                                                                        activeDropdownMatches[highlightedOptionIdx] ||
                                                                        activeDropdownMatches[0]
                                                                    if (chosen) selectProductForRow(row.rowId, chosen)
                                                                } else if (e.key === 'Escape') {
                                                                    setOpenRowDropdownId(null)
                                                                }
                                                            }}
                                                            placeholder="ابحث باختصار: م 3*6 عدنان 0.8 ..."
                                                            className={`w-full h-8 pl-7 pr-2.5 rounded-lg border text-xs font-semibold outline-none transition-colors ${
                                                                row.productId
                                                                    ? 'bg-white border-gray-300 text-slate-900 focus:border-blue-600'
                                                                    : 'bg-slate-50/70 border-gray-200 text-slate-800 focus:bg-white focus:border-blue-600'
                                                            }`}
                                                        />
                                                        <Search
                                                            size={12}
                                                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                                        />
                                                    </div>
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    <input
                                                        ref={el => {
                                                            qtyInputRefs.current[row.rowId] = el
                                                        }}
                                                        type="number"
                                                        min="1"
                                                        dir="ltr"
                                                        disabled={!row.productId}
                                                        value={row.productId ? row.quantity : ''}
                                                        onChange={e =>
                                                            updateRow(row.rowId, {
                                                                quantity: Math.max(1, parseInt(e.target.value, 10) || 1)
                                                            })
                                                        }
                                                        className="w-full h-8 px-1.5 rounded-lg border border-gray-300 disabled:border-gray-100 disabled:bg-slate-50 text-center font-mono font-bold text-xs text-slate-900 tabular-nums outline-none focus:border-blue-600"
                                                    />
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    <div className="flex flex-col items-center">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            step="any"
                                                            dir="ltr"
                                                            disabled={!row.productId}
                                                            value={
                                                                !row.productId
                                                                    ? ''
                                                                    : currency === 'SDG'
                                                                    ? row.price
                                                                    : row.purchasePriceCurrency
                                                            }
                                                            onChange={e => {
                                                                const v = Math.max(0, parseFloat(e.target.value) || 0)
                                                                if (currency === 'SDG') {
                                                                    updateRow(row.rowId, {
                                                                        price: Math.round(v),
                                                                        purchasePriceCurrency: v
                                                                    })
                                                                } else {
                                                                    const sdgP = Math.round(v * rateVal)
                                                                    updateRow(row.rowId, {
                                                                        purchasePriceCurrency: v,
                                                                        price: sdgP,
                                                                        sellingPrice:
                                                                            row.sellingPrice <= sdgP
                                                                                ? Math.round(sdgP * 1.15)
                                                                                : row.sellingPrice
                                                                    })
                                                                }
                                                            }}
                                                            className="w-full h-8 px-2 rounded-lg border border-gray-300 disabled:border-gray-100 disabled:bg-slate-50 text-center font-mono font-bold text-xs text-blue-800 tabular-nums outline-none focus:border-blue-600"
                                                        />
                                                        {isForeignCurrency && row.productId && row.price > 0 && (
                                                            <span className="text-[9.5px] font-mono text-slate-400 mt-0.5 leading-none">
                                                                {row.price.toLocaleString('en-US')} ج.س
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>

                                                <td className="py-1.5 px-2 text-center">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        dir="ltr"
                                                        disabled={!row.productId || !updateSellingPrices}
                                                        value={row.productId ? row.sellingPrice : ''}
                                                        onChange={e =>
                                                            updateRow(row.rowId, {
                                                                sellingPrice: Math.max(0, parseFloat(e.target.value) || 0)
                                                            })
                                                        }
                                                        className="w-full h-8 px-2 rounded-lg border border-gray-200 disabled:bg-slate-50 disabled:text-slate-400 text-center font-mono font-semibold text-xs text-emerald-700 tabular-nums outline-none focus:border-emerald-600"
                                                    />
                                                </td>

                                                <td className="py-1.5 px-3 text-left font-mono tabular-nums whitespace-nowrap">
                                                    {row.productId ? (
                                                        isForeignCurrency ? (
                                                            <div className="leading-tight">
                                                                <div dir="ltr" className="font-bold text-xs text-blue-800">
                                                                    {formatForeign(lineCurr)}
                                                                </div>
                                                                <div className="text-[10px] font-semibold text-slate-500">
                                                                    {lineSDG.toLocaleString('en-US')} ج.س
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span className="font-bold text-xs text-slate-900">
                                                                {lineSDG.toLocaleString('en-US')}
                                                            </span>
                                                        )
                                                    ) : (
                                                        <span className="text-slate-300">—</span>
                                                    )}
                                                </td>

                                                <td className="py-1.5 px-1.5 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() => removeRow(row.rowId)}
                                                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                                        title="حذف السطر"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {/* 3. COMPACT BOTTOM DOCK (Payment Method + 5 Company Banks + Summary + Actions) */}
                    <section className="shrink-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
                        {/* RIGHT PANEL (lg:col-span-8): Payment Method & 5-Company-Bank Details */}
                        <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-2.5">
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-slate-900">طريقة السداد للمصنع / المورد</span>
                                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={updateSellingPrices}
                                            onChange={e => setUpdateSellingPrices(e.target.checked)}
                                            className="w-3.5 h-3.5 rounded accent-blue-700"
                                        />
                                        <span>تحديث أسعار البيع المقترحة</span>
                                    </label>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                    {[
                                        { id: 'DEPOSIT_DEDUCTION', label: 'خصم من وديعتنا', icon: Wallet },
                                        { id: 'BANK', label: 'تحويل بنكي', icon: Landmark },
                                        { id: 'CASH', label: 'نقداً (كاش)', icon: Banknote },
                                        { id: 'CREDIT', label: 'آجل (على الحساب)', icon: CheckCircle2 }
                                    ].map(opt => {
                                        const Icon = opt.icon
                                        const active = paymentMethod === opt.id
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setPaymentMethod(opt.id as any)}
                                                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                                                    active
                                                        ? 'bg-blue-700 text-white border-blue-700'
                                                        : 'bg-white text-slate-700 border-gray-200 hover:bg-blue-50 hover:text-blue-700'
                                                }`}
                                            >
                                                <Icon size={13} />
                                                <span>{opt.label}</span>
                                            </button>
                                        )
                                    })}
                                </div>

                                {paymentMethod === 'BANK' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-gray-100">
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                                                البنك المحوَّل منه (بنوك الشركة الخمسة)
                                            </label>
                                            <select
                                                value={bankName}
                                                onChange={e => setBankName(e.target.value)}
                                                className="w-full h-8 px-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                            >
                                                {COMPANY_BANKS.map(b => (
                                                    <option key={b.key} value={b.name}>
                                                        {b.name}
                                                        {b.name === defaultBranchBank ? ' (بنك الفرع)' : ''}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-1">
                                                رقم الإشعار / المرجع البنكي
                                            </label>
                                            <input
                                                type="text"
                                                dir="ltr"
                                                value={bankRef}
                                                onChange={e => setBankRef(e.target.value)}
                                                placeholder="اختياري — رقم إشعار التحويل"
                                                className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white font-mono text-xs text-right outline-none focus:border-blue-600"
                                            />
                                        </div>
                                    </div>
                                )}

                                {paymentMethod === 'DEPOSIT_DEDUCTION' && (
                                    <div className="text-[11px] bg-blue-50/70 border border-blue-200 text-blue-900 rounded-lg px-3 py-2 font-semibold">
                                        سيُخصم إجمالي الفاتورة تلقائياً من رصيد وديعتنا المودعة لدى المورد ({selectedSupplierObj?.name || 'المورد المحدد'}).
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* LEFT PANEL (lg:col-span-4): Compact Financial Summary + Direct Actions */}
                        <aside className="lg:col-span-4 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2.5">
                            <div className="space-y-1.5 text-xs">
                                <div className="flex items-center justify-between">
                                    <span className="text-slate-600 font-semibold">إجمالي فاتورة المشتريات</span>
                                    {isForeignCurrency ? (
                                        <div className="text-left leading-tight">
                                            <div dir="ltr" className="font-mono font-bold text-lg text-blue-700 tabular-nums leading-none">
                                                {formatForeign(totalInCurrency)}{' '}
                                                <span className="text-[10px] font-semibold">{currency}</span>
                                            </div>
                                            <div className="font-mono font-semibold text-[11px] text-slate-500 tabular-nums mt-0.5">
                                                {totalInSDG.toLocaleString('en-US')} ج.س
                                            </div>
                                        </div>
                                    ) : (
                                        <span className="font-mono font-bold text-lg text-blue-700 tabular-nums leading-none">
                                            {totalInSDG.toLocaleString('en-US')}{' '}
                                            <span className="text-[10px] font-sans font-semibold text-slate-500">ج.س</span>
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={submitting || validItems.length === 0}
                                    className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                    {submitting ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                    <span>حفظ واعتماد فاتورة المشتريات</span>
                                </Button>

                                <div className="grid grid-cols-2 gap-1.5">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={handleReset}
                                        disabled={submitting}
                                        className="h-8 text-[11px] font-semibold flex items-center justify-center gap-1"
                                    >
                                        <RotateCcw size={12} />
                                        <span>جديد</span>
                                    </Button>
                                    <Link
                                        href="/purchases"
                                        className="h-8 rounded-lg border border-gray-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                                    >
                                        <ArrowLeft size={12} />
                                        <span>خروج</span>
                                    </Link>
                                </div>
                            </div>
                        </aside>
                    </section>
                </form>
            </main>

            {/* Fixed Floating Smart Product Search Popover */}
            {openRowDropdownId !== null && dropdownCoords && activeDropdownRow && (
                <div
                    data-purchase-dropdown="true"
                    dir="rtl"
                    style={{
                        position: 'fixed',
                        top: dropdownCoords.openUpward ? undefined : dropdownCoords.top,
                        bottom: dropdownCoords.openUpward
                            ? window.innerHeight - dropdownCoords.top
                            : undefined,
                        left: dropdownCoords.left,
                        width: dropdownCoords.width,
                        zIndex: 60
                    }}
                    className="bg-white border border-gray-200 rounded-xl shadow-2xl max-h-64 overflow-y-auto divide-y divide-gray-100"
                >
                    <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[10.5px] text-slate-500 font-semibold sticky top-0 border-b border-gray-100">
                        <span>النتائج المطابقة ({activeDropdownMatches.length})</span>
                        <span className="text-[10px] text-slate-400">↑↓ للتنقل · Enter للاختيار</span>
                    </div>
                    {activeDropdownMatches.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">لا توجد أصناف مطابقة</div>
                    ) : (
                        activeDropdownMatches.map((prod, optIdx) => (
                            <button
                                key={prod.id}
                                type="button"
                                onMouseDown={e => {
                                    e.preventDefault()
                                    selectProductForRow(activeDropdownRow.rowId, prod)
                                }}
                                onMouseEnter={() => setHighlightedOptionIdx(optIdx)}
                                className={`w-full px-3 py-2 text-right flex items-center justify-between gap-3 text-xs transition-colors ${
                                    optIdx === highlightedOptionIdx
                                        ? 'bg-blue-50 text-blue-950'
                                        : 'hover:bg-slate-50 text-slate-800'
                                }`}
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-slate-900 truncate">
                                        {prod.name}
                                        {prod.thickness ? (
                                            <span className="text-[10px] font-mono px-1.5 rounded bg-slate-100 text-slate-600 mr-1.5">
                                                {prod.thickness}مم
                                            </span>
                                        ) : null}
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                                        المخزون الحالي: {prod.quantity}
                                    </div>
                                </div>
                                <div className="text-left shrink-0 font-mono text-xs font-bold text-slate-700" dir="ltr">
                                    {prod.purchasePriceUSD > 0 ? `$${prod.purchasePriceUSD}` : '—'}
                                </div>
                            </button>
                        ))
                    )}
                </div>
            )}
        </>
    )
}
