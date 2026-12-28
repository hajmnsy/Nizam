'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import { useTenant } from '@/components/TenantProvider'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    ShieldCheck,
    Wrench,
    Plus,
    RefreshCw,
    Download,
    Search,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Clock,
    Play,
    Trash2,
    X,
    ClipboardCheck,
    BookOpen,
    Loader2,
    CheckSquare,
    Square
} from 'lucide-react'

const QC_DECISION_META: Record<string, { label: string; badge: string }> = {
    PENDING: { label: 'قيد الفحص', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    PASSED: { label: 'مقبول ومفرج عنه', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    CONDITIONAL: { label: 'مقبول بملاحظات', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
    REJECTED: { label: 'مرفوض (إسكراب)', badge: 'bg-rose-50 text-rose-800 border-rose-200' }
}

const QC_SOURCE_META: Record<string, { label: string; badge: string }> = {
    PRODUCTION: { label: 'أمر إنتاج (PP)', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    GOODS_RECEIPT: { label: 'وارد مستلم (MM)', badge: 'bg-teal-50 text-teal-800 border-teal-200' },
    INVENTORY: { label: 'فحص مخزني', badge: 'bg-slate-100 text-slate-700 border-slate-200' }
}

const PM_STATUS_META: Record<string, { label: string; badge: string }> = {
    SCHEDULED: { label: 'مجدولة', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    IN_PROGRESS: { label: 'قيد التنفيذ', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    COMPLETED: { label: 'مكتملة ومرحّلة', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    CANCELLED: { label: 'ملغاة', badge: 'bg-slate-100 text-slate-500 border-slate-200' }
}

const PM_TYPE_LABELS: Record<string, string> = {
    PREVENTIVE: 'صيانة وقائية',
    CORRECTIVE: 'عطل طارئ',
    INSPECTION: 'فحص ومعايرة'
}

const PM_PRIORITY_META: Record<string, { label: string; badge: string }> = {
    CRITICAL: { label: 'حرج', badge: 'bg-rose-100 text-rose-800 border-rose-300' },
    HIGH: { label: 'عالي', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
    MEDIUM: { label: 'متوسط', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
    LOW: { label: 'منخفض', badge: 'bg-slate-100 text-slate-600 border-slate-200' }
}

const DEFAULT_CHECKS = [
    { name: 'السماكة والأبعاد القياسية', standard: 'مطابق للمواصفة ±0.05 مم', measured: 'مطابق', ok: true },
    { name: 'الوزن النوعي والميزان', standard: 'ضمن التفاوت القياسي ±2%', measured: 'مطابق', ok: true },
    { name: 'الاستقامة والتشطيب السطحي', standard: 'خالي من الاعوجاج والشقوق', measured: 'مطابق', ok: true },
    { name: 'التغليف والخلو من الصدأ', standard: 'تغليف محكم وسطح نظيف', measured: 'مطابق', ok: true }
]

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function QualityAndMaintenancePage() {
    const { tenant } = useTenant()
    const currencySym = tenant?.baseCurrencySymbol || 'ج.س'

    const [activeTab, setActiveTab] = useState<'QM' | 'PM'>('QM')
    const [loading, setLoading] = useState(true)
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [bannerMsg, setBannerMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // QM state
    const [inspections, setInspections] = useState<any[]>([])
    const [qcSummary, setQcSummary] = useState<any>({ total: 0, pending: 0, passed: 0, conditional: 0, rejected: 0, totalRejectedQty: 0, avgPassRate: 100 })
    const [qcRefs, setQcRefs] = useState<{ products: any[]; productionOrders: any[]; goodsReceipts: any[] }>({ products: [], productionOrders: [], goodsReceipts: [] })

    // PM state
    const [orders, setOrders] = useState<any[]>([])
    const [assets, setAssets] = useState<any[]>([])
    const [pmSummary, setPmSummary] = useState<any>({ total: 0, openCount: 0, overdueCount: 0, completedCount: 0, totalMaintenanceCost: 0, totalDowntimeHours: 0 })

    // Create QC Modal
    const [showNewQc, setShowNewQc] = useState(false)
    const [savingQc, setSavingQc] = useState(false)
    const [qcForm, setQcForm] = useState({
        sourceType: 'PRODUCTION',
        productionOrderId: '',
        goodsReceiptId: '',
        productId: '',
        productName: '',
        sourceRef: '',
        batchCode: '',
        inspectedQty: '10',
        inspectorName: '',
        notes: ''
    })

    // Decide QC Modal
    const [decidingQc, setDecidingQc] = useState<any | null>(null)
    const [decideChecklist, setDecideChecklist] = useState<any[]>([])
    const [decideForm, setDecideForm] = useState({
        decision: 'PASSED',
        passedQty: '0',
        rejectedQty: '0',
        inspectorName: '',
        notes: ''
    })
    const [savingDecision, setSavingDecision] = useState(false)

    // Create PM Modal
    const [showNewPm, setShowNewPm] = useState(false)
    const [savingPm, setSavingPm] = useState(false)
    const [pmForm, setPmForm] = useState({
        assetId: '',
        maintenanceType: 'PREVENTIVE',
        priority: 'HIGH',
        title: '',
        technicianName: '',
        vendorName: '',
        scheduledDate: new Date().toISOString().slice(0, 10),
        nextDueDate: '',
        partsCost: '0',
        laborCost: '0',
        description: ''
    })

    // Complete PM Modal (GL Posting)
    const [completingPm, setCompletingPm] = useState<any | null>(null)
    const [completeForm, setCompleteForm] = useState({
        partsCost: '0',
        laborCost: '0',
        downtimeHours: '2',
        paymentMethod: 'CASH',
        bankName: '',
        technicianName: '',
        nextDueDate: '',
        description: ''
    })
    const [savingComplete, setSavingComplete] = useState(false)
    const [busyId, setBusyId] = useState<number | null>(null)

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const p = new URLSearchParams(window.location.search)
            const t = p.get('tab')?.toUpperCase()
            if (t === 'PM' || t === 'QM') setActiveTab(t)
        }
    }, [])

    const loadAll = async () => {
        setLoading(true)
        try {
            const [qRes, mRes] = await Promise.all([
                fetch('/api/quality', { cache: 'no-store' }),
                fetch('/api/maintenance', { cache: 'no-store' })
            ])
            if (qRes.ok) {
                const qData = await qRes.json()
                setInspections(Array.isArray(qData.inspections) ? qData.inspections : [])
                setQcSummary(qData.summary || {})
                setQcRefs(qData.refs || { products: [], productionOrders: [], goodsReceipts: [] })
            }
            if (mRes.ok) {
                const mData = await mRes.json()
                setOrders(Array.isArray(mData.orders) ? mData.orders : [])
                setAssets(Array.isArray(mData.assets) ? mData.assets : [])
                setPmSummary(mData.summary || {})
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
    }, [])

    const filteredInspections = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return inspections.filter(i => {
            if (statusFilter !== 'ALL' && i.decision !== statusFilter) return false
            if (!q) return true
            return (
                String(i.productName || '').toLowerCase().includes(q) ||
                String(i.batchCode || '').toLowerCase().includes(q) ||
                String(i.sourceRef || '').toLowerCase().includes(q) ||
                `qc-${String(i.inspectionNumber).padStart(4, '0')}`.includes(q)
            )
        })
    }, [inspections, searchQuery, statusFilter])

    const filteredOrders = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return orders.filter(o => {
            if (statusFilter !== 'ALL' && o.status !== statusFilter) return false
            if (!q) return true
            return (
                String(o.title || '').toLowerCase().includes(q) ||
                String(o.assetName || '').toLowerCase().includes(q) ||
                String(o.assetCode || '').toLowerCase().includes(q) ||
                `pm-${String(o.orderNumber).padStart(4, '0')}`.includes(q)
            )
        })
    }, [orders, searchQuery, statusFilter])

    const handleSelectMo = (moId: string) => {
        const mo = qcRefs.productionOrders.find(x => String(x.id) === moId)
        setQcForm(prev => ({
            ...prev,
            productionOrderId: moId,
            productId: mo ? String(mo.outputProductId) : prev.productId,
            productName: mo ? mo.outputProductName : prev.productName,
            sourceRef: mo ? `#MO-${String(mo.orderNumber).padStart(4, '0')}` : '',
            inspectedQty: mo ? String(mo.producedQuantity || mo.plannedQuantity || 1) : prev.inspectedQty
        }))
    }

    const handleSelectGr = (grId: string) => {
        const gr = qcRefs.goodsReceipts.find(x => String(x.id) === grId)
        const firstItem = gr?.items?.[0]
        setQcForm(prev => ({
            ...prev,
            goodsReceiptId: grId,
            productId: firstItem ? String(firstItem.productId) : prev.productId,
            productName: firstItem ? firstItem.productName : prev.productName,
            sourceRef: gr ? `#GR-${String(gr.receiptNumber).padStart(4, '0')}` : '',
            inspectedQty: firstItem ? String(firstItem.receivedQuantity || 1) : prev.inspectedQty
        }))
    }

    const handleCreateQc = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!qcForm.productName.trim()) return
        setSavingQc(true)
        setBannerMsg(null)
        try {
            const res = await fetch('/api/quality', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sourceType: qcForm.sourceType,
                    productionOrderId: qcForm.productionOrderId ? Number(qcForm.productionOrderId) : null,
                    goodsReceiptId: qcForm.goodsReceiptId ? Number(qcForm.goodsReceiptId) : null,
                    productId: qcForm.productId ? Number(qcForm.productId) : null,
                    productName: qcForm.productName.trim(),
                    sourceRef: qcForm.sourceRef.trim() || null,
                    batchCode: qcForm.batchCode.trim() || null,
                    inspectedQty: Number(qcForm.inspectedQty) || 1,
                    inspectorName: qcForm.inspectorName.trim() || null,
                    notes: qcForm.notes.trim() || null,
                    decision: 'PENDING'
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowNewQc(false)
                setQcForm({ sourceType: 'PRODUCTION', productionOrderId: '', goodsReceiptId: '', productId: '', productName: '', sourceRef: '', batchCode: '', inspectedQty: '10', inspectorName: '', notes: '' })
                setBannerMsg({ type: 'success', text: `تم فتح أمر فحص الجودة #QC-${String(data.inspection.inspectionNumber).padStart(4, '0')} بنجاح.` })
                await loadAll()
            } else {
                setBannerMsg({ type: 'error', text: data.error || 'تعذر تسجيل الفحص' })
            }
        } finally {
            setSavingQc(false)
        }
    }

    const openDecideModal = (item: any) => {
        let parsed: any[] = DEFAULT_CHECKS.map(c => ({ ...c }))
        try {
            const raw = JSON.parse(item.checklistJson || '[]')
            if (Array.isArray(raw) && raw.length > 0) parsed = raw
        } catch {}
        setDecideChecklist(parsed)
        const defaultPassed = item.decision === 'PENDING' ? item.inspectedQty : item.passedQty
        const defaultRejected = item.decision === 'PENDING' ? 0 : item.rejectedQty
        setDecideForm({
            decision: item.decision === 'PENDING' ? 'PASSED' : item.decision,
            passedQty: String(defaultPassed),
            rejectedQty: String(defaultRejected),
            inspectorName: item.inspectorName || '',
            notes: item.notes || ''
        })
        setDecidingQc(item)
    }

    const handleSaveQcDecision = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!decidingQc) return
        setSavingDecision(true)
        setBannerMsg(null)
        try {
            const res = await fetch(`/api/quality/${decidingQc.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    decision: decideForm.decision,
                    passedQty: Number(decideForm.passedQty) || 0,
                    rejectedQty: Number(decideForm.rejectedQty) || 0,
                    inspectorName: decideForm.inspectorName.trim() || undefined,
                    notes: decideForm.notes.trim(),
                    checklist: decideChecklist
                })
            })
            const data = await res.json()
            if (res.ok) {
                setDecidingQc(null)
                setBannerMsg({
                    type: 'success',
                    text: `تم اعتماد قرار الفحص #QC-${String(data.inspection.inspectionNumber).padStart(4, '0')} بنسبة جودة ${data.inspection.scorePct}%.`
                })
                await loadAll()
            } else {
                setBannerMsg({ type: 'error', text: data.error || 'تعذر حفظ القرار' })
            }
        } finally {
            setSavingDecision(false)
        }
    }

    const handleDeleteQc = async (id: number) => {
        if (!confirm('حذف أمر فحص الجودة؟')) return
        setBusyId(id)
        try {
            const res = await fetch(`/api/quality/${id}`, { method: 'DELETE' })
            if (res.ok) await loadAll()
        } finally {
            setBusyId(null)
        }
    }

    const handleCreatePm = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!pmForm.assetId || !pmForm.title.trim()) return
        setSavingPm(true)
        setBannerMsg(null)
        try {
            const res = await fetch('/api/maintenance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    assetId: Number(pmForm.assetId),
                    maintenanceType: pmForm.maintenanceType,
                    priority: pmForm.priority,
                    title: pmForm.title.trim(),
                    technicianName: pmForm.technicianName.trim() || null,
                    vendorName: pmForm.vendorName.trim() || null,
                    scheduledDate: pmForm.scheduledDate,
                    nextDueDate: pmForm.nextDueDate || null,
                    partsCost: Number(pmForm.partsCost) || 0,
                    laborCost: Number(pmForm.laborCost) || 0,
                    description: pmForm.description.trim() || null
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowNewPm(false)
                setPmForm({ assetId: '', maintenanceType: 'PREVENTIVE', priority: 'HIGH', title: '', technicianName: '', vendorName: '', scheduledDate: new Date().toISOString().slice(0, 10), nextDueDate: '', partsCost: '0', laborCost: '0', description: '' })
                setBannerMsg({ type: 'success', text: `تم إنشاء أمر الصيانة #PM-${String(data.order.orderNumber).padStart(4, '0')} بنجاح.` })
                await loadAll()
            } else {
                setBannerMsg({ type: 'error', text: data.error || 'تعذر إنشاء أمر الصيانة' })
            }
        } finally {
            setSavingPm(false)
        }
    }

    const handleStartPm = async (id: number) => {
        setBusyId(id)
        try {
            const res = await fetch(`/api/maintenance/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'START' })
            })
            if (res.ok) await loadAll()
        } finally {
            setBusyId(null)
        }
    }

    const openCompletePmModal = (order: any) => {
        const next30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
        setCompleteForm({
            partsCost: String(order.partsCost || 0),
            laborCost: String(order.laborCost || 0),
            downtimeHours: String(order.downtimeHours || 2),
            paymentMethod: order.paymentMethod || 'CASH',
            bankName: order.bankName || '',
            technicianName: order.technicianName || '',
            nextDueDate: order.nextDueDate ? new Date(order.nextDueDate).toISOString().slice(0, 10) : next30,
            description: order.description || ''
        })
        setCompletingPm(order)
    }

    const handleCompletePm = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!completingPm) return
        setSavingComplete(true)
        setBannerMsg(null)
        try {
            const res = await fetch(`/api/maintenance/${completingPm.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'COMPLETE',
                    partsCost: Number(completeForm.partsCost) || 0,
                    laborCost: Number(completeForm.laborCost) || 0,
                    downtimeHours: Number(completeForm.downtimeHours) || 0,
                    paymentMethod: completeForm.paymentMethod,
                    bankName: completeForm.bankName.trim() || null,
                    technicianName: completeForm.technicianName.trim() || null,
                    nextDueDate: completeForm.nextDueDate || null,
                    description: completeForm.description.trim() || null
                })
            })
            const data = await res.json()
            if (res.ok) {
                setCompletingPm(null)
                const jvText = data.journalEntryNumber
                    ? ` وتم ترحيل القيد المحاسبي #JV-${String(data.journalEntryNumber).padStart(5, '0')} تلقائياً (حساب 5245).`
                    : '.'
                setBannerMsg({
                    type: 'success',
                    text: `تم إغلاق أمر الصيانة #PM-${String(data.order.orderNumber).padStart(4, '0')}${jvText}`
                })
                await loadAll()
            } else {
                setBannerMsg({ type: 'error', text: data.error || 'تعذر إغلاق أمر الصيانة' })
            }
        } finally {
            setSavingComplete(false)
        }
    }

    const handleDeletePm = async (id: number) => {
        if (!confirm('حذف أمر الصيانة؟')) return
        setBusyId(id)
        try {
            const res = await fetch(`/api/maintenance/${id}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) await loadAll()
            else setBannerMsg({ type: 'error', text: data.error || 'تعذر الحذف' })
        } finally {
            setBusyId(null)
        }
    }

    const handleExportCsv = () => {
        if (activeTab === 'QM') {
            downloadExcelCsv(
                `فحوصات_الجودة_QM_${new Date().toISOString().slice(0, 10)}.csv`,
                ['رقم الفحص', 'المصدر', 'المرجع', 'الصنف', 'رقم التشغيلة', 'كمية الفحص', 'مقبول', 'مرفوض', 'نسبة الجودة %', 'القرار', 'الفاحص'],
                filteredInspections.map(i => [
                    `QC-${String(i.inspectionNumber).padStart(4, '0')}`,
                    QC_SOURCE_META[i.sourceType]?.label || i.sourceType,
                    i.sourceRef || '-',
                    i.productName,
                    i.batchCode || '-',
                    i.inspectedQty,
                    i.passedQty,
                    i.rejectedQty,
                    i.scorePct,
                    QC_DECISION_META[i.decision]?.label || i.decision,
                    i.inspectorName || '-'
                ])
            )
        } else {
            downloadExcelCsv(
                `أوامر_الصيانة_PM_${new Date().toISOString().slice(0, 10)}.csv`,
                ['رقم الأمر', 'كود الأصل', 'اسم الأصل', 'العنوان', 'النوع', 'الأولوية', 'تاريخ الموعد', 'التوقف (ساعة)', 'قطع الغيار', 'العمالة', 'الإجمالي', 'الحالة', 'رقم القيد'],
                filteredOrders.map(o => [
                    `PM-${String(o.orderNumber).padStart(4, '0')}`,
                    o.assetCode,
                    o.assetName,
                    o.title,
                    PM_TYPE_LABELS[o.maintenanceType] || o.maintenanceType,
                    PM_PRIORITY_META[o.priority]?.label || o.priority,
                    new Date(o.scheduledDate).toISOString().slice(0, 10),
                    o.downtimeHours,
                    o.partsCost,
                    o.laborCost,
                    o.totalCost,
                    PM_STATUS_META[o.status]?.label || o.status,
                    o.journalEntryNumber ? `JV-${String(o.journalEntryNumber).padStart(5, '0')}` : '-'
                ])
            )
        }
    }

    const liveCompleteTotal = (Number(completeForm.partsCost) || 0) + (Number(completeForm.laborCost) || 0)

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Top Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                            {activeTab === 'QM' ? <ShieldCheck className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                مركز الجودة وصيانة المصنع (SAP QM / PM)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                فحص واعتماد الإنتاج والوارد + أوامر صيانة الأصول الثابتة بترحيل محاسبي آلي (حساب 5245)
                            </p>
                        </div>
                    </div>

                    {/* Tab Switcher */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                        <button
                            onClick={() => { setActiveTab('QM'); setStatusFilter('ALL'); setSearchQuery('') }}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'QM' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
                            فحص الجودة (QM)
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-teal-50 text-teal-800 border border-teal-200">
                                {qcSummary.total || 0}
                            </span>
                        </button>
                        <button
                            onClick={() => { setActiveTab('PM'); setStatusFilter('ALL'); setSearchQuery('') }}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'PM' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            <Wrench className="w-3.5 h-3.5 text-orange-600" />
                            صيانة الأصول (PM)
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-orange-50 text-orange-800 border border-orange-200">
                                {pmSummary.total || 0}
                            </span>
                        </button>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel
                        </Button>
                        <Button size="sm" variant="secondary" onClick={loadAll} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                        {activeTab === 'QM' ? (
                            <Button size="sm" onClick={() => setShowNewQc(true)} className="h-8 px-3 text-xs">
                                <Plus className="w-3.5 h-3.5 ml-1" />
                                أمر فحص جودة
                            </Button>
                        ) : (
                            <Button size="sm" onClick={() => setShowNewPm(true)} className="h-8 px-3 text-xs">
                                <Plus className="w-3.5 h-3.5 ml-1" />
                                أمر صيانة أصل
                            </Button>
                        )}
                    </div>
                </div>

                {/* Live Toast Banner */}
                {bannerMsg && (
                    <div className={`shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between ${
                        bannerMsg.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}>
                        <span className="flex items-center gap-1.5">
                            {bannerMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
                            {bannerMsg.text}
                        </span>
                        <button onClick={() => setBannerMsg(null)} className="p-0.5 hover:opacity-70">
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}

                {/* Compact 5-Card KPI Strip */}
                {activeTab === 'QM' ? (
                    <div className="shrink-0 grid grid-cols-5 gap-2">
                        <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500">إجمالي الفحوصات</span>
                            <span className="text-base font-black text-slate-900">{qcSummary.total || 0}</span>
                        </div>
                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-amber-800">بانتظار الاعتماد</span>
                            <span className="text-base font-black text-amber-900">{qcSummary.pending || 0}</span>
                        </div>
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-emerald-800">معدل القبول</span>
                            <span className="text-base font-black text-emerald-900">{qcSummary.avgPassRate ?? 100}%</span>
                        </div>
                        <div className="bg-sky-50/70 border border-sky-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-sky-800">معتمد / مشروط</span>
                            <span className="text-base font-black text-sky-900">{(qcSummary.passed || 0) + (qcSummary.conditional || 0)}</span>
                        </div>
                        <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-rose-800">وحدات مرفوضة</span>
                            <span className="text-base font-black text-rose-900">{fmt(qcSummary.totalRejectedQty)}</span>
                        </div>
                    </div>
                ) : (
                    <div className="shrink-0 grid grid-cols-5 gap-2">
                        <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500">أوامر الصيانة</span>
                            <span className="text-base font-black text-slate-900">{pmSummary.total || 0}</span>
                        </div>
                        <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-blue-800">مجدولة / قيد العمل</span>
                            <span className="text-base font-black text-blue-900">{pmSummary.openCount || 0}</span>
                        </div>
                        <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-rose-800">متأخرة عن الموعد</span>
                            <span className="text-base font-black text-rose-900">{pmSummary.overdueCount || 0}</span>
                        </div>
                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-amber-800">ساعات التوقف</span>
                            <span className="text-base font-black text-amber-900">{pmSummary.totalDowntimeHours || 0} س</span>
                        </div>
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 flex items-center justify-between">
                            <span className="text-[11px] font-bold text-emerald-800">تكلفة الصيانة (5245)</span>
                            <span className="text-sm font-black text-emerald-900">{fmt(pmSummary.totalMaintenanceCost)} {currencySym}</span>
                        </div>
                    </div>
                )}

                {/* Main Filter + Table Card (Internal Scroll Only) */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                    {/* Toolbar */}
                    <div className="shrink-0 px-3 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                        <div className="relative w-72">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder={activeTab === 'QM' ? 'بحث برقم الفحص، الصنف، أو التشغيلة...' : 'بحث برقم الأمر، كود الأصل، أو العنوان...'}
                                className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                            />
                        </div>

                        <div className="flex items-center gap-1">
                            {activeTab === 'QM' ? (
                                <>
                                    {[
                                        { key: 'ALL', label: 'الكل' },
                                        { key: 'PENDING', label: 'قيد الفحص' },
                                        { key: 'PASSED', label: 'مقبول' },
                                        { key: 'CONDITIONAL', label: 'مشروط' },
                                        { key: 'REJECTED', label: 'مرفوض' }
                                    ].map(f => (
                                        <button
                                            key={f.key}
                                            onClick={() => setStatusFilter(f.key)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all ${
                                                statusFilter === f.key
                                                    ? 'bg-slate-900 text-white border-slate-900'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </>
                            ) : (
                                <>
                                    {[
                                        { key: 'ALL', label: 'الكل' },
                                        { key: 'SCHEDULED', label: 'مجدولة' },
                                        { key: 'IN_PROGRESS', label: 'قيد التنفيذ' },
                                        { key: 'COMPLETED', label: 'مكتملة' }
                                    ].map(f => (
                                        <button
                                            key={f.key}
                                            onClick={() => setStatusFilter(f.key)}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all ${
                                                statusFilter === f.key
                                                    ? 'bg-slate-900 text-white border-slate-900'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </>
                            )}
                        </div>
                    </div>

                    {/* Table Scroll Container */}
                    <div className="flex-1 min-h-0 overflow-auto">
                        {loading ? (
                            <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-500">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                جاري تحميل بيانات العمليات الصناعية...
                            </div>
                        ) : activeTab === 'QM' ? (
                            <table className="w-full text-xs text-right">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">رقم الفحص</th>
                                        <th className="py-2 px-3 font-bold">المصدر والمرجع</th>
                                        <th className="py-2 px-3 font-bold">الصنف والتشغيلة (LOT)</th>
                                        <th className="py-2 px-3 font-bold text-center">كمية الفحص</th>
                                        <th className="py-2 px-3 font-bold text-center">مقبول / مرفوض</th>
                                        <th className="py-2 px-3 font-bold text-center">نسبة المطابقة</th>
                                        <th className="py-2 px-3 font-bold text-center">القرار</th>
                                        <th className="py-2 px-3 font-bold text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredInspections.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-10 text-center text-slate-400">
                                                لا توجد فحوصات جودة مطابقة — اضغط «أمر فحص جودة» لإنشاء فحص جديد.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredInspections.map(item => {
                                            const dec = QC_DECISION_META[item.decision] || QC_DECISION_META.PENDING
                                            const src = QC_SOURCE_META[item.sourceType] || QC_SOURCE_META.INVENTORY
                                            return (
                                                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                                                    <td className="py-2 px-3 font-mono font-black text-slate-900">
                                                        #QC-{String(item.inspectionNumber).padStart(4, '0')}
                                                        <div className="text-[10px] font-sans font-normal text-slate-400">
                                                            {new Date(item.createdAt).toLocaleDateString('ar-EG')}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${src.badge}`}>
                                                            {src.label}
                                                        </span>
                                                        {item.sourceRef && (
                                                            <div className="text-[10.5px] font-mono text-slate-600 mt-0.5">{item.sourceRef}</div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="font-bold text-slate-900">{item.productName}</div>
                                                        <div className="text-[10px] text-slate-500 font-mono">
                                                            {item.batchCode || '-'} • {item.inspectorName || 'فاحص الجودة'}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3 text-center font-black text-slate-800">{fmt(item.inspectedQty)}</td>
                                                    <td className="py-2 px-3 text-center">
                                                        {item.decision === 'PENDING' ? (
                                                            <span className="text-slate-400 text-[11px]">لم يُحسم بعد</span>
                                                        ) : (
                                                            <div className="flex items-center justify-center gap-1.5 font-bold">
                                                                <span className="text-emerald-700">{fmt(item.passedQty)} ✓</span>
                                                                <span className="text-slate-300">/</span>
                                                                <span className={item.rejectedQty > 0 ? 'text-rose-700' : 'text-slate-400'}>{fmt(item.rejectedQty)} ✕</span>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        {item.decision === 'PENDING' ? (
                                                            <span className="text-[10px] text-amber-600 font-bold">قيد القياس</span>
                                                        ) : (
                                                            <div className="inline-flex items-center gap-1.5">
                                                                <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                                                    <div
                                                                        className={`h-full rounded-full ${
                                                                            item.scorePct >= 90 ? 'bg-emerald-500' : item.scorePct >= 70 ? 'bg-amber-500' : 'bg-rose-500'
                                                                        }`}
                                                                        style={{ width: `${Math.min(100, Math.max(0, item.scorePct))}%` }}
                                                                    />
                                                                </div>
                                                                <span className="font-black text-[11px] text-slate-800">{item.scorePct}%</span>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        <span className={`inline-block px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${dec.badge}`}>
                                                            {dec.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="flex items-center justify-center gap-1">
                                                            <button
                                                                onClick={() => openDecideModal(item)}
                                                                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all flex items-center gap-1 ${
                                                                    item.decision === 'PENDING'
                                                                        ? 'bg-teal-600 text-white border-teal-600 hover:bg-teal-700'
                                                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                                                }`}
                                                            >
                                                                <ClipboardCheck className="w-3.5 h-3.5" />
                                                                {item.decision === 'PENDING' ? 'فحص واعتماد' : 'تحديث الشهادة'}
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteQc(item.id)}
                                                                disabled={busyId === item.id}
                                                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200"
                                                                title="حذف"
                                                            >
                                                                <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        ) : (
                            <table className="w-full text-xs text-right">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">رقم الأمر</th>
                                        <th className="py-2 px-3 font-bold">الأصل الثابت</th>
                                        <th className="py-2 px-3 font-bold">تفاصيل الصيانة والنوع</th>
                                        <th className="py-2 px-3 font-bold text-center">الأولوية</th>
                                        <th className="py-2 px-3 font-bold text-center">الموعد / التوقف</th>
                                        <th className="py-2 px-3 font-bold text-center">التكلفة ({currencySym})</th>
                                        <th className="py-2 px-3 font-bold text-center">الحالة والقيد</th>
                                        <th className="py-2 px-3 font-bold text-center">إجراءات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {filteredOrders.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="py-10 text-center text-slate-400">
                                                لا توجد أوامر صيانة مسجلة — اضغط «أمر صيانة أصل» لجدولة صيانة وقائية أو طارئة.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredOrders.map(order => {
                                            const st = PM_STATUS_META[order.status] || PM_STATUS_META.SCHEDULED
                                            const pr = PM_PRIORITY_META[order.priority] || PM_PRIORITY_META.MEDIUM
                                            return (
                                                <tr key={order.id} className={`hover:bg-slate-50/80 transition-colors ${order.isOverdue ? 'bg-rose-50/30' : ''}`}>
                                                    <td className="py-2 px-3 font-mono font-black text-slate-900">
                                                        #PM-{String(order.orderNumber).padStart(4, '0')}
                                                        {order.isOverdue && (
                                                            <div className="text-[10px] font-sans font-bold text-rose-600 flex items-center gap-0.5 mt-0.5">
                                                                <Clock className="w-3 h-3" /> متأخر
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="font-bold text-slate-900">{order.assetName}</div>
                                                        <div className="text-[10px] font-mono text-slate-500">{order.assetCode}</div>
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="font-bold text-slate-800">{order.title}</div>
                                                        <div className="text-[10px] text-slate-500">
                                                            {PM_TYPE_LABELS[order.maintenanceType] || order.maintenanceType}
                                                            {order.technicianName ? ` • الفني: ${order.technicianName}` : ''}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${pr.badge}`}>
                                                            {pr.label}
                                                        </span>
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        <div className="font-mono text-[11px] font-bold text-slate-800">
                                                            {new Date(order.scheduledDate).toISOString().slice(0, 10)}
                                                        </div>
                                                        <div className="text-[10px] text-slate-500">
                                                            توقف: {order.downtimeHours || 0} ساعة
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        <div className="font-black text-slate-900">{fmt(order.totalCost)}</div>
                                                        <div className="text-[10px] text-slate-400">
                                                            قطع {fmt(order.partsCost)} + عمالة {fmt(order.laborCost)}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3 text-center">
                                                        <span className={`inline-block px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${st.badge}`}>
                                                            {st.label}
                                                        </span>
                                                        {order.journalEntryNumber && (
                                                            <div className="mt-0.5">
                                                                <Link
                                                                    href="/accounting"
                                                                    className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-indigo-700 hover:underline"
                                                                >
                                                                    <BookOpen className="w-3 h-3" />
                                                                    #JV-{String(order.journalEntryNumber).padStart(5, '0')}
                                                                </Link>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="flex items-center justify-center gap-1">
                                                            {order.status === 'SCHEDULED' && (
                                                                <button
                                                                    onClick={() => handleStartPm(order.id)}
                                                                    disabled={busyId === order.id}
                                                                    className="px-2 py-1 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 flex items-center gap-1"
                                                                >
                                                                    <Play className="w-3 h-3" /> بدء
                                                                </button>
                                                            )}
                                                            {(order.status === 'SCHEDULED' || order.status === 'IN_PROGRESS') && (
                                                                <button
                                                                    onClick={() => openCompletePmModal(order)}
                                                                    className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-600 text-white border border-emerald-600 hover:bg-emerald-700 flex items-center gap-1"
                                                                >
                                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                                    إغلاق وترحيل GL
                                                                </button>
                                                            )}
                                                            {order.status !== 'COMPLETED' && (
                                                                <button
                                                                    onClick={() => handleDeletePm(order.id)}
                                                                    disabled={busyId === order.id}
                                                                    className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                                                                    title="حذف"
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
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
                        )}
                    </div>
                </div>
            </div>

            {/* MODAL 1: Create QC Inspection */}
            {showNewQc && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 text-teal-600" />
                                فتح أمر فحص جودة جديد (SAP QM)
                            </h2>
                            <button onClick={() => setShowNewQc(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <form onSubmit={handleCreateQc} className="p-4 space-y-2.5 text-xs">
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">مصدر الفحص</label>
                                    <select
                                        value={qcForm.sourceType}
                                        onChange={e => setQcForm({ ...qcForm, sourceType: e.target.value, productionOrderId: '', goodsReceiptId: '', sourceRef: '' })}
                                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                    >
                                        <option value="PRODUCTION">أمر إنتاج (SAP PP)</option>
                                        <option value="GOODS_RECEIPT">فاتورة وارد مستلم (SAP MM)</option>
                                        <option value="INVENTORY">فحص مخزني دوري</option>
                                    </select>
                                </div>
                                {qcForm.sourceType === 'PRODUCTION' && (
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">ربط بأمر إنتاج</label>
                                        <select
                                            value={qcForm.productionOrderId}
                                            onChange={e => handleSelectMo(e.target.value)}
                                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        >
                                            <option value="">-- اختر أمر إنتاج --</option>
                                            {qcRefs.productionOrders.map(mo => (
                                                <option key={mo.id} value={mo.id}>
                                                    #MO-{String(mo.orderNumber).padStart(4, '0')} — {mo.outputProductName}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                {qcForm.sourceType === 'GOODS_RECEIPT' && (
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">ربط بفاتورة وارد</label>
                                        <select
                                            value={qcForm.goodsReceiptId}
                                            onChange={e => handleSelectGr(e.target.value)}
                                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        >
                                            <option value="">-- اختر فاتورة استلام --</option>
                                            {qcRefs.goodsReceipts.map(gr => (
                                                <option key={gr.id} value={gr.id}>
                                                    #GR-{String(gr.receiptNumber).padStart(4, '0')} — {gr.supplierName || 'مورد'}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                {qcForm.sourceType === 'INVENTORY' && (
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">اختيار من الأصناف</label>
                                        <select
                                            value={qcForm.productId}
                                            onChange={e => {
                                                const p = qcRefs.products.find(x => String(x.id) === e.target.value)
                                                setQcForm({ ...qcForm, productId: e.target.value, productName: p ? p.name : qcForm.productName })
                                            }}
                                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                                        >
                                            <option value="">-- اختر صنفاً --</option>
                                            {qcRefs.products.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div className="col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">اسم الصنف الخاضع للفحص *</label>
                                    <Input value={qcForm.productName} onChange={e => setQcForm({ ...qcForm, productName: e.target.value })} placeholder="مثال: سيخ تسليح 12 ملم" required className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الكمية المفحوصة *</label>
                                    <Input type="number" min="1" value={qcForm.inspectedQty} onChange={e => setQcForm({ ...qcForm, inspectedQty: e.target.value })} required className="h-8 text-xs" />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رقم التشغيلة / الدفعة (LOT)</label>
                                    <Input value={qcForm.batchCode} onChange={e => setQcForm({ ...qcForm, batchCode: e.target.value })} placeholder="يُولّد تلقائياً عند الترك فارغاً" className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">اسم فاحص الجودة</label>
                                    <Input value={qcForm.inspectorName} onChange={e => setQcForm({ ...qcForm, inspectorName: e.target.value })} placeholder="م. مهندس الجودة" className="h-8 text-xs" />
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">ملاحظات أولية</label>
                                <Input value={qcForm.notes} onChange={e => setQcForm({ ...qcForm, notes: e.target.value })} placeholder="أي ملاحظات على العينة أو المواصفة..." className="h-8 text-xs" />
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowNewQc(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingQc}>
                                    {savingQc ? 'جاري الحفظ...' : 'فتح أمر الفحص'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 2: QC Checklist & Decision */}
            {decidingQc && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-teal-50/70">
                            <h2 className="text-sm font-black text-teal-950 flex items-center gap-1.5">
                                <ClipboardCheck className="w-4 h-4 text-teal-700" />
                                قرار فحص الجودة #QC-{String(decidingQc.inspectionNumber).padStart(4, '0')} — {decidingQc.productName}
                            </h2>
                            <button onClick={() => setDecidingQc(null)} className="p-1 rounded-lg hover:bg-teal-100"><X className="w-4 h-4" /></button>
                        </div>
                        <form onSubmit={handleSaveQcDecision} className="p-4 space-y-3 text-xs">
                            {/* Interactive 4-point QC checklist */}
                            <div>
                                <div className="font-bold text-slate-700 mb-1.5">قائمة معايير الفحص الفني (اضغط لتغيير المطابقة):</div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    {decideChecklist.map((chk, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                const next = [...decideChecklist]
                                                next[idx] = { ...next[idx], ok: !next[idx].ok, measured: !next[idx].ok ? 'مطابق' : 'غير مطابق' }
                                                setDecideChecklist(next)
                                            }}
                                            className={`p-2 rounded-lg border text-right flex items-start gap-2 transition-all ${
                                                chk.ok
                                                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                                    : 'bg-rose-50/70 border-rose-200 text-rose-950'
                                            }`}
                                        >
                                            {chk.ok ? <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> : <Square className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />}
                                            <div>
                                                <div className="font-bold text-[11.5px] leading-tight">{chk.name}</div>
                                                <div className="text-[10px] opacity-75">{chk.standard}</div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الكمية المقبولة (من {decidingQc.inspectedQty})</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max={decidingQc.inspectedQty}
                                        value={decideForm.passedQty}
                                        onChange={e => {
                                            const p = Math.min(decidingQc.inspectedQty, Math.max(0, Number(e.target.value) || 0))
                                            setDecideForm({ ...decideForm, passedQty: String(p), rejectedQty: String(decidingQc.inspectedQty - p) })
                                        }}
                                        className="h-8 text-xs font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الكمية المرفوضة (إسكراب)</label>
                                    <Input
                                        type="number"
                                        min="0"
                                        max={decidingQc.inspectedQty}
                                        value={decideForm.rejectedQty}
                                        onChange={e => {
                                            const r = Math.min(decidingQc.inspectedQty, Math.max(0, Number(e.target.value) || 0))
                                            setDecideForm({ ...decideForm, rejectedQty: String(r), passedQty: String(decidingQc.inspectedQty - r) })
                                        }}
                                        className="h-8 text-xs font-bold text-rose-700"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">القرار النهائي</label>
                                    <select
                                        value={decideForm.decision}
                                        onChange={e => setDecideForm({ ...decideForm, decision: e.target.value })}
                                        className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                    >
                                        <option value="PASSED">مقبول ومفرج عنه</option>
                                        <option value="CONDITIONAL">مقبول بملاحظات</option>
                                        <option value="REJECTED">مرفوض / حجز إسكراب</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الفاحص المعتمد</label>
                                    <Input value={decideForm.inspectorName} onChange={e => setDecideForm({ ...decideForm, inspectorName: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ملاحظات الشهادة</label>
                                    <Input value={decideForm.notes} onChange={e => setDecideForm({ ...decideForm, notes: e.target.value })} placeholder="نتائج الفحص والتوصية..." className="h-8 text-xs" />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setDecidingQc(null)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingDecision}>
                                    {savingDecision ? 'جاري الاعتماد...' : 'اعتماد شهادة الجودة'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 3: Create PM Maintenance Order */}
            {showNewPm && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                                <Wrench className="w-4 h-4 text-orange-600" />
                                إنشاء أمر صيانة أصل ثابت (SAP PM)
                            </h2>
                            <button onClick={() => setShowNewPm(false)} className="p-1 rounded-lg hover:bg-slate-200"><X className="w-4 h-4" /></button>
                        </div>
                        <form onSubmit={handleCreatePm} className="p-4 space-y-2.5 text-xs">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">الأصل الثابت / الآلة *</label>
                                <select
                                    value={pmForm.assetId}
                                    onChange={e => setPmForm({ ...pmForm, assetId: e.target.value })}
                                    required
                                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                                >
                                    <option value="">-- اختر الأصل الثابت --</option>
                                    {assets.map(a => (
                                        <option key={a.id} value={a.id}>{a.assetCode} — {a.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div className="col-span-2">
                                    <label className="block font-bold text-slate-700 mb-1">عنوان أمر الصيانة *</label>
                                    <Input value={pmForm.title} onChange={e => setPmForm({ ...pmForm, title: e.target.value })} placeholder="مثال: تغيير زيوت وفحص رولمان بلي الدرفلة" required className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">نوع الصيانة</label>
                                    <select value={pmForm.maintenanceType} onChange={e => setPmForm({ ...pmForm, maintenanceType: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                        <option value="PREVENTIVE">وقائية مجدولة</option>
                                        <option value="CORRECTIVE">عطل طارئ</option>
                                        <option value="INSPECTION">فحص ومعايرة</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الأولوية</label>
                                    <select value={pmForm.priority} onChange={e => setPmForm({ ...pmForm, priority: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                        <option value="CRITICAL">حرج</option>
                                        <option value="HIGH">عالي</option>
                                        <option value="MEDIUM">متوسط</option>
                                        <option value="LOW">منخفض</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تاريخ الموعد</label>
                                    <Input type="date" value={pmForm.scheduledDate} onChange={e => setPmForm({ ...pmForm, scheduledDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الفني / الورشة</label>
                                    <Input value={pmForm.technicianName} onChange={e => setPmForm({ ...pmForm, technicianName: e.target.value })} placeholder="اسم الفني" className="h-8 text-xs" />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">تكلفة قطع غيار تقديرية ({currencySym})</label>
                                    <Input type="number" min="0" value={pmForm.partsCost} onChange={e => setPmForm({ ...pmForm, partsCost: e.target.value })} className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">أجور عمالة تقديرية ({currencySym})</label>
                                    <Input type="number" min="0" value={pmForm.laborCost} onChange={e => setPmForm({ ...pmForm, laborCost: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setShowNewPm(false)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingPm}>
                                    {savingPm ? 'جاري الإنشاء...' : 'حفظ أمر الصيانة'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 4: Complete PM & Auto-Post GL Journal (5245) */}
            {completingPm && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70">
                            <h2 className="text-sm font-black text-emerald-950 flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                                إغلاق أمر الصيانة #PM-{String(completingPm.orderNumber).padStart(4, '0')} وترحيل القيد (GL)
                            </h2>
                            <button onClick={() => setCompletingPm(null)} className="p-1 rounded-lg hover:bg-emerald-100"><X className="w-4 h-4" /></button>
                        </div>
                        <form onSubmit={handleCompletePm} className="p-4 space-y-2.5 text-xs">
                            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between">
                                <span className="font-bold text-slate-800">{completingPm.assetName} ({completingPm.assetCode})</span>
                                <span className="text-slate-500">{completingPm.title}</span>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">قطع الغيار ({currencySym})</label>
                                    <Input type="number" min="0" value={completeForm.partsCost} onChange={e => setCompleteForm({ ...completeForm, partsCost: e.target.value })} className="h-8 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">أجور العمالة ({currencySym})</label>
                                    <Input type="number" min="0" value={completeForm.laborCost} onChange={e => setCompleteForm({ ...completeForm, laborCost: e.target.value })} className="h-8 text-xs font-bold" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">ساعات التوقف</label>
                                    <Input type="number" min="0" step="0.5" value={completeForm.downtimeHours} onChange={e => setCompleteForm({ ...completeForm, downtimeHours: e.target.value })} className="h-8 text-xs font-bold" />
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">طريقة السداد</label>
                                    <select value={completeForm.paymentMethod} onChange={e => setCompleteForm({ ...completeForm, paymentMethod: e.target.value })} className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-bold">
                                        <option value="CASH">نقداً (الخزينة 1110)</option>
                                        <option value="BANK">تحويل بنكي (1121)</option>
                                        <option value="CREDIT_PAYABLE">آجل مورد/ورشة (2110)</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">البنك (عند التحويل)</label>
                                    <Input value={completeForm.bankName} onChange={e => setCompleteForm({ ...completeForm, bankName: e.target.value })} placeholder="بنكك / فيصل" className="h-8 text-xs" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">موعد الصيانة القادمة</label>
                                    <Input type="date" value={completeForm.nextDueDate} onChange={e => setCompleteForm({ ...completeForm, nextDueDate: e.target.value })} className="h-8 text-xs" />
                                </div>
                            </div>

                            {/* Live GL Double-Entry Preview */}
                            <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] space-y-1">
                                <div className="font-black text-indigo-950 flex items-center justify-between">
                                    <span className="flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> القيد المحاسبي التلقائي (SAP FI):</span>
                                    <span className="text-sm">{fmt(liveCompleteTotal)} {currencySym}</span>
                                </div>
                                <div className="text-indigo-800 flex items-center justify-between">
                                    <span>مدين: 5245 مصروفات صيانة الآلات والمعدات</span>
                                    <span>دائن: {completeForm.paymentMethod === 'CASH' ? '1110 الخزينة' : completeForm.paymentMethod === 'BANK' ? '1121 البنك' : '2110 ذمم الموردين'}</span>
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" size="sm" variant="secondary" onClick={() => setCompletingPm(null)}>إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingComplete}>
                                    {savingComplete ? 'جاري الترحيل...' : 'اعتماد الإغلاق وترحيل القيد'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}
