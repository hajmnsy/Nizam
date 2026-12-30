'use client'

import { useState, useEffect } from 'react'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    ShieldAlert,
    Search,
    RefreshCw,
    Download,
    AlertTriangle,
    Info,
    ShieldCheck,
    Building2,
    User,
    Eye,
    X,
    GitCompare,
    Filter
} from 'lucide-react'

const ACTION_LABELS: Record<string, string> = {
    CREATE_SALE: 'إصدار فاتورة بيع',
    CASHIER_EDIT_SALE: 'تعديل فاتورة بيع',
    DELETE_SALE: 'حذف فاتورة بيع',
    WAREHOUSE_DELIVERY_EDIT: 'تعديل تسليم مخزني',
    WAREHOUSE_STOCK_EDIT: 'تعديل رصيد مخزون يدوي',
    WAREHOUSE_DISPATCH_REDIRECT: 'تغيير مخزن تسليم فاتورة',
    GOODS_RECEIPT_CREATE: 'اعتماد وارد مستلم',
    GOODS_RECEIPT_DELETE: 'حذف وارد مستلم',
    STOCK_TRANSFER_CREATE: 'إنشاء تحويل بين المخازن',
    STOCK_TRANSFER_CONFIRM: 'تأكيد استلام تحويل مخزني',
    STOCK_TRANSFER_DELETE: 'إلغاء تحويل مخزني',
    STOCKTAKE_APPROVE: 'اعتماد جلسة جرد مخزني',
    CUSTOMER_DEPOSIT: 'تسجيل توريدة عميل',
    SHIFT_CLOSE: 'تقفيل وردية وخزنة',
    SHIFT_CLOSE_DELETE: 'حذف سجل تقفيل وردية',
    CREATE_PURCHASE: 'فاتورة مشتريات',
    CREATE_USER: 'إضافة مستخدم (RBAC)',
    UPDATE_USER: 'تعديل صلاحيات مستخدم (RBAC)',
    DELETE_USER: 'حذف مستخدم',
    CHEQUE_CREATE: 'تسجيل شيك',
    CHEQUE_STATUS_CHANGE: 'تحديث حالة شيك',
    DUPLICATE_RECEIPT_BLOCKED: 'منع إشعار بنكي مكرر',
    USER_LOGIN: 'تسجيل دخول للنظام',
    PRODUCTION_ORDER_COMPLETED: 'إغلاق أمر إنتاج (PP)',
    FIXED_ASSET_CREATE: 'إضافة أصل ثابت (FI-AA)',
    FIXED_ASSET_DEPRECIATION_RUN: 'تشغيل إهلاك الأصول (AFAB)',
    FIXED_ASSET_DISPOSE: 'استبعاد أصل ثابت (FI-AA)',
    RFQ_AWARDED_TO_PO: 'ترسية عرض سعر (RFQ ← PO)',
    APPROVAL_APPROVED: 'اعتماد طلب ائتمان (FD32)',
    APPROVAL_REJECTED: 'رفض طلب اعتماد (FD32)',
    FISCAL_PERIOD_CLOSED: 'إقفال فترة محاسبية (OB52)',
    FISCAL_PERIOD_REOPENED: 'إعادة فتح فترة محاسبية',
    QM_DECISION_APPROVED: 'اعتماد قرار جودة (QM)',
    PM_ORDER_COMPLETED: 'إغلاق صيانة وترحيل قيد (PM)',
    PROJECT_CONTRACT_CREATE: 'تسجيل عقد توريد/مشروع (PS)',
    PROJECT_CONTRACT_UPDATED: 'تحديث بيانات/حالة عقد (PS)',
    PROJECT_MILESTONE_UPDATED: 'تحديث مرحلة/مستخلص عقد (PS)',
    BANK_AUTO_RECONCILED: 'مطابقة تلقائية لكشف البنك (FI-BL)',
    BANK_ADJUSTMENT_POSTED: 'ترحيل قيد تسوية بنكية (FI-BL)',
    DMS_DOCUMENT_CREATED: 'أرشفة مستند/ترخيص رسمي (DMS)',
    DMS_DOCUMENT_UPDATED: 'تجديد/تحديث مستند رسمي (DMS)',
    SUPPLIER_PORTAL_RFQ_QUOTE: 'عرض سعر من بوابة المورد (Ariba)',
    IBP_AUTO_RFQ_CREATED: 'إصدار RFQ تلقائي من محرك التنبؤ (IBP)',
    FSCM_DUNNING_SENT: 'إرسال مطالبة تحصيل (FSCM Dunning)',
    FSCM_PROMISE_TO_PAY: 'تسجيل وعد بالسداد (FSCM)',
    FSCM_CREDIT_HOLD_UPDATED: 'تحديث تجميد الائتمان (Credit Hold)',
    SD_PRICE_LIST_CREATED: 'إنشاء قائمة أسعار تجارية (SD)',
    SD_PRICE_LIST_ASSIGNED: 'ربط عميل بقائمة أسعار (SD)',
    DATA_BULK_IMPORTED: 'استيراد بيانات جماعي (Excel/CSV)',
    FISCAL_YEAR_CLOSED: 'إقفال السنة المالية وترحيل الأرباح (FAGLGVTR)',
    FISCAL_YEAR_CLOSE_REVERSED: 'عكس إقفال السنة المالية (FAGLGVTR)',
    FX_REVALUATION_POSTED: 'ترحيل قيد إعادة تقييم عملات (IAS 21)',
    FX_REVALUATION_REVERSED: 'عكس قيد إعادة تقييم عملات (IAS 21)',
    SD_COMMISSION_TARGET_SAVED: 'حفظ هدف مبيعات وعمولة (SD)',
    SD_COMMISSION_POSTED: 'ترحيل عمولات مبيعات للأستاذ العام (5230)',
    BACKUP_DOWNLOAD: 'تنزيل نسخة احتياطية سيادية (SHA-256)'
}

