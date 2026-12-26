'use client'

import { useEffect, useMemo, useState } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { downloadExcelCsv } from '@/lib/csvExport'
import {
    BookOpen,
    Scale,
    FileSpreadsheet,
    Building2,
    Lock,
    Unlock,
    RefreshCw,
    Plus,
    Printer,
    Download,
    RotateCcw,
    CheckCircle2,
    AlertTriangle,
    Search,
    Layers,
    X,
    Eye,
    Sparkles
} from 'lucide-react'

type ActiveTab = 'TRIAL_BALANCE' | 'STATEMENTS' | 'JOURNALS' | 'COST_CENTERS' | 'ACCOUNTS' | 'PERIODS'

const SOURCE_LABELS: Record<string, { label: string; badge: string }> = {
    SALE: { label: 'فاتورة مبيعات', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    SALE_PAYMENT: { label: 'تحصيل قسط', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    SALE_RETURN: { label: 'مرتجع مبيعات', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    PURCHASE: { label: 'فاتورة مشتريات', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    EXPENSE: { label: 'منصرف تشغيلي', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
    CUSTOMER_DEPOSIT: { label: 'إيداع عميل', badge: 'bg-teal-50 text-teal-800 border-teal-200' },
    SUPPLIER_DEPOSIT: { label: 'توريد مورد', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    TREASURY_TRANSFER: { label: 'تحويل خزنة', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
    SCRAP_SALE: { label: 'بيع إسكراب', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
    EMPLOYEE_LOAN: { label: 'قرض موظف', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    EMPLOYEE_LOAN_REPAYMENT: { label: 'قسط قرض موظف', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    MANUAL: { label: 'قيد يدوي', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
    OPENING_BALANCE: { label: 'قيد افتتاحي', badge: 'bg-slate-100 text-slate-900 border-slate-300' },
    REVERSAL: { label: 'قيد عكسي', badge: 'bg-rose-100 text-rose-900 border-rose-300' }
}

const ACCOUNT_TYPE_LABELS: Record<string, { label: string; color: string }> = {
    ASSET: { label: 'أصول', color: 'bg-blue-50 text-blue-800 border-blue-200' },
    LIABILITY: { label: 'التزامات', color: 'bg-amber-50 text-amber-800 border-amber-200' },
    EQUITY: { label: 'حقوق ملكية', color: 'bg-purple-50 text-purple-800 border-purple-200' },
    REVENUE: { label: 'إيرادات', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    EXPENSE: { label: 'تكاليف ومصروفات', color: 'bg-rose-50 text-rose-800 border-rose-200' }
}

function fmt(n: number | undefined | null) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function AccountingCenterPage() {
    const [activeTab, setActiveTab] = useState<ActiveTab>('TRIAL_BALANCE')
    const [loading, setLoading] = useState(true)
    const [syncing, setSyncing] = useState(false)
    const [forbidden, setForbidden] = useState(false)
    const [currentUser, setCurrentUser] = useState<any>(null)

    // Global filters
    const [branchId, setBranchId] = useState<string>('ALL')
    const [periodKey, setPeriodKey] = useState<string>('ALL')
    const [sourceTypeFilter, setSourceTypeFilter] = useState<string>('ALL')
    const [searchQuery, setSearchQuery] = useState('')

    // Loaded datasets
    const [reports, setReports] = useState<any>(null)
    const [journalsData, setJournalsData] = useState<{ entries: any[]; totalCount: number; totalDebit: number; totalCredit: number }>({
        entries: [],
        totalCount: 0,
        totalDebit: 0,
        totalCredit: 0
    })
    const [accounts, setAccounts] = useState<any[]>([])
    const [periods, setPeriods] = useState<any[]>([])

    // GL Account Ledger Drill-down Modal (SAP FBL3N)
    const [ledgerModal, setLedgerModal] = useState<{ open: boolean; loading: boolean; data: any | null }>({
        open: false,
        loading: false,
        data: null
    })

    // Manual Journal Entry Modal
    const [showManualModal, setShowManualModal] = useState(false)
    const [savingManual, setSavingManual] = useState(false)
    const [manualForm, setManualForm] = useState({
        entryDate: new Date().toISOString().slice(0, 10),
        branchId: '',
        sourceType: 'MANUAL' as 'MANUAL' | 'OPENING_BALANCE',
        sourceRef: '',
        description: '',
        lines: [
            { accountCode: '1110', debit: '', credit: '', memo: '' },
            { accountCode: '3100', debit: '', credit: '', memo: '' }
        ]
    })

    // Create Custom GL Account Modal
    const [showAccountModal, setShowAccountModal] = useState(false)
    const [savingAccount, setSavingAccount] = useState(false)
    const [newAccountForm, setNewAccountForm] = useState({
        code: '',
        name: '',
        nameEn: '',
        type: 'EXPENSE',
        description: ''
    })

    const isAdmin = currentUser?.role === 'ADMIN'

    const loadAll = async (opts?: { bId?: string; pKey?: string; sType?: string; q?: string }) => {
        const b = opts?.bId ?? branchId
        const p = opts?.pKey ?? periodKey
        const st = opts?.sType ?? sourceTypeFilter
        const sq = opts?.q ?? searchQuery

        setLoading(true)
        try {
            const reportParams = new URLSearchParams()
            if (b !== 'ALL') reportParams.set('branchId', b)
            if (p !== 'ALL') reportParams.set('periodKey', p)

            const journalParams = new URLSearchParams(reportParams)
            if (st !== 'ALL') journalParams.set('sourceType', st)
            if (sq.trim()) journalParams.set('search', sq.trim())

            const [meRes, repRes, jRes, accRes, perRes] = await Promise.all([
                fetch('/api/auth/me', { cache: 'no-store' }),
                fetch(`/api/accounting/reports?${reportParams.toString()}`, { cache: 'no-store' }),
                fetch(`/api/accounting/journals?${journalParams.toString()}`, { cache: 'no-store' }),
                fetch(`/api/accounting/accounts?branchId=${b}`, { cache: 'no-store' }),
                fetch('/api/accounting/periods', { cache: 'no-store' })
            ])

            if (repRes.status === 403) {
                setForbidden(true)
                return
            }

            if (meRes.ok) {
                const me = await meRes.json()
                setCurrentUser(me)
                if (!manualForm.branchId && me?.activeBranchId) {
                    setManualForm(prev => ({ ...prev, branchId: String(me.activeBranchId) }))
                }
            }
            if (repRes.ok) setReports(await repRes.json())
            if (jRes.ok) setJournalsData(await jRes.json())
            if (accRes.ok) setAccounts(await accRes.json())
            if (perRes.ok) setPeriods(await perRes.json())
        } catch (err) {
            console.error('Failed to load accounting data:', err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadAll()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [branchId, periodKey, sourceTypeFilter])

    const handleSyncHistorical = async () => {
        if (!isAdmin) return
        setSyncing(true)
        try {
            const res = await fetch('/api/accounting/sync', { method: 'POST' })
            const data = await res.json()
            if (res.ok) {
                alert(
                    `اكتملت مزامنة دفتر الأستاذ العام بنجاح!\nتم ترحيل (${data.summary?.totalCreated || 0}) قيد محاسبي جديد من العمليات المسجلة.`
                )
                await loadAll()
            } else {
                alert(data.error || 'فشلت عملية المزامنة')
            }
        } finally {
            setSyncing(false)
        }
    }

    const openAccountLedger = async (accountId: number) => {
        setLedgerModal({ open: true, loading: true, data: null })
        try {
            const params = new URLSearchParams({ accountId: String(accountId) })
            if (branchId !== 'ALL') params.set('branchId', branchId)
            if (periodKey !== 'ALL') params.set('periodKey', periodKey)
            const res = await fetch(`/api/accounting/reports?${params.toString()}`, { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                setLedgerModal({ open: true, loading: false, data })
            } else {
                setLedgerModal({ open: false, loading: false, data: null })
            }
        } catch {
            setLedgerModal({ open: false, loading: false, data: null })
        }
    }

    const handleReverseEntry = async (entry: any) => {
        if (!isAdmin) return
        const reason = prompt(`أدخل سبب عكس القيد المحاسبي #${entry.entryNumber} (${entry.description}):`, 'تصحيح قيد محاسبي')
        if (reason === null) return
        const res = await fetch('/api/accounting/journals', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entryId: entry.id, reason })
        })
        const data = await res.json()
        if (res.ok) {
            alert(`تم عكس القيد #${entry.entryNumber} وإنشاء قيد عكسي #${data.reversal?.entryNumber} بنجاح.`)
            loadAll()
        } else {
            alert(data.error || 'فشل عكس القيد')
        }
    }

    const handleTogglePeriod = async (p: any) => {
        if (!isAdmin) return
        const isClosed = p.status === 'CLOSED'
        const action = isClosed ? 'REOPEN' : 'CLOSE'
        const confirmMsg = isClosed
            ? `هل تريد إعادة فتح الفترة المحاسبية (${p.label}) والسماح بالتعديل فيها؟`
            : `هل تريد إقفال الفترة المحاسبية (${p.label})؟ لن يُسمح بعدها بإضافة أو تعديل أو حذف أي فاتورة أو منصرف خلال هذا الشهر.`
        if (!confirm(confirmMsg)) return

        const res = await fetch('/api/accounting/periods', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ periodKey: p.periodKey, action })
        })
        const data = await res.json()
        if (res.ok) {
            loadAll()
        } else {
            alert(data.error || 'فشل تحديث حالة الفترة')
        }
    }

    const manualTotals = useMemo(() => {
        const debit = manualForm.lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0)
        const credit = manualForm.lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0)
        const diff = Math.round((debit - credit) * 100) / 100
        return { debit, credit, diff, balanced: debit > 0 && Math.abs(diff) <= 0.01 }
    }, [manualForm.lines])

    const handleSaveManualJournal = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!manualTotals.balanced) {
            alert('يجب أن يتساوى إجمالي المدين مع إجمالي الدائن قبل الترحيل!')
            return
        }
        setSavingManual(true)
        try {
            const res = await fetch('/api/accounting/journals', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    entryDate: manualForm.entryDate,
                    branchId: manualForm.branchId ? parseInt(manualForm.branchId, 10) : undefined,
                    sourceType: manualForm.sourceType,
                    sourceRef: manualForm.sourceRef,
                    description: manualForm.description,
                    lines: manualForm.lines
                        .filter(l => (parseFloat(l.debit) || 0) > 0 || (parseFloat(l.credit) || 0) > 0)
                        .map(l => ({
                            accountCode: l.accountCode,
                            debit: parseFloat(l.debit) || 0,
                            credit: parseFloat(l.credit) || 0,
                            memo: l.memo
                        }))
                })
            })
            const data = await res.json()
            if (res.ok) {
                setShowManualModal(false)
                setManualForm(prev => ({
                    ...prev,
                    sourceRef: '',
                    description: '',
                    lines: [
                        { accountCode: '1110', debit: '', credit: '', memo: '' },
                        { accountCode: '3100', debit: '', credit: '', memo: '' }
                    ]
                }))
                await loadAll()
            } else {
                alert(data.error || 'فشل حفظ القيد')
            }
        } finally {
            setSavingManual(false)
        }
    }

    const handleCreateAccount = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingAccount(true)
        try {
            const res = await fetch('/api/accounting/accounts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newAccountForm)
            })
            const data = await res.json()
            if (res.ok) {
                setShowAccountModal(false)
                setNewAccountForm({ code: '', name: '', nameEn: '', type: 'EXPENSE', description: '' })
                await loadAll()
            } else {
                alert(data.error || 'فشل إضافة الحساب')
            }
        } finally {
            setSavingAccount(false)
        }
    }

    const handleExportExcel = () => {
        if (activeTab === 'TRIAL_BALANCE' && reports?.trialBalance) {
            downloadExcelCsv(
                `ميزان-المراجعة-${periodKey}.csv`,
                ['رمز الحساب', 'اسم الحساب', 'التصنيف', 'إجمالي المدين', 'إجمالي الدائن', 'رصيد مدين', 'رصيد دائن'],
                reports.trialBalance.map((r: any) => [
                    r.code,
                    r.name,
                    ACCOUNT_TYPE_LABELS[r.type]?.label || r.type,
                    r.totalDebit,
                    r.totalCredit,
                    r.closingDebit,
                    r.closingCredit
                ])
            )
            return
        }
        if (activeTab === 'COST_CENTERS' && reports?.costCenters) {
            downloadExcelCsv(
                `مراكز-التكلفة-الفروع-${periodKey}.csv`,
                ['الفرع', 'صافي الإيرادات', 'تكلفة المبيعات', 'مجمل الربح', 'المرتبات', 'العتالة والترحيل', 'مصروفات أخرى', 'صافي الربح', 'الهامش %'],
                reports.costCenters.map((c: any) => [
                    c.branchName,
                    c.netRevenue,
                    c.cogs,
                    c.grossProfit,
                    c.payroll,
                    c.logistics,
                    c.otherOpex,
                    c.netProfit,
                    c.marginPct
                ])
            )
            return
        }
        downloadExcelCsv(
            `دفتر-اليومية-${periodKey}.csv`,
            ['رقم القيد', 'التاريخ', 'الفترة', 'المصدر', 'المرجع', 'البيان', 'الفرع', 'مدين', 'دائن', 'الحالة'],
            journalsData.entries.map((j: any) => [
                j.entryNumber,
                new Date(j.entryDate).toLocaleDateString('en-GB'),
                j.periodKey,
                SOURCE_LABELS[j.sourceType]?.label || j.sourceType,
                j.sourceRef || '-',
                j.description,
                j.branch?.name || '-',
                j.totalDebit,
                j.totalCredit,
                j.status === 'REVERSED' ? 'معكوس' : 'مرحّل'
            ])
        )
    }

    if (forbidden) {
        return (
            <main className="min-h-screen bg-[#f6f8fa]">
                <Navbar />
                <div className="container mx-auto px-4 py-12 max-w-lg text-center">
                    <Card className="p-6 rounded-xl space-y-2 border border-slate-200 bg-white">
                        <Lock className="mx-auto text-rose-600" size={36} />
                        <h1 className="text-lg font-extrabold text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-xs font-medium text-slate-500">
                            مركز المحاسبة العامة والقوائم المالية مخصص لمدير النظام والمخوّلين بالاطلاع على الأرباح والرقابة.
                        </p>
                    </Card>
                </div>
            </main>
        )
    }

    const tbTotals = reports?.tbTotals
    const pl = reports?.incomeStatement
    const bs = reports?.balanceSheet
    const closedPeriodsCount = periods.filter(p => p.status === 'CLOSED').length

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-12 font-sans print:bg-white">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto px-3 sm:px-5 py-3 max-w-7xl space-y-3">
                {/* Unified Slim Header */}
                <div className="bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap justify-between items-center gap-3 print:hidden">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-8 w-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                            <BookOpen className="text-blue-700" size={17} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate">
                                المحاسبة العامة ودفتر الأستاذ الموحد
                            </h1>
                            <p className="text-[11px] font-medium text-slate-500">
                                القيد المزدوج التلقائي · ميزان المراجعة · قائمة الدخل والميزانية · مراكز التكلفة · إغلاق الفترات
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isAdmin && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleSyncHistorical}
                                disabled={syncing}
                                className="h-8 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-300 font-bold text-xs flex items-center gap-1.5"
                                title="ترحيل تلقائي للعمليات التاريخية غير المرحلة في دفتر الأستاذ"
                            >
                                <Sparkles size={14} className={syncing ? 'animate-spin' : ''} />
                                <span>{syncing ? 'جاري الترحيل...' : 'مزامنة القيود التاريخية'}</span>
                            </Button>
                        )}
                        {isAdmin && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setShowManualModal(true)}
                                className="h-8 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center gap-1.5"
                            >
                                <Plus size={14} />
                                <span>قيد يومية يدوي</span>
                            </Button>
                        )}
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleExportExcel}
                            className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300 font-bold text-xs flex items-center gap-1.5"
                        >
                            <Download size={14} />
                            <span>Excel</span>
                        </Button>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => window.print()}
                            className="h-8 px-3 rounded-lg font-bold text-xs flex items-center gap-1.5"
                        >
                            <Printer size={14} />
                            <span>طباعة A4</span>
                        </Button>
                    </div>
                </div>

                {/* Print Header */}
                <div className="hidden print:block text-center border-b-2 border-slate-800 pb-3 mb-4">
                    <h2 className="text-xl font-black text-slate-900">القوائم المالية ودفتر الأستاذ الموحد</h2>
                    <p className="text-xs font-bold text-slate-600 mt-1">
                        الفترة: {periodKey === 'ALL' ? 'جميع الفترات' : periodKey} · الفرع:{' '}
                        {branchId === 'ALL'
                            ? 'جميع الفروع'
                            : reports?.branches?.find((b: any) => String(b.id) === branchId)?.name || branchId}
                    </p>
                </div>

                {/* Compact Executive KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <Card className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-500">توازن ميزان المراجعة</span>
                            {tbTotals?.isBalanced !== false ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    <CheckCircle2 size={11} /> متوازن
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                                    <AlertTriangle size={11} /> فرق
                                </span>
                            )}
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-slate-900 mt-0.5">
                            {fmt(tbTotals?.totalDebit)} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400">
                            {reports?.totalEntriesCount || 0} قيد محاسبي مرحّل
                        </span>
                    </Card>

                    <Card className="p-3 rounded-xl border border-blue-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-blue-700">صافي الإيرادات (P&amp;L)</span>
                            <FileSpreadsheet size={15} className="text-blue-600" />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-blue-950 mt-0.5">
                            {fmt(pl?.netRevenue)} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">
                            مرتجعات: {fmt(pl?.salesReturns)} · إسكراب/صرف: {fmt(pl?.otherRevenue)}
                        </span>
                    </Card>

                    <Card className="p-3 rounded-xl border border-emerald-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-emerald-700">صافي الربح المحاسبي</span>
                            <Scale size={15} className="text-emerald-600" />
                        </div>
                        <div
                            className={`text-lg sm:text-xl font-black font-mono tabular-nums mt-0.5 ${
                                (pl?.netIncome || 0) >= 0 ? 'text-emerald-800' : 'text-rose-700'
                            }`}
                        >
                            {fmt(pl?.netIncome)} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-700/80">
                            مجمل الربح: {fmt(pl?.grossProfit)} · هامش {pl?.netMarginPct || 0}%
                        </span>
                    </Card>

                    <Card className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-600">إجمالي الأصول / الفترات</span>
                            <Lock size={14} className="text-slate-500" />
                        </div>
                        <div className="text-lg sm:text-xl font-black font-mono tabular-nums text-slate-900 mt-0.5">
                            {fmt(bs?.totalAssets)} <span className="text-[11px] font-sans font-bold text-slate-400">ج.س</span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-500">
                            {closedPeriodsCount} فترة مقفلة · {accounts.length} حساب بالشجرة
                        </span>
                    </Card>
                </div>

                {/* Filter & Tabs Strip */}
                <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-2xs space-y-2.5 print:hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    { id: 'TRIAL_BALANCE', label: 'ميزان المراجعة', icon: Scale },
                                    { id: 'STATEMENTS', label: 'قائمة الدخل والميزانية', icon: FileSpreadsheet },
                                    { id: 'JOURNALS', label: `دفتر اليومية (${journalsData.totalCount})`, icon: BookOpen },
                                    { id: 'COST_CENTERS', label: 'مراكز التكلفة (الفروع)', icon: Building2 },
                                    { id: 'ACCOUNTS', label: 'شجرة الحسابات', icon: Layers },
                                    { id: 'PERIODS', label: 'إغلاق الفترات', icon: Lock }
                                ] as const
                            ).map(t => {
                                const Icon = t.icon
                                const active = activeTab === t.id
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setActiveTab(t.id)}
                                        className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                                            active
                                                ? 'bg-blue-700 text-white shadow-2xs'
                                                : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                                        }`}
                                    >
                                        <Icon size={13} />
                                        <span>{t.label}</span>
                                    </button>
                                )
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                value={periodKey}
                                onChange={e => setPeriodKey(e.target.value)}
                                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل الفترات المالية</option>
                                {periods.map(p => (
                                    <option key={p.periodKey} value={p.periodKey}>
                                        {p.label} ({p.periodKey}){p.status === 'CLOSED' ? ' — مقفلة' : ''}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={branchId}
                                onChange={e => setBranchId(e.target.value)}
                                className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل الفروع (موحد)</option>
                                {(reports?.branches || []).map((b: any) => (
                                    <option key={b.id} value={String(b.id)}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>

                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => loadAll()}
                                className="h-8 px-2.5 rounded-lg text-xs font-bold"
                                title="تحديث الأرقام"
                            >
                                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                            </Button>
                        </div>
                    </div>

                    {activeTab === 'JOURNALS' && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                            <div className="relative flex-1 min-w-[220px]">
                                <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && loadAll()}
                                    placeholder="ابحث برقم القيد أو البيان أو المرجع (مثل: فاتورة #10)..."
                                    className="w-full h-8 pr-8 pl-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-blue-500"
                                />
                            </div>
                            <select
                                value={sourceTypeFilter}
                                onChange={e => setSourceTypeFilter(e.target.value)}
                                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none"
                            >
                                <option value="ALL">كل أنواع القيود</option>
                                {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                                    <option key={k} value={k}>
                                        {v.label}
                                    </option>
                                ))}
                            </select>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => loadAll()}
                                className="h-8 px-3 rounded-lg text-xs font-bold"
                            >
                                بحث
                            </Button>
                        </div>
                    )}
                </div>

                {/* Empty State Helper if no journals yet */}
                {!loading && (reports?.totalEntriesCount || 0) === 0 && activeTab !== 'ACCOUNTS' && activeTab !== 'PERIODS' && (
                    <Card className="p-6 rounded-xl border border-blue-200 bg-blue-50/40 text-center space-y-2.5">
                        <Sparkles className="mx-auto text-blue-700" size={28} />
                        <h3 className="text-sm font-extrabold text-slate-900">دفتر الأستاذ العام جاهز للمزامنة الأولى</h3>
                        <p className="text-xs font-medium text-slate-600 max-w-xl mx-auto">
                            جميع الفواتير والمنصرفات والتحويلات الجديدة تُرحّل تلقائياً من الآن فصاعداً. لترحيل العمليات المسجلة مسبقاً وبناء ميزان المراجعة فوراً، اضغط على زر المزامنة.
                        </p>
                        {isAdmin && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleSyncHistorical}
                                disabled={syncing}
                                className="h-8 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs"
                            >
                                {syncing ? 'جاري الترحيل...' : 'مزامنة وترحيل العمليات التاريخية الآن'}
                            </Button>
                        )}
                    </Card>
                )}

                {/* TAB 1: TRIAL BALANCE */}
                {activeTab === 'TRIAL_BALANCE' && (
                    <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-slate-800">
                                ميزان المراجعة بالمجاميع والأرصدة (Trial Balance)
                            </span>
                            <span className="text-[11px] font-bold text-slate-500">
                                اضغط على أي حساب لعرض كشف حركة الأستاذ التفصيلي
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                        <th className="py-2.5 px-3">الرمز</th>
                                        <th className="py-2.5 px-3">اسم الحساب</th>
                                        <th className="py-2.5 px-3">التصنيف</th>
                                        <th className="py-2.5 px-3 text-left">مجموع مدين</th>
                                        <th className="py-2.5 px-3 text-left">مجموع دائن</th>
                                        <th className="py-2.5 px-3 text-left">رصيد مدين</th>
                                        <th className="py-2.5 px-3 text-left">رصيد دائن</th>
                                        <th className="py-2.5 px-3 text-center print:hidden">الأستاذ</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(reports?.trialBalance || []).map((row: any) => (
                                        <tr key={row.id} className="hover:bg-blue-50/30 transition-colors">
                                            <td className="py-2 px-3 font-mono font-bold text-blue-800">{row.code}</td>
                                            <td className="py-2 px-3">
                                                <div className="font-bold text-slate-900">{row.name}</div>
                                                {row.nameEn && <div className="text-[10px] text-slate-400 font-medium">{row.nameEn}</div>}
                                            </td>
                                            <td className="py-2 px-3">
                                                <span
                                                    className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${
                                                        ACCOUNT_TYPE_LABELS[row.type]?.color || 'bg-slate-100 text-slate-700 border-slate-200'
                                                    }`}
                                                >
                                                    {ACCOUNT_TYPE_LABELS[row.type]?.label || row.type}
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono tabular-nums font-bold text-slate-800">
                                                {row.totalDebit > 0 ? fmt(row.totalDebit) : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono tabular-nums font-bold text-slate-800">
                                                {row.totalCredit > 0 ? fmt(row.totalCredit) : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono tabular-nums font-extrabold text-blue-900 bg-blue-50/20">
                                                {row.closingDebit > 0 ? fmt(row.closingDebit) : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono tabular-nums font-extrabold text-emerald-900 bg-emerald-50/20">
                                                {row.closingCredit > 0 ? fmt(row.closingCredit) : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-center print:hidden">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openAccountLedger(row.id)}
                                                    className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border-blue-300 text-[11px] font-bold"
                                                >
                                                    <Eye size={12} />
                                                    <span>الحركة ({row.lineCount})</span>
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                {(reports?.trialBalance?.length || 0) > 0 && (
                                    <tfoot>
                                        <tr className="bg-slate-900 text-white font-extrabold">
                                            <td colSpan={3} className="py-2.5 px-3">
                                                الإجمالي الكلي لميزان المراجعة
                                            </td>
                                            <td className="py-2.5 px-3 text-left font-mono tabular-nums">{fmt(tbTotals?.totalDebit)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono tabular-nums">{fmt(tbTotals?.totalCredit)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono tabular-nums text-blue-200">{fmt(tbTotals?.closingDebit)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono tabular-nums text-emerald-200">{fmt(tbTotals?.closingCredit)}</td>
                                            <td className="py-2.5 px-3 print:hidden"></td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </Card>
                )}

                {/* TAB 2: INCOME STATEMENT (P&L) & BALANCE SHEET */}
                {activeTab === 'STATEMENTS' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {/* Income Statement (P&L) */}
                        <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-slate-200 bg-emerald-50/50 flex items-center justify-between">
                                <h2 className="text-xs font-extrabold text-emerald-950">قائمة الدخل والأرباح والخسائر (Income Statement)</h2>
                                <span className="text-[11px] font-bold text-emerald-800 font-mono">هامش صافي {pl?.netMarginPct || 0}%</span>
                            </div>
                            <div className="p-4 space-y-3 text-xs">
                                <div className="space-y-1.5">
                                    <div className="font-extrabold text-slate-700 border-b border-slate-100 pb-1">الإيرادات</div>
                                    <div className="flex justify-between">
                                        <span className="text-slate-600">إيرادات المبيعات (4100)</span>
                                        <span className="font-mono font-bold text-slate-900">{fmt(pl?.grossSalesRevenue)} ج.س</span>
                                    </div>
                                    {(pl?.salesReturns || 0) > 0 && (
                                        <div className="flex justify-between text-rose-700">
                                            <span>يُخصم: مرتجعات المبيعات (4110)</span>
                                            <span className="font-mono font-bold">({fmt(pl?.salesReturns)}) ج.س</span>
                                        </div>
                                    )}
                                    {(pl?.otherRevenue || 0) > 0 && (
                                        <div className="flex justify-between text-emerald-700">
                                            <span>إيرادات إسكراب وفروقات صرف محققة</span>
                                            <span className="font-mono font-bold">{fmt(pl?.otherRevenue)} ج.س</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-extrabold text-slate-900">
                                        <span>صافي الإيرادات</span>
                                        <span className="font-mono">{fmt(pl?.netRevenue)} ج.س</span>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex justify-between text-amber-900">
                                        <span className="font-bold">يُخصم: تكلفة البضاعة المباعة (5100 COGS)</span>
                                        <span className="font-mono font-bold">({fmt(pl?.totalCOGS)}) ج.س</span>
                                    </div>
                                    <div className="flex justify-between p-2 rounded-lg bg-blue-50/70 border border-blue-200 font-extrabold text-blue-950">
                                        <span>مجمل الربح (Gross Profit — {pl?.grossMarginPct || 0}%)</span>
                                        <span className="font-mono">{fmt(pl?.grossProfit)} ج.س</span>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="font-extrabold text-slate-700 border-b border-slate-100 pb-1">المصروفات التشغيلية والإدارية</div>
                                    {(pl?.opexRows || []).length === 0 ? (
                                        <div className="text-slate-400 text-[11px]">لا توجد مصروفات تشغيلية مسجلة في هذه الفترة</div>
                                    ) : (
                                        (pl?.opexRows || []).map((r: any) => (
                                            <div key={r.id} className="flex justify-between">
                                                <span className="text-slate-600">
                                                    {r.code} — {r.name}
                                                </span>
                                                <span className="font-mono font-bold text-rose-800">{fmt(r.totalDebit - r.totalCredit)} ج.س</span>
                                            </div>
                                        ))
                                    )}
                                    <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-rose-800">
                                        <span>إجمالي المصروفات التشغيلية</span>
                                        <span className="font-mono">({fmt(pl?.totalOpex)}) ج.س</span>
                                    </div>
                                </div>

                                <div
                                    className={`flex justify-between p-3 rounded-xl font-black text-sm ${
                                        (pl?.netIncome || 0) >= 0
                                            ? 'bg-emerald-700 text-white'
                                            : 'bg-rose-700 text-white'
                                    }`}
                                >
                                    <span>صافي الربح / (الخسارة) المحاسبي</span>
                                    <span className="font-mono">{fmt(pl?.netIncome)} ج.س</span>
                                </div>
                            </div>
                        </Card>

                        {/* Balance Sheet */}
                        <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-slate-200 bg-blue-50/50 flex items-center justify-between">
                                <h2 className="text-xs font-extrabold text-blue-950">الميزانية العمومية (Balance Sheet)</h2>
                                <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                        bs?.isBalanced !== false
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                >
                                    {bs?.isBalanced !== false ? 'معادلة الميزانية متوازنة' : 'يحتاج مراجعة'}
                                </span>
                            </div>
                            <div className="p-4 space-y-3 text-xs">
                                <div className="space-y-1.5">
                                    <div className="font-extrabold text-blue-800 border-b border-blue-100 pb-1">الأصول (Assets)</div>
                                    {(bs?.assetRows || []).map((r: any) => (
                                        <div key={r.id} className="flex justify-between">
                                            <span className="text-slate-700">
                                                <span className="font-mono text-slate-400 ml-1">{r.code}</span>
                                                {r.name}
                                            </span>
                                            <span className="font-mono font-bold text-slate-900">{fmt(r.totalDebit - r.totalCredit)} ج.س</span>
                                        </div>
                                    ))}
                                    <div className="flex justify-between p-2 rounded-lg bg-blue-50 border border-blue-200 font-extrabold text-blue-950">
                                        <span>إجمالي الأصول</span>
                                        <span className="font-mono">{fmt(bs?.totalAssets)} ج.س</span>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="font-extrabold text-amber-800 border-b border-amber-100 pb-1">الالتزامات (Liabilities)</div>
                                    {(bs?.liabilityRows || []).length === 0 ? (
                                        <div className="text-slate-400 text-[11px]">لا توجد التزامات قائمة</div>
                                    ) : (
                                        (bs?.liabilityRows || []).map((r: any) => (
                                            <div key={r.id} className="flex justify-between">
                                                <span className="text-slate-700">
                                                    <span className="font-mono text-slate-400 ml-1">{r.code}</span>
                                                    {r.name}
                                                </span>
                                                <span className="font-mono font-bold text-slate-900">{fmt(r.totalCredit - r.totalDebit)} ج.س</span>
                                            </div>
                                        ))
                                    )}
                                    <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-amber-900">
                                        <span>إجمالي الالتزامات</span>
                                        <span className="font-mono">{fmt(bs?.totalLiabilities)} ج.س</span>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="font-extrabold text-purple-800 border-b border-purple-100 pb-1">حقوق الملكية والأرباح (Equity)</div>
                                    {(bs?.equityRows || []).map((r: any) => (
                                        <div key={r.id} className="flex justify-between">
                                            <span className="text-slate-700">
                                                <span className="font-mono text-slate-400 ml-1">{r.code}</span>
                                                {r.name}
                                            </span>
                                            <span className="font-mono font-bold text-slate-900">{fmt(r.totalCredit - r.totalDebit)} ج.س</span>
                                        </div>
                                    ))}
                                    <div className="flex justify-between text-emerald-800 font-bold">
                                        <span>أرباح / (خسائر) الفترة الحالية</span>
                                        <span className="font-mono">{fmt(bs?.currentPeriodEarnings)} ج.س</span>
                                    </div>
                                    <div className="flex justify-between p-2.5 rounded-lg bg-slate-900 text-white font-extrabold">
                                        <span>إجمالي الالتزامات وحقوق الملكية</span>
                                        <span className="font-mono">{fmt(bs?.totalLiabilitiesAndEquity)} ج.س</span>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    </div>
                )}

                {/* TAB 3: UNIVERSAL JOURNAL ENTRIES */}
                {activeTab === 'JOURNALS' && (
                    <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
                            <span className="font-extrabold text-slate-800">
                                دفتر اليومية العامة الموحد — عرض {journalsData.entries.length} من {journalsData.totalCount} قيد
                            </span>
                            <span className="font-mono font-bold text-slate-600">
                                مدين: {fmt(journalsData.totalDebit)} = دائن: {fmt(journalsData.totalCredit)} ج.س
                            </span>
                        </div>
                        <div className="divide-y divide-slate-200">
                            {journalsData.entries.map((entry: any) => {
                                const src = SOURCE_LABELS[entry.sourceType] || {
                                    label: entry.sourceType,
                                    badge: 'bg-slate-100 text-slate-700 border-slate-200'
                                }
                                return (
                                    <div key={entry.id} className="p-3 hover:bg-slate-50/60 transition-colors">
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-mono font-black text-xs text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                                    JV-{String(entry.entryNumber).padStart(5, '0')}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${src.badge}`}>
                                                    {src.label}
                                                </span>
                                                {entry.status === 'REVERSED' && (
                                                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">
                                                        معكوس (Reversed)
                                                    </span>
                                                )}
                                                <span className="text-xs font-extrabold text-slate-900">{entry.description}</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                                <span className="font-bold">{entry.branch?.name || '-'}</span>
                                                <span>·</span>
                                                <span className="font-mono">{new Date(entry.entryDate).toLocaleDateString('en-GB')}</span>
                                                <span className="font-mono font-bold text-slate-700">({entry.periodKey})</span>
                                                {isAdmin && entry.status === 'POSTED' && entry.sourceType !== 'REVERSAL' && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleReverseEntry(entry)}
                                                        className="h-6 px-2 rounded bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-rose-300 text-[10px] font-bold print:hidden"
                                                    >
                                                        <RotateCcw size={11} />
                                                        <span>عكس القيد</span>
                                                    </Button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="bg-slate-50/80 border border-slate-200/80 rounded-lg overflow-hidden">
                                            <table className="w-full text-right text-[11px]">
                                                <thead>
                                                    <tr className="border-b border-slate-200 text-slate-500 font-bold">
                                                        <th className="py-1.5 px-2.5 w-20">الرمز</th>
                                                        <th className="py-1.5 px-2.5">الحساب</th>
                                                        <th className="py-1.5 px-2.5">البيان التفصيلي</th>
                                                        <th className="py-1.5 px-2.5 text-left w-28">مدين (ج.س)</th>
                                                        <th className="py-1.5 px-2.5 text-left w-28">دائن (ج.س)</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-200/60">
                                                    {entry.lines.map((line: any) => (
                                                        <tr key={line.id}>
                                                            <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">
                                                                {line.account?.code}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 font-bold text-slate-800">
                                                                {line.account?.name}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-slate-500">{line.memo || '—'}</td>
                                                            <td className="py-1.5 px-2.5 text-left font-mono tabular-nums font-bold text-slate-900">
                                                                {line.debit > 0 ? fmt(line.debit) : ''}
                                                            </td>
                                                            <td className="py-1.5 px-2.5 text-left font-mono tabular-nums font-bold text-emerald-800">
                                                                {line.credit > 0 ? fmt(line.credit) : ''}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </Card>
                )}

                {/* TAB 4: BRANCH COST CENTERS (SAP CO) */}
                {activeTab === 'COST_CENTERS' && (
                    <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70">
                            <span className="text-xs font-extrabold text-slate-800">
                                ربحية ومراكز التكلفة حسب الفرع (Profit &amp; Cost Centers — SAP CO)
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                        <th className="py-2.5 px-3">الفرع (مركز التكلفة)</th>
                                        <th className="py-2.5 px-3 text-left">صافي الإيرادات</th>
                                        <th className="py-2.5 px-3 text-left">تكلفة البضاعة</th>
                                        <th className="py-2.5 px-3 text-left">مجمل الربح</th>
                                        <th className="py-2.5 px-3 text-left">المرتبات</th>
                                        <th className="py-2.5 px-3 text-left">العتالة والترحيل</th>
                                        <th className="py-2.5 px-3 text-left">مصروفات أخرى</th>
                                        <th className="py-2.5 px-3 text-left">صافي الربح</th>
                                        <th className="py-2.5 px-3 text-center">الهامش</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(reports?.costCenters || []).map((cc: any) => (
                                        <tr key={cc.branchId} className="hover:bg-slate-50">
                                            <td className="py-2.5 px-3 font-extrabold text-slate-900">{cc.branchName}</td>
                                            <td className="py-2.5 px-3 text-left font-mono font-bold text-blue-800">{fmt(cc.netRevenue)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono text-slate-700">{fmt(cc.cogs)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono font-bold text-slate-900">{fmt(cc.grossProfit)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono text-rose-700">{fmt(cc.payroll)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono text-amber-800">{fmt(cc.logistics)}</td>
                                            <td className="py-2.5 px-3 text-left font-mono text-slate-600">{fmt(cc.otherOpex)}</td>
                                            <td
                                                className={`py-2.5 px-3 text-left font-mono font-black ${
                                                    cc.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                                }`}
                                            >
                                                {fmt(cc.netProfit)}
                                            </td>
                                            <td className="py-2.5 px-3 text-center">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                                                        cc.marginPct >= 10
                                                            ? 'bg-emerald-50 text-emerald-800'
                                                            : cc.marginPct > 0
                                                            ? 'bg-amber-50 text-amber-800'
                                                            : 'bg-rose-50 text-rose-800'
                                                    }`}
                                                >
                                                    {cc.marginPct}%
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}

                {/* TAB 5: CHART OF ACCOUNTS */}
                {activeTab === 'ACCOUNTS' && (
                    <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                            <span className="text-xs font-extrabold text-slate-800">
                                دليل وشجرة الحسابات المعتمدة ({accounts.length} حساب)
                            </span>
                            {isAdmin && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => setShowAccountModal(true)}
                                    className="h-7 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                                >
                                    <Plus size={13} />
                                    <span>إضافة حساب فرعي</span>
                                </Button>
                            )}
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                        <th className="py-2 px-3">الرمز</th>
                                        <th className="py-2 px-3">اسم الحساب</th>
                                        <th className="py-2 px-3">التصنيف</th>
                                        <th className="py-2 px-3">الطبيعة</th>
                                        <th className="py-2 px-3 text-left">الرصيد الحالي (ج.س)</th>
                                        <th className="py-2 px-3 text-center">الحركات</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {accounts.map(acc => (
                                        <tr key={acc.id} className="hover:bg-slate-50">
                                            <td className="py-2 px-3 font-mono font-bold text-blue-800">{acc.code}</td>
                                            <td className="py-2 px-3">
                                                <div className="font-bold text-slate-900">{acc.name}</div>
                                                {acc.description && <div className="text-[10px] text-slate-500">{acc.description}</div>}
                                            </td>
                                            <td className="py-2 px-3">
                                                <span
                                                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                                        ACCOUNT_TYPE_LABELS[acc.type]?.color || 'bg-slate-100'
                                                    }`}
                                                >
                                                    {ACCOUNT_TYPE_LABELS[acc.type]?.label || acc.type}
                                                </span>
                                            </td>
                                            <td className="py-2 px-3 text-[11px] font-bold text-slate-600">
                                                {acc.normalSide === 'DEBIT' ? 'مدين' : 'دائن'}
                                            </td>
                                            <td className="py-2 px-3 text-left font-mono font-extrabold text-slate-900">
                                                {fmt(acc.balance)}
                                            </td>
                                            <td className="py-2 px-3 text-center">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => openAccountLedger(acc.id)}
                                                    className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border-blue-300 text-[11px] font-bold"
                                                >
                                                    كشف ({acc.lineCount || 0})
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}

                {/* TAB 6: FISCAL PERIOD LOCKING (SAP OB52) */}
                {activeTab === 'PERIODS' && (
                    <Card className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
                        <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70">
                            <h2 className="text-xs font-extrabold text-slate-800">
                                إقفال الفترات المحاسبية الشهرية (Fiscal Period Control — SAP OB52)
                            </h2>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                                إقفال الشهر يمنع تماماً إضافة أو تعديل أو حذف أي فاتورة بيع أو مشتريات أو منصرف أو قيد خلال ذلك الشهر لضمان سلامة القوائم المالية.
                            </p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                        <th className="py-2.5 px-3">الفترة</th>
                                        <th className="py-2.5 px-3">الشهر</th>
                                        <th className="py-2.5 px-3 text-center">عدد القيود</th>
                                        <th className="py-2.5 px-3 text-left">حجم الحركة (ج.س)</th>
                                        <th className="py-2.5 px-3 text-center">الحالة</th>
                                        <th className="py-2.5 px-3">آخر تحديث</th>
                                        <th className="py-2.5 px-3 text-center">إجراء المدير</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {periods.map(p => {
                                        const isClosed = p.status === 'CLOSED'
                                        return (
                                            <tr key={p.periodKey} className="hover:bg-slate-50">
                                                <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{p.periodKey}</td>
                                                <td className="py-2.5 px-3 font-extrabold text-slate-900">{p.label}</td>
                                                <td className="py-2.5 px-3 text-center font-mono font-bold">{p.entriesCount}</td>
                                                <td className="py-2.5 px-3 text-left font-mono font-bold text-slate-800">
                                                    {fmt(p.totalVolume)}
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                    {isClosed ? (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-[11px] font-bold">
                                                            <Lock size={11} /> مقفلة
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                                            <Unlock size={11} /> مفتوحة
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2.5 px-3 text-[11px] text-slate-500">
                                                    {isClosed && p.closedAt
                                                        ? `أقفلها ${p.closedByName || 'المدير'} (${new Date(p.closedAt).toLocaleDateString('en-GB')})`
                                                        : p.reopenedAt
                                                        ? `أعاد فتحها ${p.reopenedByName || 'المدير'}`
                                                        : 'فترة نشطة'}
                                                </td>
                                                <td className="py-2.5 px-3 text-center">
                                                    {isAdmin && (
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => handleTogglePeriod(p)}
                                                            className={`h-7 px-3 rounded-lg text-[11px] font-bold ${
                                                                isClosed
                                                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-300'
                                                                    : 'bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-rose-300'
                                                            }`}
                                                        >
                                                            {isClosed ? (
                                                                <>
                                                                    <Unlock size={12} /> <span>إعادة فتح</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Lock size={12} /> <span>إقفال الشهر</span>
                                                                </>
                                                            )}
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                )}
            </div>

            {/* GL ACCOUNT LEDGER MODAL (SAP FBL3N) */}
            {ledgerModal.open && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
                        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-extrabold">
                                    كشف حساب دفتر الأستاذ: {ledgerModal.data?.account?.code} — {ledgerModal.data?.account?.name}
                                </h3>
                                <p className="text-[11px] text-slate-300">
                                    الرصيد الختامي: {fmt(ledgerModal.data?.closingBalance)} ج.س · إجمالي مدين:{' '}
                                    {fmt(ledgerModal.data?.totalDebit)} · إجمالي دائن: {fmt(ledgerModal.data?.totalCredit)}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setLedgerModal({ open: false, loading: false, data: null })}
                                className="text-slate-300 hover:text-white p-1"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-3">
                            {ledgerModal.loading ? (
                                <div className="py-12 text-center text-xs font-bold text-slate-400">جاري تحميل حركات الحساب...</div>
                            ) : (ledgerModal.data?.ledger?.length || 0) === 0 ? (
                                <div className="py-12 text-center text-xs font-bold text-slate-400">لا توجد قيود على هذا الحساب في الفترة المختارة.</div>
                            ) : (
                                <table className="w-full text-right text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                            <th className="py-2 px-2.5">التاريخ</th>
                                            <th className="py-2 px-2.5">القيد</th>
                                            <th className="py-2 px-2.5">الفرع</th>
                                            <th className="py-2 px-2.5">البيان</th>
                                            <th className="py-2 px-2.5 text-left">مدين</th>
                                            <th className="py-2 px-2.5 text-left">دائن</th>
                                            <th className="py-2 px-2.5 text-left">الرصيد التراكمي</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {ledgerModal.data.ledger.map((row: any) => (
                                            <tr key={row.id} className="hover:bg-slate-50">
                                                <td className="py-1.5 px-2.5 font-mono text-slate-600">
                                                    {new Date(row.entryDate).toLocaleDateString('en-GB')}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">
                                                    JV-{String(row.entryNumber).padStart(5, '0')}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-slate-600">{row.branchName}</td>
                                                <td className="py-1.5 px-2.5 text-slate-800">{row.description}</td>
                                                <td className="py-1.5 px-2.5 text-left font-mono font-bold text-slate-900">
                                                    {row.debit > 0 ? fmt(row.debit) : '—'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-left font-mono font-bold text-emerald-800">
                                                    {row.credit > 0 ? fmt(row.credit) : '—'}
                                                </td>
                                                <td className="py-1.5 px-2.5 text-left font-mono font-black text-blue-950 bg-slate-50/70">
                                                    {fmt(row.runningBalance)}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MANUAL JOURNAL ENTRY MODAL */}
            {showManualModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                            <h3 className="text-sm font-extrabold">تسجيل قيد محاسبي مزدوج (قيد يومية / افتتاحي)</h3>
                            <button type="button" onClick={() => setShowManualModal(false)} className="text-slate-300 hover:text-white">
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveManualJournal} className="p-4 space-y-3 overflow-y-auto text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التاريخ</label>
                                    <input
                                        type="date"
                                        required
                                        value={manualForm.entryDate}
                                        onChange={e => setManualForm(p => ({ ...p, entryDate: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">نوع القيد</label>
                                    <select
                                        value={manualForm.sourceType}
                                        onChange={e => setManualForm(p => ({ ...p, sourceType: e.target.value as any }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                    >
                                        <option value="MANUAL">قيد يومية يدوي</option>
                                        <option value="OPENING_BALANCE">قيد أرصدة افتتاحية</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">الفرع (مركز التكلفة)</label>
                                    <select
                                        value={manualForm.branchId}
                                        onChange={e => setManualForm(p => ({ ...p, branchId: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                    >
                                        {(reports?.branches || []).map((b: any) => (
                                            <option key={b.id} value={String(b.id)}>
                                                {b.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رقم مستند / مرجع</label>
                                    <input
                                        type="text"
                                        value={manualForm.sourceRef}
                                        onChange={e => setManualForm(p => ({ ...p, sourceRef: e.target.value }))}
                                        placeholder="اختياري..."
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">البيان العام للقيد *</label>
                                <input
                                    type="text"
                                    required
                                    value={manualForm.description}
                                    onChange={e => setManualForm(p => ({ ...p, description: e.target.value }))}
                                    placeholder="مثال: إثبات رصيد افتتاحي للخزينة وبنك السوق أو تسوية مصروف..."
                                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-bold"
                                />
                            </div>

                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-right">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                            <th className="py-2 px-2">الحساب</th>
                                            <th className="py-2 px-2 w-28">مدين (ج.س)</th>
                                            <th className="py-2 px-2 w-28">دائن (ج.س)</th>
                                            <th className="py-2 px-2">ملاحظة السطر</th>
                                            <th className="py-2 px-2 w-8"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {manualForm.lines.map((line, idx) => (
                                            <tr key={idx}>
                                                <td className="p-1.5">
                                                    <select
                                                        value={line.accountCode}
                                                        onChange={e =>
                                                            setManualForm(p => ({
                                                                ...p,
                                                                lines: p.lines.map((l, i) =>
                                                                    i === idx ? { ...l, accountCode: e.target.value } : l
                                                                )
                                                            }))
                                                        }
                                                        className="w-full h-8 px-2 rounded border border-slate-300 font-bold bg-white"
                                                    >
                                                        {accounts.map(a => (
                                                            <option key={a.code} value={a.code}>
                                                                {a.code} — {a.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td className="p-1.5">
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        value={line.debit}
                                                        onChange={e =>
                                                            setManualForm(p => ({
                                                                ...p,
                                                                lines: p.lines.map((l, i) =>
                                                                    i === idx ? { ...l, debit: e.target.value, credit: e.target.value ? '' : l.credit } : l
                                                                )
                                                            }))
                                                        }
                                                        placeholder="0"
                                                        className="w-full h-8 px-2 rounded border border-slate-300 font-mono font-bold text-left"
                                                    />
                                                </td>
                                                <td className="p-1.5">
                                                    <input
                                                        type="number"
                                                        step="any"
                                                        min="0"
                                                        value={line.credit}
                                                        onChange={e =>
                                                            setManualForm(p => ({
                                                                ...p,
                                                                lines: p.lines.map((l, i) =>
                                                                    i === idx ? { ...l, credit: e.target.value, debit: e.target.value ? '' : l.debit } : l
                                                                )
                                                            }))
                                                        }
                                                        placeholder="0"
                                                        className="w-full h-8 px-2 rounded border border-slate-300 font-mono font-bold text-left"
                                                    />
                                                </td>
                                                <td className="p-1.5">
                                                    <input
                                                        type="text"
                                                        value={line.memo}
                                                        onChange={e =>
                                                            setManualForm(p => ({
                                                                ...p,
                                                                lines: p.lines.map((l, i) =>
                                                                    i === idx ? { ...l, memo: e.target.value } : l
                                                                )
                                                            }))
                                                        }
                                                        placeholder="بيان السطر..."
                                                        className="w-full h-8 px-2 rounded border border-slate-200"
                                                    />
                                                </td>
                                                <td className="p-1.5 text-center">
                                                    {manualForm.lines.length > 2 && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setManualForm(p => ({
                                                                    ...p,
                                                                    lines: p.lines.filter((_, i) => i !== idx)
                                                                }))
                                                            }
                                                            className="text-slate-400 hover:text-rose-600"
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                        setManualForm(p => ({
                                            ...p,
                                            lines: [...p.lines, { accountCode: '1110', debit: '', credit: '', memo: '' }]
                                        }))
                                    }
                                    className="h-8 px-3 rounded-lg text-xs font-bold"
                                >
                                    <Plus size={13} /> <span>إضافة سطر</span>
                                </Button>

                                <div
                                    className={`px-3 py-1.5 rounded-lg border font-mono font-bold text-xs ${
                                        manualTotals.balanced
                                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                            : 'bg-rose-50 border-rose-300 text-rose-800'
                                    }`}
                                >
                                    مدين: {fmt(manualTotals.debit)} | دائن: {fmt(manualTotals.credit)}{' '}
                                    {manualTotals.balanced ? '✓ متوازن' : `(فرق: ${fmt(Math.abs(manualTotals.diff))})`}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setShowManualModal(false)}
                                    className="h-8 px-4 rounded-lg text-xs font-bold"
                                >
                                    إلغاء
                                </Button>
                                <Button
                                    type="submit"
                                    size="sm"
                                    disabled={savingManual || !manualTotals.balanced}
                                    className="h-8 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                                >
                                    {savingManual ? 'جاري الترحيل...' : 'ترحيل القيد في دفتر الأستاذ'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ADD CUSTOM GL ACCOUNT MODAL */}
            {showAccountModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
                        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                            <h3 className="text-sm font-extrabold">إضافة حساب جديد لشجرة الحسابات</h3>
                            <button type="button" onClick={() => setShowAccountModal(false)} className="text-slate-300 hover:text-white">
                                <X size={18} />
                            </button>
                        </div>
                        <form onSubmit={handleCreateAccount} className="p-4 space-y-3 text-xs">
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">رمز الحساب *</label>
                                    <input
                                        type="text"
                                        required
                                        value={newAccountForm.code}
                                        onChange={e => setNewAccountForm(p => ({ ...p, code: e.target.value }))}
                                        placeholder="مثال: 5260"
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">التصنيف *</label>
                                    <select
                                        value={newAccountForm.type}
                                        onChange={e => setNewAccountForm(p => ({ ...p, type: e.target.value }))}
                                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                    >
                                        <option value="ASSET">أصول (Asset)</option>
                                        <option value="LIABILITY">التزامات (Liability)</option>
                                        <option value="EQUITY">حقوق ملكية (Equity)</option>
                                        <option value="REVENUE">إيرادات (Revenue)</option>
                                        <option value="EXPENSE">مصروفات (Expense)</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">اسم الحساب بالعربية *</label>
                                <input
                                    type="text"
                                    required
                                    value={newAccountForm.name}
                                    onChange={e => setNewAccountForm(p => ({ ...p, name: e.target.value }))}
                                    placeholder="مثال: مصروفات الكهرباء والمولدات"
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                />
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">الاسم بالإنجليزية (اختياري)</label>
                                <input
                                    type="text"
                                    value={newAccountForm.nameEn}
                                    onChange={e => setNewAccountForm(p => ({ ...p, nameEn: e.target.value }))}
                                    placeholder="Electricity & Generators"
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-bold"
                                />
                            </div>
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">وصف مختصر</label>
                                <input
                                    type="text"
                                    value={newAccountForm.description}
                                    onChange={e => setNewAccountForm(p => ({ ...p, description: e.target.value }))}
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300"
                                />
                            </div>
                            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowAccountModal(false)} className="h-8 px-4 rounded-lg text-xs font-bold">
                                    إلغاء
                                </Button>
                                <Button type="submit" size="sm" disabled={savingAccount} className="h-8 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold">
                                    {savingAccount ? 'جاري الحفظ...' : 'إضافة الحساب'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}
