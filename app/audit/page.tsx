'use client'

import { useState, useEffect, useMemo } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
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
    Calendar,
    ChevronDown,
    ChevronUp,
    Copy
} from 'lucide-react'
import { downloadExcelCsv } from '@/lib/csvExport'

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
    CREATE_USER: 'إضافة مستخدم',
    UPDATE_USER: 'تعديل صلاحيات مستخدم',
    DELETE_USER: 'حذف مستخدم',
    CHEQUE_CREATE: 'تسجيل شيك',
    CHEQUE_STATUS_CHANGE: 'تحديث حالة شيك',
    DUPLICATE_RECEIPT_BLOCKED: 'منع إشعار بنكي مكرر'
}

export default function AuditLogPage() {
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
    const [actionFilter, setActionFilter] = useState('ALL')
    const [startDate, setStartDate] = useState('')
    const [endDate, setEndDate] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [expandedId, setExpandedId] = useState<number | null>(null)

    const loadAudit = async () => {
        setLoading(true)
        try {
            const params = new URLSearchParams()
            if (branchFilter !== 'ALL') params.set('branchId', branchFilter)
            if (severityFilter !== 'ALL') params.set('severity', severityFilter)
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
    }, [branchFilter, severityFilter, actionFilter, startDate, endDate])

    const handleExportExcel = () => {
        const headers = ['التاريخ والوقت', 'الخطورة', 'الإجراء', 'الفرع', 'المستخدم', 'الدور', 'الملخص']
        const rows = logs.map(l => [
            new Date(l.createdAt).toLocaleString('ar-EG'),
            l.severity,
            ACTION_LABELS[l.action] || l.action,
            l.branch?.name || '-',
            l.username || '-',
            l.userRole || '-',
            l.summary
        ])
        downloadExcelCsv(`سجل-الرقابة-والتدقيق-${new Date().toISOString().slice(0, 10)}.csv`, headers, rows)
    }

    const renderSeverityBadge = (sev: string) => {
        if (sev === 'CRITICAL') {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                    <ShieldAlert size={12} /> حرج
                </span>
            )
        }
        if (sev === 'WARNING') {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 border border-amber-300">
                    <AlertTriangle size={12} /> تنبيه
                </span>
            )
        }
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-slate-100 text-slate-700 border border-slate-200">
                <Info size={12} /> عادي
            </span>
        )
    }

    if (forbidden) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="container mx-auto p-8 max-w-xl text-center">
                    <Card className="p-8 rounded-xl space-y-3">
                        <ShieldAlert className="mx-auto text-rose-600" size={48} />
                        <h1 className="text-xl font-black text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-sm text-slate-500 font-bold">
                            صفحة سجل الرقابة والتدقيق مخصصة لمدير النظام والمصرّح لهم فقط.
                        </p>
                    </Card>
                </div>
            </main>
        )
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-16 font-sans">
            <Navbar />
            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-7xl space-y-3 animate-fade-in">
                {/* Unified Slim Header */}
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                            <ShieldCheck className="text-blue-700" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                سجل الرقابة والتدقيق الأمني
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                مراقبة فورية للحركات المالية والمخزنية وتعديلات الفواتير ومحاولات تكرار الإشعارات
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            onClick={handleExportExcel}
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 font-bold text-xs flex items-center gap-1.5"
                        >
                            <Download size={14} />
                            <span>تصدير Excel</span>
                        </Button>
                        <Button
                            onClick={loadAudit}
                            variant="secondary"
                            size="sm"
                            className="h-8 px-3 rounded-lg font-bold text-xs flex items-center gap-1.5"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                            <span>تحديث</span>
                        </Button>
                    </div>
                </div>

                {/* Compact KPIs */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <Card className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs">
                        <span className="text-[11px] font-bold text-slate-500 block">إجمالي الحركات المعروضة</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-slate-900 mt-0.5 block">{(summary.totalLogs || 0).toLocaleString()}</span>
                    </Card>
                    <Card className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 shadow-2xs">
                        <span className="text-[11px] font-bold text-rose-700 block">حركات حرجة (حذف / عجز)</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-rose-900 mt-0.5 block">{(summary.criticalCount || 0).toLocaleString()}</span>
                    </Card>
                    <Card className="p-3 rounded-xl border border-amber-200 bg-amber-50/40 shadow-2xs">
                        <span className="text-[11px] font-bold text-amber-800 block">تنبيهات وتعديلات حساسة</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-amber-900 mt-0.5 block">{(summary.warningCount || 0).toLocaleString()}</span>
                    </Card>
                    <Card className="p-3 rounded-xl border border-purple-200 bg-purple-50/40 shadow-2xs">
                        <span className="text-[11px] font-bold text-purple-800 block">محاولات تكرار إشعار بنكي</span>
                        <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-purple-900 mt-0.5 block">{(summary.duplicateAttemptsCount || 0).toLocaleString()}</span>
                    </Card>
                </div>

                {/* Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setActiveTab('LOGS')}
                        className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-all ${
                            activeTab === 'LOGS'
                                ? 'bg-blue-700 text-white shadow-2xs'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                        سجل حركات النظام ({logs.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('DUPLICATES')}
                        className={`h-8 px-3.5 rounded-lg text-xs font-bold transition-all ${
                            activeTab === 'DUPLICATES'
                                ? 'bg-rose-600 text-white shadow-2xs'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                        }`}
                    >
                        محاولات الإشعارات المكررة ({duplicates.length})
                    </button>
                </div>

                {/* Filters */}
                {activeTab === 'LOGS' && (
                    <Card className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                            <div className="lg:col-span-2 flex items-center gap-1.5">
                                <Input
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && loadAudit()}
                                    placeholder="بحث بالمستخدم أو رقم الفاتورة أو الملخص..."
                                    className="h-10 text-xs font-bold"
                                />
                                <Button onClick={loadAudit} className="h-10 px-3 bg-indigo-600 text-white rounded-xl">
                                    <Search size={15} />
                                </Button>
                            </div>
                            <select
                                value={branchFilter}
                                onChange={(e) => setBranchFilter(e.target.value)}
                                className="h-10 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white outline-none"
                            >
                                <option value="ALL">كل الفروع</option>
                                {branches.map(b => (
                                    <option key={b.id} value={b.id}>{b.name}</option>
                                ))}
                            </select>
                            <select
                                value={severityFilter}
                                onChange={(e) => setSeverityFilter(e.target.value)}
                                className="h-10 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white outline-none"
                            >
                                <option value="ALL">كل المستويات</option>
                                <option value="CRITICAL">حرج فقط (CRITICAL)</option>
                                <option value="WARNING">تنبيه فقط (WARNING)</option>
                                <option value="INFO">عادي (INFO)</option>
                            </select>
                            <select
                                value={actionFilter}
                                onChange={(e) => setActionFilter(e.target.value)}
                                className="h-10 border border-slate-300 rounded-xl px-2.5 text-xs font-bold bg-white outline-none"
                            >
                                <option value="ALL">كل أنواع العمليات</option>
                                {actions.map(act => (
                                    <option key={act} value={act}>{ACTION_LABELS[act] || act}</option>
                                ))}
                            </select>
                            <div className="flex items-center gap-1">
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    className="w-1/2 h-10 border border-slate-300 rounded-xl px-1.5 text-[11px] font-mono bg-white"
                                    title="من تاريخ"
                                />
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    className="w-1/2 h-10 border border-slate-300 rounded-xl px-1.5 text-[11px] font-mono bg-white"
                                    title="إلى تاريخ"
                                />
                            </div>
                        </div>
                    </Card>
                )}

                {/* Logs Table */}
                {activeTab === 'LOGS' ? (
                    <Card className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-black">
                                        <th className="p-3">التاريخ والوقت</th>
                                        <th className="p-3 text-center">المستوى</th>
                                        <th className="p-3">العملية</th>
                                        <th className="p-3">الفرع والمستخدم</th>
                                        <th className="p-3">التفاصيل / الملخص</th>
                                        <th className="p-3 text-center w-16">بيانات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {loading ? (
                                        <tr>
                                            <td colSpan={6} className="p-10 text-center text-slate-400">جاري تحميل السجل...</td>
                                        </tr>
                                    ) : logs.length === 0 ? (
                                        <tr>
                                            <td colSpan={6} className="p-10 text-center text-slate-400">لا توجد حركات مطابقة للبحث</td>
                                        </tr>
                                    ) : (
                                        logs.map(log => {
                                            const isExp = expandedId === log.id
                                            return (
                                                <>
                                                    <tr
                                                        key={log.id}
                                                        className={`hover:bg-slate-50 ${
                                                            log.severity === 'CRITICAL'
                                                                ? 'bg-rose-50/30'
                                                                : log.severity === 'WARNING'
                                                                ? 'bg-amber-50/20'
                                                                : ''
                                                        }`}
                                                    >
                                                        <td className="p-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                                            {new Date(log.createdAt).toLocaleString('ar-EG')}
                                                        </td>
                                                        <td className="p-3 text-center">{renderSeverityBadge(log.severity)}</td>
                                                        <td className="p-3">
                                                            <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-lg text-[11px] font-black">
                                                                {ACTION_LABELS[log.action] || log.action}
                                                            </span>
                                                        </td>
                                                        <td className="p-3">
                                                            <div className="flex items-center gap-1 text-slate-900">
                                                                <User size={12} className="text-slate-400" />
                                                                <span>{log.username || 'النظام'}</span>
                                                            </div>
                                                            <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                                                <Building2 size={11} />
                                                                <span>{log.branch?.name || '-'}</span>
                                                                {log.userRole && <span>({log.userRole})</span>}
                                                            </div>
                                                        </td>
                                                        <td className="p-3 text-slate-800 leading-relaxed max-w-md">{log.summary}</td>
                                                        <td className="p-3 text-center">
                                                            {log.details && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedId(isExp ? null : log.id)}
                                                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                                    title="عرض التفاصيل الفنية"
                                                                >
                                                                    {isExp ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {isExp && log.details && (
                                                        <tr key={`det-${log.id}`} className="bg-slate-900 text-emerald-300">
                                                            <td colSpan={6} className="p-3">
                                                                <pre className="text-[11px] font-mono overflow-x-auto whitespace-pre-wrap" dir="ltr">
                                                                    {(() => {
                                                                        try {
                                                                            return JSON.stringify(JSON.parse(log.details), null, 2)
                                                                        } catch {
                                                                            return log.details
                                                                        }
                                                                    })()}
                                                                </pre>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                ) : (
                    <Card className="rounded-2xl overflow-hidden border border-rose-200 bg-white">
                        <div className="overflow-x-auto">
                            <table className="w-full text-right border-collapse text-xs">
                                <thead>
                                    <tr className="bg-rose-50 border-b border-rose-200 text-rose-900 font-black">
                                        <th className="p-3">التاريخ والوقت</th>
                                        <th className="p-3">رقم الإشعار المحاوَل</th>
                                        <th className="p-3">المبلغ والبنك</th>
                                        <th className="p-3">الموظف والفرع</th>
                                        <th className="p-3">بيانات الإشعار الأصلي المسجل سابقاً</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-bold text-slate-800">
                                    {duplicates.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="p-10 text-center text-slate-400">
                                                لم يتم تسجيل أي محاولات تكرار إشعارات بنكية 
                                            </td>
                                        </tr>
                                    ) : (
                                        duplicates.map(d => (
                                            <tr key={d.id} className="hover:bg-rose-50/30">
                                                <td className="p-3 font-mono text-[11px] text-slate-500">
                                                    {new Date(d.createdAt).toLocaleString('ar-EG')}
                                                </td>
                                                <td className="p-3 font-mono font-black text-rose-700">
                                                    {d.attemptedRef} <span className="text-[10px] text-slate-500">({d.receiptDate})</span>
                                                </td>
                                                <td className="p-3">
                                                    <div className="font-mono font-black">{Number(d.attemptedAmount || 0).toLocaleString()} ج.س</div>
                                                    <div className="text-[10px] text-slate-500">{d.attemptedBank}</div>
                                                </td>
                                                <td className="p-3">
                                                    <div>{d.username || '-'}</div>
                                                    <div className="text-[10px] text-slate-500">{d.branch?.name || '-'}</div>
                                                </td>
                                                <td className="p-3 text-[11px] text-slate-700">
                                                    العميل: <strong>{d.originalCustomer || '-'}</strong> | الفرع: {d.originalBranchName || '-'} | المبلغ: {Number(d.originalAmount || 0).toLocaleString()} ج.س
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
        </main>
    )
}
