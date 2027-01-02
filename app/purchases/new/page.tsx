'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { getUnitWeightKg } from '@/lib/tonnage'
import {
    Plus,
    Trash2,
    Package,
    Save,
    ArrowRight,
    Loader2
} from 'lucide-react'
import Link from 'next/link'

interface Product {
    id: number
    name: string
    quantity: number
    type?: string
    thickness?: number
    purchasePriceUSD: number
    price: number
    category?: {
        sellingPricePerTonUSD?: number
    }
}

interface PurchaseItem {
    productId: string
    quantity: number
    price: number
    purchasePriceCurrency: number
    sellingPrice: number
}

export default function NewPurchase() {
    const router = useRouter()

    const getTodayLocal = () => {
        const d = new Date()
        const offset = d.getTimezoneOffset()
        const local = new Date(d.getTime() - (offset * 60 * 1000))
        return local.toISOString().split('T')[0]
    }

    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)

    const [invoiceNumber, setInvoiceNumber] = useState('')
    const [supplier, setSupplier] = useState('')
    const [supplierId, setSupplierId] = useState('')
    const [suppliersList, setSuppliersList] = useState<any[]>([])
    const [selectedSupplierObj, setSelectedSupplierObj] = useState<any>(null)
    const [date, setDate] = useState(getTodayLocal())

    const [currency, setCurrency] = useState<'SDG' | 'USD' | 'AED' | string>('USD')
    const [currencyRate, setCurrencyRate] = useState<string>('2700')

    const [paymentMethod, setPaymentMethod] = useState<'DEPOSIT_DEDUCTION' | 'BANK' | 'CHEQUE' | 'CASH' | 'CREDIT'>('DEPOSIT_DEDUCTION')
    const [bankName, setBankName] = useState('بنك الخرطوم (بنكك)')
    const [customBankName, setCustomBankName] = useState('')
    const [bankRef, setBankRef] = useState('')
    const [chequeNumber, setChequeNumber] = useState('')
    const [chequeBank, setChequeBank] = useState('')
    const [depositDeducted] = useState<string>('')

    const [updateSellingPrices, setUpdateSellingPrices] = useState(true)
    const [targetMarginPct, setTargetMarginPct] = useState<number>(15)

    const [items, setItems] = useState<PurchaseItem[]>([
        { productId: '', quantity: 1, price: 0, purchasePriceCurrency: 0, sellingPrice: 0 }
    ])

    useEffect(() => {
        Promise.all([
            fetch('/api/products', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/suppliers', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/settings', { cache: 'no-store' }).then(res => res.json()).catch(() => null)
        ]).then(([productsData, suppliersData, rateData, settingsData]) => {
            if (Array.isArray(productsData)) setProducts(productsData)
            if (Array.isArray(suppliersData)) setSuppliersList(suppliersData)
            if (rateData && rateData.rate > 0) {
                setCurrencyRate(rateData.rate.toString())
            }
            if (settingsData && settingsData.targetNetProfitMargin !== undefined && settingsData.targetNetProfitMargin !== null) {
                setTargetMarginPct(Math.max(0, Number(settingsData.targetNetProfitMargin)))
            }
            setLoading(false)
        }).catch(console.error)
    }, [])

    const calcSuggestedSaleFromCost = (costSDG: number) => {
        if (!costSDG || costSDG <= 0) return 0
        const raw = costSDG * (1 + targetMarginPct / 100)
        return raw >= 5000 ? Math.round(raw / 500) * 500 : Math.round(raw)
    }

    const rateVal = parseFloat(currencyRate) || 1

    const addItem = () => {
        setItems([...items, { productId: '', quantity: 1, price: 0, purchasePriceCurrency: 0, sellingPrice: 0 }])
    }

    const removeItem = (index: number) => {
        const newItems = [...items]
        newItems.splice(index, 1)
        setItems(newItems)
    }

    const updateItem = (index: number, field: keyof PurchaseItem, value: any) => {
        const newItems = [...items]
        const current = { ...newItems[index], [field]: value }

        if (field === 'productId' && value) {
            const product = products.find(p => p.id.toString() === value)
            if (product) {
                const initialPriceCurr = currency === 'USD' ? (product.purchasePriceUSD || 0) : 0
                current.purchasePriceCurrency = initialPriceCurr
                current.price = currency === 'SDG' ? (product.price || 0) : Math.round(initialPriceCurr * rateVal)
                current.sellingPrice =
                    current.price > 0
                        ? calcSuggestedSaleFromCost(current.price)
                        : (product.price || 0)
            }
        }

        if (field === 'purchasePriceCurrency') {
            const priceCurr = parseFloat(value) || 0
            current.price = currency === 'SDG' ? priceCurr : Math.round(priceCurr * rateVal)
            if (current.price > 0) {
                current.sellingPrice = calcSuggestedSaleFromCost(current.price)
            }
        }

        if (field === 'price') {
            const pSDG = parseFloat(value) || 0
            if (currency !== 'SDG' && rateVal > 0) {
                current.purchasePriceCurrency = parseFloat((pSDG / rateVal).toFixed(2))
            }
            if (pSDG > 0 && (!current.sellingPrice || current.sellingPrice <= pSDG)) {
                current.sellingPrice = calcSuggestedSaleFromCost(pSDG)
            }
        }

        newItems[index] = current
        setItems(newItems)
    }

    const totalInCurrency = items.reduce((sum, item) => sum + ((currency === 'SDG' ? item.price : item.purchasePriceCurrency) * item.quantity), 0)
    const totalInSDG = items.reduce((sum, item) => sum + (item.price * item.quantity), 0)

    const handleSupplierChange = (id: string) => {
        setSupplierId(id)
        const found = suppliersList.find(s => s.id.toString() === id)
        setSelectedSupplierObj(found || null)
        if (found) {
            setSupplier(found.name)
            const advBalance = found.advanceBalanceByCurrency?.[currency] || 0
            if (advBalance > 0) {
                setPaymentMethod('DEPOSIT_DEDUCTION')
            }
        } else {
            setSupplier('')
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()

        if (items.some(item => !item.productId || item.quantity <= 0)) {
            alert('يرجى التحقق من جميع الأصناف والكميات')
            return
        }

        setSubmitting(true)
        const finalBankName = bankName === 'OTHER' ? customBankName : bankName

        let finalDepositDeducted = 0
        if (paymentMethod === 'DEPOSIT_DEDUCTION') {
            finalDepositDeducted = totalInCurrency
        } else if (depositDeducted) {
            finalDepositDeducted = parseFloat(depositDeducted) || 0
        }

        try {
            const res = await fetch('/api/purchases', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    invoiceNumber,
                    supplier: supplier || 'مورد عام',
                    supplierId: supplierId || null,
                    currency,
                    currencyRate: rateVal,
                    paymentMethod,
                    bankName: paymentMethod === 'BANK' ? finalBankName : null,
                    bankRef: paymentMethod === 'BANK' ? bankRef : null,
                    chequeNumber: paymentMethod === 'CHEQUE' ? chequeNumber : null,
                    chequeBank: paymentMethod === 'CHEQUE' ? chequeBank : null,
                    depositDeducted: finalDepositDeducted,
                    createdAt: date,
                    items: items.map(it => ({
                        productId: it.productId,
                        quantity: it.quantity,
                        price: it.price,
                        purchasePriceCurrency: it.purchasePriceCurrency,
                        sellingPrice: updateSellingPrices ? it.sellingPrice : null
                    }))
                })
            })

            if (res.ok) {
                router.push('/purchases')
            } else {
                const data = await res.json()
                alert(data.error || 'حدث خطأ أثناء حفظ الفاتورة')
                setSubmitting(false)
            }
        } catch (error) {
            console.error(error)
            alert('تعذر الاتصال بالخادم')
            setSubmitting(false)
        }
    }

    if (loading) return (
        <main className="min-h-screen bg-[#f6f8fa] flex items-center justify-center">
            <Loader2 className="animate-spin text-purple-500" size={40} />
        </main>
    )

    const availableAdvance = selectedSupplierObj?.advanceBalanceByCurrency?.[currency] || 0
    const purchaseTotalTons = Number(
        (
            items.reduce((sum: number, it: any) => {
                const pObj = products.find((p: any) => String(p.id) === String(it.productId))
                const unitKg = getUnitWeightKg(pObj)
                return sum + unitKg * (parseInt(it.quantity, 10) || 0)
            }, 0) / 1000
        ).toFixed(3)
    )

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <Link href="/purchases" className="h-8 px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-1 text-xs font-bold text-slate-700 shrink-0">
                        <ArrowRight size={14} />
                        <span>المشتريات</span>
                    </Link>
                    <div className="min-w-0">
                        <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5 leading-tight truncate">
                            <Package className="text-purple-600 shrink-0" size={16} />
                            <span>فاتورة مشتريات وتوريد شحنة جديدة</span>
                        </h1>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            تسجيل فاتورة الشراء مع المصنع والخصم من الودائع (الدخول الفعلي للمخزون عبر «الوارد المستلم»)
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg font-mono">
                        هامش الربح: {targetMarginPct}%
                    </span>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-bold text-purple-900 bg-purple-50 border border-purple-200 px-2.5 py-1.5 rounded-lg shrink-0">
                        <input
                            type="checkbox"
                            checked={updateSellingPrices}
                            onChange={(e) => setUpdateSellingPrices(e.target.checked)}
                            className="rounded text-purple-600 focus:ring-purple-500 w-3.5 h-3.5"
                        />
                        <span>تحديث أسعار البيع بالمخزن فوراً</span>
                    </label>
                </div>
            </section>

            <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col gap-2">
                {/* Compact Metadata + Payment Card */}
                <Card noPadding className="shrink-0 p-2.5 border border-slate-200 shadow-2xs rounded-xl bg-white space-y-2">
                    <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                        <div className="md:col-span-2">
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">المصنع / المورد المسجل</label>
                            <select
                                value={supplierId}
                                onChange={(e) => handleSupplierChange(e.target.value)}
                                className="w-full h-8 border border-slate-200 rounded-lg px-2 font-bold text-slate-800 bg-slate-50 focus:bg-white outline-none text-xs"
                            >
                                <option value="">-- مورد عام / جديد --</option>
                                {suppliersList.map(s => (
                                    <option key={s.id} value={s.id}>{s.name} {s.company ? `(${s.company})` : ''}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">اسم المورد</label>
                            <input
                                type="text"
                                value={supplier}
                                onChange={e => { setSupplier(e.target.value); setSupplierId(''); setSelectedSupplierObj(null) }}
                                className="w-full h-8 border border-slate-200 rounded-lg px-2 font-bold text-slate-800 bg-slate-50 focus:bg-white outline-none text-xs"
                                placeholder="مورد عام..."
                            />
                        </div>

                        <div>
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">رقم الفاتورة</label>
                            <input
                                type="text"
                                value={invoiceNumber}
                                onChange={e => setInvoiceNumber(e.target.value)}
                                className="w-full h-8 border border-slate-200 rounded-lg px-2 font-bold font-mono text-slate-800 bg-slate-50 focus:bg-white outline-none text-xs"
                                placeholder="INV-001"
                            />
                        </div>

                        <div>
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">التاريخ</label>
                            <input
                                type="date"
                                value={date}
                                onChange={e => setDate(e.target.value)}
                                required
                                className="w-full h-8 border border-slate-200 rounded-lg px-2 font-bold font-mono text-slate-800 bg-slate-50 focus:bg-white outline-none text-[11px]"
                            />
                        </div>

                        <div>
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">عملة الشراء</label>
                            <select
                                value={currency}
                                onChange={(e) => setCurrency(e.target.value)}
                                className="w-full h-8 border border-slate-200 rounded-lg px-2 font-bold text-xs bg-slate-50 focus:bg-white outline-none"
                            >
                                <option value="USD">USD ($)</option>
                                <option value="AED">AED (د.إ)</option>
                                <option value="SDG">SDG (ج.س)</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end pt-1.5 border-t border-slate-100">
                        {currency !== 'SDG' && (
                            <div>
                                <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">سعر الصرف ({currency})</label>
                                <input
                                    type="number"
                                    value={currencyRate}
                                    onChange={(e) => setCurrencyRate(e.target.value)}
                                    className="w-full h-8 border border-slate-200 rounded-lg px-2 font-black font-mono text-xs text-emerald-700 bg-slate-50 focus:bg-white outline-none"
                                    placeholder="2700"
                                />
                            </div>
                        )}

                        <div className={currency === 'SDG' ? 'md:col-span-3' : 'md:col-span-2'}>
                            <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">طريقة السداد / الخصم</label>
                            <select
                                value={paymentMethod}
                                onChange={(e: any) => setPaymentMethod(e.target.value)}
                                className="w-full h-8 border border-purple-200 rounded-lg px-2 font-bold text-xs bg-purple-50 text-purple-900 focus:bg-white outline-none"
                            >
                                <option value="DEPOSIT_DEDUCTION">خصم من رصيدنا المودع مسبقاً لدى المصنع</option>
                                <option value="BANK">تحويل بنكي من حسابنا</option>
                                <option value="CHEQUE">شيك مصرفي</option>
                                <option value="CASH">كاش (نقداً)</option>
                                <option value="CREDIT">آجل (على الحساب)</option>
                            </select>
                        </div>

                        {paymentMethod === 'BANK' && (
                            <>
                                <div>
                                    <label className="block text-[10.5px] font-bold text-blue-700 mb-0.5">البنك</label>
                                    <select value={bankName} onChange={(e) => setBankName(e.target.value)} className="w-full h-8 border border-blue-200 rounded-lg px-2 bg-blue-50/40 text-xs font-bold outline-none">
                                        <option value="بنك الخرطوم (بنكك)">بنك الخرطوم (بنكك)</option>
                                        <option value="بنك فيصل الإسلامي">بنك فيصل الإسلامي</option>
                                        <option value="بنك أم درمان الوطني">بنك أم درمان الوطني</option>
                                        <option value="بنك النيل">بنك النيل</option>
                                        <option value="بنك البركة">بنك البركة</option>
                                        <option value="بنك دبي الإسلامي">بنك دبي الإسلامي</option>
                                        <option value="بنك أبوظبي الأول">بنك أبوظبي الأول</option>
                                        <option value="OTHER">بنك آخر...</option>
                                    </select>
                                </div>
                                {bankName === 'OTHER' && (
                                    <div>
                                        <label className="block text-[10.5px] font-bold text-blue-700 mb-0.5">اسم البنك</label>
                                        <input type="text" value={customBankName} onChange={(e) => setCustomBankName(e.target.value)} placeholder="اسم البنك..." className="w-full h-8 border border-blue-200 rounded-lg px-2 bg-white text-xs font-bold outline-none" />
                                    </div>
                                )}
                                <div>
                                    <label className="block text-[10.5px] font-bold text-blue-700 mb-0.5">رقم الإشعار *</label>
                                    <input type="text" value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="TRX-98745" className="w-full h-8 border border-blue-200 rounded-lg px-2 bg-white text-xs font-mono font-bold text-blue-800 outline-none" />
                                </div>
                            </>
                        )}

                        {paymentMethod === 'CHEQUE' && (
                            <>
                                <div>
                                    <label className="block text-[10.5px] font-bold text-purple-700 mb-0.5">رقم الشيك *</label>
                                    <input type="text" value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} placeholder="رقم الشيك" className="w-full h-8 border border-purple-200 rounded-lg px-2 bg-white text-xs font-mono font-bold outline-none" />
                                </div>
                                <div>
                                    <label className="block text-[10.5px] font-bold text-purple-700 mb-0.5">بنك الشيك</label>
                                    <input type="text" value={chequeBank} onChange={(e) => setChequeBank(e.target.value)} placeholder="بنك الخرطوم..." className="w-full h-8 border border-purple-200 rounded-lg px-2 bg-white text-xs font-bold outline-none" />
                                </div>
                            </>
                        )}

                        {selectedSupplierObj && paymentMethod !== 'BANK' && paymentMethod !== 'CHEQUE' && (
                            <div className="md:col-span-3 flex flex-wrap items-center gap-1.5 bg-purple-50/70 border border-purple-200 rounded-lg px-2.5 h-8 text-[10.5px] font-mono font-bold overflow-hidden">
                                <span className="font-sans text-purple-900">ودائع {selectedSupplierObj.name}:</span>
                                <span className="text-emerald-700">${(selectedSupplierObj.advanceBalanceByCurrency?.USD || 0).toLocaleString()}</span>
                                <span className="text-blue-700">{(selectedSupplierObj.advanceBalanceByCurrency?.AED || 0).toLocaleString()} د.إ</span>
                                <span className="text-slate-700">{(selectedSupplierObj.advanceBalanceByCurrency?.SDG || 0).toLocaleString()} ج</span>
                            </div>
                        )}
                    </div>
                </Card>

                {/* Bounded Scrollable Items Workspace */}
                <Card noPadding className="flex-1 min-h-0 overflow-hidden border border-slate-200 shadow-2xs rounded-xl bg-white flex flex-col">
                    <div className="shrink-0 px-3 py-1.5 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between gap-2">
                        <h2 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                            <Package size={14} className="text-purple-600" />
                            <span>أصناف الشحنة ({items.length})</span>
                        </h2>
                        <button
                            type="button"
                            onClick={addItem}
                            className="h-7 px-2.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                            <Plus size={13} />
                            <span>إضافة صنف</span>
                        </button>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2.5 space-y-2">
                        {items.map((item, index) => (
                            <div key={index} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end bg-slate-50/80 p-2.5 rounded-xl border border-slate-200">
                                <div className="md:col-span-4">
                                    <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">الصنف</label>
                                    <select
                                        value={item.productId}
                                        onChange={e => updateItem(index, 'productId', e.target.value)}
                                        required
                                        className="w-full h-8 border border-slate-300 rounded-lg px-2 outline-none focus:border-purple-500 font-bold text-slate-800 bg-white text-xs"
                                    >
                                        <option value="">-- اختر الصنف --</option>
                                        {products.map(p => (
                                            <option key={p.id} value={p.id}>
                                                {p.name} {p.type ? `- ${p.type}` : ''} {p.thickness ? `(${p.thickness}mm)` : ''} (متاح: {p.quantity})
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">الكمية</label>
                                    <input
                                        type="number"
                                        min="1"
                                        value={item.quantity}
                                        onChange={e => updateItem(index, 'quantity', parseInt(e.target.value) || 0)}
                                        required
                                        className="w-full h-8 border border-slate-300 rounded-lg px-2 outline-none focus:border-purple-500 font-black font-mono text-slate-800 bg-white text-xs text-center"
                                    />
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-[10.5px] font-bold text-slate-600 mb-0.5">
                                        الشراء ({currency === 'USD' ? '$' : currency === 'AED' ? 'د.إ' : 'ج.س'})
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={currency === 'SDG' ? item.price : item.purchasePriceCurrency}
                                        onChange={e => updateItem(index, currency === 'SDG' ? 'price' : 'purchasePriceCurrency', parseFloat(e.target.value) || 0)}
                                        required
                                        className="w-full h-8 border border-slate-300 rounded-lg px-2 outline-none focus:border-purple-500 font-black font-mono text-purple-700 bg-white text-xs text-left"
                                        dir="ltr"
                                    />
                                </div>

                                <div className="md:col-span-2">
                                    <label className="block text-[10.5px] font-bold text-emerald-800 mb-0.5">سعر البيع (ج.س)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={item.sellingPrice}
                                        onChange={e => updateItem(index, 'sellingPrice', parseFloat(e.target.value) || 0)}
                                        className="w-full h-8 border border-emerald-300 rounded-lg px-2 outline-none focus:border-emerald-500 font-black font-mono text-emerald-700 bg-emerald-50/50 text-xs text-left"
                                        dir="ltr"
                                    />
                                </div>

                                <div className="md:col-span-1 text-center">
                                    <span className="text-[9.5px] text-slate-400 font-bold block">الإجمالي</span>
                                    <span className="font-black text-xs font-mono text-slate-900">
                                        {((currency === 'SDG' ? item.price : item.purchasePriceCurrency) * item.quantity).toLocaleString()}
                                    </span>
                                </div>

                                <div className="md:col-span-1 flex justify-end">
                                    {items.length > 1 && (
                                        <button type="button" onClick={() => removeItem(index)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg" title="حذف">
                                            <Trash2 size={15} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>

                {/* Pinned Bottom Totals & Save Bar */}
                <section className="shrink-0 bg-white px-4 py-2.5 rounded-xl shadow-2xs border border-slate-200 flex flex-wrap justify-between items-center gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                        <div>
                            <span className="text-[10px] font-bold text-slate-400 block">إجمالي الشحنة ({currency})</span>
                            <span className="text-base font-black text-purple-700 font-mono">
                                {totalInCurrency.toLocaleString()} {currency === 'USD' ? '$' : currency === 'AED' ? 'د.إ' : 'ج.س'}
                            </span>
                        </div>
                        {currency !== 'SDG' && (
                            <div className="border-r pr-4 border-slate-200">
                                <span className="text-[10px] font-bold text-slate-400 block">المعادل بالجنيه</span>
                                <span className="text-base font-black text-slate-900 font-mono">{totalInSDG.toLocaleString()} ج.س</span>
                            </div>
                        )}
                        {purchaseTotalTons > 0 && (
                            <div className="border-r pr-4 border-slate-200">
                                <span className="text-[10px] font-bold text-slate-400 block">الوزن</span>
                                <span className="text-sm font-black text-amber-700 font-mono">{purchaseTotalTons.toFixed(3)} طن</span>
                            </div>
                        )}
                        {paymentMethod === 'DEPOSIT_DEDUCTION' && selectedSupplierObj && (
                            <div className="border-r pr-4 border-slate-200">
                                <span className="text-[10px] font-bold text-slate-400 block">المتبقي بالوديعة</span>
                                <span className={`text-sm font-black font-mono ${(availableAdvance - totalInCurrency) >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                    {(availableAdvance - totalInCurrency).toLocaleString()} {currency}
                                </span>
                            </div>
                        )}
                    </div>

                    <Button
                        type="submit"
                        disabled={submitting || items.length === 0}
                        className="h-9 px-6 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-2"
                    >
                        {submitting ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                        <span>حفظ فاتورة المشتريات (بانتظار الوارد المستلم)</span>
                    </Button>
                </section>
            </form>
        </WorkspaceShell>
    )
}
