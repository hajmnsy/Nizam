'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { ArrowLeft, Edit, Plus, Trash2, Search, Save, X, Loader2, Settings, DollarSign, Package, Printer } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'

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
    quantity: number
    availableQuantity?: number
    pendingQuantity?: number
    physicalQuantity?: number
    price: number
    purchasePriceUSD: number | null
    transportCostUSD: number | null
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
    const [editForm, setEditForm] = useState({ quantity: 0, price: 0, purchasePriceUSD: 0, transportCostUSD: 15 })
    const [saving, setSaving] = useState(false)
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [sellingPricePerTonUSD, setSellingPricePerTonUSD] = useState<number>(0)
    const [inventoryTab, setInventoryTab] = useState<'MAIN' | 'SCRAP' | 'ALL'>('MAIN')

    const isScrapProduct = (p: Product) => {
        const catName = p.category?.name?.toLowerCase() || '';
        const prodName = p.name?.toLowerCase() || '';
        return catName.includes('اسكراب') || catName.includes('سكراب') || catName.includes('scrap') ||
               prodName.includes('اسكراب') || prodName.includes('سكراب') || prodName.includes('scrap');
    };

    // Add category states
    const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false)
    const [newCategoryName, setNewCategoryName] = useState('')
    const [newCategoryPrice, setNewCategoryPrice] = useState('')

    useEffect(() => {
        fetchProducts()
    }, [])

    const fetchProducts = () => {
        Promise.all([
            fetch('/api/products', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/categories', { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/exchange-rate', { cache: 'no-store' }).then(res => res.json())
        ]).then(([productsData, categoriesData, exchangeRateData]) => {
            setProducts(Array.isArray(productsData) ? productsData : []);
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
    }

    const handleDelete = async (id: number) => {
        if (!confirm('هل أنت متأكد من حذف هذا المنتج؟')) return
        await fetch(`/api/products/${id}`, { method: 'DELETE' })
        fetchProducts()
    }

    const startEdit = (product: Product) => {
        setEditingId(product.id)
        setEditForm({ quantity: product.quantity, price: product.price, purchasePriceUSD: product.purchasePriceUSD || 0, transportCostUSD: product.transportCostUSD || 15 })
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
        try {
            await fetch('/api/exchange-rate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ rate: newRate })
            });
        } catch (err) {
            console.error("Failed to save exchange rate", err);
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
        <main className="min-h-screen bg-[#f6f8fa]">
            <Navbar />
            <div className="max-w-[1460px] mx-auto px-3 sm:px-4 py-3 space-y-3">
                {/* Unified Compact Header Bar */}
                <section className="bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-wrap items-center justify-between gap-2.5 print:hidden">
                    <div className="flex items-center gap-2.5">
                        <Link
                            href="/"
                            className="w-8 h-8 rounded-lg border border-gray-200 text-slate-600 hover:text-blue-700 hover:bg-blue-50 flex items-center justify-center shrink-0 transition-colors"
                            title="الرئيسية"
                        >
                            <ArrowLeft size={15} />
                        </Link>
                        <div>
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                                <span>أرصدة المخزون والأصناف</span>
                                <span className="bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold">
                                    {products.length} صنف
                                </span>
                            </h1>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-none justify-end">
                        <div className="relative flex-1 sm:w-64">
                            <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={14} />
                            <input
                                type="text"
                                placeholder="بحث عن صنف..."
                                className="w-full h-8 pr-8 pl-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:border-blue-600"
                                value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                            />
                        </div>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={handlePrint}
                            className="h-8 text-xs font-semibold"
                        >
                            <Printer size={14} />
                            <span>طباعة</span>
                        </Button>
                        <Link
                            href="/inventory/add"
                            className="h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                        >
                            <Plus size={14} />
                            <span>صنف جديد</span>
                        </Link>
                    </div>
                </section>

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

                {/* Inventory Tabs: Main vs Scrap vs All */}
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6 border-b border-slate-200 pb-3 print:hidden">
                    <div className="flex items-center gap-2 bg-slate-200/60 p-1.5 rounded-xl">
                        <button
                            onClick={() => setInventoryTab('MAIN')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-all ${inventoryTab === 'MAIN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <Package size={16} className="text-blue-600" />
                            <span>المخزون الرئيسي</span>
                            <span className="bg-blue-100 text-blue-800 text-xs px-2 py-0.5 rounded-full font-mono">
                                {mainProductsCount}
                            </span>
                        </button>
                        <button
                            onClick={() => setInventoryTab('SCRAP')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-all ${inventoryTab === 'SCRAP' ? 'bg-white text-amber-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <Trash2 size={16} className="text-amber-600" />
                            <span>مخزون الاسكراب (الخردة)</span>
                            <span className="bg-amber-100 text-amber-800 text-xs px-2 py-0.5 rounded-full font-mono">
                                {scrapProductsCount}
                            </span>
                        </button>
                        <button
                            onClick={() => setInventoryTab('ALL')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-all ${inventoryTab === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <span>كل المخزون</span>
                            <span className="bg-slate-300 text-slate-800 text-xs px-2 py-0.5 rounded-full font-mono">
                                {products.length}
                            </span>
                        </button>
                    </div>

                    {inventoryTab === 'SCRAP' && (
                        <div className="flex items-center gap-2 bg-amber-50 text-amber-800 px-3 py-1.5 rounded-lg border border-amber-200 text-xs font-bold">
                            <span>يتم حالياً عرض الأصناف الخاصة بالاسكراب فقط</span>
                        </div>
                    )}
                </div>

                {/* Total Value Summary Card */}
                {!loading && (
                    <Card className="mb-6 bg-white border border-slate-200 shadow-sm p-6 overflow-hidden relative print:hidden">
                        {/* Decorative Background Icon */}
                        <div className="absolute left-0 top-0 opacity-5 pointer-events-none -translate-x-1/4 -translate-y-1/4">
                            <Package size={200} />
                        </div>

                        <div className="relative z-10 flex flex-col md:flex-row justify-between items-center gap-6">
                            {/* Value in SDG */}
                            <div className="flex flex-col items-center md:items-start text-center md:text-right w-full md:w-auto">
                                <span className="text-sm font-bold text-slate-500 mb-1 flex items-center gap-2">
                                    {inventoryTab === 'MAIN' ? 'إجمالي قيمة المخزون الرئيسي' : inventoryTab === 'SCRAP' ? 'إجمالي قيمة مخزون الاسكراب' : 'إجمالي قيمة كل المخزون'}
                                </span>
                                <div className="text-3xl font-black text-slate-800">
                                    {(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0) * exchangeRate), 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })} <span className="text-lg text-slate-500 font-bold">ج.س</span>
                                </div>
                            </div>

                            {/* Divider on desktop */}
                            <div className="hidden md:block w-px h-16 bg-slate-200"></div>

                            {/* Exchange Rate Input */}
                            <div className="flex flex-col items-center flex-1 max-w-[200px] w-full">
                                <label className="text-xs font-bold text-slate-500 mb-2">سعر صرف الدولار</label>
                                <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-200 w-full focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition-all">
                                    <DollarSign size={20} className="text-emerald-500" />
                                    <input
                                        type="number"
                                        placeholder="السعر..."
                                        value={exchangeRate || ''}
                                        onChange={(e) => setExchangeRate(Number(e.target.value))}
                                        onBlur={(e) => saveExchangeRate(Number(e.target.value))}
                                        className="bg-transparent border-none outline-none font-bold text-emerald-700 w-full text-center"
                                    />
                                </div>
                            </div>

                            {/* Divider on desktop */}
                            <div className="hidden md:block w-px h-16 bg-slate-200"></div>

                            {/* Selling Price per Ton Input */}
                            <div className="flex flex-col items-center flex-1 max-w-[280px] w-full">
                                <div className="flex justify-between items-center w-full mb-2 px-1">
                                    <label className="text-xs font-bold text-slate-500">سعر بيع الطن بالدولار (حسب التصنيف)</label>
                                    <button 
                                        type="button"
                                        onClick={() => setIsAddCategoryOpen(true)}
                                        className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 hover:underline"
                                    >
                                        <Plus size={12} /> تصنيف جديد
                                    </button>
                                </div>
                                <div className="flex items-center gap-1 w-full bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                                    <div className="flex items-center w-1/2 gap-1 bg-white border border-slate-200 rounded-lg p-1">
                                        <select
                                            className="bg-transparent outline-none text-xs font-bold text-slate-700 py-1 px-1 cursor-pointer w-full"
                                            value={selectedCategoryId || ''}
                                            onChange={(e) => setSelectedCategoryId(Number(e.target.value))}
                                        >
                                            {categories.map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                        {selectedCategoryId && (
                                            <button
                                                type="button"
                                                onClick={handleDeleteCategory}
                                                className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 shrink-0"
                                                title="حذف التصنيف المحدد"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1 bg-white border border-slate-200 px-2 py-1.5 rounded-lg w-1/2 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all">
                                        <DollarSign size={14} className="text-blue-500 shrink-0" />
                                        <input
                                            type="number"
                                            placeholder="السعر..."
                                            value={sellingPricePerTonUSD === 0 ? '' : sellingPricePerTonUSD}
                                            onChange={(e) => setSellingPricePerTonUSD(Number(e.target.value))}
                                            onBlur={(e) => saveSellingPricePerTon(Number(e.target.value))}
                                            className="bg-transparent border-none outline-none font-bold text-blue-700 w-full text-center text-sm"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Value in USD */}
                            <>
                                {/* Divider on desktop */}
                                <div className="hidden md:block w-px h-16 bg-slate-200"></div>

                                <div className="flex flex-col items-center md:items-end text-center md:text-left w-full md:w-auto bg-emerald-50/50 p-4 rounded-xl border border-emerald-100 md:border-none md:bg-transparent md:p-0">
                                    <span className="text-sm font-bold text-emerald-600 mb-1 flex items-center gap-1">
                                        {inventoryTab === 'MAIN' ? 'قيمة المخزون الرئيسي بالدولار' : inventoryTab === 'SCRAP' ? 'قيمة الاسكراب بالدولار' : 'إجمالي قيمة المخزون بالدولار'}
                                    </span>
                                    <div className="text-3xl font-black text-emerald-700 font-mono">
                                        ${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0)), 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </div>
                                </div>
                            </>
                        </div>
                    </Card>
                )}

                <Card className="overflow-hidden border border-slate-200 shadow-sm print:shadow-none print:border-none">
                    <div className="overflow-x-auto print:overflow-visible">
                        <table className="w-full text-right">
                            <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200 print:bg-transparent print:border-b-2 print:border-black">
                                <tr>
                                    <th className="p-4 print:p-2">اسم المنتج</th>
                                    <th className="p-4 print:p-2 hidden md:table-cell print:table-cell">النوع</th>
                                    <th className="p-4 print:p-2 hidden sm:table-cell print:table-cell">السماكة</th>
                                    <th className="p-4 print:p-2">
                                        <span>الكمية والمخزون</span>
                                        <span className="block text-[10px] font-normal text-slate-400 print:hidden">(متاح / مباع / موجود)</span>
                                    </th>
                                    <th className="p-4 print:p-2">سعر الشراء ($)</th>
                                    <th className="p-4 print:p-2">جملة الصنف ($)</th>
                                    <th className="p-4 print:p-2 print:hidden">تكلفة الترحيل ($)</th>
                                    <th className="p-4 print:p-2">سعر البيع (ج.س)</th>
                                    <th className="p-4 print:p-2">الحالة</th>
                                    <th className="p-4 print:hidden">إجراءات</th>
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
                                            <td className="p-4 print:p-2 font-medium text-slate-800 print:text-black">{product.name}</td>
                                            
                                            <td className="p-4 print:p-2 hidden md:table-cell print:table-cell text-sm text-slate-500 print:text-black">
                                                {product.type || '-'}
                                            </td>
                                            
                                            <td className="p-4 print:p-2 hidden sm:table-cell print:table-cell font-mono text-sm text-slate-500 print:text-black">
                                                {product.thickness ? `${product.thickness}mm` : '-'}
                                            </td>

                                            {/* Editable Quantity & Stock Breakdown */}
                                            <td className="p-4 print:p-2 print:text-black">
                                                {editingId === product.id ? (
                                                    <input
                                                        type="number"
                                                        className="w-20 p-1 border rounded text-center focus:ring-2 focus:ring-blue-500 outline-none"
                                                        value={editForm.quantity}
                                                        onChange={e => setEditForm({ ...editForm, quantity: Number(e.target.value) })}
                                                    />
                                                ) : (
                                                    <div className="flex flex-col gap-1">
                                                        <div className="flex items-center gap-1.5 font-bold font-mono text-sm text-slate-900" title="الرصيد الحر المتاح للبيع">
                                                            <span className="text-[10px] text-slate-500 font-sans">المتاح للبيع:</span>
                                                            <span className={product.quantity < 10 ? 'text-amber-600' : 'text-slate-900'}>
                                                                {product.quantity}
                                                            </span>
                                                        </div>
                                                        {(product.pendingQuantity || 0) > 0 && (
                                                            <div className="flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded w-fit" title="بضاعة مباعة بفواتير لم تُستلم بعد">
                                                                <span>مباع لم يستلم:</span>
                                                                <span className="font-mono">{product.pendingQuantity}</span>
                                                            </div>
                                                        )}
                                                        {(product.pendingQuantity || 0) > 0 && (
                                                            <div className="text-[9.5px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded w-fit" title="الكمية المتواجدة حالياً على أرضية المخزن">
                                                                <span>الموجود بالمخزن:</span>
                                                                <span className="font-mono">{product.physicalQuantity ?? (product.quantity + (product.pendingQuantity || 0))}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </td>

                                            {/* Editable Purchase Price */}
                                            <td className="p-4 print:p-2 font-bold text-emerald-700 print:text-black">
                                                {editingId === product.id ? (
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        className="w-24 p-1 border border-emerald-300 rounded text-center focus:ring-2 focus:ring-emerald-500 outline-none bg-emerald-50 text-emerald-700 font-bold"
                                                        value={editForm.purchasePriceUSD}
                                                        onChange={e => setEditForm({ ...editForm, purchasePriceUSD: Number(e.target.value) })}
                                                    />
                                                ) : (
                                                    <span>${product.purchasePriceUSD || 0}</span>
                                                )}
                                            </td>

                                            {/* Total Item Value in USD */}
                                            <td className="p-4 print:p-2 font-bold font-mono text-emerald-800 print:text-black">
                                                ${((product.quantity || 0) * (product.purchasePriceUSD || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </td>

                                            {/* Editable Transport Cost */}
                                            <td className="p-4 print:hidden">
                                                {editingId === product.id ? (
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        className="w-20 p-1 border border-amber-300 rounded text-center focus:ring-2 focus:ring-amber-500 outline-none bg-amber-50 text-amber-700 font-bold"
                                                        value={editForm.transportCostUSD}
                                                        onChange={e => setEditForm({ ...editForm, transportCostUSD: Number(e.target.value) })}
                                                    />
                                                ) : (
                                                    <span className="text-amber-700 font-bold" title="تكلفة الترحيل للمنتج">${product.transportCostUSD || 15}</span>
                                                )}
                                            </td>

                                            {/* Editable Selling Price */}
                                            <td className="p-4 print:p-2 print:text-black">
                                                {editingId === product.id ? (
                                                    <input
                                                        type="number"
                                                        className="w-24 p-1 border rounded text-center focus:ring-2 focus:ring-blue-500 outline-none"
                                                        value={editForm.price}
                                                        onChange={e => setEditForm({ ...editForm, price: Number(e.target.value) })}
                                                    />
                                                ) : (
                                                    <span className="text-slate-700 font-bold">{product.price.toLocaleString()}</span>
                                                )}
                                            </td>

                                            <td className="p-4 print:p-2">
                                                {product.quantity === 0 ? (
                                                    <span className="text-red-600 text-xs font-bold bg-red-50 print:bg-transparent print:text-black px-2 py-1 rounded-full">نفد المخزون</span>
                                                ) : product.quantity < 10 ? (
                                                    <span className="text-amber-600 text-xs font-bold bg-amber-50 print:bg-transparent print:text-black px-2 py-1 rounded-full">منخفض</span>
                                                ) : (
                                                    <span className="text-green-600 text-xs font-bold bg-green-50 print:bg-transparent print:text-black px-2 py-1 rounded-full">متوفر</span>
                                                )}
                                            </td>

                                            {/* Actions */}
                                            <td className="p-4 print:hidden">
                                                <div className="flex gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                                    {editingId === product.id ? (
                                                        <>
                                                            <button
                                                                onClick={() => saveEdit(product.id)}
                                                                disabled={saving}
                                                                className="p-1 px-2 bg-green-100 text-green-700 rounded hover:bg-green-200 flex items-center gap-1"
                                                            >
                                                                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                                                <span className="text-xs">حفظ</span>
                                                            </button>
                                                            <button
                                                                onClick={cancelEdit}
                                                                className="p-1 px-2 bg-gray-100 text-gray-600 rounded hover:bg-gray-200"
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Link
                                                                href={`/inventory/edit/${product.id}`}
                                                                className="p-1.5 text-amber-600 hover:bg-amber-50 rounded"
                                                                title="تعديل شامل (الاسم وتفاصيل أخرى)"
                                                            >
                                                                <Settings size={16} />
                                                            </Link>
                                                            <button
                                                                onClick={() => startEdit(product)}
                                                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded"
                                                                title="تعديل سريع (الكمية والسعر)"
                                                            >
                                                                <Edit size={16} />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDelete(product.id)}
                                                                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"
                                                                title="حذف"
                                                            >
                                                                <Trash2 size={16} />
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
                                <tfoot className="bg-slate-100 font-bold text-slate-800 border-t-2 border-slate-300 print:bg-transparent print:border-t-2 print:border-black">
                                    <tr>
                                        <td colSpan={3} className="p-4 print:p-2 text-right">المجموع الكلي:</td>
                                        <td className="p-4 print:p-2 font-black">
                                            {filteredProducts.reduce((sum, p) => sum + p.quantity, 0).toLocaleString()}
                                        </td>
                                        <td className="p-4 print:p-2 text-slate-400 print:text-black">-</td>
                                        <td className="p-4 print:p-2 font-mono text-emerald-800 print:text-black font-black">
                                            ${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0)), 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                        <td className="p-4 print:hidden">-</td>
                                        <td className="p-4 print:p-2 font-black">
                                            {exchangeRate > 0 ? `${(filteredProducts.reduce((sum, p) => sum + (p.quantity * (p.purchasePriceUSD || 0) * exchangeRate), 0)).toLocaleString(undefined, { maximumFractionDigits: 0 })} ج.س` : '-'}
                                        </td>
                                        <td className="p-4 print:p-2" colSpan={2}></td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </Card>
            </div>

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
        </main>
    )
}
