'use client'

import { useState, useEffect, useMemo } from 'react'
import WorkspaceShell from '@/components/WorkspaceShell'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    Package, CheckCircle, Clock, Search, Layers,
    RotateCcw, AlertTriangle, ArrowRight, User, Truck,
    Filter, RefreshCw, Eye, Check, ChevronRight, QrCode,
    ClipboardCheck, ArrowLeftRight, Tag, Scale
} from 'lucide-react'
import Link from 'next/link'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'
import BarcodeScannerModal from '@/components/BarcodeScannerModal'
import {
    SCRAP_DAMAGE_TIERS,
    computeScrapSellingPriceSDG,
    getDamageSeverityMeta,
    isScrapProductLike
} from '@/lib/scrapStock'

interface Category {
    id: number
    name: string
}

interface Product {
    id: number
    name: string
    type?: string | null
    thickness?: number | null
    width?: number | null
    length?: number | null
    quantity: number
    availableQuantity?: number
    pendingQuantity?: number
    physicalQuantity?: number
    price: number
    categoryId: number
    category?: Category
}

interface SaleItem {
    id: number
    productId: number
    quantity: number
    deliveredQuantity?: number
    price: number
    product?: Product
}

interface SaleOrder {
    id: number
    invoiceNumber?: number | null
    customer: string
    createdAt: string
    status: string
    deliveryStatus?: string
    deliveredAt?: string
    deliveredBy?: string
    deliveryNotes?: string
    items: SaleItem[]
}

