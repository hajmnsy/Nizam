'use client'

import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { ArrowLeft, Trash2, Edit3, X, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'

interface Category {
    id: number
    name: string
}

export default function EditProduct() {
    const router = useRouter()
    const params = useParams()
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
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

    const fetchCategoriesOnly = () => {
        fetch('/api/categories', { cache: 'no-store' })
            .then(res => res.json())
            .then(cats => {
                const hiddenCategories = ['قطاعات', 'مسطحات', 'مواسير', 'سيخ']
                const visibleCategories = (Array.isArray(cats) ? cats : []).filter((cat: Category) => !hiddenCategories.includes(cat.name))
                setCategories(visibleCategories)
            })
            .catch(console.error)
    }

    useEffect(() => {
        Promise.all([
            fetch('/api/categories', { cache: 'no-store' }).then(res => res.json()),
            fetch(`/api/products/${params.id}`, { cache: 'no-store' }).then(res => res.json())
        ])
            .then(([cats, product]) => {
                const hiddenCategories = ['قطاعات', 'مسطحات', 'مواسير', 'سيخ']
                const visibleCategories = (Array.isArray(cats) ? cats : []).filter((cat: Category) => !hiddenCategories.includes(cat.name))

                setCategories(visibleCategories)
                setFormData({
                    name: product.name || '',
                    type: product.type || '',
                    price: product.price?.toString() || '0',
                    purchasePriceUSD: product.purchasePriceUSD?.toString() || '0',
                    transportCostUSD: product.transportCostUSD?.toString() || '15',
                    length: product.length?.toString() || '',
                    thickness: product.thickness?.toString() || '',
                    width: product.width?.toString() || '',
                    weightPerUnit: product.weightPerUnit?.toString() || '0',
                    quantity: product.quantity?.toString() || '0',
                    categoryId: product.categoryId?.toString() || (visibleCategories.length > 0 ? visibleCategories[0].id.toString() : '')
                })
            })
            .catch(() => alert('خطأ في تحميل البيانات'))
            .finally(() => setLoading(false))
    }, [params.id])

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
                fetchCategoriesOnly()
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

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target
        setFormData(prev => ({ ...prev, [name]: value }))
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)

        try {
            const res = await fetch(`/api/products/${params.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...formData,
                    categoryId: parseInt(formData.categoryId)
                })
            })

            if (res.ok) {
                router.push('/inventory')
                router.refresh()
            } else {
                alert('حدث خطأ أثناء تحديث المنتج')
            }
        } catch (error) {
            console.error(error)
            alert('حدث خطأ غير متوقع')
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async () => {
        if (!confirm('هل أنت متأكد من حذف هذا المنتج؟')) return

        setSaving(true)
        try {
            const res = await fetch(`/api/products/${params.id}`, { method: 'DELETE' })
            if (res.ok) {
                router.push('/inventory')
                router.refresh()
            } else {
                alert('حدث خطأ أثناء الحذف')
            }
        } catch (e) {
            alert('حدث خطأ')
        } finally {
            setSaving(false)
        }
    }

    return (
        <WorkspaceShell maxWidthClass="max-w-[1000px]" bodyClassName="px-3 py-2 gap-2">
            {/* Compact Header Bar */}
            <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-indigo-600 rounded-xl px-3.5 py-2 shadow-2xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <Link
                        href="/inventory"
                        className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                    >
                        <ArrowLeft size={14} />
                        <span>رجوع للمخزون</span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                            <Edit3 size={16} />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">تعديل بيانات المنتج</h1>
                            <p className="text-[10.5px] text-slate-500">{formData.name || 'جاري التحميل...'}</p>
                        </div>
                    </div>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-3 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    onClick={handleDelete}
                    disabled={saving || loading}
                >
                    <Trash2 size={14} />
                    <span>حذف المنتج</span>
                </Button>
            </div>

            {loading ? (
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                    <Loader2 className="animate-spin text-blue-600" size={20} />
                    <span>جاري تحميل بيانات المنتج...</span>
                </div>
            ) : (
                <Card noPadding className="flex-1 min-h-0 p-4 overflow-y-auto custom-scrollbar flex flex-col justify-between">
                    <form onSubmit={handleSubmit} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                            <div className="sm:col-span-6">
                                <Input name="name" label="اسم المنتج *" value={formData.name} onChange={handleChange} required />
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
                                <Input name="type" label="النوع" value={formData.type} onChange={handleChange} />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
                            <Input name="price" label="سعر البيع (ج.س) *" type="number" value={formData.price} onChange={handleChange} required />
                            <Input name="purchasePriceUSD" label="سعر الشراء الفعلي ($)" type="number" step="any" value={formData.purchasePriceUSD} onChange={handleChange} />
                            <Input name="transportCostUSD" label="تكلفة الترحيل ($/طن)" type="number" step="any" value={formData.transportCostUSD} onChange={handleChange} />
                            <Input name="quantity" label="الكمية المتاحة *" type="number" value={formData.quantity} onChange={handleChange} required />
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-slate-100">
                            <Input name="length" label="الطول (متر)" type="number" step="0.01" value={formData.length} onChange={handleChange} />
                            <Input name="thickness" label="السمك (مم)" type="number" step="0.01" value={formData.thickness} onChange={handleChange} />
                            <Input name="width" label="العرض (مم)" type="number" step="0.01" value={formData.width} onChange={handleChange} />
                            <Input name="weightPerUnit" label="الوزن للقطعة (كجم) *" type="number" step="0.01" value={formData.weightPerUnit} onChange={handleChange} required />
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                            <Link href="/inventory">
                                <Button type="button" variant="secondary" size="sm" className="h-9 px-4">
                                    إلغاء
                                </Button>
                            </Link>
                            <Button type="submit" size="sm" className="h-9 px-6" disabled={saving}>
                                {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                            </Button>
                        </div>
                    </form>
                </Card>
            )}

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
