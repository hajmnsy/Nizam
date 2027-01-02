'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { ArrowLeft, Edit, Plus, Trash2, Search, Save, X, Loader2, Settings, DollarSign, Package, Printer, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'
import { getDamageSeverityMeta } from '@/lib/scrapStock'
import { computeDynamicPricing } from '@/lib/costing'

interface Category {
    id: number
    name: string
    sellingPricePerTonUSD: number
}

interface Product {
    id: number
    name: string
    type: string | null
    thickness: number | null
    width?: number | null
    length?: number | null
    weightPerUnit?: number | null
    quantity: number
    availableQuantity?: number
    pendingQuantity?: number
    physicalQuantity?: number
    price: number
    purchasePriceUSD: number | null
    transportCostUSD: number | null
    damagePercent?: number | null
    categoryId: number
    category: Category
}

export default function Inventory() {
    const [categories, setCategories] = useState<Category[]>([])
    const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
    const [products, setProducts] = useState<Product[]>([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState('')
    const [editingId, setEditingId] = useState<number | null>(null)
    const [editForm, setEditForm] = useState({ quantity: 0, price: 0, purchasePriceUSD: 0, transportCostUSD: 0 })
    const [saving, setSaving] = useState(false)
    const [repricing, setRepricing] = useState(false)
    const [repriceNotice, setRepriceNotice] = useState<string | null>(null)
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [targetMarginPct, setTargetMarginPct] = useState<number>(15)
    const [sellingPricePerTonUSD, setSellingPricePerTonUSD] = useState<number>(0)
    const [inventoryTab, setInventoryTab] = useState<'MAIN' | 'SCRAP' | 'ALL'>('MAIN')

    const isScrapProduct = (p: Product) => {
        const catName = p.category?.name?.toLowerCase() || '';
        const prodName = p.name?.toLowerCase() || '';
        const typeName = p.type?.toLowerCase() || '';
        const combined = `${catName} ${prodName} ${typeName}`;
        return (
            combined.includes('إسكراب') ||
            combined.includes('اسكراب') ||
            combined.includes('سكراب') ||
            combined.includes('تالف') ||
            combined.includes('scrap')
        );
    };

    // Add category states
    const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false)
    const [newCategoryName, setNewCategoryName] = useState('')
    const [newCategoryPrice, setNewCategoryPrice] = useState('')

    useEffect(() => {
        fetchProducts()
    }, [])

    const fetchProducts = () => {
        // Ensure any historical receipt scrap is synced into Scrap Warehouse stock before listing products
        fetch('/api/warehouse/scrap', { cache: 'no-store' })
            .catch(() => null)
            .finally(() => {
                Promise.all([
                    fetch('/api/products', { cache: 'no-store' }).then(res => res.json()),
                    fetch('/api/categories', { cache: 'no-store' }).then(res => res.json()),
                    fetch('/api/exchange-rate', { cache: 'no-store' }).then(res => res.json()),
                    fetch('/api/settings', { cache: 'no-store' }).then(res => res.json()).catch(() => null)
                ]).then(([productsData, categoriesData, exchangeRateData, settingsData]) => {
                    setProducts(Array.isArray(productsData) ? productsData : []);
                    if (settingsData && settingsData.targetNetProfitMargin !== undefined && settingsData.targetNetProfitMargin !== null) {
                        setTargetMarginPct(Math.max(0, Number(settingsData.targetNetProfitMargin)))
                    }
                    if (Array.isArray(categoriesData)) {
                        const hiddenCategories = ['قطاعات', 'مسطحات', 'مواسير', 'سيخ']
                        let visibleCategories = categoriesData.filter((cat: Category) => !hiddenCategories.includes(cat.name))

                        const uniqueMap = new Map();
                        visibleCategories.forEach(cat => {
                            if (!uniqueMap.has(cat.name)) {
                                uniqueMap.set(cat.name, cat);
                            }
                        });
                        visibleCategories = Array.from(uniqueMap.values());

                        setCategories(visibleCategories);
                        if (visibleCategories.length > 0) {
                            setSelectedCategoryId(prevId => prevId || visibleCategories[0].id);
                        }
                    }
                    if (exchangeRateData) {
                        if (exchangeRateData.rate > 0) setExchangeRate(exchangeRateData.rate);
                    }
                    setLoading(false)
                }).catch(err => {
                    console.error(err);
                    setLoading(false);
                });
            });
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا المنتج؟')) return
        await fetch(`/api/products/${id}`, { method: 'DELETE' })
        fetchProducts()
    }

    const startEdit = (product: Product) => {
        setEditingId(product.id)
        setEditForm({ quantity: product.quantity, price: product.price, purchasePriceUSD: product.purchasePriceUSD || 0, transportCostUSD: product.transportCostUSD ?? 0 })
    }

    const cancelEdit = () => {
        setEditingId(null)
    }

    const saveEdit = async (id: number) => {
        setSaving(true)
        try {
            const res = await fetch('/api/products/quick-edit', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id,
                    quantity: editForm.quantity,
                    price: editForm.price,
                    purchasePriceUSD: editForm.purchasePriceUSD,
                    transportCostUSD: editForm.transportCostUSD
                })
            })

            if (res.ok) {
                setProducts(prev => prev.map(p =>
                    p.id === id ? { ...p, quantity: editForm.quantity, price: editForm.price, purchasePriceUSD: editForm.purchasePriceUSD, transportCostUSD: editForm.transportCostUSD } : p
                ))
                setEditingId(null)
            }
        } catch (error) {
            console.error('Failed to save', error)
        } finally {
            setSaving(false)
        }
    }

    const saveExchangeRate = async (newRate: number) => {
        if (newRate <= 0) return;
        setRepricing(true);
        try {
            const res = await fetch('/api/exchange-rate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ rate: newRate })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                fetchProducts();
                if (data.repricedCount > 0) {
                    setRepriceNotice(`تم تحديث سعر الصرف إلى ${newRate.toLocaleString()} ج.س وإعادة تسعير ${data.repricedCount} صنف تلقائياً (الربح ${targetMarginPct}%).`);
                    setTimeout(() => setRepriceNotice(null), 4500);
                }
            }
        } catch (err) {
            console.error("Failed to save exchange rate", err);
        } finally {
            setRepricing(false);
        }
    }

    const handleRepriceAll = async (marginOverride?: number) => {
        if (exchangeRate <= 0) {
            alert('يرجى تحديد سعر صرف الدولار أولاً');
            return;
        }
        const effectiveMargin = marginOverride !== undefined ? marginOverride : targetMarginPct;
        setRepricing(true);
        try {
            const res = await fetch('/api/products/reprice', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    exchangeRate,
                    targetNetProfitMargin: effectiveMargin
                })
            });
            const data = await res.json();
            if (res.ok) {
                fetchProducts();
                setRepriceNotice(
                    data.updatedCount > 0
                        ? `تم تحديث أسعار ${data.updatedCount} صنف وفق صرف ${exchangeRate.toLocaleString()} ج.س وهامش ربح ${effectiveMargin}% (مع الإبقاء على تقييم الإسكراب).`
                        : `جميع الأصناف محدّثة بالفعل وفق صرف ${exchangeRate.toLocaleString()} ج.س وهامش ربح ${effectiveMargin}%.`
                );
                setTimeout(() => setRepriceNotice(null), 4500);
            } else {
                alert(data.error || 'تعذر تحديث الأسعار');
            }
        } catch (err) {
            console.error('Failed to reprice products', err);
        } finally {
            setRepricing(false);
        }
    }

    const saveSellingPricePerTon = async (newPrice: number) => {
        if (newPrice < 0 || !selectedCategoryId) return;
        try {
            await fetch('/api/categories', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: selectedCategoryId, sellingPricePerTonUSD: newPrice })
            });
            setCategories(prev => prev.map(c => c.id === selectedCategoryId ? { ...c, sellingPricePerTonUSD: newPrice } : c));
            setProducts(prev => prev.map(p => p.categoryId === selectedCategoryId ? { ...p, category: { ...p.category, sellingPricePerTonUSD: newPrice } } : p));
        } catch (err) {
            console.error("Failed to save selling price per ton", err);
        }
    }

    const handleAddCategory = async () => {
        if (!newCategoryName.trim()) return
        try {
            const res = await fetch('/api/categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newCategoryName, sellingPricePerTonUSD: parseFloat(newCategoryPrice) || 0 })
            })
            const data = await res.json()
            if (res.ok) {
                // Refresh products and categories list
                fetchProducts()
                setIsAddCategoryOpen(false)
                setNewCategoryName('')
                setNewCategoryPrice('')
            } else {
                alert(data.error || 'حدث خطأ أثناء إضافة التصنيف')
            }
        } catch (e) {
            alert('حدث خطأ بالاتصال')
        }
    }

    const handleDeleteCategory = async () => {
        if (!selectedCategoryId) return
        const cat = categories.find(c => c.id === selectedCategoryId)
        if (!cat) return
        if (!confirm(`هل أنت متأكد من حذف تصنيف "${cat.name}"؟`)) return

        try {
            const res = await fetch(`/api/categories/${selectedCategoryId}`, {
                method: 'DELETE'
            })
            const data = await res.json()
            if (res.ok) {
                setSelectedCategoryId(null)
                fetchProducts()
            } else {
                alert(data.error || 'حدث خطأ أثناء حذف التصنيف')
            }
        } catch (e) {
            alert('حدث خطأ بالاتصال')
        }
    }

    useEffect(() => {
        if (selectedCategoryId) {
            const cat = categories.find(c => c.id === selectedCategoryId);
            if (cat) setSellingPricePerTonUSD(cat.sellingPricePerTonUSD || 0);
        }
    }, [selectedCategoryId, categories]);

    const mainProductsCount = products.filter(p => !isScrapProduct(p)).length;
    const scrapProductsCount = products.filter(p => isScrapProduct(p)).length;

    const filteredProducts = products.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase());
        const isScrap = isScrapProduct(p);

        if (!matchesSearch) return false;

        if (inventoryTab === 'MAIN') return !isScrap;
        if (inventoryTab === 'SCRAP') return isScrap;
        return true;
    });

    const handlePrint = () => {
        window.print()
    }

    return (
        <WorkspaceShell printable>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                        <Package size={16} />
                    </div>
                    <h1 className="text-sm sm:text-base font-bold text-slate-900 shrink-0">إدارة أرصدة المخزون</h1>
                    <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg mr-1">
                        <button
                            onClick={() => setInventoryTab('MAIN')}
                            className={`px-2.5 py-1 rounded-md font-bold text-[11px] flex items-center gap-1 ${inventoryTab === 'MAIN' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <span>الرئيسي</span>
                            <span className="font-mono text-[10px] text-blue-700">({mainProductsCount})</span>
                        </button>
                        <button
                            onClick={() => setInventoryTab('SCRAP')}
                            className={`px-2.5 py-1 rounded-md font-bold text-[11px] flex items-center gap-1 ${inventoryTab === 'SCRAP' ? 'bg-white text-amber-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <span>الاسكراب</span>
                            <span className="font-mono text-[10px] text-amber-700">({scrapProductsCount})</span>
                        </button>
                        <button
                            onClick={() => setInventoryTab('ALL')}
                            className={`px-2.5 py-1 rounded-md font-bold text-[11px] flex items-center gap-1 ${inventoryTab === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <span>الكل</span>
                            <span className="font-mono text-[10px]">({products.length})</span>
                        </button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <div className="relative w-48 sm:w-56">
                        <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                        <input
                            placeholder="بحث عن صنف..."
                            className="w-full h-8 pr-8 pl-2 text-xs bg-slate-50 border border-slate-300 rounded-lg outline-none focus:border-blue-500 focus:bg-white font-semibold"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <Button onClick={handlePrint} className="h-8 px-2.5 text-xs flex items-center gap-1 bg-slate-800 hover:bg-slate-900">
                        <Printer size={13} />
                        <span>طباعة</span>
                    </Button>
                    <Link href="/inventory/add">
                        <Button className="h-8 px-3 text-xs flex items-center gap-1">
                            <Plus size={13} />
                            <span>منتج جديد</span>
                        </Button>
                    </Link>
                </div>
            </section>

            {/* Print Only Header */}
            <div className="hidden print:block text-center mb-6">
                <h1 className="text-2xl font-bold text-slate-800 mb-1">
                    {inventoryTab === 'MAIN' ? 'تقرير جرد المخزون الرئيسي (بدون الاسكراب)' : inventoryTab === 'SCRAP' ? 'تقرير جرد مخزون الاسكراب (الخردة)' : 'تقرير جرد كافة المخزون'}
                </h1>
                <div className="flex justify-center items-center gap-6 text-sm font-bold text-slate-700 mt-2 border-y py-2 border-slate-300">
                    <span>تاريخ الطباعة: {new Date().toLocaleDateString('ar-SD')}</span>
                    <span>إجمالي القيمة بالدولار: <span className="font-mono text-emerald-800">${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0)), 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
                    {exchangeRate > 0 && (
                        <span>إجمالي القيمة بالجنيه: {(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0) * exchangeRate), 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })} ج.س</span>
                    )}
                </div>
            </div>

            {/* Compact Valuation & Dynamic Pricing Strip */}
            {!loading && (
                <section className="shrink-0 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-2xs flex flex-col gap-1.5 print:hidden">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center">
                        <div className="lg:col-span-2 flex flex-col">
                            <span className="text-[10px] font-bold text-slate-500">
                                {inventoryTab === 'MAIN' ? 'قيمة المخزون الرئيسي (ج.س)' : inventoryTab === 'SCRAP' ? 'قيمة الاسكراب (ج.س)' : 'إجمالي قيمة المخزون (ج.س)'}
                            </span>
                            <div className="text-sm font-black text-slate-900 font-mono">
                                {(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0) * exchangeRate), 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })}{' '}
                                <span className="text-[10px] text-slate-500 font-sans font-bold">ج.س</span>
                            </div>
                        </div>

                        <div className="lg:col-span-2 flex flex-col lg:border-r lg:border-slate-200 lg:pr-2.5">
                            <span className="text-[10px] font-bold text-emerald-700">القيمة بالدولار</span>
                            <div className="text-sm font-black text-emerald-700 font-mono">
                                ${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0)), 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>

                        <div className="lg:col-span-4 flex items-center gap-1.5 lg:border-r lg:border-slate-200 lg:pr-2.5">
                            <span className="text-[11px] font-bold text-slate-600 shrink-0">صرف $:</span>
                            <div className="flex items-center gap-0.5 bg-slate-50 px-1.5 h-8 rounded-lg border border-slate-200 w-24 shrink-0">
                                <DollarSign size={12} className="text-emerald-600 shrink-0" />
                                <input
                                    type="number"
                                    placeholder="السعر"
                                    value={exchangeRate || ''}
                                    onChange={(e) => setExchangeRate(Number(e.target.value))}
                                    onBlur={(e) => saveExchangeRate(Number(e.target.value))}
                                    onKeyDown={(e) => { if (e.key === 'Enter') saveExchangeRate(exchangeRate) }}
                                    className="bg-transparent border-none outline-none font-mono font-bold text-emerald-700 w-full text-xs text-center"
                                />
                            </div>
                            <span className="text-[11px] font-bold text-slate-600 shrink-0">الربح %:</span>
                            <div className="flex items-center bg-slate-50 px-1.5 h-8 rounded-lg border border-slate-200 w-16 shrink-0">
                                <input
                                    type="number"
                                    min={0}
                                    step={0.5}
                                    value={targetMarginPct}
                                    onChange={(e) => setTargetMarginPct(Math.max(0, Number(e.target.value)))}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleRepriceAll(targetMarginPct) }}
                                    className="bg-transparent border-none outline-none font-mono font-bold text-indigo-700 w-full text-xs text-center"
                                />
                            </div>
                            <button
                                type="button"
                                disabled={repricing}
                                onClick={() => handleRepriceAll(targetMarginPct)}
                                className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-black shrink-0 inline-flex items-center gap-1 whitespace-nowrap"
                                title="إعادة حساب أسعار البيع تلقائياً = (الشراء $ + الترحيل) × الصرف × (1 + نسبة الربح%)"
                            >
                                <RefreshCw size={12} className={repricing ? 'animate-spin' : ''} />
                                <span>تحديث الأسعار</span>
                            </button>
                        </div>

                        <div className="lg:col-span-4 flex items-center gap-1.5 lg:border-r lg:border-slate-200 lg:pr-2.5">
                            <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200 flex-1 min-w-0">
                                <select
                                    className="bg-white border border-slate-200 rounded px-2 h-7 outline-none text-[11px] font-bold text-slate-700 cursor-pointer flex-1 min-w-[110px] truncate"
                                    value={selectedCategoryId || ''}
                                    onChange={(e) => setSelectedCategoryId(Number(e.target.value))}
                                >
                                    {categories.map(c => (
                                        <option key={c.id} value={c.id}>{c.name}</option>
                                    ))}
                                </select>
                                {selectedCategoryId && (
                                    <button type="button" onClick={handleDeleteCategory} className="text-rose-500 hover:bg-rose-50 p-1 rounded shrink-0" title="حذف التصنيف">
                                        <Trash2 size={12} />
                                    </button>
                                )}
                                <div className="flex items-center bg-white border border-slate-200 px-1 h-7 rounded w-16 shrink-0">
                                    <DollarSign size={10} className="text-blue-600 shrink-0" />
                                    <input
                                        type="number"
                                        placeholder="طن $"
                                        value={sellingPricePerTonUSD === 0 ? '' : sellingPricePerTonUSD}
                                        onChange={(e) => setSellingPricePerTonUSD(Number(e.target.value))}
                                        onBlur={(e) => saveSellingPricePerTon(Number(e.target.value))}
                                        className="bg-transparent border-none outline-none font-mono font-bold text-blue-700 w-full text-center text-[11px]"
                                    />
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsAddCategoryOpen(true)}
                                className="h-8 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold shrink-0 whitespace-nowrap"
                                title="تصنيف جديد"
                            >
                                + تصنيف
                            </button>
                        </div>
                    </div>
                    {repriceNotice && (
                        <div className="text-[11px] font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
                            ✓ {repriceNotice}
                        </div>
                    )}
                </section>
            )}

            {/* Bounded Scrollable Printable Inventory Table */}
            <Card noPadding className="flex-1 min-h-0 overflow-hidden border border-slate-200 shadow-2xs flex flex-col print:block print:shadow-none print:border-none print:overflow-visible">
                <div className="flex-1 min-h-0 overflow-auto custom-scrollbar print:overflow-visible">
                    <table className="w-full text-right text-xs border-collapse">
                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 font-bold border-b border-slate-200 text-[11px] print:static print:bg-transparent print:border-b-2 print:border-black">
                            <tr>
                                <th className="py-2 px-3 print:p-2">اسم المنتج</th>
                                <th className="py-2 px-2.5 print:p-2 hidden md:table-cell print:table-cell">النوع</th>
                                <th className="py-2 px-2.5 print:p-2 hidden sm:table-cell print:table-cell">السماكة</th>
                                <th className="py-2 px-2.5 print:p-2">الكمية (متاح/محجوز)</th>
                                <th className="py-2 px-2.5 print:p-2">الشراء ($)</th>
                                <th className="py-2 px-2.5 print:p-2">الجملة ($)</th>
                                <th className="py-2 px-2.5 print:hidden">الترحيل ($)</th>
                                <th className="py-2 px-2.5 print:p-2">سعر البيع (ج.س)</th>
                                <th className="py-2 px-2.5 print:p-2">الحالة</th>
                                <th className="py-2 px-2.5 print:hidden text-center">إجراءات</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 print:divide-slate-200">
                            {loading ? (
                                <tr>
                                    <td colSpan={10} className="p-8 text-center text-gray-500">جاري التحميل...</td>
                                </tr>
                            ) : filteredProducts.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className="p-8 text-center text-gray-500">لا توجد منتجات</td>
                                </tr>
                            ) : (
                                filteredProducts.map(product => (
                                    <tr key={product.id} className="hover:bg-slate-50 transition-colors group print:border-b print:border-slate-200">
                                        <td className="py-2 px-3 print:p-2 font-semibold text-slate-800 print:text-black">
                                            <div>{product.name}</div>
                                            {isScrapProduct(product) && (() => {
                                                const dmgMeta = getDamageSeverityMeta(product.damagePercent)
                                                return (
                                                    <div className="flex items-center gap-1.5 mt-0.5 print:hidden">
                                                        <span className={`inline-block px-1.5 py-0.2 rounded-full border text-[10px] font-black ${dmgMeta.badgeClass}`}>
                                                            {dmgMeta.label}
                                                        </span>
                                                        <Link href="/warehouse?tab=scrap" className="text-[10px] font-bold text-indigo-700 hover:underline">
                                                            تقييم الضرر ←
                                                        </Link>
                                                    </div>
                                                )
                                            })()}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2 hidden md:table-cell print:table-cell text-slate-500 print:text-black">{product.type || '-'}</td>
                                        <td className="py-2 px-2.5 print:p-2 hidden sm:table-cell print:table-cell font-mono text-slate-500 print:text-black">
                                            {product.thickness ? `${product.thickness}mm` : '-'}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2 print:text-black">
                                            {editingId === product.id ? (
                                                <input
                                                    type="number"
                                                    className="w-16 p-1 border rounded text-center focus:ring-2 focus:ring-blue-500 outline-none"
                                                    value={editForm.quantity}
                                                    onChange={e => setEditForm({ ...editForm, quantity: Number(e.target.value) })}
                                                />
                                            ) : (
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className={`font-bold font-mono text-xs ${product.quantity < 10 ? 'text-amber-600' : 'text-slate-900'}`}>
                                                        {product.quantity}
                                                    </span>
                                                    {(product.pendingQuantity || 0) > 0 && (
                                                        <span className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded font-mono" title="محجوز / موجود بالمخزن">
                                                            +{product.pendingQuantity} محجوز
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2 font-bold font-mono text-emerald-700 print:text-black">
                                            {editingId === product.id ? (
                                                <input
                                                    type="number"
                                                    step="any"
                                                    className="w-20 p-1 border border-emerald-300 rounded text-center bg-emerald-50 text-emerald-700 font-bold"
                                                    value={editForm.purchasePriceUSD}
                                                    onChange={e => {
                                                        const nextUSD = Number(e.target.value);
                                                        const dyn = !isScrapProduct(product) && exchangeRate > 0 && nextUSD > 0
                                                            ? computeDynamicPricing({ ...product, purchasePriceUSD: nextUSD, transportCostUSD: editForm.transportCostUSD }, exchangeRate, targetMarginPct)
                                                            : null;
                                                        setEditForm({
                                                            ...editForm,
                                                            purchasePriceUSD: nextUSD,
                                                            price: dyn && dyn.suggestedSellingPriceSDG > 0 ? dyn.suggestedSellingPriceSDG : editForm.price
                                                        });
                                                    }}
                                                />
                                            ) : (
                                                <span>${product.purchasePriceUSD || 0}</span>
                                            )}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2 font-bold font-mono text-emerald-800 print:text-black">
                                            ${((product.quantity || 0) * (product.purchasePriceUSD || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-2 px-2.5 print:hidden font-mono">
                                            {editingId === product.id ? (
                                                <input
                                                    type="number"
                                                    step="any"
                                                    className="w-16 p-1 border border-amber-300 rounded text-center bg-amber-50 text-amber-700 font-bold"
                                                    value={editForm.transportCostUSD}
                                                    onChange={e => {
                                                        const nextTr = Number(e.target.value);
                                                        const dyn = !isScrapProduct(product) && exchangeRate > 0 && editForm.purchasePriceUSD > 0
                                                            ? computeDynamicPricing({ ...product, purchasePriceUSD: editForm.purchasePriceUSD, transportCostUSD: nextTr }, exchangeRate, targetMarginPct)
                                                            : null;
                                                        setEditForm({
                                                            ...editForm,
                                                            transportCostUSD: nextTr,
                                                            price: dyn && dyn.suggestedSellingPriceSDG > 0 ? dyn.suggestedSellingPriceSDG : editForm.price
                                                        });
                                                    }}
                                                />
                                            ) : (
                                                <span className="text-amber-700 font-bold">${product.transportCostUSD ?? 0}</span>
                                            )}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2 print:text-black font-mono">
                                            {editingId === product.id ? (
                                                <input
                                                    type="number"
                                                    className="w-24 p-1 border rounded text-center"
                                                    value={editForm.price}
                                                    onChange={e => setEditForm({ ...editForm, price: Number(e.target.value) })}
                                                />
                                            ) : (() => {
                                                const scrap = isScrapProduct(product);
                                                const dyn = !scrap && exchangeRate > 0 && (product.purchasePriceUSD || 0) > 0
                                                    ? computeDynamicPricing(product, exchangeRate, targetMarginPct)
                                                    : null;
                                                const aligned = dyn && Math.abs(product.price - dyn.suggestedSellingPriceSDG) <= 500;
                                                return (
                                                    <div>
                                                        <div className="text-slate-900 font-black">{product.price.toLocaleString()}</div>
                                                        {dyn && dyn.suggestedSellingPriceSDG > 0 && (
                                                            <div className={`text-[9.5px] font-sans font-bold print:hidden ${aligned ? 'text-emerald-700' : 'text-indigo-700'}`}>
                                                                {aligned ? `تلقائي (${targetMarginPct}%)` : `محسوب: ${dyn.suggestedSellingPriceSDG.toLocaleString()}`}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </td>
                                        <td className="py-2 px-2.5 print:p-2">
                                            {product.quantity === 0 ? (
                                                <span className="text-red-600 text-[10.5px] font-bold bg-red-50 print:bg-transparent print:text-black px-2 py-0.5 rounded-full">نفد</span>
                                            ) : product.quantity < 10 ? (
                                                <span className="text-amber-600 text-[10.5px] font-bold bg-amber-50 print:bg-transparent print:text-black px-2 py-0.5 rounded-full">منخفض</span>
                                            ) : (
                                                <span className="text-green-600 text-[10.5px] font-bold bg-green-50 print:bg-transparent print:text-black px-2 py-0.5 rounded-full">متوفر</span>
                                            )}
                                        </td>
                                        <td className="py-2 px-2.5 print:hidden text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                {editingId === product.id ? (
                                                    <>
                                                        <button onClick={() => saveEdit(product.id)} disabled={saving} className="p-1 px-2 bg-green-100 text-green-700 rounded hover:bg-green-200 flex items-center gap-1 text-[11px] font-bold">
                                                            {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                                            <span>حفظ</span>
                                                        </button>
                                                        <button onClick={cancelEdit} className="p-1 bg-gray-100 text-gray-600 rounded hover:bg-gray-200">
                                                            <X size={12} />
                                                        </button>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Link href={`/inventory/edit/${product.id}`} className="p-1 text-amber-600 hover:bg-amber-50 rounded" title="تعديل شامل">
                                                            <Settings size={14} />
                                                        </Link>
                                                        <button onClick={() => startEdit(product)} className="p-1 text-blue-600 hover:bg-blue-50 rounded" title="تعديل سريع">
                                                            <Edit size={14} />
                                                        </button>
                                                        <button onClick={() => handleDelete(product.id)} className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded" title="حذف">
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                        {!loading && filteredProducts.length > 0 && (
                            <tfoot className="sticky bottom-0 z-10 bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300 print:static print:bg-transparent print:border-t-2 print:border-black">
                                <tr>
                                    <td colSpan={3} className="py-2 px-3 print:p-2 text-right">المجموع الكلي ({filteredProducts.length} صنف):</td>
                                    <td className="py-2 px-2.5 print:p-2 font-mono font-black">
                                        {filteredProducts.reduce((sum, p) => sum + p.quantity, 0).toLocaleString()}
                                    </td>
                                    <td className="py-2 px-2.5 print:p-2 text-slate-400 print:text-black">-</td>
                                    <td className="py-2 px-2.5 print:p-2 font-mono text-emerald-800 print:text-black font-black">
                                        ${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0)), 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-2 px-2.5 print:hidden">-</td>
                                    <td className="py-2 px-2.5 print:p-2 font-mono font-black">
                                        {exchangeRate > 0 ? `${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0) * exchangeRate), 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })} ج.س` : '-'}
                                    </td>
                                    <td className="py-2 px-2.5 print:p-2" colSpan={2} />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            </Card>

            {/* Add Category Modal */}
            {isAddCategoryOpen && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <Card className="max-w-md w-full p-6 border-slate-200 shadow-xl bg-white">
                        <h3 className="text-lg font-black text-slate-800 mb-4 border-b pb-2 flex items-center justify-between">
                            <span>إضافة تصنيف جديد</span>
                            <button onClick={() => setIsAddCategoryOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <X size={20} />
                            </button>
                        </h3>
                        <div className="space-y-4 text-right" dir="rtl">
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">اسم التصنيف</label>
                                <Input
                                    placeholder="مثال: زنك أمريكي، صاج، إلخ..."
                                    value={newCategoryName}
                                    onChange={(e) => setNewCategoryName(e.target.value)}
                                    className="h-10"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">سعر بيع الطن التلقائي ($)</label>
                                <Input
                                    type="number"
                                    placeholder="مثال: 1250"
                                    value={newCategoryPrice}
                                    onChange={(e) => setNewCategoryPrice(e.target.value)}
                                    className="h-10 font-mono"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    onClick={() => setIsAddCategoryOpen(false)}
                                    className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-700 hover:bg-slate-50"
                                >
                                    إلغاء
                                </button>
                                <button
                                    onClick={handleAddCategory}
                                    disabled={!newCategoryName.trim()}
                                    className="px-4 py-2 bg-blue-600 hover:bg-blue-750 disabled:opacity-50 text-white text-sm font-bold rounded-lg shadow-sm"
                                >
                                    إضافة التصنيف
                                </button>
                            </div>
                        </div>
                    </Card>
                </div>
            )}
        </WorkspaceShell>
    )
}