const FIELD_ARABIC_LABELS: Record<string, string> = {
    fullName: 'الاسم الكامل',
    username: 'اسم الدخول',
    role: 'الدور الوظيفي',
    branchId: 'رقم الفرع',
    decision: 'قرار الجودة',
    passedQty: 'الكمية المقبولة',
    rejectedQty: 'الكمية المرفوضة',
    scorePct: 'نسبة المطابقة %',
    status: 'الحالة',
    totalCost: 'التكلفة الإجمالية',
    downtimeHours: 'ساعات التوقف',
    journalEntryNumber: 'رقم القيد المحاسبي',
    milestoneStatus: 'حالة المرحلة',
    milestoneActualCost: 'تكلفة المرحلة الفعلية',
    progressPct: 'نسبة الإنجاز %',
    collectedAmount: 'المحصّل الفعلي',
    contractValue: 'قيمة العقد',
    budgetedCost: 'التكلفة التقديرية',
    canViewCostsAndProfit: 'صلاحية: التكاليف والأرباح',
    canEditSales: 'صلاحية: تعديل الفواتير',
    canDeleteSales: 'صلاحية: حذف الفواتير',
    canGiveDiscount: 'صلاحية: منح الخصومات',
    canApproveCreditOverride: 'صلاحية: تجاوز الائتمان (FD32)',
    canManageInventory: 'صلاحية: إدارة المخزون',
    canApproveStocktake: 'صلاحية: اعتماد الجرد',
    canManageManufacturingAndQmPm: 'صلاحية: التصنيع والجودة والصيانة',
    canChangeExchangeRate: 'صلاحية: أسعار الصرف',
    canPostAccountingAndAssets: 'صلاحية: القيود والأصول (FI-AA)',
    canCloseFiscalPeriod: 'صلاحية: قفل الفترات (OB52)',
    canManagePayrollAndHr: 'صلاحية: الموارد البشرية (HCM)',
    canViewAuditAndExecutive: 'صلاحية: التدقيق واللوحة الموحدة',
    canManageIntegrations: 'صلاحية: مفاتيح API والتكاملات'
}

function formatDiffVal(v: any): string {
    if (v === null || v === undefined) return '—'
    if (typeof v === 'boolean') return v ? 'مفعّل ✓' : 'موقوف ✕'
    if (typeof v === 'number') return v.toLocaleString('en-US')
    if (typeof v === 'object') return JSON.stringify(v)
    return String(v)
}

