'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import WorkspaceShell from '@/components/WorkspaceShell'
import { useTenant } from '@/components/TenantProvider'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { getUnitWeightKg } from '@/lib/tonnage'
import { computeScrapSellingPriceSDG } from '@/lib/scrapStock'
import {
    ClipboardCheck,
    Plus,
    Package,
    CheckCircle2,
    AlertTriangle,
    Clock,
    Building2,
    Truck,
    Loader2,
    X,
    Trash2,
    Printer,
    ArrowLeftRight,
    Scale,
    Search,
    RefreshCw
} from 'lucide-react'

interface ReceiptFormRow {
    key: number
    productId: string
    productName: string
    orderedQuantity: number
    previouslyReceived: number
    receivedQuantity: string
    scrapQuantity: string
    damagePercent: string
    unitPurchasePriceUSD?: number
    referenceSellingPriceSDG?: number
    notes: string
}

function getTodaySudanStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export default function GoodsReceiptsPage() {
    const { tenant } = useTenant()
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState<'RECONCILE' | 'RECEIPTS'>('RECONCILE')
    const [receipts, setReceipts] = useState<any[]>([])
    const [purchasesRec, setPurchasesRec] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [truckTrips, setTruckTrips] = useState<any[]>([])
    const [products, setProducts] = useState<any[]>([])
    const [suppliers, setSuppliers] = useState<any[]>([])
    const [summary, setSummary] = useState<any>({})
    const [branchFilter, setBranchFilter] = useState<string>('ALL')
    const [searchQuery, setSearchQuery] = useState('')
    const [currentUser, setCurrentUser] = useState<any>(null)

    // New Goods Receipt Modal State
    const [showNewModal, setShowNewModal] = useState(false)
    const [saving, setSaving] = useState(false)
    const [mode, setMode] = useState<'LINKED' | 'DIRECT'>('LINKED')
    const [selectedPurchaseId, setSelectedPurchaseId] = useState<string>('')
    const [selectedTruckTripId, setSelectedTruckTripId] = useState<string>('')
    const [weighbridgeTons, setWeighbridgeTons] = useState<string>('')
    const [logisticsCostSDG, setLogisticsCostSDG] = useState<string>('')
    const [warehouseBranchId, setWarehouseBranchId] = useState<string>('')
    const [supplierId, setSupplierId] = useState<string>('')
    const [supplierName, setSupplierName] = useState<string>('')
    const [receivedAt, setReceivedAt] = useState<string>(getTodaySudanStr())
    const [truckPlate, setTruckPlate] = useState('')
    const [driverName, setDriverName] = useState('')
    const [receivedBy, setReceivedBy] = useState('')
    const [notes, setNotes] = useState('')
    const [formRows, setFormRows] = useState<ReceiptFormRow[]>([])

    // Printable receipt modal
    const [printReceipt, setPrintReceipt] = useState<any | null>(null)

    const loadAll = async (bFilter = branchFilter) => {
        setLoading(true)
        try {
            const [grData, prodsData, supData, meData] = await Promise.all([
                fetch(`/api/goods-receipts?branchId=${encodeURIComponent(bFilter)}`, { cache: 'no-store' }).then(r => r.json()),
                fetch('/api/products', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/suppliers', { cache: 'no-store' }).then(r => r.json()).catch(() => []),
                fetch('/api/auth/me', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
            ])
            if (grData && !grData.error) {
                setReceipts(Array.isArray(grData.receipts) ? grData.receipts : [])
                setPurchasesRec(Array.isArray(grData.purchasesReconciliation) ? grData.purchasesReconciliation : [])
                setBranches(Array.isArray(grData.branches) ? grData.branches : [])
                setTruckTrips(Array.isArray(grData.truckTrips) ? grData.truckTrips : [])
                setSummary(grData.summary || {})
                if (!warehouseBranchId && Array.isArray(grData.branches) && grData.branches.length > 0) {
                    setWarehouseBranchId(String(meData?.branchId || grData.branches[0].id))
                }
            }
            if (Array.isArray(prodsData)) setProducts(prodsData)
            if (Array.isArray(supData)) setSuppliers(supData)
            if (meData && !meData.error) {
                setCurrentUser(meData)
                if (!receivedBy) setReceivedBy(meData.fullName || meData.username || '')
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll('ALL')
    }, [])

    const isPurchaseFullyReceived = (p: any) =>
        p?.receiptStatus === 'RECEIVED' ||
        ((p?.orderedTotalQty || 0) > 0 &&
            (p?.remainingTotalQty ??
                Math.max(0, (p?.orderedTotalQty || 0) - (p?.receivedTotalQty || 0) - (p?.scrapTotalQty || 0))) <= 0)

    // Auto-open modal if navigated from /purchases?purchaseId=... OR /logistics?truckTripId=... (or both!)
    useEffect(() => {
        if (loading) return
        const params = new URLSearchParams(window.location.search)
        const pid = params.get('purchaseId')
        const tid = params.get('truckTripId')
        if (pid && purchasesRec.length > 0) {
            const match = purchasesRec.find(p => String(p.id) === pid)
            if (match) {
                if (isPurchaseFullyReceived(match)) {
                    alert(`فاتورة المشتريات #${match.invoiceNumber || match.id} مستلمة بالكامل مسبقاً ولا يمكن استلامها مرة أخرى.`)
                    window.history.replaceState({}, '', '/goods-receipts')
                    return
                }
                openModalForPurchase(match)
                if (tid && truckTrips.length > 0) {
                    const tr = truckTrips.find(t => String(t.id) === String(tid))
                    if (tr && (tr.goodsReceiptsCount || 0) === 0) {
                        handleTruckTripChange(String(tid))
                    }
                }
                window.history.replaceState({}, '', '/goods-receipts')
                return
            }
        }
        if (tid && truckTrips.length > 0) {
            const tr = truckTrips.find(t => String(t.id) === tid)
            if (tr) {
                if ((tr.goodsReceiptsCount || 0) > 0) {
                    alert(`رحلة العربة #${tr.tripNumber} تم استلامها مسبقاً بسند وارد #${tr.existingReceiptNumber || ''} ولا يمكن استلامها مرة أخرى.`)
                    window.history.replaceState({}, '', '/goods-receipts')
                    return
                }
                const linkedPurchase = tr.purchaseId
                    ? purchasesRec.find(p => String(p.id) === String(tr.purchaseId))
                    : null
                if (linkedPurchase && isPurchaseFullyReceived(linkedPurchase)) {
                    alert(`فاتورة المشتريات المرتبطة بهذه الرحلة (#${linkedPurchase.invoiceNumber || linkedPurchase.id}) مستلمة بالكامل مسبقاً ولا يمكن استلامها مرة أخرى.`)
                    window.history.replaceState({}, '', '/goods-receipts')
                    return
                }
                if (linkedPurchase) {
                    openModalForPurchase(linkedPurchase)
                } else {
                    openDirectReceiptModal()
                }
                handleTruckTripChange(String(tr.id))
                window.history.replaceState({}, '', '/goods-receipts')
            }
        }
    }, [loading, purchasesRec, truckTrips])

    const handleTruckTripChange = (tid: string) => {
        const tr = truckTrips.find(t => String(t.id) === tid)
        if (tr && (tr.goodsReceiptsCount || 0) > 0) {
            alert(`رحلة العربة #${tr.tripNumber} تم استلامها مسبقاً بسند #${tr.existingReceiptNumber || ''} ولا يمكن استخدامها مرة أخرى.`)
            return
        }
        setSelectedTruckTripId(tid)
        if (!tr) return
        if (tr.plateNumber) setTruckPlate(tr.plateNumber)
        if (tr.driverName) setDriverName(tr.driverName)
        if (tr.destinationBranchId) setWarehouseBranchId(String(tr.destinationBranchId))
        if (tr.weightTons > 0) setWeighbridgeTons(String(tr.weightTons))
        if (tr.totalTripCostSDG > 0) setLogisticsCostSDG(String(tr.totalTripCostSDG))
        // If user selected a truck trip linked to an unreceived purchase while no purchase is chosen yet, auto-load that purchase!
        if (!selectedPurchaseId && tr.purchaseId) {
            const linkedPurchase = purchasesRec.find(p => String(p.id) === String(tr.purchaseId))
            if (linkedPurchase && !isPurchaseFullyReceived(linkedPurchase) && formRows.every(r => !r.productId)) {
                setMode('LINKED')
                setSelectedPurchaseId(String(linkedPurchase.id))
                setSupplierId(linkedPurchase.supplierId ? String(linkedPurchase.supplierId) : '')
                setSupplierName(linkedPurchase.supplier || '')
                setFormRows(
                    (linkedPurchase.comparisonItems || [])
                        .filter((it: any) => it.orderedQuantity > 0)
                        .map((it: any, idx: number) => ({
                            key: Date.now() + idx,
                            productId: String(it.productId),
                            productName: it.productName,
                            orderedQuantity: it.orderedQuantity,
                            previouslyReceived: it.receivedQuantity,
                            receivedQuantity: String(Math.max(0, it.remainingQuantity)),
                            scrapQuantity: '0',
                            damagePercent: '35',
                            unitPurchasePriceUSD: it.unitPurchasePriceUSD || 0,
                            referenceSellingPriceSDG: it.referenceSellingPriceSDG || 0,
                            notes: ''
                        }))
                )
            }
        }
    }

    const openModalForPurchase = (purchase: any) => {
        if (isPurchaseFullyReceived(purchase)) {
            alert(`فاتورة المشتريات #${purchase.invoiceNumber || purchase.id} مستلمة بالكامل مسبقاً ولا يمكن استلامها مرة أخرى.`)
            return
        }
        setMode('LINKED')
        setSelectedPurchaseId(String(purchase.id))
        setSupplierId(purchase.supplierId ? String(purchase.supplierId) : '')
        setSupplierName(purchase.supplier || '')
        setWarehouseBranchId(String(currentUser?.branchId || purchase.branch?.id || branches[0]?.id || 4))
        setReceivedAt(getTodaySudanStr())
        // Auto-link an unreceived truck trip for this purchase if one exists
        const matchingTrip = truckTrips.find(
            t => String(t.purchaseId) === String(purchase.id) && (t.goodsReceiptsCount || 0) === 0
        )
        if (matchingTrip) {
            setSelectedTruckTripId(String(matchingTrip.id))
            setTruckPlate(matchingTrip.plateNumber || '')
            setDriverName(matchingTrip.driverName || '')
            if (matchingTrip.destinationBranchId) setWarehouseBranchId(String(matchingTrip.destinationBranchId))
            setWeighbridgeTons(matchingTrip.weightTons > 0 ? String(matchingTrip.weightTons) : '')
            setLogisticsCostSDG(matchingTrip.totalTripCostSDG > 0 ? String(matchingTrip.totalTripCostSDG) : '')
        } else {
            setSelectedTruckTripId('')
            setTruckPlate('')
            setDriverName('')
            setWeighbridgeTons('')
            setLogisticsCostSDG('')
        }
        setReceivedBy(currentUser?.fullName || currentUser?.username || '')
        setNotes('')
        setFormRows(
            (purchase.comparisonItems || [])
                .filter((it: any) => it.orderedQuantity > 0)
                .map((it: any, idx: number) => ({
                    key: Date.now() + idx,
                    productId: String(it.productId),
                    productName: it.productName,
                    orderedQuantity: it.orderedQuantity,
                    previouslyReceived: it.receivedQuantity,
                    receivedQuantity: String(Math.max(0, it.remainingQuantity)),
                    scrapQuantity: '0',
                    damagePercent: '35',
                    unitPurchasePriceUSD: it.unitPurchasePriceUSD || 0,
                    referenceSellingPriceSDG: it.referenceSellingPriceSDG || 0,
                    notes: ''
                }))
        )
        setShowNewModal(true)
    }

    const openDirectReceiptModal = () => {
        setMode('DIRECT')
        setSelectedPurchaseId('')
        setSupplierId('')
        setSupplierName('')
        setWarehouseBranchId(String(currentUser?.branchId || branches[0]?.id || 4))
        setReceivedAt(getTodaySudanStr())
        setSelectedTruckTripId('')
        setWeighbridgeTons('')
        setLogisticsCostSDG('')
        setTruckPlate('')
        setDriverName('')
        setReceivedBy(currentUser?.fullName || currentUser?.username || '')
        setNotes('')
        setFormRows([
            {
                key: Date.now(),
                productId: '',
                productName: '',
                orderedQuantity: 0,
                previouslyReceived: 0,
                receivedQuantity: '',
                scrapQuantity: '0',
                damagePercent: '35',
                unitPurchasePriceUSD: 0,
                referenceSellingPriceSDG: 0,
                notes: ''
            }
        ])
        setShowNewModal(true)
    }

    const handlePurchaseDropdownChange = (pid: string) => {
        setSelectedPurchaseId(pid)
        const match = purchasesRec.find(p => String(p.id) === pid)
        if (!match) {
            setFormRows([])
            return
        }
        setSupplierId(match.supplierId ? String(match.supplierId) : '')
        setSupplierName(match.supplier || '')
        setFormRows(
            (match.comparisonItems || [])
                .filter((it: any) => it.orderedQuantity > 0)
                .map((it: any, idx: number) => ({
                    key: Date.now() + idx,
                    productId: String(it.productId),
                    productName: it.productName,
                    orderedQuantity: it.orderedQuantity,
                    previouslyReceived: it.receivedQuantity,
                    receivedQuantity: String(Math.max(0, it.remainingQuantity)),
                    scrapQuantity: '0',
                    damagePercent: '35',
                    unitPurchasePriceUSD: it.unitPurchasePriceUSD || 0,
                    referenceSellingPriceSDG: it.referenceSellingPriceSDG || 0,
                    notes: ''
                }))
        )
    }

    const addExtraRow = () => {
        setFormRows(prev => [
            ...prev,
            {
                key: Date.now() + Math.floor(Math.random() * 1000),
                productId: '',
                productName: '',
                orderedQuantity: 0,
                previouslyReceived: 0,
                receivedQuantity: '',
                scrapQuantity: '0',
                damagePercent: '35',
                unitPurchasePriceUSD: 0,
                referenceSellingPriceSDG: 0,
                notes: ''
            }
        ])
    }

    const updateFormRow = (key: number, field: keyof ReceiptFormRow, value: string) => {
        setFormRows(prev =>
            prev.map(r => {
                if (r.key !== key) return r
                if (field === 'productId') {
                    const p = products.find(pr => String(pr.id) === value)
                    return {
                        ...r,
                        productId: value,
                        productName: p?.name || '',
                        unitPurchasePriceUSD: Number(p?.purchasePriceUSD || 0),
                        referenceSellingPriceSDG: Number(p?.price || 0)
                    }
                }
                return { ...r, [field]: value }
            })
        )
    }

    const removeFormRow = (key: number) => {
        setFormRows(prev => prev.filter(r => r.key !== key))
    }

    // Live variance, scrap, tonnage & landed cost preview inside modal
    const modalPreview = useMemo(() => {
        let totalOrdered = 0
        let totalThisReceive = 0
        let totalThisScrap = 0
        let totalAfter = 0
        let hasShortage = false
        let hasOverage = false
        let totalKg = 0
        for (const r of formRows) {
            const qty = Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0)
            const scrap = Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0)
            totalOrdered += r.orderedQuantity
            totalThisReceive += qty
            totalThisScrap += scrap
            const cumulative = r.previouslyReceived + qty
            totalAfter += cumulative
            if (mode === 'LINKED') {
                if (cumulative > r.orderedQuantity) hasOverage = true
                else if (cumulative < r.orderedQuantity) hasShortage = true
            }
            const pObj = products.find(pr => String(pr.id) === String(r.productId))
            const unitKg = getUnitWeightKg(pObj)
            if (unitKg > 0 && qty + scrap > 0) totalKg += unitKg * (qty + scrap)
        }
        const calculatedTons = Number((totalKg / 1000).toFixed(3))
        const wbTons = Math.max(0, parseFloat(weighbridgeTons || '0') || 0)
        const scaleDiffTons = wbTons > 0 && calculatedTons > 0 ? Number((wbTons - calculatedTons).toFixed(3)) : 0
        const logCost = Math.max(0, parseFloat(logisticsCostSDG || '0') || 0)
        const effectiveTons = wbTons > 0 ? wbTons : calculatedTons
        const landedCostPerTon = effectiveTons > 0 && logCost > 0 ? Math.round(logCost / effectiveTons) : 0
        return {
            totalOrdered,
            totalThisReceive,
            totalThisScrap,
            totalAfter,
            hasShortage,
            hasOverage,
            calculatedTons,
            wbTons,
            scaleDiffTons,
            logCost,
            landedCostPerTon
        }
    }, [formRows, mode, products, weighbridgeTons, logisticsCostSDG])

    const handleSubmitReceipt = async (e: React.FormEvent) => {
        e.preventDefault()
        const payloadItems = formRows
            .filter(r => {
                if (!r.productId) return false
                const rec = Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0)
                const scr = Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0)
                return rec > 0 || scr > 0
            })
            .map(r => ({
                productId: parseInt(r.productId, 10),
                orderedQuantity: mode === 'LINKED' ? r.orderedQuantity : 0,
                receivedQuantity: Math.max(0, parseInt(r.receivedQuantity || '0', 10) || 0),
                scrapQuantity: Math.max(0, parseInt(r.scrapQuantity || '0', 10) || 0),
                damagePercent: Math.max(0, Math.min(99, parseFloat(r.damagePercent || '0') || 0)),
                notes: r.notes.trim() || null
            }))

        if (payloadItems.length === 0) {
            return alert('يرجى إدخال كمية مستلمة (سليمة أو إسكراب) أكبر من صفر لصنف واحد على الأقل')
        }
        if (!warehouseBranchId) {
            return alert('يرجى اختيار المخزن المستلم')
        }

        setSaving(true)
        try {
            const supObj = suppliers.find(s => String(s.id) === supplierId)
            const res = await fetch('/api/goods-receipts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    purchaseId: mode === 'LINKED' && selectedPurchaseId ? parseInt(selectedPurchaseId, 10) : null,
                    truckTripId: selectedTruckTripId ? parseInt(selectedTruckTripId, 10) : null,
                    weighbridgeTons: parseFloat(weighbridgeTons || '0') || 0,
                    logisticsCostSDG: parseFloat(logisticsCostSDG || '0') || 0,
                    warehouseBranchId: parseInt(warehouseBranchId, 10),
                    supplierId: supplierId ? parseInt(supplierId, 10) : null,
                    supplierName: supObj?.name || supplierName.trim() || null,
                    receivedAt,
                    truckPlate,
                    driverName,
                    receivedBy,
                    notes,
                    items: payloadItems
                })
            })

            const data = await res.json()
            if (res.ok) {
                setShowNewModal(false)
                await loadAll(branchFilter)
                alert(`تم اعتماد سند الوارد المستلم #${data.receiptNumber} وإضافة الكميات الفعلية إلى مخزن (${data.warehouseBranch?.name || ''}) بنجاح!`)
            } else {
                alert(data.error || 'فشل تسجيل الوارد المستلم')
            }
        } catch (err) {
            console.error(err)
            alert('تعذر الاتصال بالخادم')
        } finally {
            setSaving(false)
        }
    }

    const handleDeleteReceipt = async (r: any) => {
        if (
            !confirm(
                `هل أنت متأكد من حذف سند الوارد المستلم #${r.receiptNumber}؟\nسيتم خصم الكميات المستلمة منه من مخزن (${r.warehouseBranch?.name || ''}) وإعادة تحديث مقارنة فاتورة المشتريات.`
            )
        ) {
            return
        }
        try {
            const res = await fetch(`/api/goods-receipts/${r.id}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) {
                loadAll(branchFilter)
            } else {
                alert(data.error || 'فشل الحذف')
            }
        } catch {
            alert('تعذر الاتصال بالخادم')
        }
    }

    const filteredPurchases = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return purchasesRec
        return purchasesRec.filter(
            p =>
                String(p.invoiceNumber || p.id).toLowerCase().includes(q) ||
                (p.supplier || '').toLowerCase().includes(q) ||
                (p.comparisonItems || []).some((it: any) => (it.productName || '').toLowerCase().includes(q))
        )
    }, [purchasesRec, searchQuery])

    const filteredReceipts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return receipts
        return receipts.filter(
            r =>
                String(r.receiptNumber).includes(q) ||
                (r.supplierName || '').toLowerCase().includes(q) ||
                (r.warehouseBranch?.name || '').toLowerCase().includes(q) ||
                (r.truckPlate || '').toLowerCase().includes(q) ||
                (r.items || []).some((it: any) => (it.productName || '').toLowerCase().includes(q))
        )
    }, [receipts, searchQuery])

    return (
        <WorkspaceShell printable>
            <div className="flex-1 min-h-0 flex flex-col gap-2 print:hidden">
                {/* Compact Header Bar */}
                <section className="shrink-0 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <ClipboardCheck size={16} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
                                الوارد المستلم ومقارنة المشتريات
                            </h1>
                            <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                                المرجع المعتمد لدخول البضاعة للمخازن مع كشف العجز والزيادة والإسكراب مقابل فواتير المشتريات
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Link href="/purchases">
                            <Button variant="outline" className="h-8 px-2.5 text-xs font-bold border-slate-300 text-slate-700 bg-white flex items-center gap-1">
                                <Package size={13} className="text-purple-600" />
                                <span>المشتريات</span>
                            </Button>
                        </Link>
                        <Link href="/transfers">
                            <Button variant="outline" className="h-8 px-2.5 text-xs font-bold border-slate-300 text-slate-700 bg-white flex items-center gap-1">
                                <ArrowLeftRight size={13} className="text-indigo-600" />
                                <span>التحويلات</span>
                            </Button>
                        </Link>
                        <Button
                            onClick={openDirectReceiptModal}
                            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 shadow-2xs"
                        >
                            <Plus size={14} />
                            <span>تسجيل وارد مستلم</span>
                        </Button>
                    </div>
                </section>

                {/* Compact 4-Card KPI Strip */}
                <section className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2">
                    <div className="bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-slate-500 block">سندات الوارد المعتمدة</span>
                            <div className="flex items-baseline gap-2">
                                <span className="text-base font-black font-mono text-slate-900">{(summary.totalReceipts || 0).toLocaleString()}</span>
                                <span className="text-[10px] font-bold text-emerald-700 font-mono">{(summary.totalReceivedUnits || 0).toLocaleString()} قطعة</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg shrink-0"><ClipboardCheck size={15} /></div>
                    </div>

                    <div className="bg-amber-50/40 px-3 py-2 rounded-xl border border-amber-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-amber-800 block">بانتظار / جزئي</span>
                            <div className="flex items-baseline gap-2">
                                <span className="text-base font-black font-mono text-amber-900">{((summary.pendingPurchasesCount || 0) + (summary.partialPurchasesCount || 0)).toLocaleString()}</span>
                                <span className="text-[10px] font-bold text-amber-700">معلق: {summary.pendingPurchasesCount || 0} • جزئي: {summary.partialPurchasesCount || 0}</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-amber-100 text-amber-700 rounded-lg shrink-0"><Clock size={15} /></div>
                    </div>

                    <div className="bg-emerald-50/40 px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-emerald-800 block">فواتير مطابقة 100%</span>
                            <div className="text-base font-black font-mono text-emerald-800">{(summary.matchedPurchasesCount || 0).toLocaleString()}</div>
                        </div>
                        <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg shrink-0"><CheckCircle2 size={15} /></div>
                    </div>

                    <div className="bg-rose-50/40 px-3 py-2 rounded-xl border border-rose-200 shadow-2xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <span className="text-[11px] font-bold text-rose-800 block">فروقات وإسكراب</span>
                            <div className="flex items-baseline gap-2">
                                <span className="text-base font-black font-mono text-rose-700">{(summary.variancePurchasesCount || 0).toLocaleString()}</span>
                                <span className="text-[10px] font-bold text-rose-700">إسكراب: {(summary.totalScrapUnits || 0).toLocaleString()}</span>
                            </div>
                        </div>
                        <div className="p-1.5 bg-rose-100 text-rose-600 rounded-lg shrink-0"><AlertTriangle size={15} /></div>
                    </div>
                </section>

                {/* Compact Tabs + Search + Branch Toolbar */}
                <section className="shrink-0 bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                    <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg">
                        <button
                            type="button"
                            onClick={() => setActiveTab('RECONCILE')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 ${activeTab === 'RECONCILE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <Scale size={13} />
                            <span>مقارنة المشتريات ({purchasesRec.length})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('RECEIPTS')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 ${activeTab === 'RECEIPTS' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            <ClipboardCheck size={13} />
                            <span>سجل الوارد المستلم ({receipts.length})</span>
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 flex-1 justify-end">
                        <div className="relative min-w-[200px] flex-1 max-w-[320px]">
                            <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="بحث برقم الفاتورة، المورد، الصنف، العربة..."
                                className="w-full h-7 pr-7 pl-2 text-xs font-bold border border-slate-200 rounded-lg bg-slate-50 focus:bg-white outline-none focus:border-emerald-500"
                            />
                        </div>

                        {activeTab === 'RECEIPTS' && branches.length > 0 && (
                            <select
                                value={branchFilter}
                                onChange={(e) => { setBranchFilter(e.target.value); loadAll(e.target.value) }}
                                className="h-7 px-2 text-[11px] font-bold border border-slate-200 rounded-lg bg-slate-50 outline-none"
                            >
                                <option value="ALL">كل المخازن</option>
                                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        )}

                        <button type="button" onClick={() => loadAll(branchFilter)} className="h-7 w-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center" title="تحديث">
                            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </section>

                {/* Bounded Scrollable Content Area */}
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {loading ? (
                        <div className="flex-1 flex flex-col items-center justify-center py-12 text-slate-400 font-bold gap-2 text-xs">
                            <Loader2 className="animate-spin text-emerald-600" size={28} />
                            <span>جاري تحميل بيانات الوارد المستلم والمقارنات...</span>
                        </div>
                    ) : activeTab === 'RECONCILE' ? (
                        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2.5 pb-1">
                            {filteredPurchases.length === 0 ? (
                                <Card noPadding className="p-10 text-center bg-white border border-slate-200 rounded-xl space-y-2">
                                    <Scale size={36} className="mx-auto text-slate-300" />
                                    <p className="text-slate-700 font-bold text-sm">لا توجد فواتير مشتريات للمقارنة حالياً</p>
                                    <div className="flex justify-center gap-2 pt-1">
                                        <Link href="/purchases/new"><Button className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold h-8">+ فاتورة مشتريات</Button></Link>
                                        <Button onClick={openDirectReceiptModal} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold h-8">+ وارد مباشر</Button>
                                    </div>
                                </Card>
                            ) : (
                                filteredPurchases.map(p => (
                                    <Card key={p.id} noPadding className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                                        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                                <span className="font-mono font-black text-purple-800 bg-purple-100 border border-purple-200 px-2 py-0.5 rounded">مشتريات #{p.invoiceNumber || p.id}</span>
                                                <span className="font-black text-slate-900">{p.supplier || 'مورد عام'}</span>
                                                <span className="text-[11px] text-slate-500 font-mono">• {new Date(p.createdAt).toLocaleDateString('ar-SD')}</span>
                                                {p.receiptStatus === 'RECEIVED' ? (
                                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">مطابق ({p.receivedTotalQty}/{p.orderedTotalQty})</span>
                                                ) : p.receiptStatus === 'VARIANCE' ? (
                                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-100 text-rose-800 border border-rose-300">يوجد فرق ({p.receivedTotalQty}/{p.orderedTotalQty})</span>
                                                ) : p.receiptStatus === 'PARTIAL' ? (
                                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-100 text-blue-800 border border-blue-300">جزئي ({p.receivedTotalQty}/{p.orderedTotalQty})</span>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-900 border border-amber-300">بانتظار (0/{p.orderedTotalQty})</span>
                                                )}
                                            </div>
                                            {isPurchaseFullyReceived(p) ? (
                                                <span className="inline-flex items-center gap-1 h-7 px-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 font-black text-[11px] rounded-lg">
                                                    ✓ مكتملة الاستلام
                                                </span>
                                            ) : (
                                                <Button onClick={() => openModalForPurchase(p)} size="sm" className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded-lg flex items-center gap-1">
                                                    <Plus size={12} /><span>{p.receiptsCount > 0 ? 'استلام المتبقي' : 'تسجيل الوارد'}</span>
                                                </Button>
                                            )}
                                        </div>

                                        <div className="overflow-x-auto">
                                            <table className="w-full text-right text-xs border-collapse">
                                                <thead>
                                                    <tr className="bg-white text-slate-500 border-b border-slate-200 text-[11px] font-bold">
                                                        <th className="py-1.5 px-3">الصنف</th>
                                                        <th className="py-1.5 px-2.5 text-center">المشتريات</th>
                                                        <th className="py-1.5 px-2.5 text-center">السليم بالمخزن</th>
                                                        <th className="py-1.5 px-2.5 text-center">الإسكراب</th>
                                                        <th className="py-1.5 px-2.5 text-center">الفرق</th>
                                                        <th className="py-1.5 px-2.5 text-center">النتيجة</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 font-bold text-[11.5px]">
                                                    {(p.comparisonItems || []).map((it: any, idx: number) => (
                                                        <tr key={idx} className={it.scrapQuantity > 0 || it.status === 'OVERAGE' || it.status === 'EXTRA' ? 'bg-rose-50/40' : it.status === 'SHORTAGE' ? 'bg-amber-50/40' : ''}>
                                                            <td className="py-1.5 px-3 font-black text-slate-900">{it.productName}</td>
                                                            <td className="py-1.5 px-2.5 text-center font-mono text-slate-700">{it.orderedQuantity.toLocaleString()}</td>
                                                            <td className="py-1.5 px-2.5 text-center font-mono font-black text-emerald-700">{it.receivedQuantity.toLocaleString()}</td>
                                                            <td className="py-1.5 px-2.5 text-center font-mono">{(it.scrapQuantity || 0) > 0 ? <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 text-[10.5px]">{it.scrapQuantity}</span> : <span className="text-slate-400">0</span>}</td>
                                                            <td className="py-1.5 px-2.5 text-center font-mono">{it.variance === 0 ? <span className="text-emerald-700">0</span> : it.variance > 0 ? <span className="text-rose-700">+{it.variance}</span> : <span className="text-amber-700">{it.variance}</span>}</td>
                                                            <td className="py-1.5 px-2.5 text-center">
                                                                {it.status === 'MATCHED' && <span className="px-2 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px]">مطابق</span>}
                                                                {it.status === 'PENDING' && <span className="px-2 py-0.2 rounded-full bg-slate-100 text-slate-600 text-[10.5px]">لم يُستلم</span>}
                                                                {it.status === 'SHORTAGE' && <span className="px-2 py-0.2 rounded-full bg-amber-100 text-amber-900 text-[10.5px]">عجز {Math.abs(it.variance)}</span>}
                                                                {it.status === 'OVERAGE' && <span className="px-2 py-0.2 rounded-full bg-rose-100 text-rose-800 text-[10.5px]">زيادة +{it.variance}</span>}
                                                                {it.status === 'EXTRA' && <span className="px-2 py-0.2 rounded-full bg-purple-100 text-purple-800 text-[10.5px]">إضافي</span>}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </Card>
                                ))
                            )}
                        </div>
                    ) : (
                        <Card noPadding className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs flex flex-col">
                            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar">
                                <table className="w-full text-right text-xs border-collapse">
                                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 border-b border-slate-200 text-[11px] font-black">
                                        <tr>
                                            <th className="py-2 px-2.5">السند</th>
                                            <th className="py-2 px-2.5">التاريخ</th>
                                            <th className="py-2 px-2.5">المخزن</th>
                                            <th className="py-2 px-2.5">المشتريات / المورد</th>
                                            <th className="py-2 px-2.5">العربة / الأوزان</th>
                                            <th className="py-2 px-2.5">الأصناف المستلمة</th>
                                            <th className="py-2 px-2.5 text-center">إجراء</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                        {filteredReceipts.length === 0 ? (
                                            <tr><td colSpan={7} className="p-10 text-center text-slate-400">لا توجد سندات وارد مستلم مسجلة حتى الآن.</td></tr>
                                        ) : (
                                            filteredReceipts.map(r => (
                                                <tr key={r.id} className="hover:bg-slate-50/80">
                                                    <td className="py-2 px-2.5 font-mono font-black text-emerald-800 whitespace-nowrap">GR-#{r.receiptNumber}</td>
                                                    <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">{new Date(r.receivedAt).toLocaleDateString('ar-SD')}</td>
                                                    <td className="py-2 px-2.5 whitespace-nowrap">
                                                        <span className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded text-[10.5px]">
                                                            <Building2 size={11} />{r.warehouseBranch?.name || 'المخزن'}
                                                        </span>
                                                    </td>
                                                    <td className="py-2 px-2.5">
                                                        {r.purchase ? (
                                                            <div>
                                                                <span className="text-purple-800 font-black">#{r.purchase.invoiceNumber || r.purchase.id}</span>
                                                                <span className="block text-[10.5px] text-slate-500">{r.supplierName || r.purchase.supplier}</span>
                                                            </div>
                                                        ) : (
                                                            <div>
                                                                <span className="text-slate-700">وارد مباشر</span>
                                                                {r.supplierName && <span className="block text-[10.5px] text-slate-500">{r.supplierName}</span>}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-slate-600 text-[10.5px]">
                                                        {r.truckPlate && <div className="font-mono flex items-center gap-1"><Truck size={11} className="text-blue-600" /><span>{r.truckPlate}</span></div>}
                                                        {r.landedCostPerTonSDG > 0 && <span className="bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded font-mono text-[10px]">طن: {Number(r.landedCostPerTonSDG).toLocaleString()}</span>}
                                                    </td>
                                                    <td className="py-2 px-2.5">
                                                        <div className="flex flex-col gap-0.5 max-w-[230px]">
                                                            {(r.items || []).map((it: any) => (
                                                                <div key={it.id} className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-[10.5px] flex items-center justify-between gap-1.5">
                                                                    <span className="truncate">{it.productName}</span>
                                                                    <span className="font-mono text-emerald-700 shrink-0">+{it.receivedQuantity}{(it.scrapQuantity || 0) > 0 ? ` / ${it.scrapQuantity} إسكراب` : ''}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                                        <div className="flex items-center justify-center gap-1">
                                                            <button type="button" onClick={() => { setPrintReceipt(r); setTimeout(() => window.print(), 250) }} className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700" title="طباعة"><Printer size={13} /></button>
                                                            <button type="button" onClick={() => handleDeleteReceipt(r)} className="p-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600" title="حذف"><Trash2 size={13} /></button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </Card>
                    )}
                </div>
            </div>

            {/* New Goods Receipt Modal */}
            {showNewModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in print:hidden">
                    <Card className="w-full max-w-4xl bg-white rounded-xl p-6 shadow-2xl space-y-4 relative max-h-[92vh] overflow-y-auto">
                        <div className="flex justify-between items-center border-b pb-3">
                            <div>
                                <h3 className="text-xl font-black text-slate-900 flex items-center gap-2">
                                    <ClipboardCheck className="text-emerald-600" size={24} />
                                    اعتماد فاتورة الوارد المستلم بالمخزن
                                </h3>
                                <p className="text-xs font-bold text-slate-500 mt-0.5">
                                    الكميات المُدخلة هنا هي المعتمدة فعلياً وتُضاف مباشرة إلى رصيد المخزن المحدد.
                                </p>
                            </div>
                            <button onClick={() => setShowNewModal(false)} className="p-1 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100">
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmitReceipt} className="space-y-4">
                            {/* Mode Toggle: Linked to Purchase vs Direct */}
                            <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                                <button
                                    type="button"
                                    onClick={() => setMode('LINKED')}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        mode === 'LINKED' ? 'bg-purple-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    ربط ومقارنة مع فاتورة مشتريات
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMode('DIRECT')
                                        setSelectedPurchaseId('')
                                        if (formRows.length === 0) addExtraRow()
                                    }}
                                    className={`py-2 rounded-lg text-xs font-black transition-all ${
                                        mode === 'DIRECT' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-white'
                                    }`}
                                >
                                    وارد مباشر للمخزن (بدون فاتورة مشتريات)
                                </button>
                            </div>

                            {/* Purchase or Supplier + Warehouse Branch + Date */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {mode === 'LINKED' ? (
                                    <div>
                                        <label className="block text-xs font-black text-slate-700 mb-1">فاتورة المشتريات للمقارنة *</label>
                                        <select
                                            value={selectedPurchaseId}
                                            onChange={(e) => handlePurchaseDropdownChange(e.target.value)}
                                            required
                                            className="w-full h-10 border border-purple-300 rounded-xl px-2.5 bg-purple-50/40 text-xs font-black outline-none"
                                        >
                                            <option value="">-- اختر فاتورة المشتريات --</option>
                                            <optgroup label="فواتير بانتظار الاستلام">
                                                {purchasesRec.filter(p => !isPurchaseFullyReceived(p)).map(p => (
                                                    <option key={p.id} value={p.id}>
                                                        #{p.invoiceNumber || p.id} — {p.supplier} (متبقي {p.remainingTotalQty ?? Math.max(0, p.orderedTotalQty - p.receivedTotalQty - (p.scrapTotalQty || 0))} من {p.orderedTotalQty})
                                                    </option>
                                                ))}
                                                {purchasesRec.filter(p => !isPurchaseFullyReceived(p)).length === 0 && (
                                                    <option value="" disabled>جميع فواتير المشتريات مستلمة بالكامل</option>
                                                )}
                                            </optgroup>
                                            {purchasesRec.some(p => isPurchaseFullyReceived(p)) && (
                                                <optgroup label="مستلمة بالكامل (مقفلة لمنع التكرار)">
                                                    {purchasesRec.filter(p => isPurchaseFullyReceived(p)).map(p => (
                                                        <option key={p.id} value={p.id} disabled>
                                                            #{p.invoiceNumber || p.id} — {p.supplier} (✓ مكتملة {p.receivedTotalQty}/{p.orderedTotalQty} — مقفلة)
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            )}
                                        </select>
                                    </div>
                                ) : (
                                    <div>
                                        <label className="block text-xs font-black text-slate-700 mb-1">المورد / المصنع (اختياري)</label>
                                        <select
                                            value={supplierId}
                                            onChange={(e) => {
                                                setSupplierId(e.target.value)
                                                const s = suppliers.find(x => String(x.id) === e.target.value)
                                                setSupplierName(s?.name || '')
                                            }}
                                            className="w-full h-10 border border-slate-300 rounded-xl px-2.5 bg-white text-xs font-bold outline-none"
                                        >
                                            <option value="">-- المصنع / مورد عام --</option>
                                            {suppliers.map(s => (
                                                <option key={s.id} value={s.id}>{s.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-xs font-black text-slate-700 mb-1">المخزن المستلم للبضاعة *</label>
                                    <select
                                        value={warehouseBranchId}
                                        onChange={(e) => setWarehouseBranchId(e.target.value)}
                                        required
                                        className="w-full h-10 border-2 border-emerald-400 rounded-xl px-2.5 bg-emerald-50/40 text-xs font-black outline-none text-emerald-950"
                                    >
                                        {branches.map(b => (
                                            <option key={b.id} value={b.id}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-black text-slate-700 mb-1">تاريخ الاستلام الفعلي *</label>
                                    <Input
                                        type="date"
                                        value={receivedAt}
                                        onChange={(e) => setReceivedAt(e.target.value)}
                                        required
                                        className="h-10 text-xs font-bold font-mono"
                                    />
                                </div>
                            </div>

                            {/* Linked Truck Trip + Weighbridge & Landed Cost Panel */}
                            <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-3.5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                                        <Truck size={15} className="text-amber-700" />
                                        ربط برحلة عربة ومطابقة الميزان وتكلفة الترحيل (Landed Cost)
                                    </span>
                                    {modalPreview.calculatedTons > 0 && (
                                        <span className="text-[11px] font-black font-mono bg-white border border-amber-300 text-amber-900 px-2.5 py-0.5 rounded-full">
                                            الوزن الحسابي للأصناف: {modalPreview.calculatedTons.toFixed(3)} طن
                                        </span>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">رحلة العربة (من صفحة العربات)</label>
                                        <select
                                            value={selectedTruckTripId}
                                            onChange={(e) => handleTruckTripChange(e.target.value)}
                                            className="w-full h-9 border border-amber-300 rounded-xl px-2 bg-white text-xs font-bold outline-none"
                                        >
                                            <option value="">-- بدون ربط برحلة عربة --</option>
                                            {truckTrips.map(tr => {
                                                const alreadyReceived = (tr.goodsReceiptsCount || 0) > 0
                                                return (
                                                    <option key={tr.id} value={tr.id} disabled={alreadyReceived}>
                                                        رحلة #{tr.tripNumber} — {tr.plateNumber} ({tr.driverName}){tr.totalTripCostSDG > 0 ? ` — ${tr.totalTripCostSDG.toLocaleString()} ج.س` : ''}{alreadyReceived ? ` — ✓ تم استلامها (سند #${tr.existingReceiptNumber || ''})` : ''}
                                                    </option>
                                                )
                                            })}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">وزن الميزان الفعلي (طن)</label>
                                        <Input
                                            type="number"
                                            step="0.001"
                                            value={weighbridgeTons}
                                            onChange={(e) => setWeighbridgeTons(e.target.value)}
                                            placeholder="مثال: 32.500"
                                            className="h-9 text-xs font-mono font-bold bg-white"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-700 mb-1">تكلفة الترحيل والمصاريف (ج.س)</label>
                                        <Input
                                            type="number"
                                            step="any"
                                            value={logisticsCostSDG}
                                            onChange={(e) => setLogisticsCostSDG(e.target.value)}
                                            placeholder="تُجلب تلقائياً من العربة"
                                            className="h-9 text-xs font-mono font-bold bg-white"
                                        />
                                    </div>
                                </div>
                                {(modalPreview.landedCostPerTon > 0 || modalPreview.scaleDiffTons !== 0) && (
                                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-black font-mono">
                                        {modalPreview.landedCostPerTon > 0 && (
                                            <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-lg">
                                                تكلفة الترحيل الحقيقية للطن: {modalPreview.landedCostPerTon.toLocaleString()} ج.س / طن
                                            </span>
                                        )}
                                        {modalPreview.scaleDiffTons !== 0 && (
                                            <span className={`px-2.5 py-1 rounded-lg border ${
                                                Math.abs(modalPreview.scaleDiffTons) >= 0.05
                                                    ? 'bg-rose-100 text-rose-900 border-rose-300'
                                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                            }`}>
                                                فرق الميزان عن الحسابي: {modalPreview.scaleDiffTons > 0 ? `+${modalPreview.scaleDiffTons}` : modalPreview.scaleDiffTons} طن
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Truck / Driver / Receiver Metadata */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم العربة (اختياري)</label>
                                    <Input value={truckPlate} onChange={(e) => setTruckPlate(e.target.value)} placeholder="مثال: خ 4821" className="h-9 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم السائق (اختياري)</label>
                                    <Input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="اسم السائق..." className="h-9 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1">أمين المخزن / المستلم</label>
                                    <Input value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} placeholder="اسم المستلم بالمخزن..." className="h-9 text-xs font-bold" />
                                </div>
                            </div>

                            {/* Items Table */}
                            <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                <div className="bg-slate-100 px-3.5 py-2 flex items-center justify-between border-b border-slate-200">
                                    <span className="text-xs font-black text-slate-800">أصناف الوارد المستلم والكميات الفعلية المعدودة:</span>
                                    <button
                                        type="button"
                                        onClick={addExtraRow}
                                        className="text-[11px] font-black text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-50 px-2.5 py-1 rounded-lg flex items-center gap-1"
                                    >
                                        <Plus size={13} />
                                        <span>إضافة صنف {mode === 'LINKED' ? 'إضافي' : ''}</span>
                                    </button>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-right text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-black">
                                                <th className="p-2.5">الصنف</th>
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">بالمشتريات</th>}
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">استُلم سابقاً</th>}
                                                <th className="p-2.5 text-center w-28">السليم للمخزن *</th>
                                                <th className="p-2.5 text-center w-24 text-rose-700">إسكراب / تالف</th>
                                                {mode === 'LINKED' && <th className="p-2.5 text-center w-24">الفرق</th>}
                                                <th className="p-2.5 w-32">ملاحظة</th>
                                                <th className="p-2.5 w-10"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {formRows.map(row => {
                                                const qty = Math.max(0, parseInt(row.receivedQuantity || '0', 10) || 0)
                                                const scrapQty = Math.max(0, parseInt(row.scrapQuantity || '0', 10) || 0)
                                                const cumDiff = row.previouslyReceived + qty - row.orderedQuantity
                                                return (
                                                    <tr key={row.key} className={scrapQty > 0 ? 'bg-rose-50/40' : ''}>
                                                        <td className="p-2">
                                                            {row.orderedQuantity > 0 ? (
                                                                <span className="font-black text-slate-900">{row.productName}</span>
                                                            ) : (
                                                                <select
                                                                    value={row.productId}
                                                                    onChange={(e) => updateFormRow(row.key, 'productId', e.target.value)}
                                                                    className="w-full h-9 border border-slate-300 rounded-lg px-2 text-xs font-bold bg-white outline-none"
                                                                >
                                                                    <option value="">-- اختر الصنف --</option>
                                                                    {products.map(pr => (
                                                                        <option key={pr.id} value={pr.id}>
                                                                            {pr.name}{pr.thickness ? ` (${pr.thickness}مم)` : ''}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            )}
                                                        </td>
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono font-bold text-slate-700">
                                                                {row.orderedQuantity}
                                                            </td>
                                                        )}
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono text-slate-500">
                                                                {row.previouslyReceived}
                                                            </td>
                                                        )}
                                                        <td className="p-2">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={row.receivedQuantity}
                                                                onChange={(e) => updateFormRow(row.key, 'receivedQuantity', e.target.value)}
                                                                className="w-full h-9 text-center font-mono font-black text-emerald-800 bg-emerald-50/50 border-2 border-emerald-400 rounded-lg outline-none focus:bg-white"
                                                            />
                                                        </td>
                                                        <td className="p-2">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                value={row.scrapQuantity}
                                                                onChange={(e) => updateFormRow(row.key, 'scrapQuantity', e.target.value)}
                                                                placeholder="0"
                                                                className="w-full h-9 text-center font-mono font-black text-rose-800 bg-rose-50/50 border-2 border-rose-300 rounded-lg outline-none focus:bg-white"
                                                            />
                                                            {scrapQty > 0 && (() => {
                                                                const dmgPct = Math.max(0, Math.min(99, parseFloat(row.damagePercent || '0') || 0))
                                                                const pObj = products.find(pr => String(pr.id) === String(row.productId))
                                                                const refPrice = Number(row.referenceSellingPriceSDG || pObj?.price || 0)
                                                                const estSale = refPrice > 0 && dmgPct > 0 ? computeScrapSellingPriceSDG(refPrice, dmgPct) : 0
                                                                return (
                                                                    <div className="mt-1.5 p-1.5 rounded-lg bg-rose-50 border border-rose-200 space-y-1 text-right">
                                                                        <div className="flex items-center justify-between gap-1 text-[10px] font-black text-rose-900">
                                                                            <span>درجة الضرر %</span>
                                                                            <input
                                                                                type="number"
                                                                                min="0"
                                                                                max="99"
                                                                                value={row.damagePercent}
                                                                                onChange={(e) => updateFormRow(row.key, 'damagePercent', e.target.value)}
                                                                                className="w-12 h-6 text-center font-mono font-black bg-white border border-rose-300 rounded text-[11px] outline-none"
                                                                            />
                                                                        </div>
                                                                        <div className="flex gap-0.5 justify-between">
                                                                            {[15, 35, 60, 80].map(pct => (
                                                                                <button
                                                                                    key={pct}
                                                                                    type="button"
                                                                                    onClick={() => updateFormRow(row.key, 'damagePercent', String(pct))}
                                                                                    className={`px-1 py-0.2 rounded text-[9.5px] font-mono font-black ${
                                                                                        Math.round(dmgPct) === pct
                                                                                            ? 'bg-rose-600 text-white'
                                                                                            : 'bg-white text-rose-800 border border-rose-200'
                                                                                    }`}
                                                                                >
                                                                                    {pct}%
                                                                                </button>
                                                                            ))}
                                                                        </div>
                                                                        {estSale > 0 && (
                                                                            <div className="text-[9.5px] font-mono font-bold text-indigo-800 text-center">
                                                                                البيع: {estSale.toLocaleString()} ج.س
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )
                                                            })()}
                                                        </td>
                                                        {mode === 'LINKED' && (
                                                            <td className="p-2 text-center font-mono font-black">
                                                                {cumDiff === 0 ? (
                                                                    <span className="text-emerald-700">مطابق </span>
                                                                ) : cumDiff > 0 ? (
                                                                    <span className="text-rose-700">+{cumDiff} زيادة</span>
                                                                ) : (
                                                                    <span className="text-amber-700">{cumDiff} عجز</span>
                                                                )}
                                                            </td>
                                                        )}
                                                        <td className="p-2">
                                                            <input
                                                                type="text"
                                                                value={row.notes}
                                                                onChange={(e) => updateFormRow(row.key, 'notes', e.target.value)}
                                                                placeholder="ملاحظة..."
                                                                className="w-full h-9 px-2 border border-slate-200 rounded-lg text-xs font-bold outline-none"
                                                            />
                                                        </td>
                                                        <td className="p-2 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => removeFormRow(row.key)}
                                                                className="text-rose-500 hover:bg-rose-50 p-1 rounded"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </td>
                                                    </tr>
                                                )
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Live Comparison Summary Banner */}
                            {mode === 'LINKED' && selectedPurchaseId && (
                                <div
                                    className={`p-3 rounded-xl border text-xs font-black flex flex-wrap items-center justify-between gap-2 ${
                                        modalPreview.hasOverage
                                            ? 'bg-rose-50 border-rose-300 text-rose-900'
                                            : modalPreview.hasShortage
                                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    }`}
                                >
                                    <span>
                                        {modalPreview.hasOverage
                                            ? 'تنبيه: الكمية المستلمة تتجاوز فاتورة المشتريات في بعض الأصناف (سيُعتمد المستلم الفعلي فقط بالمخزن وتُوثق الزيادة).'
                                            : modalPreview.hasShortage
                                            ? 'تنبيه: الكمية المستلمة أقل من فاتورة المشتريات (سيُعتمد المستلم الفعلي فقط بالمخزن وتُقيد الحالة كاستلام جزئي / عجز).'
                                            : 'ممتاز! الكميات المستلمة مطابقة تماماً لفاتورة المشتريات.'}
                                    </span>
                                    <span className="font-mono">
                                        سليم للمخزن: +{modalPreview.totalThisReceive.toLocaleString()} قطعة
                                        {modalPreview.totalThisScrap > 0 && ` | إسكراب (يدخل مخزن الإسكراب بسعر الشراء الأصلي): ${modalPreview.totalThisScrap.toLocaleString()}`}
                                    </span>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات الاستلام والتفريغ</label>
                                <Input
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="أي ملاحظات حول حالة البضاعة أو العجز أو التالف..."
                                    className="h-10 text-xs font-bold"
                                />
                            </div>

                            <div className="flex justify-end gap-2.5 pt-2">
                                <Button
                                    type="button"
                                    onClick={() => setShowNewModal(false)}
                                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-2.5 rounded-xl"
                                >
                                    إلغاء
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={saving || (modalPreview.totalThisReceive <= 0 && modalPreview.totalThisScrap <= 0)}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md disabled:opacity-50"
                                >
                                    {saving
                                        ? 'جاري الاعتماد...'
                                        : `اعتماد فاتورة الاستلام (+${modalPreview.totalThisReceive} سليم${modalPreview.totalThisScrap > 0 ? ` | ${modalPreview.totalThisScrap} إسكراب` : ''})`}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>
            )}

            {/* Printable A4 Goods Receipt Voucher */}
            {printReceipt && (
                <div className="hidden print:block p-8 font-sans max-w-3xl mx-auto text-slate-900" dir="rtl">
                    <div className="border-b-2 border-slate-900 pb-4 mb-4 text-center">
                        <h1 className="text-2xl font-black">{tenant?.name || 'نظام إدارة الأعمال'}</h1>
                        <p className="text-sm font-bold text-slate-700 mt-1">
                            سند وارد مستلم بالمخزن (معتمد للمخزون) — {printReceipt.warehouseBranch?.name}
                        </p>
                        <div className="flex justify-between text-xs font-bold mt-3 pt-2 border-t border-slate-300">
                            <span>رقم السند: <strong className="font-mono">GR-#{printReceipt.receiptNumber}</strong></span>
                            <span>التاريخ: <strong className="font-mono">{new Date(printReceipt.receivedAt).toLocaleDateString('ar-SD')}</strong></span>
                            <span>
                                {printReceipt.purchase
                                    ? `فاتورة مشتريات #${printReceipt.purchase.invoiceNumber || printReceipt.purchase.id}`
                                    : 'وارد مباشر للمخزن'}
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs font-bold mb-4 bg-slate-50 p-3 rounded-lg border border-slate-300">
                        <div>المورد: {printReceipt.supplierName || '-'}</div>
                        <div>رقم العربة: {printReceipt.truckPlate || '-'}</div>
                        <div>السائق / المستلم: {printReceipt.driverName || '-'} / {printReceipt.receivedBy || '-'}</div>
                    </div>

                    <table className="w-full text-right border-collapse border border-slate-800 text-xs mb-6">
                        <thead>
                            <tr className="bg-slate-900 text-white">
                                <th className="p-2 border border-slate-700">#</th>
                                <th className="p-2 border border-slate-700">الصنف</th>
                                <th className="p-2 border border-slate-700 text-center">بفاتورة المشتريات</th>
                                <th className="p-2 border border-slate-700 text-center">السليم للمخزن</th>
                                <th className="p-2 border border-slate-700 text-center">الإسكراب / التالف</th>
                                <th className="p-2 border border-slate-700 text-center">الفرق</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(printReceipt.items || []).map((it: any, idx: number) => (
                                <tr key={it.id} className="border-b border-slate-300">
                                    <td className="p-2 border border-slate-300 font-mono">{idx + 1}</td>
                                    <td className="p-2 border border-slate-300 font-bold">{it.productName}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono">{it.orderedQuantity || '-'}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-black">{it.receivedQuantity}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-black text-rose-700">{it.scrapQuantity || 0}</td>
                                    <td className="p-2 border border-slate-300 text-center font-mono font-bold">
                                        {printReceipt.purchaseId ? (it.variance === 0 ? 'مطابق' : it.variance > 0 ? `+${it.variance}` : it.variance) : '-'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="grid grid-cols-3 gap-4 text-center text-xs font-bold pt-6">
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع أمين المخزن المستلم</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">توقيع السائق / الناقل</div>
                        <div className="border-t border-dashed border-slate-500 pt-2">اعتماد المحاسب / الإدارة</div>
                    </div>
                </div>
            )}
        </WorkspaceShell>
    )
}