export default function WarehouseDashboard() {
    const [products, setProducts] = useState<Product[]>([])
    const [allBranchProducts, setAllBranchProducts] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [viewedBranchId, setViewedBranchId] = useState<number | 'MY'>('MY')
    const [sales, setSales] = useState<SaleOrder[]>([])
    const [categories, setCategories] = useState<Category[]>([])
    const [loading, setLoading] = useState(true)
    const [refreshing, setRefreshing] = useState(false)

    // Inline Warehouse Stock Adjustment Modal State
    const [editingStockProduct, setEditingStockProduct] = useState<Product | null>(null)
    const [newStockQty, setNewStockQty] = useState<string>('')
    const [stockEditReason, setStockEditReason] = useState<string>('')
    const [savingStockEdit, setSavingStockEdit] = useState(false)

    // View Tabs: 'INVENTORY' (جرد المخزن السليم) vs 'DELIVERIES' (طلبات التسليم) vs 'SCRAP' (مخزن الإسكراب والتالف)
    const [activeTab, setActiveTab] = useState<'INVENTORY' | 'DELIVERIES' | 'SCRAP'>('INVENTORY')
    const [scrapData, setScrapData] = useState<{
        usdRate: number
        scrapProducts: any[]
        receiptScrapLog: any[]
        totals: {
            itemsCount: number
            totalUnits: number
            totalTons: number
            totalValueSDG: number
            totalCostUSD: number
            totalCostSDG: number
            unappraisedCount: number
        }
    }>({
        usdRate: 0,
        scrapProducts: [],
        receiptScrapLog: [],
        totals: { itemsCount: 0, totalUnits: 0, totalTons: 0, totalValueSDG: 0, totalCostUSD: 0, totalCostSDG: 0, unappraisedCount: 0 }
    })

    // Scrap Damage Degree Appraisal & Pricing Modal State
    const [appraisingScrap, setAppraisingScrap] = useState<any | null>(null)
    const [appraisalDamagePct, setAppraisalDamagePct] = useState<number>(35)
    const [appraisalBaseMode, setAppraisalBaseMode] = useState<'SELLING' | 'COST'>('SELLING')
    const [appraisalSellingPrice, setAppraisalSellingPrice] = useState<string>('0')
    const [appraisalNotes, setAppraisalNotes] = useState<string>('')
    const [savingAppraisal, setSavingAppraisal] = useState(false)

    const getAppraisalRefBaseSDG = (sp: any, mode: 'SELLING' | 'COST') => {
        if (!sp) return 0
        if (mode === 'COST') {
            return Number(sp.purchaseCostSDG || 0) || Number(sp.parentPriceSDG || 0)
        }
        return Number(sp.parentPriceSDG || 0) || Number(sp.purchaseCostSDG || 0)
    }

    const openScrapAppraisalModal = (sp: any) => {
        const initPct = Number(sp.damagePercent || 0) > 0 ? Number(sp.damagePercent) : 35
        const baseMode: 'SELLING' | 'COST' = Number(sp.parentPriceSDG || 0) > 0 ? 'SELLING' : 'COST'
        const refBase = getAppraisalRefBaseSDG(sp, baseMode)
        const initPrice =
            Number(sp.price || 0) > 0 && Number(sp.damagePercent || 0) > 0
                ? Math.round(sp.price)
                : computeScrapSellingPriceSDG(refBase, initPct)
        setAppraisingScrap(sp)
        setAppraisalBaseMode(baseMode)
        setAppraisalDamagePct(initPct)
        setAppraisalSellingPrice(String(initPrice))
        setAppraisalNotes('')
    }

    const handleChangeAppraisalDamage = (pct: number, modeOverride?: 'SELLING' | 'COST') => {
        const clean = Math.max(0, Math.min(99, Number(pct) || 0))
        const mode = modeOverride || appraisalBaseMode
        setAppraisalDamagePct(clean)
        if (modeOverride) setAppraisalBaseMode(modeOverride)
        if (appraisingScrap) {
            const refBase = getAppraisalRefBaseSDG(appraisingScrap, mode)
            setAppraisalSellingPrice(String(computeScrapSellingPriceSDG(refBase, clean)))
        }
    }

    const handleSaveScrapAppraisal = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!appraisingScrap) return
        setSavingAppraisal(true)
        try {
            const res = await fetch('/api/warehouse/scrap', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    productId: appraisingScrap.id,
                    damagePercent: appraisalDamagePct,
                    sellingPriceSDG: Math.max(0, Math.round(parseFloat(appraisalSellingPrice || '0') || 0)),
                    purchasePriceUSD: appraisingScrap.purchasePriceUSD,
                    notes: appraisalNotes.trim() || undefined
                })
            })
            const data = await res.json()
            if (res.ok) {
                setAppraisingScrap(null)
                await fetchData()
            } else {
                alert(data.error || 'تعذر حفظ تقييم الضرر وتسعير الإسكراب')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSavingAppraisal(false)
        }
    }

    // Filters for Inventory Tab
    const [inventorySearch, setInventorySearch] = useState('')
    const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
    const [stockFilter, setStockFilter] = useState<'ALL' | 'PENDING_ONLY' | 'LOW_STOCK'>('ALL')

    // Filters for Deliveries Tab
    const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<'ALL' | 'PENDING' | 'PARTIAL'>('ALL')

    // Delivery Correction Modal & Barcode Scanner State
    const [modalOpen, setModalOpen] = useState(false)
    const [selectedSaleForDelivery, setSelectedSaleForDelivery] = useState<any | null>(null)
    const [scannerOpen, setScannerOpen] = useState(false)
    const [scannedBranches, setScannedBranches] = useState<any[] | undefined>(undefined)
    const [scannedStockByItem, setScannedStockByItem] = useState<Record<number, Record<number, number>> | undefined>(undefined)
    const [scanNotice, setScanNotice] = useState<string | null>(null)

    const fetchData = async () => {
        setRefreshing(true)
        try {
            // Sync & load scrap warehouse stock first so new/historical scrap items appear immediately
            const scrapRes = await fetch('/api/warehouse/scrap', { cache: 'no-store' }).catch(() => null)
            const [productsRes, categoriesRes, salesRes, allProdsRes, branchesRes, meRes] = await Promise.all([
                fetch('/api/products', { cache: 'no-store' }),
                fetch('/api/categories', { cache: 'no-store' }),
                fetch('/api/sales?deliveryStatus=ALL&forWarehouse=true', { cache: 'no-store' }),
                fetch('/api/products?allBranches=true', { cache: 'no-store' }),
                fetch('/api/branches', { cache: 'no-store' }),
                fetch('/api/auth/me', { cache: 'no-store' })
            ])

            const [productsData, categoriesData, salesData, allProdsData, branchesData, meData, scrapJson] = await Promise.all([
                productsRes.json(),
                categoriesRes.json(),
                salesRes.json(),
                allProdsRes.json(),
                branchesRes.json(),
                meRes.json(),
                scrapRes && scrapRes.ok ? scrapRes.json().catch(() => null) : Promise.resolve(null)
            ])

            if (Array.isArray(productsData)) setProducts(productsData.filter((p: any) => !isScrapProductLike(p)))
            if (Array.isArray(categoriesData)) setCategories(categoriesData)
            if (Array.isArray(salesData)) setSales(salesData)
            if (Array.isArray(allProdsData)) setAllBranchProducts(allProdsData.filter((p: any) => !isScrapProductLike(p)))
            if (Array.isArray(branchesData)) setBranches(branchesData)
            if (meData && !meData.error) setCurrentUser(meData)
            if (scrapJson && !scrapJson.error) setScrapData(scrapJson)
        } catch (error) {
            console.error('Error fetching warehouse data:', error)
        } finally {
            setLoading(false)
            setRefreshing(false)
        }
    }

    useEffect(() => {
        fetchData()

        // Auto-open scanned invoice or scrap tab from URL query params
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search)
            const tabParam = urlParams.get('tab')
            if (tabParam && tabParam.toLowerCase() === 'scrap') {
                setActiveTab('SCRAP')
            }
            const scanCode = urlParams.get('scan')
            if (scanCode && scanCode.trim()) {
                setActiveTab('DELIVERIES')
                fetch(`/api/sales/lookup?code=${encodeURIComponent(scanCode.trim())}`, { cache: 'no-store' })
                    .then(r => r.json())
                    .then(data => {
                        if (data && data.sale) {
                            setSelectedSaleForDelivery(data.sale)
                            setScannedBranches(data.branches || undefined)
                            setScannedStockByItem(data.stockByItem || undefined)
                            setModalOpen(true)
                            setScanNotice(`تم فتح الفاتورة #${data.sale.invoiceNumber || data.sale.id} تلقائياً عبر الباركود (${scanCode})`)
                            window.history.replaceState({}, '', '/warehouse')
                        } else if (data?.error) {
                            setScanNotice(`${data.error}`)
                        }
                    })
                    .catch(() => {})
            }
        }
    }, [])

    // KPI Metrics
    const kpi = useMemo(() => {
        let totalPhysical = 0
        let totalPending = 0
        let totalAvailable = 0

        products.forEach(p => {
            const available = p.quantity || 0
            const pending = p.pendingQuantity || 0
            const physical = p.physicalQuantity ?? (available + pending)

            totalAvailable += available
            totalPending += pending
            totalPhysical += physical
        })

        // Deliveries counts
        const pendingSales = sales.filter(s => s.status !== 'QUOTATION' && (s.deliveryStatus === 'PENDING' || !s.deliveryStatus))
        const partialSales = sales.filter(s => s.status !== 'QUOTATION' && s.deliveryStatus === 'PARTIAL')
        const fullyDeliveredSales = sales.filter(s => s.status !== 'QUOTATION' && s.deliveryStatus === 'DELIVERED')

        // Today's delivered count
        const todayStr = new Date().toISOString().split('T')[0]
        const deliveredTodayCount = fullyDeliveredSales.filter(s => {
            if (!s.deliveredAt) return false
            return s.deliveredAt.startsWith(todayStr)
        }).length

        return {
            totalPhysical,
            totalPending,
            totalAvailable,
            pendingOrdersCount: pendingSales.length,
            partialOrdersCount: partialSales.length,
            deliveredTodayCount
        }
    }, [products, sales])

    const myBranchId = currentUser?.branchId || 1
    const isViewingMyBranch = viewedBranchId === 'MY' || viewedBranchId === myBranchId || currentUser?.role === 'ADMIN'
    const activeProductsList = useMemo(() => {
        if (viewedBranchId === 'MY') return products
        return allBranchProducts.filter((p: any) => p.branchId === viewedBranchId)
    }, [viewedBranchId, products, allBranchProducts])

    const handleSaveStockAdjustment = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingStockProduct) return
        setSavingStockEdit(true)
        try {
            const res = await fetch('/api/products/quick-edit', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: editingStockProduct.id,
                    quantity: parseInt(newStockQty, 10) || 0,
                    reason: stockEditReason.trim() || 'تعديل جرد مخزني'
                })
            })
            if (res.ok) {
                setEditingStockProduct(null)
                setStockEditReason('')
                fetchData()
            } else {
                const err = await res.json()
                alert(err.error || 'تعذر تحديث كمية المخزن')
            }
        } catch {
            alert('خطأ في الاتصال بالخادم')
        } finally {
            setSavingStockEdit(false)
        }
    }

    // Filtered Products for Inventory Tab
    const filteredProducts = useMemo(() => {
        return activeProductsList.filter(p => {
            if (selectedCategory !== 'ALL' && p.category?.name !== selectedCategory) {
                return false
            }

            if (stockFilter === 'PENDING_ONLY' && (!p.pendingQuantity || p.pendingQuantity <= 0)) {
                return false
            }

            if (stockFilter === 'LOW_STOCK' && p.quantity > 5) {
                return false
            }

            if (!inventorySearch.trim()) return true
            const terms = inventorySearch.toLowerCase().trim().split(/\s+/)
            const nameLower = (p.name || '').toLowerCase()
            const typeLower = (p.type || '').toLowerCase()
            const catLower = (p.category?.name || '').toLowerCase()
            const thickStr = p.thickness ? `${p.thickness}` : ''

            return terms.every(t =>
                nameLower.includes(t) ||
                typeLower.includes(t) ||
                catLower.includes(t) ||
                thickStr.includes(t)
            )
        })
    }, [activeProductsList, selectedCategory, stockFilter, inventorySearch])

    // Filtered Delivery Orders for Deliveries Tab
    const pendingDeliveriesList = useMemo(() => {
        return sales.filter(s => {
            if (s.status === 'QUOTATION') return false
            if (deliveryStatusFilter === 'PENDING') {
                return s.deliveryStatus === 'PENDING' || !s.deliveryStatus
            }
            if (deliveryStatusFilter === 'PARTIAL') {
                return s.deliveryStatus === 'PARTIAL'
            }
            // ALL pending or partial
            return s.deliveryStatus === 'PENDING' || s.deliveryStatus === 'PARTIAL' || !s.deliveryStatus
        })
    }, [sales, deliveryStatusFilter])

    // Handler when delivery is updated from modal
    const handleDeliverySuccess = () => {
        fetchData()
    }

    return (
        <WorkspaceShell>
            {/* Compact Header Bar */}
            <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                        <Package size={16} />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                                عمليات المخزن والتسليمات
                            </h1>
                            <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full font-bold text-[10.5px] inline-flex items-center gap-1">
                                <CheckCircle size={11} className="text-emerald-600" />
                                <span>تسليمات اليوم: {kpi.deliveredTodayCount}</span>
                            </span>
                        </div>
                        <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                            الموجود الفعلي على أرض المخزن مقابل المباع المحجوز والمتاح للبيع الجديد
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                        onClick={() => setScannerOpen(true)}
                        className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs"
                    >
                        <QrCode size={13} />
                        <span>مسح باركود</span>
                    </Button>
                    <Link
                        href="/goods-receipts"
                        className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 transition-colors"
                    >
                        <ClipboardCheck size={13} />
                        <span>الوارد المستلم</span>
                    </Link>
                    <Link
                        href="/transfers"
                        className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 transition-colors"
                    >
                        <ArrowLeftRight size={13} />
                        <span>تحويل</span>
                    </Link>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={fetchData}
                        disabled={refreshing}
                        className="h-8 px-2.5 text-xs font-bold flex items-center gap-1"
                    >
                        <RefreshCw size={13} className={refreshing ? 'animate-spin text-blue-600' : ''} />
                        <span className="hidden md:inline">تحديث</span>
                    </Button>
                </div>
            </section>

            {scanNotice && (
                <div className="shrink-0 bg-blue-50 border border-blue-300 text-blue-950 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between gap-2">
                    <span>{scanNotice}</span>
                    <button type="button" onClick={() => setScanNotice(null)} className="text-blue-600 hover:text-blue-900 font-bold">إغلاق</button>
                </div>
            )}

            {/* Compact 4-Card Warehouse KPI Strip */}
            <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="bg-emerald-50/50 px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-emerald-800 block">الموجود الفعلي بالمخزن</span>
                        <div className="text-base font-black text-emerald-900 font-mono">
                            {kpi.totalPhysical.toLocaleString()} <span className="text-[10px] font-sans font-bold text-emerald-600">قطعة</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg shrink-0"><Package size={15} /></div>
                </div>

                <div className="bg-amber-50/50 px-3 py-2 rounded-xl border border-amber-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-amber-900 block">مباع لم يُستلم بعد</span>
                        <div className="text-base font-black text-amber-900 font-mono">
                            {kpi.totalPending.toLocaleString()} <span className="text-[10px] font-sans font-bold text-amber-600">قطعة</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-amber-100 text-amber-900 rounded-lg shrink-0"><Clock size={15} /></div>
                </div>

                <div className="bg-blue-50/50 px-3 py-2 rounded-xl border border-blue-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-blue-900 block">المتاح للبيع الجديد</span>
                        <div className="text-base font-black text-blue-900 font-mono">
                            {kpi.totalAvailable.toLocaleString()} <span className="text-[10px] font-sans font-bold text-blue-600">قطعة</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-blue-100 text-blue-800 rounded-lg shrink-0"><Check size={15} /></div>
                </div>

                <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <span className="text-[11px] font-bold text-slate-500 block">طلبات الصرف المعلقة</span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-base font-black text-slate-900 font-mono">{kpi.pendingOrdersCount + kpi.partialOrdersCount}</span>
                            <span className="text-[10px] font-bold text-amber-700">{kpi.pendingOrdersCount} كلي</span>
                            <span className="text-[10px] font-bold text-blue-700">{kpi.partialOrdersCount} جزئي</span>
                        </div>
                    </div>
                    <div className="p-1.5 bg-purple-50 text-purple-700 rounded-lg shrink-0"><Layers size={15} /></div>
                </div>
            </section>

            {/* Unified Tabs + Branch/Filter Toolbar */}
            <section className="shrink-0 bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                    <button
                        onClick={() => setActiveTab('INVENTORY')}
                        className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 whitespace-nowrap ${
                            activeTab === 'INVENTORY' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                        <Package size={13} />
                        <span>أرصدة المخزن</span>
                        <span className={`px-1.5 rounded-full text-[10px] font-mono ${activeTab === 'INVENTORY' ? 'bg-white/20' : 'bg-slate-200'}`}>{products.length}</span>
                    </button>
                    <button
                        onClick={() => setActiveTab('DELIVERIES')}
                        className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 whitespace-nowrap ${
                            activeTab === 'DELIVERIES' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                        <Clock size={13} />
                        <span>أذونات الصرف المعلقة</span>
                        <span className={`px-1.5 rounded-full text-[10px] font-mono ${activeTab === 'DELIVERIES' ? 'bg-white/20' : 'bg-amber-100 text-amber-900'}`}>{kpi.pendingOrdersCount + kpi.partialOrdersCount}</span>
                    </button>
                    <button
                        onClick={() => setActiveTab('SCRAP')}
                        className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 whitespace-nowrap ${
                            activeTab === 'SCRAP' ? 'bg-rose-700 text-white' : 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                        }`}
                    >
                        <AlertTriangle size={13} />
                        <span>مخزن الإسكراب والتالف</span>
                        <span className={`px-1.5 rounded-full text-[10px] font-mono ${activeTab === 'SCRAP' ? 'bg-white/20 text-white' : 'bg-rose-200 text-rose-900'}`}>{scrapData.totals.totalUnits.toLocaleString()}</span>
                    </button>
                </div>

                {activeTab === 'INVENTORY' ? (
                    <div className="flex flex-wrap items-center gap-1.5 flex-1 justify-end">
                        {branches.length > 0 && (
                            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                                <button
                                    onClick={() => setViewedBranchId('MY')}
                                    className={`px-2 py-1 rounded-md text-[11px] font-bold ${viewedBranchId === 'MY' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'}`}
                                >
                                    فرعي
                                </button>
                                {branches.map(b => (
                                    <button
                                        key={b.id}
                                        onClick={() => setViewedBranchId(b.id)}
                                        className={`px-2 py-1 rounded-md text-[11px] font-bold ${viewedBranchId === b.id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'}`}
                                    >
                                        {b.name}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="relative min-w-[170px] flex-1 max-w-[260px]">
                            <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                            <input
                                type="text"
                                value={inventorySearch}
                                onChange={(e) => setInventorySearch(e.target.value)}
                                placeholder="بحث بالصنف أو السماكة..."
                                className="w-full h-7 pr-7 pl-2 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-blue-500 focus:bg-white font-semibold"
                            />
                        </div>
                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="h-7 bg-slate-50 border border-slate-200 rounded-lg px-2 text-[11px] font-bold text-slate-700 outline-none"
                        >
                            <option value="ALL">كل الفئات</option>
                            {categories.map(cat => (
                                <option key={cat.id} value={cat.name}>{cat.name}</option>
                            ))}
                        </select>
                        <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                            <button onClick={() => setStockFilter('ALL')} className={`px-2 py-0.5 text-[11px] font-bold rounded ${stockFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}>الكل</button>
                            <button onClick={() => setStockFilter('PENDING_ONLY')} className={`px-2 py-0.5 text-[11px] font-bold rounded ${stockFilter === 'PENDING_ONLY' ? 'bg-amber-500 text-slate-950' : 'text-slate-600'}`}>المحجوز</button>
                        </div>
                    </div>
                ) : activeTab === 'DELIVERIES' ? (
                    <div className="flex items-center gap-1.5">
                        <button onClick={() => setDeliveryStatusFilter('ALL')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${deliveryStatusFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>الكل ({pendingDeliveriesList.length})</button>
                        <button onClick={() => setDeliveryStatusFilter('PENDING')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${deliveryStatusFilter === 'PENDING' ? 'bg-amber-500 text-slate-950' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>بانتظار ({kpi.pendingOrdersCount})</button>
                        <button onClick={() => setDeliveryStatusFilter('PARTIAL')} className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${deliveryStatusFilter === 'PARTIAL' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-900 border border-blue-200'}`}>جزئي ({kpi.partialOrdersCount})</button>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1">
                        <Scale size={13} className="text-rose-700 shrink-0" />
                        <span>سعر الشراء مطابق لفاتورة المشتريات — وسعر البيع يُحدد حسب درجة الضرر</span>
                    </div>
                )}
            </section>

            {/* TAB 1: BOUNDED INVENTORY TABLE */}
            {activeTab === 'INVENTORY' && (
                <Card noPadding className="flex-1 min-h-0 overflow-hidden border border-slate-200 shadow-2xs flex flex-col">
                    <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                        <table className="w-full text-right border-collapse">
                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 font-black text-[11px] border-b border-slate-200">
                                <tr>
                                    <th className="py-2 px-3">اسم الصنف والوصف</th>
                                    <th className="py-2 px-3 hidden sm:table-cell">الفئة والنوع</th>
                                    <th className="py-2 px-3 text-center bg-emerald-100/80 text-emerald-900 border-x border-emerald-200">الموجود الفعلي</th>
                                    <th className="py-2 px-3 text-center bg-amber-100/80 text-amber-900 border-x border-amber-200">مباع غير مستلم</th>
                                    <th className="py-2 px-3 text-center bg-blue-100/80 text-blue-900 border-x border-blue-200">المتاح للبيع</th>
                                    <th className="py-2 px-3 text-center">الحالة والإجراء</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                                {loading ? (
                                    <tr>
                                        <td colSpan={6} className="p-8 text-center text-slate-500">جاري تحميل أرصدة المخزن...</td>
                                    </tr>
                                ) : filteredProducts.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="p-8 text-center text-slate-500">لا توجد أصناف مطابقة للبحث أو الفلتر</td>
                                    </tr>
                                ) : (
                                    filteredProducts.map(product => {
                                        const available = product.quantity || 0
                                        const pending = product.pendingQuantity || 0
                                        const physical = product.physicalQuantity ?? (available + pending)

                                        return (
                                            <tr key={product.id} className="hover:bg-slate-50/80 transition-colors">
                                                <td className="py-2 px-3 font-bold text-slate-900">
                                                    <div className="flex items-center gap-1.5">
                                                        <span>{product.name}</span>
                                                        {product.thickness && (
                                                            <span className="text-[10px] bg-slate-100 border border-slate-200 text-slate-600 px-1.5 py-0.2 rounded font-mono">
                                                                {product.thickness}مم
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="py-2 px-3 hidden sm:table-cell text-slate-600">
                                                    {product.category?.name || '-'} {product.type ? `(${product.type})` : ''}
                                                </td>
                                                <td className="py-2 px-3 text-center font-mono font-black text-xs bg-emerald-50/30 text-emerald-900 border-x border-emerald-100">
                                                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">{physical}</span>
                                                </td>
                                                <td className="py-2 px-3 text-center font-mono font-black text-xs bg-amber-50/30 border-x border-amber-100">
                                                    {pending > 0 ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                                            <Clock size={11} /><span>{pending}</span>
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400">0</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3 text-center font-mono font-black text-xs bg-blue-50/30 border-x border-blue-100">
                                                    <span className={`inline-block px-2 py-0.5 rounded ${available <= 0 ? 'bg-rose-100 text-rose-800' : available < 10 ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-900'}`}>
                                                        {available}
                                                    </span>
                                                </td>
                                                <td className="py-2 px-3 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        {available <= 0 ? (
                                                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">نفد</span>
                                                        ) : pending > 0 ? (
                                                            <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">محجوز</span>
                                                        ) : (
                                                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">متاح</span>
                                                        )}
                                                        {isViewingMyBranch && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setEditingStockProduct(product)
                                                                    setNewStockQty(String(available))
                                                                    setStockEditReason('')
                                                                }}
                                                                className="text-[10px] font-bold bg-slate-900 hover:bg-indigo-600 text-white px-2 py-0.5 rounded transition-colors"
                                                            >
                                                                تعديل
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </Card>
            )}

            {/* TAB 2: BOUNDED DELIVERIES QUEUE */}
            {activeTab === 'DELIVERIES' && (
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pb-1">
                        {pendingDeliveriesList.length === 0 ? (
                            <div className="col-span-full text-center py-12 text-slate-500 bg-white rounded-xl border border-slate-200 p-8">
                                <CheckCircle size={40} className="mx-auto mb-2 text-emerald-500 opacity-80" />
                                <p className="text-sm font-bold text-slate-700">لا توجد طلبات تسليم معلقة حالياً</p>
                                <p className="text-xs text-slate-400 mt-1">تم تسليم وصرف كافة البضائع المباعة للعملاء بنجاح.</p>
                            </div>
                        ) : (
                            pendingDeliveriesList.map(order => {
                                const isPartial = order.deliveryStatus === 'PARTIAL'
                                const totalQty = (order.items || []).reduce((sum, it) => sum + (it.quantity || 0), 0)
                                const deliveredQty = (order.items || []).reduce((sum, it) => sum + (it.deliveredQuantity || 0), 0)
                                const remainingQty = Math.max(0, totalQty - deliveredQty)

                                return (
                                    <Card key={order.id} noPadding className={`p-3 border-t-4 shadow-2xs flex flex-col justify-between ${isPartial ? 'border-t-blue-500' : 'border-t-amber-500'}`}>
                                        <div>
                                            <div className="flex justify-between items-start mb-2 border-b border-slate-100 pb-2">
                                                <div>
                                                    <h3 className="font-black text-sm text-slate-900">إذن صرف #{order.invoiceNumber || order.id}</h3>
                                                    <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                                                        <User size={11} className="text-slate-400" />
                                                        <span>{order.customer || 'عميل نقدي'}</span>
                                                    </p>
                                                </div>
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isPartial ? 'bg-blue-50 text-blue-900 border-blue-200' : 'bg-amber-50 text-amber-900 border-amber-300'}`}>
                                                    {isPartial ? 'جزئي' : 'بانتظار'}
                                                </span>
                                            </div>

                                            <div className="text-[11px] text-slate-500 space-y-1 mb-2 bg-slate-50 p-2 rounded-lg">
                                                <div className="flex justify-between">
                                                    <span>الفرع: <strong className="text-indigo-700">{(order as any).branch?.name || 'الفرع'}</strong></span>
                                                    <span className="font-mono font-bold text-slate-700">{new Date(order.createdAt).toLocaleDateString('ar-SD')}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span>الكميات:</span>
                                                    <span className="font-mono font-bold">
                                                        إجمالي {totalQty} | مستلم <span className="text-emerald-700">{deliveredQty}</span> | باقي <span className="text-amber-700">{remainingQty}</span>
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="space-y-1 max-h-24 overflow-y-auto divide-y divide-slate-100 mb-2">
                                                {(order.items || []).map((item, idx) => {
                                                    const itemDelivered = item.deliveredQuantity || 0
                                                    const itemRemaining = Math.max(0, item.quantity - itemDelivered)
                                                    return (
                                                        <div key={idx} className="flex justify-between items-center text-[11px] py-0.5">
                                                            <span className="font-medium text-slate-800 truncate">{item.product?.name || `صنف #${item.productId}`}</span>
                                                            <span className="font-mono text-slate-600 shrink-0 mr-2">
                                                                {item.quantity} {itemRemaining > 0 && itemDelivered > 0 ? `(باقي ${itemRemaining})` : ''}
                                                            </span>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                                            <Button
                                                onClick={() => {
                                                    setSelectedSaleForDelivery(order)
                                                    setScannedBranches(undefined)
                                                    setScannedStockByItem(undefined)
                                                    setModalOpen(true)
                                                }}
                                                className="flex-1 h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1"
                                            >
                                                <Check size={13} />
                                                <span>تسليم / تغيير المخزن</span>
                                            </Button>
                                            <Link href={`/warehouse/${order.id}`}>
                                                <Button variant="outline" size="sm" className="h-8 px-2.5 border-slate-300 text-slate-700">
                                                    <Eye size={13} />
                                                </Button>
                                            </Link>
                                        </div>
                                    </Card>
                                )
                            })
                        )}
                    </div>
                </div>
            )}

            {/* TAB 3: SCRAP & DAMAGED WAREHOUSE (مخزن الإسكراب والتالف) */}
            {activeTab === 'SCRAP' && (
                <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                    {/* Scrap KPI Summary */}
                    <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                        <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <div>
                                <span className="text-[10.5px] font-bold text-rose-800 block">إجمالي قطع الإسكراب والتالف</span>
                                <span className="text-base font-black font-mono text-rose-950">{scrapData.totals.totalUnits.toLocaleString()} <span className="text-[10px] font-sans font-bold">قطعة</span></span>
                            </div>
                            <AlertTriangle size={16} className="text-rose-600" />
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <div>
                                <span className="text-[10.5px] font-bold text-amber-900 block">الوزن التقديري للإسكراب</span>
                                <span className="text-base font-black font-mono text-amber-950">{scrapData.totals.totalTons.toLocaleString()} <span className="text-[10px] font-sans font-bold">طن</span></span>
                            </div>
                            <Layers size={16} className="text-amber-700" />
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <div>
                                <span className="text-[10.5px] font-bold text-emerald-900 block">تكلفة الشراء الأصلية (فواتير)</span>
                                <span className="text-base font-black font-mono text-emerald-950">${Number(scrapData.totals.totalCostUSD || 0).toLocaleString()}</span>
                            </div>
                            <Tag size={16} className="text-emerald-700" />
                        </div>
                        <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <div>
                                <span className="text-[10.5px] font-bold text-slate-600 block">قيمة البيع المُقيَّمة (ج.س)</span>
                                <span className="text-base font-black font-mono text-indigo-900">{Number(scrapData.totals.totalValueSDG || 0).toLocaleString()}</span>
                            </div>
                            {(scrapData.totals.unappraisedCount || 0) > 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                                    {scrapData.totals.unappraisedCount} بانتظار التقييم
                                </span>
                            ) : (
                                <Link href="/inventory" className="text-[11px] font-bold text-blue-700 hover:underline">المخزون ←</Link>
                            )}
                        </div>
                    </div>

                    {/* Split view: Scrap Stock Items + Goods Receipt Scrap Log */}
                    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
                        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-2 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between">
                                <span className="text-xs font-black text-rose-950">أرصدة مخزن الإسكراب والتالف — التسعير حسب درجة الضرر</span>
                                <span className="text-[10.5px] font-bold text-rose-700">تتحدث تلقائياً من فواتير الاستلام</span>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                {scrapData.scrapProducts.length === 0 ? (
                                    <div className="p-10 text-center text-slate-400 font-bold text-xs space-y-1">
                                        <AlertTriangle size={28} className="mx-auto text-slate-300" />
                                        <p>لا توجد كميات إسكراب أو تالف مسجلة في المخزن حالياً</p>
                                        <p className="text-[11px] font-normal text-slate-400">عند تسجيل أي كمية إسكراب في «فواتير الاستلام» ستُضاف تلقائياً هنا بسعر الشراء الأصلي مع إمكانية تقدير درجة الضرر.</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-right border-collapse text-xs">
                                        <thead className="sticky top-0 bg-slate-100 text-slate-700 font-black border-b border-slate-200 text-[11px]">
                                            <tr>
                                                <th className="py-2 px-3">الصنف والفرع</th>
                                                <th className="py-2 px-2 text-center">الكمية / طن</th>
                                                <th className="py-2 px-2 text-center">الشراء ($)</th>
                                                <th className="py-2 px-2 text-center">درجة الضرر</th>
                                                <th className="py-2 px-2 text-center">سعر البيع (ج.س)</th>
                                                <th className="py-2 px-2 text-center">إجراء</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                            {scrapData.scrapProducts.map(sp => {
                                                const dmgMeta = getDamageSeverityMeta(sp.damagePercent)
                                                return (
                                                    <tr key={sp.id} className="hover:bg-rose-50/30">
                                                        <td className="py-2 px-3">
                                                            <div className="font-black text-slate-900">{sp.name}</div>
                                                            <div className="text-[10.5px] text-slate-500">{sp.branch?.name || 'الفرع'}</div>
                                                        </td>
                                                        <td className="py-2 px-2 text-center font-mono">
                                                            <div className="font-black text-rose-700">{Number(sp.quantity || 0).toLocaleString()}</div>
                                                            <div className="text-[10px] text-slate-500">{sp.weightTons || 0} طن</div>
                                                        </td>
                                                        <td className="py-2 px-2 text-center font-mono">
                                                            <div className="font-black text-emerald-700">${Number(sp.purchasePriceUSD || 0).toLocaleString()}</div>
                                                            {Number(sp.purchaseCostSDG || 0) > 0 && (
                                                                <div className="text-[10px] text-slate-500">{Number(sp.purchaseCostSDG).toLocaleString()} ج.س</div>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-2 text-center">
                                                            <span className={`inline-block px-2 py-0.5 rounded-full border text-[10.5px] font-black whitespace-nowrap ${dmgMeta.badgeClass}`}>
                                                                {dmgMeta.label}
                                                            </span>
                                                        </td>
                                                        <td className="py-2 px-2 text-center font-mono">
                                                            {Number(sp.price || 0) > 0 ? (
                                                                <div>
                                                                    <div className="font-black text-indigo-900">{Number(sp.price).toLocaleString()}</div>
                                                                    {Number(sp.unitProfitOrLossSDG || 0) !== 0 && (
                                                                        <div className={`text-[10px] font-bold ${sp.unitProfitOrLossSDG < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                                                                            {sp.unitProfitOrLossSDG > 0 ? '+' : ''}{Number(sp.unitProfitOrLossSDG).toLocaleString()}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <span className="text-[10.5px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">لم يُسعَّر</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2 px-2 text-center whitespace-nowrap">
                                                            <div className="flex items-center justify-center gap-1">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openScrapAppraisalModal(sp)}
                                                                    className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-black transition-colors"
                                                                >
                                                                    تقييم وتسعير
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingStockProduct(sp)
                                                                        setNewStockQty(String(sp.quantity || 0))
                                                                        setStockEditReason('')
                                                                    }}
                                                                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10.5px] font-bold transition-colors"
                                                                >
                                                                    الرصيد
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col overflow-hidden">
                            <div className="shrink-0 px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                                <span className="text-xs font-black text-slate-800">سجل وارد الإسكراب (مصدر السندات)</span>
                                <Link href="/goods-receipts" className="text-[10.5px] font-bold text-emerald-700 hover:underline">فواتير الاستلام ←</Link>
                            </div>
                            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar divide-y divide-slate-100">
                                {scrapData.receiptScrapLog.length === 0 ? (
                                    <div className="p-8 text-center text-slate-400 text-xs font-bold">لا توجد سندات استلام تحتوي على إسكراب بعد</div>
                                ) : (
                                    scrapData.receiptScrapLog.map(log => (
                                        <div key={log.id} className="p-2.5 text-xs flex items-center justify-between gap-2 hover:bg-slate-50">
                                            <div className="min-w-0">
                                                <div className="font-black text-slate-900 truncate">{log.productName}</div>
                                                <div className="text-[10.5px] text-slate-500 font-bold flex flex-wrap gap-1.5 mt-0.5">
                                                    <span className="font-mono text-emerald-800">سند #{log.receiptNumber}</span>
                                                    {log.purchaseInvoice && <span className="font-mono text-purple-700">مشتريات #{log.purchaseInvoice}</span>}
                                                    {Number(log.unitPurchasePriceUSD || 0) > 0 && <span className="font-mono text-emerald-700">شراء ${log.unitPurchasePriceUSD}</span>}
                                                    {Number(log.damagePercent || 0) > 0 && <span className="font-mono text-orange-700">ضرر {log.damagePercent}%</span>}
                                                    <span>• {log.warehouseBranchName}</span>
                                                </div>
                                            </div>
                                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 font-mono font-black text-[11px]">
                                                +{log.scrapQuantity} إسكراب
                                            </span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Barcode / Photo Scanner Modal */}
            <BarcodeScannerModal
                isOpen={scannerOpen}
                onClose={() => setScannerOpen(false)}
                onInvoiceFound={({ sale, branches: bList, stockByItem: sMap }) => {
                    setSelectedSaleForDelivery(sale)
                    setScannedBranches(bList)
                    setScannedStockByItem(sMap)
                    setModalOpen(true)
                    setScanNotice(`تمت قراءة باركود الفاتورة #${sale.invoiceNumber || sale.id} بنجاح (${sale.deliveryCode || ''})`)
                }}
            />

            {/* Delivery Correction & Warehouse Transfer Modal */}
            <DeliveryCorrectionModal
                isOpen={modalOpen}
                onClose={() => {
                    setModalOpen(false)
                    setSelectedSaleForDelivery(null)
                    setScannedBranches(undefined)
                    setScannedStockByItem(undefined)
                }}
                sale={selectedSaleForDelivery}
                initialBranches={scannedBranches}
                initialStockByItem={scannedStockByItem}
                onSuccess={handleDeliverySuccess}
            />

            {/* Scrap Damage Degree Appraisal & Pricing Modal */}
            {appraisingScrap && (() => {
                const parsedSale = Math.max(0, Math.round(parseFloat(appraisalSellingPrice || '0') || 0))
                const unitCostSDG = Number(appraisingScrap.purchaseCostSDG || 0)
                const unitDelta = parsedSale > 0 && unitCostSDG > 0 ? parsedSale - unitCostSDG : 0
                const totalBatchSale = parsedSale * Number(appraisingScrap.quantity || 0)
                const refBase = getAppraisalRefBaseSDG(appraisingScrap, appraisalBaseMode)
                return (
                    <div
                        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 animate-fade-in"
                        onClick={() => { if (!savingAppraisal) setAppraisingScrap(null) }}
                    >
                        <div className="w-full max-w-lg" onClick={e => e.stopPropagation()}>
                            <Card className="bg-white rounded-2xl shadow-2xl w-full p-5 space-y-3.5 border border-slate-200 max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-center border-b border-slate-200 pb-2.5">
                                <div>
                                    <h3 className="font-black text-sm sm:text-base text-slate-900 flex items-center gap-2">
                                        <Scale size={18} className="text-indigo-600" />
                                        <span>تقييم درجة الضرر وتسعير الإسكراب</span>
                                    </h3>
                                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">{appraisingScrap.name}</p>
                                </div>
                                <button type="button" onClick={() => setAppraisingScrap(null)} className="text-slate-400 hover:text-slate-700 font-black text-lg px-1">×</button>
                            </div>

                            <form onSubmit={handleSaveScrapAppraisal} className="space-y-3.5 text-xs">
                                {/* Inherited Purchase Cost & Reference Normal Price */}
                                <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                                    <div>
                                        <span className="text-[10.5px] font-bold text-slate-500 block">سعر الشراء الأصلي (فاتورة المشتريات)</span>
                                        <div className="font-mono font-black text-sm text-emerald-700 mt-0.5">
                                            ${Number(appraisingScrap.purchasePriceUSD || 0).toLocaleString()}
                                            {unitCostSDG > 0 && (
                                                <span className="text-[11px] text-slate-600 font-bold mr-1">
                                                    ({unitCostSDG.toLocaleString()} ج.س)
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-slate-400">ثابت مطابق لفاتورة المشتريات</span>
                                    </div>
                                    <div>
                                        <span className="text-[10.5px] font-bold text-slate-500 block">السعر السليم المرجعي للصنف</span>
                                        <div className="font-mono font-black text-sm text-slate-900 mt-0.5">
                                            {Number(appraisingScrap.parentPriceSDG || 0).toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                        </div>
                                        <span className="text-[10px] text-slate-400">الكمية بالمخزن: {Number(appraisingScrap.quantity || 0).toLocaleString()} قطعة</span>
                                    </div>
                                </div>

                                {/* Base Price Calculation Toggle */}
                                <div className="flex items-center justify-between gap-2 bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2">
                                    <span className="font-black text-indigo-950 text-[11px]">أساس احتساب خصم الضرر:</span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => handleChangeAppraisalDamage(appraisalDamagePct, 'SELLING')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors ${
                                                appraisalBaseMode === 'SELLING'
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'bg-white text-slate-700 border border-slate-300'
                                            }`}
                                        >
                                            السعر السليم
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleChangeAppraisalDamage(appraisalDamagePct, 'COST')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors ${
                                                appraisalBaseMode === 'COST'
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'bg-white text-slate-700 border border-slate-300'
                                            }`}
                                        >
                                            تكلفة الشراء
                                        </button>
                                    </div>
                                </div>

                                {/* Quick Damage Severity Presets */}
                                <div className="space-y-1.5">
                                    <label className="block font-black text-slate-800">اختر درجة الضرر المُقدَّرة:</label>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                        {SCRAP_DAMAGE_TIERS.map(tier => {
                                            const active = Math.abs(appraisalDamagePct - tier.damagePercent) < 0.5
                                            return (
                                                <button
                                                    key={tier.id}
                                                    type="button"
                                                    onClick={() => handleChangeAppraisalDamage(tier.damagePercent)}
                                                    className={`p-2 rounded-xl border text-center transition-all ${
                                                        active
                                                            ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                                            : 'bg-white hover:bg-rose-50 text-slate-800 border-slate-200'
                                                    }`}
                                                    title={tier.description}
                                                >
                                                    <div className="font-black text-[11px]">{tier.shortLabel}</div>
                                                    <div className={`font-mono font-black text-xs ${active ? 'text-rose-100' : 'text-rose-700'}`}>
                                                        {tier.damagePercent}%
                                                    </div>
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>

                                {/* Exact Damage % Slider + Numeric Input */}
                                <div className="grid grid-cols-12 gap-2.5 items-center bg-rose-50/50 border border-rose-200 rounded-xl p-3">
                                    <div className="col-span-8 space-y-1">
                                        <div className="flex justify-between text-[11px] font-black">
                                            <span className="text-rose-950">نسبة الضرر الدقيقة (%)</span>
                                            <span className="font-mono text-rose-700">خصم {appraisalDamagePct}% من {refBase.toLocaleString()} ج.س</span>
                                        </div>
                                        <input
                                            type="range"
                                            min={0}
                                            max={95}
                                            step={1}
                                            value={appraisalDamagePct}
                                            onChange={e => handleChangeAppraisalDamage(Number(e.target.value))}
                                            className="w-full accent-rose-600 cursor-pointer"
                                        />
                                    </div>
                                    <div className="col-span-4">
                                        <input
                                            type="number"
                                            min={0}
                                            max={99}
                                            step={0.5}
                                            value={appraisalDamagePct}
                                            onChange={e => handleChangeAppraisalDamage(Number(e.target.value))}
                                            className="w-full h-9 text-center font-mono font-black text-sm text-rose-800 bg-white border-2 border-rose-300 rounded-lg outline-none focus:border-rose-600"
                                        />
                                    </div>
                                </div>

                                {/* Final Appraised Selling Price (Auto-calculated + Manually Overridable) */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                        <label className="block font-black text-slate-800 mb-1">سعر بيع الإسكراب النهائي (ج.س) *</label>
                                        <input
                                            type="number"
                                            min={0}
                                            required
                                            value={appraisalSellingPrice}
                                            onChange={e => setAppraisalSellingPrice(e.target.value)}
                                            className="w-full h-10 px-3 font-mono font-black text-base text-indigo-900 bg-indigo-50/40 border-2 border-indigo-400 rounded-xl outline-none focus:bg-white"
                                        />
                                    </div>
                                    <div className={`rounded-xl p-2.5 border flex flex-col justify-center ${
                                        unitDelta < 0
                                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                                            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    }`}>
                                        <span className="text-[10px] font-bold">
                                            {unitDelta < 0 ? 'خسارة الضرر المتوقعة / قطعة' : 'الفائض فوق التكلفة / قطعة'}
                                        </span>
                                        <span className="font-mono font-black text-sm">
                                            {unitCostSDG > 0
                                                ? `${unitDelta > 0 ? '+' : ''}${unitDelta.toLocaleString()} ج.س`
                                                : 'حدد سعر الصرف للحساب'}
                                        </span>
                                        {Number(appraisingScrap.quantity || 0) > 0 && (
                                            <span className="text-[10px] font-mono opacity-80">
                                                إجمالي الدفعة: {totalBatchSale.toLocaleString()} ج.س
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ملاحظة التقييم (تُحفظ في سجل الرقابة):</label>
                                    <input
                                        type="text"
                                        placeholder="مثال: انبعاج في الأطراف — صالح للقص..."
                                        value={appraisalNotes}
                                        onChange={e => setAppraisalNotes(e.target.value)}
                                        className="w-full h-9 px-3 border border-slate-300 rounded-xl text-xs font-bold outline-none focus:border-indigo-500"
                                    />
                                </div>

                                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                    <Button type="button" variant="outline" onClick={() => setAppraisingScrap(null)} className="text-xs font-bold border-slate-300 text-slate-700">
                                        إلغاء
                                    </Button>
                                    <Button type="submit" disabled={savingAppraisal} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-5">
                                        {savingAppraisal ? 'جاري الحفظ...' : 'اعتماد درجة الضرر وسعر البيع'}
                                    </Button>
                                </div>
                            </form>
                            </Card>
                        </div>
                    </div>
                )
            })()}

            {/* Inline Warehouse Stock Edit Modal */}
            {editingStockProduct && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-fade-in">
                    <Card className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-slate-200">
                        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                            <h3 className="font-black text-base text-slate-900">تعديل رصيد الصنف بالمخزن</h3>
                            <button onClick={() => setEditingStockProduct(null)} className="text-slate-400 hover:text-slate-700 font-black">×</button>
                        </div>
                        <form onSubmit={handleSaveStockAdjustment} className="space-y-4">
                            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs font-bold">
                                الصنف: <strong className="text-slate-900">{editingStockProduct.name}</strong>
                                <div className="text-slate-500 mt-1">الرصيد المتاح الحالي: <strong className="font-mono text-blue-700">{editingStockProduct.quantity}</strong> قطعة</div>
                            </div>
                            <div>
                                <label className="block text-xs font-black text-slate-700 mb-1">الرصيد المتاح الجديد (قطعة):</label>
                                <input
                                    type="number"
                                    min="0"
                                    required
                                    value={newStockQty}
                                    onChange={(e) => setNewStockQty(e.target.value)}
                                    className="w-full border-2 border-slate-200 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 font-mono font-black text-lg outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">سبب التعديل (يُوثّق في سجل الرقابة باسم الموظف):</label>
                                <input
                                    type="text"
                                    placeholder="مثال: استلام دفعة جديدة / تسوية جرد فعلي..."
                                    value={stockEditReason}
                                    onChange={(e) => setStockEditReason(e.target.value)}
                                    className="w-full border border-slate-200 focus:border-indigo-500 rounded-xl px-3.5 py-2 text-xs font-bold outline-none"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="outline" onClick={() => setEditingStockProduct(null)} className="text-xs font-bold">
                                    إلغاء
                                </Button>
                                <Button type="submit" disabled={savingStockEdit} className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-5">
                                    {savingStockEdit ? 'جاري الحفظ...' : 'اعتماد تعديل المخزن'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}
        </WorkspaceShell>
    )
}
