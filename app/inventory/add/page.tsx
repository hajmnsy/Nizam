'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { ArrowLeft, PackagePlus, X } from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

interface Category {
    id: number
    name: string
}

export default function AddProduct() {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [categories, setCategories] = useState<Category[]>([])
    const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false)
    const [newCategoryName, setNewCategoryName] = useState('')
    const [newCategoryPrice, setNewCategoryPrice] = useState('')
    const [formData, setFormData] = useState({
        name: '',
        type: '',
        price: '',
        purchasePriceUSD: '',
        transportCostUSD: '15',
        length: '',
        thickness: '',
        width: '',
        weightPerUnit: '',
        quantity: '',
        categoryId: ''
    })

    const fetchCategories = () => {
        fetch('/api/categories', { cache: 'no-store' })
            .then(res => res.json())
            .then(data => {
                const hiddenCategories = ['قطاعات', 'مسطحات', 'مواسير', 'سيخ']
                const visibleCategories = (Array.isArray(data) ? data : []).filter((cat: Category) => !hiddenCategories.includes(cat.name))

                setCategories(visibleCategories)
                if (visibleCategories.length > 0) {
                    setFormData(prev => ({ ...prev, categoryId: prev.categoryId || visibleCategories[0].id.toString() }))
                }
            })
            .catch(console.error)
    }

    useEffect(() => {
        fetchCategories()
    }, [])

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
                fetchCategories()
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

    useEffect(() => {
        const l = parseFloat(formData.length) || 0
        const w = parseFloat(formData.width) || 0
        const t = parseFloat(formData.thickness) || 0

        if (l > 0 && w > 0 && t > 0) {
            const volume = l * (w / 1000) * (t / 1000)
            const weight = volume * 7850
            setFormData(prev => ({ ...prev, weightPerUnit: weight.toFixed(2) }))
        }
    }, [formData.length, formData.width, formData.thickness])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target
        setFormData(prev => ({ ...prev, [name]: value }))
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoading(true)

        try {
            const res = await fetch('/api/products', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })

            if (res.ok) {
                router.push('/inventory')
                router.refresh()
            } else {
                alert('حدث خطأ أثناء حفظ المنتج')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ غير متوقع')
        } finally {
            setLoading(false)
        }
    }

    return (
        <WorkspaceShell maxWidthClass="max-w-[1000px]" bodyClassName="px-3 py-2 gap-2">
            {/* Compact Header Bar */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 shadow-2xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <Link
                        href="/inventory"
                        className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                    >
                        <ArrowLeft size={14} />
                        <span>رجوع للمخزون</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                            <PackagePlus size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">إضافة صنف / منتج جديد</h1>
                            <p className="text-[10.5px] text-slate-500">تعريف المواصفات، الأبعاد (حساب تلقائي للوزن)، التسعير، والرصيد الافتتاحي</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Bounded Single-Screen Form Card */}
            <Card noPadding className="flex-1 min-h-0 p-4 overflow-y-auto custom-scrollbar flex flex-col justify-between">
                <form onSubmit={handleSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-6">
                            <Input
                                name="name"
                                label="اسم المنتج *"
                                placeholder="مثال: حديد تسليح 12 مم"
                                value={formData.name}
                                onChange={handleChange}
                                required
                            />
                        </div>
                        <div className="sm:col-span-3">
                            <div className="flex justify-between items-center mb-1">
                                <label className="block text-xs font-bold text-slate-700">التصنيف *</label>
                                <button
                                    type="button"
                                    onClick={() => setIsAddCategoryOpen(true)}
                                    className="text-[11px] font-bold text-blue-600 hover:underline"
                                >
                                    + تصنيف جديد
                                </button>
                            </div>
                            <select
                                name="categoryId"
                                value={formData.categoryId}
                                onChange={handleChange}
                                className="w-full h-9 px-2.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                                required
                            >
                                {categories.map(cat => (
                                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="sm:col-span-3">
                            <Input
                                name="type"
                                label="النوع (اختياري)"
                                placeholder="مثال: مشرشر / أملس"
                                value={formData.type}
                                onChange={handleChange}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
                        <Input
                            name="price"
                            label="سعر البيع (ج.س) *"
                            type="number"
                            placeholder="0.00"
                            value={formData.price}
                            onChange={handleChange}
                            required
                        />
                        <Input
                            name="purchasePriceUSD"
                            label="سعر الشراء الفعلي ($)"
                            type="number"
                            step="any"
                            placeholder="0.00"
                            value={formData.purchasePriceUSD}
                            onChange={handleChange}
                        />
                        <Input
                            name="transportCostUSD"
                            label="تكلفة الترحيل ($/طن)"
                            type="number"
                            step="any"
                            placeholder="15"
                            value={formData.transportCostUSD}
                            onChange={handleChange}
                        />
                        <Input
                            name="quantity"
                            label="الكمية المتاحة الافتتاحية *"
                            type="number"
                            value={formData.quantity}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
                        <Input
                            name="length"
                            label="الطول (متر)"
                            type="number"
                            step="any"
                            value={formData.length}
                            onChange={handleChange}
                        />
                        <Input
                            name="thickness"
                            label="السمك (مم)"
                            type="number"
                            step="any"
                            value={formData.thickness}
                            onChange={handleChange}
                        />
                        <Input
                            name="width"
                            label="العرض (مم)"
                            type="number"
                            step="any"
                            value={formData.width}
                            onChange={handleChange}
                        />
                        <Input
                            name="weightPerUnit"
                            label="الوزن للقطعة (كجم) *"
                            type="number"
                            step="any"
                            value={formData.weightPerUnit}
                            onChange={handleChange}
                            required
                        />
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                        <Link href="/inventory">
                            <Button type="button" variant="secondary" size="sm" className="h-9 px-4">
                                إلغاء
                            </Button>
                        </Link>
                        <Button type="submit" size="sm" className="h-9 px-6" disabled={loading}>
                            {loading ? 'جاري الحفظ...' : 'حفظ المنتج بالمخزون'}
                        </Button>
                    </div>
                </form>
            </Card>

            {/* Add Category Modal */}
            {isAddCategoryOpen && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <Card noPadding className="max-w-md w-full p-5 border-slate-200 shadow-xl bg-white">
                        <h3 className="text-base font-black text-slate-800 mb-3 border-b pb-2 flex items-center justify-between">
                            <span>إضافة تصنيف جديد</span>
                            <button type="button" onClick={() => setIsAddCategoryOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <X size={18} />
                            </button>
                        </h3>
                        <div className="space-y-3 text-right" dir="rtl">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">اسم التصنيف</label>
                                <Input
                                    placeholder="مثال: زنك أمريكي، صاج، إلخ..."
                                    value={newCategoryName}
                                    onChange={(e) => setNewCategoryName(e.target.value)}
                                    className="h-9"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">سعر بيع الطن التلقائي ($)</label>
                                <Input
                                    type="number"
                                    placeholder="مثال: 1250"
                                    value={newCategoryPrice}
                                    onChange={(e) => setNewCategoryPrice(e.target.value)}
                                    className="h-9 font-mono"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setIsAddCategoryOpen(false)}
                                    className="px-4 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50"
                                >
                                    إلغاء
                                </button>
                                <button
                                    type="button"
                                    onClick={handleAddCategory}
                                    disabled={!newCategoryName.trim()}
                                    className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg shadow-sm"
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