function parseDetails(raw: string | null | undefined): { parsed: any; changes: Array<{ field: string; before: any; after: any }> } {
    if (!raw) return { parsed: null, changes: [] }
    try {
        const parsed = JSON.parse(raw)
        const changes = Array.isArray(parsed?.changes) ? parsed.changes : []
        return { parsed, changes }
    } catch {
        return { parsed: raw, changes: [] }
    }
}

export default function SovereignAuditTrailPage() {
    const [loading, setLoading] = useState(true)
    const [forbidden, setForbidden] = useState(false)
    const [activeTab, setActiveTab] = useState<'LOGS' | 'DUPLICATES'>('LOGS')
    const [logs, setLogs] = useState<any[]>([])
    const [duplicates, setDuplicates] = useState<any[]>([])
    const [branches, setBranches] = useState<any[]>([])
    const [actions, setActions] = useState<string[]>([])
    const [summary, setSummary] = useState<any>({})

    const [branchFilter, setBranchFilter] = useState('ALL')
    const [severityFilter, setSeverityFilter] = useState('ALL')
    const [riskOnly, setRiskOnly] = useState(false)
    const [actionFilter, setActionFilter] = useState('ALL')
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [inspectLog, setInspectLog] = useState<any | null>(null)

    const loadAudit = async () => {
        setLoading(true)
        try {
            const params = new URLSearchParams()
            if (branchFilter !== 'ALL') params.set('branchId', branchFilter)
            if (riskOnly) params.set('riskOnly', 'true')
            else if (severityFilter !== 'ALL') params.set('severity', severityFilter)
            if (actionFilter !== 'ALL') params.set('action', actionFilter)
            if (startDate) params.set('startDate', startDate)
            if (endDate) params.set('endDate', endDate)
            if (searchQuery.trim()) params.set('q', searchQuery.trim())

            const res = await fetch(`/api/audit?${params.toString()}`, { cache: 'no-store' })
            if (res.status === 403) {
                setForbidden(true)
                return
            }
            const data = await res.json()
            if (res.ok) {
                setLogs(Array.isArray(data.logs) ? data.logs : [])
                setDuplicates(Array.isArray(data.duplicateAttempts) ? data.duplicateAttempts : [])
                setBranches(Array.isArray(data.branches) ? data.branches : [])
                setActions(Array.isArray(data.actions) ? data.actions : [])
                setSummary(data.summary || {})
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAudit()
    }, [branchFilter, severityFilter, riskOnly, actionFilter, startDate, endDate])

    const handleExportExcel = () => {
        const headers = ['التاريخ والوقت', 'المستوى', 'الإجراء', 'الفرع', 'المستخدم', 'الدور', 'الملخص', 'عدد الفروقات']
        const rows = logs.map(l => {
            const { changes } = parseDetails(l.details)
            return [
                new Date(l.createdAt).toLocaleString('ar-EG'),
                l.severity,
                ACTION_LABELS[l.action] || l.action,
                l.branch?.name || '-',
                l.username || '-',
                l.userRole || '-',
                l.summary,
                changes.length
            ]
        })
        downloadExcelCsv(`سجل_التدقيق_السيادي_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    const renderSeverityBadge = (sev: string) => {
        if (sev === 'CRITICAL') {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                    <ShieldAlert size={11} /> حرج
                </span>
            )
        }
        if (sev === 'WARNING') {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                    <AlertTriangle size={11} /> حساس
                </span>
            )
        }
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                <Info size={11} /> عادي
            </span>
        )
    }

    if (forbidden) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]" dir="rtl">
                <Navbar />
                <div className="container mx-auto p-8 max-w-xl text-center">
                    <div className="bg-white border border-slate-200 p-8 rounded-2xl space-y-3">
                        <ShieldAlert className="mx-auto text-rose-600" size={48} />
                        <h1 className="text-xl font-black text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-sm text-slate-500 font-bold">
                            سجل الرقابة والتدقيق السيادي مخصص للمدراء والمراجعين الداخليين فقط.
                        </p>
                    </div>
                </div>
            </main>
        )
    }

    const inspectedData = inspectLog ? parseDetails(inspectLog.details) : null

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans" dir="rtl">
            <Navbar />

            <div className="flex-1 min-h-0 flex flex-col max-w-[1600px] w-full mx-auto px-3 sm:px-4 py-2.5 gap-2 lg:overflow-hidden">
                {/* Header Strip */}
                <div className="shrink-0 bg-white border border-gray-200 border-t-2 border-t-blue-700 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div>
                            <h1 className="text-sm font-black text-slate-900 leading-tight">
                                سجل الرقابة والتدقيق السيادي (Enterprise Audit Trail)
                            </h1>
                            <p className="text-[10.5px] text-slate-500">
                                تتبع الحركات الحساسة وتغييرات الصلاحيات بفروقات تفصيلية (قبل / بعد) + كشف تكرار الإشعارات البنكية
                            </p>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                        <button
                            onClick={() => setActiveTab('LOGS')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'LOGS' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            سجل حركات النظام
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-800 border border-indigo-200">
                                {logs.length}
                            </span>
                        </button>
                        <button
                            onClick={() => setActiveTab('DUPLICATES')}
                            className={`px-3 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-all ${
                                activeTab === 'DUPLICATES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                        >
                            محاولات الإشعارات المكررة
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-800 border border-rose-200">
                                {duplicates.length}
                            </span>
                        </button>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={handleExportExcel} className="h-8 px-2.5 text-xs">
                            <Download className="w-3.5 h-3.5 ml-1" />
                            Excel للمدقق
                        </Button>
                        <Button size="sm" variant="secondary" onClick={loadAudit} className="h-8 px-2 text-xs">
                            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                    </div>
                </div>

                {/* 5 Compact KPI Cards */}
                <div className="shrink-0 grid grid-cols-5 gap-2">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500">إجمالي الحركات</span>
                        <span className="text-base font-black text-slate-900 font-mono">{summary.totalLogs || 0}</span>
                    </div>
                    <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-800">عمليات حرجة</span>
                        <span className="text-base font-black text-rose-900 font-mono">{summary.criticalCount || 0}</span>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-800">تنبيهات وتعديلات</span>
                        <span className="text-base font-black text-amber-900 font-mono">{summary.warningCount || 0}</span>
                    </div>
                    <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-800">سجلات بفروقات (Diff)</span>
                        <span className="text-base font-black text-indigo-900 font-mono">{summary.withDiffCount || 0}</span>
                    </div>
                    <div className="bg-purple-50/70 border border-purple-200 rounded-xl px-3 py-2 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-purple-800">تكرار إشعارات</span>
                        <span className="text-base font-black text-purple-900 font-mono">{summary.duplicateAttemptsCount || 0}</span>
                    </div>
                </div>

                {/* Main Table Card (Internal Scroll Only) */}
                <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-xs">
                    {activeTab === 'LOGS' && (
                        <div className="shrink-0 px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center gap-2">
                            <div className="relative flex-1 min-w-[200px]">
                                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && loadAudit()}
                                    placeholder="بحث بالمستخدم، العملية، أو الملخص... (Enter)"
                                    className="w-full h-8 pr-8 pl-3 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                                />
                            </div>
                            <select
                                value={branchFilter}
                                onChange={e => setBranchFilter(e.target.value)}
                                className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white"
                            >
                                <option value="ALL">كل الفروع</option>
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                            <select
                                value={severityFilter}
                                disabled={riskOnly}
                                onChange={e => setSeverityFilter(e.target.value)}
                                className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white disabled:bg-slate-100"
                            >
                                <option value="ALL">كل المستويات</option>
                                <option value="CRITICAL">حرج فقط</option>
                                <option value="WARNING">حساس فقط</option>
                                <option value="INFO">عادي فقط</option>
                            </select>
                            <select
                                value={actionFilter}
                                onChange={e => setActionFilter(e.target.value)}
                                className="h-8 border border-slate-200 rounded-lg px-2 text-xs font-bold bg-white max-w-[180px]"
                            >
                                <option value="ALL">كل العمليات</option>
                                {actions.map(act => (
                                    <option key={act} value={act}>{ACTION_LABELS[act] || act}</option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={() => setRiskOnly(r => !r)}
                                className={`h-8 px-2.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition-all ${
                                    riskOnly
                                        ? 'bg-rose-600 text-white border-rose-600'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                <Filter className="w-3 h-3" />
                                الحساسة فقط
                            </button>
                            <input
                                type="date"
                                value={startDate}
                                onChange={e => setStartDate(e.target.value)}
                                className="h-8 border border-slate-200 rounded-lg px-1.5 text-[11px] font-mono bg-white"
                                title="من تاريخ"
                            />
                            <input
                                type="date"
                                value={endDate}
                                onChange={e => setEndDate(e.target.value)}
                                className="h-8 border border-slate-200 rounded-lg px-1.5 text-[11px] font-mono bg-white"
                                title="إلى تاريخ"
                            />
                        </div>
                    )}

                    <div className="flex-1 min-h-0 overflow-auto">
                        {activeTab === 'LOGS' ? (
                            <table className="w-full text-right text-xs">
                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">التوقيت</th>
                                        <th className="py-2 px-3 font-bold text-center">المستوى</th>
                                        <th className="py-2 px-3 font-bold">العملية</th>
                                        <th className="py-2 px-3 font-bold">المستخدم والفرع</th>
                                        <th className="py-2 px-3 font-bold">الملخص والتفاصيل</th>
                                        <th className="py-2 px-3 font-bold text-center">فروقات (قبل/بعد)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={6} className="py-10 text-center text-slate-400">جاري تحميل السجل السيادي...</td>
                                        </tr>
                                    ) : logs.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="py-10 text-center text-slate-400">لا توجد حركات مطابقة للفلاتر</td>
                                        </tr>
                                    ) : (
                                        logs.map(log => {
                                            const { changes } = parseDetails(log.details)
                                            return (
                                                <tr
                                                    key={log.id}
                                                    className={`hover:bg-slate-50 transition-colors ${
                                                        log.severity === 'CRITICAL'
                                                            ? 'bg-rose-50/30'
                                                            : log.severity === 'WARNING'
                                                            ? 'bg-amber-50/20'
                                                            : ''
                                                    }`}
                                                >
                                                    <td className="py-2 px-3 font-mono text-[10.5px] text-slate-500 whitespace-nowrap">
                                                        {new Date(log.createdAt).toLocaleString('ar-EG')}
                                                    </td>
                                                    <td className="py-2 px-3 text-center">{renderSeverityBadge(log.severity)}</td>
                                                    <td className="py-2 px-3">
                                                        <span className="inline-block bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-md text-[10.5px] font-bold">
                                                            {ACTION_LABELS[log.action] || log.action}
                                                        </span>
                                                    </td>
                                                    <td className="py-2 px-3">
                                                        <div className="font-bold text-slate-900 flex items-center gap-1">
                                                            <User size={11} className="text-slate-400" />
                                                            {log.username || 'النظام'}
                                                        </div>
                                                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                                                            <Building2 size={10} />
                                                            {log.branch?.name || '-'}
                                                            {log.userRole ? ` • ${log.userRole}` : ''}
                                                        </div>
                                                    </td>
                                                    <td className="py-2 px-3 text-slate-800 font-bold max-w-md">{log.summary}</td>
                                                    <td className="py-2 px-3 text-center">
                                                        {log.details ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => setInspectLog(log)}
                                                                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                                                    changes.length > 0
                                                                        ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                                                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                                                }`}
                                                            >
                                                                {changes.length > 0 ? (
                                                                    <>
                                                                        <GitCompare className="w-3.5 h-3.5" />
                                                                        {changes.length} فروقات
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <Eye className="w-3.5 h-3.5" />
                                                                        معاينة
                                                                    </>
                                                                )}
                                                            </button>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-300">—</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        ) : (
                            <table className="w-full text-right text-xs">
                                <thead className="sticky top-0 bg-rose-50 border-b border-rose-200 text-rose-900 z-10">
                                    <tr>
                                        <th className="py-2 px-3 font-bold">التاريخ والوقت</th>
                                        <th className="py-2 px-3 font-bold">رقم الإشعار المحاوَل</th>
                                        <th className="py-2 px-3 font-bold">المبلغ والبنك</th>
                                        <th className="py-2 px-3 font-bold">الموظف والفرع</th>
                                        <th className="py-2 px-3 font-bold">الإشعار الأصلي المسجل مسبقاً</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {duplicates.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="py-10 text-center text-slate-400">
                                                لم يتم رصد أي محاولات تكرار إشعارات بنكية — سجل نظيف.
                                            </td>
                                        </tr>
                                    ) : (
                                        duplicates.map(d => (
                                            <tr key={d.id} className="hover:bg-rose-50/30">
                                                <td className="py-2 px-3 font-mono text-[10.5px] text-slate-500">
                                                    {new Date(d.createdAt).toLocaleString('ar-EG')}
                                                </td>
                                                <td className="py-2 px-3 font-mono font-black text-rose-700">
                                                    {d.attemptedRef} <span className="text-[10px] text-slate-500">({d.receiptDate})</span>
                                                </td>
                                                <td className="py-2 px-3">
                                                    <div className="font-mono font-black">{Number(d.attemptedAmount || 0).toLocaleString()} ج.س</div>
                                                    <div className="text-[10px] text-slate-500">{d.attemptedBank}</div>
                                                </td>
                                                <td className="py-2 px-3 font-bold">
                                                    <div>{d.username || '-'}</div>
                                                    <div className="text-[10px] text-slate-500">{d.branch?.name || '-'}</div>
                                                </td>
                                                <td className="py-2 px-3 text-[11px] text-slate-700">
                                                    العميل: <strong>{d.originalCustomer || '-'}</strong> • الفرع: {d.originalBranchName || '-'} • المبلغ: {Number(d.originalAmount || 0).toLocaleString()} ج.س
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>

            {/* Before / After Sovereign Audit Diff Modal */}
            {inspectLog && inspectedData && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-3">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
                        <div className="shrink-0 px-4 py-2.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                            <div className="flex items-center gap-2">
                                <GitCompare className="w-4 h-4 text-indigo-600" />
                                <h2 className="text-sm font-black text-slate-900">
                                    تقرير فروقات التدقيق — {ACTION_LABELS[inspectLog.action] || inspectLog.action}
                                </h2>
                            </div>
                            <button onClick={() => setInspectLog(null)} className="p-1 rounded-lg hover:bg-slate-200">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
                            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <div className="font-black text-slate-900">{inspectLog.summary}</div>
                                    <div className="text-[10.5px] text-slate-500 mt-0.5">
                                        المنفّذ: <strong>{inspectLog.username || 'النظام'}</strong> • الفرع: {inspectLog.branch?.name || '-'} • التوقيت: {new Date(inspectLog.createdAt).toLocaleString('ar-EG')}
                                    </div>
                                </div>
                                {renderSeverityBadge(inspectLog.severity)}
                            </div>

                            {inspectedData.changes.length > 0 && (
                                <div className="border border-indigo-200 rounded-xl overflow-hidden">
                                    <div className="px-3 py-1.5 bg-indigo-50 text-indigo-950 font-black text-[11px] flex items-center justify-between">
                                        <span>مقارنة الحقول المتغيرة (قبل التعديل ← بعد التعديل)</span>
                                        <span>{inspectedData.changes.length} تغييرات</span>
                                    </div>
                                    <table className="w-full text-right text-xs">
                                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                            <tr>
                                                <th className="py-1.5 px-3 font-bold">الحقل / الصلاحية</th>
                                                <th className="py-1.5 px-3 font-bold">القيمة السابقة (قبل)</th>
                                                <th className="py-1.5 px-3 font-bold">القيمة الجديدة (بعد)</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {inspectedData.changes.map((c, idx) => (
                                                <tr key={idx}>
                                                    <td className="py-1.5 px-3 font-bold text-slate-800">
                                                        {FIELD_ARABIC_LABELS[c.field] || c.field}
                                                    </td>
                                                    <td className="py-1.5 px-3 bg-rose-50/60 text-rose-800 font-bold">
                                                        {formatDiffVal(c.before)}
                                                    </td>
                                                    <td className="py-1.5 px-3 bg-emerald-50/60 text-emerald-800 font-bold">
                                                        {formatDiffVal(c.after)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            <div>
                                <div className="text-[11px] font-bold text-slate-500 mb-1">البيانات الفنية الكاملة (JSON Audit Payload):</div>
                                <pre
                                    dir="ltr"
                                    className="p-3 rounded-xl bg-slate-900 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-56"
                                >
                                    {typeof inspectedData.parsed === 'string'
                                        ? inspectedData.parsed
                                        : JSON.stringify(inspectedData.parsed, null, 2)}
                                </pre>
                            </div>
                        </div>

                        <div className="shrink-0 px-4 py-2 border-t border-slate-100 bg-slate-50 flex justify-end">
                            <Button size="sm" variant="secondary" onClick={() => setInspectLog(null)}>إغلاق</Button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    )
}
