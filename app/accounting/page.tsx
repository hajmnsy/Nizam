'use client'

import { useEffect, useMemo, useState } from 'react'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import { useTenant } from '@/components/TenantProvider'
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
    Sparkles,
    Activity
} from 'lucide-react'

type ActiveTab = 'TRIAL_BALANCE' | 'STATEMENTS' | 'CASH_FLOW' | 'JOURNALS' | 'COST_CENTERS' | 'ACCOUNTS' | 'PERIODS'

const SOURCE_LABELS: Record<string, { label: string; badge: string }> = {
    SALE: { label: 'فاتورة مبيعات', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    SALE_PAYMENT: { label: 'تحصيل قسط', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    SALE_RETURN: { label: 'مرتجع مبيعات', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    PURCHASE: { label: 'فاتورة مشتريات', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    EXPENSE: { label: 'منصرف تشغيلي', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
    CUSTOMER_DEPOSIT: { label: 'إيداع عميل', badge: 'bg-teal-50 text-teal-800 border-teal-200' },
    SUPPLIER_DEPOSIT: { label: 'توريد مورد', badge: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    EMPLOYEE_LOAN: { label: 'قرض موظف', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    EMPLOYEE_LOAN_REPAYMENT: { label: 'قسط قرض موظف', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    PRODUCTION_ORDER: { label: 'أمر إنتاج (PP)', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
    FIXED_ASSET_ACQUISITION: { label: 'رسملة أصل ثابت', badge: 'bg-blue-50 text-blue-800 border-blue-200' },
    ASSET_DEPRECIATION: { label: 'إهلاك شهري (FI-AA)', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
    FIXED_ASSET_DISPOSAL: { label: 'استبعاد أصل ثابت', badge: 'bg-amber-50 text-amber-900 border-amber-300' },
    MAINTENANCE_ORDER: { label: 'أمر صيانة (PM)', badge: 'bg-orange-50 text-orange-800 border-orange-200' },
    BANK_RECONCILIATION: { label: 'تسوية بنكية (FI-BL)', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
    MANUAL: { label: 'قيد يدوي', badge: 'bg-slate-100 text-slate-800 border-slate-300' },
    OPENING_BALANCE: { label: 'قيد افتتاحي', badge: 'bg-slate-100 text-slate-900 border-slate-300' },
    YEAR_END_CLOSE: { label: 'إقفال سنوي (FAGLGVTR)', badge: 'bg-purple-100 text-purple-900 border-purple-300' },
    FX_REVALUATION: { label: 'إعادة تقييم عملات (IAS 21)', badge: 'bg-cyan-100 text-cyan-900 border-cyan-300' },
    SALES_COMMISSION: { label: 'عمولات مبيعات (SD)', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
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

export default function MizanAccountingCenterPage() {
    const { tenant, user } = useTenant()
    const currencySym = tenant?.baseCurrencySymbol || 'ج.س'
    const companyName = tenant?.name || 'ميزان ERP'

    const [activeTab, setActiveTab] = useState<ActiveTab>('TRIAL_BALANCE')
    const [loading, setLoading] = useState(true)
    const [syncing, setSyncing] = useState(false)
    const [forbidden, setForbidden] = useState(false)
    const [currentUser, setCurrentUser] = useState<any>(null)

    const [branchId, setBranchId] = useState<string>('ALL')
    const [periodKey, setPeriodKey] = useState<string>('ALL')
    const [sourceTypeFilter, setSourceTypeFilter] = useState<string>('ALL')
    const [searchQuery, setSearchQuery] = useState('')

    const [reports, setReports] = useState<any>(null)
    const [journalsData, setJournalsData] = useState<{ entries: any[]; totalCount: number; totalDebit: number; totalCredit: number }>({
        entries: [],
        totalCount: 0,
        totalDebit: 0,
        totalCredit: 0
    })
    const [accounts, setAccounts] = useState<any[]>([])
    const [periods, setPeriods] = useState<any[]>([])

    // SAP FI Year-End Closing (FAGLGVTR) State
    const [closingYear, setClosingYear] = useState<number>(new Date().getFullYear())
    const [yearEndData, setYearEndData] = useState<any | null>(null)
    const [yearEndLoading, setYearEndLoading] = useState(false)
    const [yearEndBusy, setYearEndBusy] = useState(false)
    const [lockAllOnClose, setLockAllOnClose] = useState(true)

    const [ledgerModal, setLedgerModal] = useState<{ open: boolean; loading: boolean; data: any | null }>({
        open: false,
        loading: false,
        data: null
    })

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

    const [showAccountModal, setShowAccountModal] = useState(false)
    const [savingAccount, setSavingAccount] = useState(false)
    const [newAccountForm, setNewAccountForm] = useState({
        code: '',
        name: '',
        nameEn: '',
        type: 'EXPENSE',
        description: ''
    })

    const effectiveUser = currentUser || user
    const isAdmin = Boolean(effectiveUser?.isAdmin || effectiveUser?.role === 'ADMIN' || effectiveUser?.role === 'SUPER_ADMIN')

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
            if (jRes.ok) {
                const jd = await jRes.json()
                setJournalsData({
                    entries: Array.isArray(jd?.entries) ? jd.entries : [],
                    totalCount: Number(jd?.totalCount || 0),
                    totalDebit: Number(jd?.totalDebit || 0),
                    totalCredit: Number(jd?.totalCredit || 0)
                })
            }
            if (accRes.ok) {
                const ad = await accRes.json()
                setAccounts(Array.isArray(ad) ? ad : Array.isArray(ad?.accounts) ? ad.accounts : [])
            }
            if (perRes.ok) {
                const pd = await perRes.json()
                setPeriods(Array.isArray(pd) ? pd : Array.isArray(pd?.periods) ? pd.periods : [])
            }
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

    const loadYearEnd = async (yr = closingYear) => {
        setYearEndLoading(true)
        try {
            const res = await fetch(`/api/accounting/year-end?year=${yr}`, { cache: 'no-store' })
            if (res.ok) setYearEndData(await res.json())
        } catch (err) {
            console.error('Failed to load year-end preview:', err)
        } finally {
            setYearEndLoading(false)
        }
    }

    useEffect(() => {
        if (activeTab === 'PERIODS') {
            loadYearEnd(closingYear)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, closingYear])

    const handleRunYearEndClose = async () => {
        if (!isAdmin || !yearEndData) return
        if (
            !confirm(
                `تأكيد إقفال السنة المالية ${closingYear} (SAP FAGLGVTR)؟\nسيتم تصفير ${yearEndData.summary?.accountsToCloseCount || 0} حسابات إيرادات ومصروفات وترحيل صافي النتيجة (${fmt(yearEndData.summary?.netIncome)} ${currencySym}) إلى الأرباح المحتجزة (3200).`
            )
        ) {
            return
        }
        setYearEndBusy(true)
        try {
            const res = await fetch('/api/accounting/year-end', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year: closingYear, lockAllPeriods: lockAllOnClose })
            })
            const data = await res.json()
            if (res.ok) {
                alert(`تم إقفال السنة المالية ${closingYear} بنجاح بالقيد #JV-${String(data.entry?.entryNumber || 0).padStart(5, '0')} وترحيل الأرباح إلى (3200)!`)
                await Promise.all([loadAll(), loadYearEnd(closingYear)])
            } else {
                alert(data.error || 'فشل إقفال السنة المالية')
            }
        } finally {
            setYearEndBusy(false)
        }
    }

    const handleReverseYearEndClose = async () => {
        if (!isAdmin) return
        if (!confirm(`هل تريد عكس قيد الإقفال السنوي للسنة ${closingYear} وإعادة فتح فتراتها للمراجعة؟`)) return
        setYearEndBusy(true)
        try {
            const res = await fetch(`/api/accounting/year-end?year=${closingYear}`, { method: 'DELETE' })
            const data = await res.json()
            if (res.ok) {
                alert(`تم عكس قيد الإقفال السنوي #JV-${String(data.reversedEntryNumber || 0).padStart(5, '0')} وإعادة فتح السنة للمراجعة بنجاح.`)
                await Promise.all([loadAll(), loadYearEnd(closingYear)])
            } else {
                alert(data.error || 'فشل عكس الإقفال السنوي')
            }
        } finally {
            setYearEndBusy(false)
        }
    }

    const handleExportAuditorPack = () => {
        if (!reports) return
        const p = reports.incomeStatement || {}
        const b = reports.balanceSheet || {}
        const cfData = reports.cashFlowStatement || {}
        const frData = reports.financialRatios || {}
        const rows: Array<Array<string | number>> = [
            ['=== حزمة المراجع الخارجي الشاملة (Mizan ERP Auditor Pack) ===', companyName, `الفترة: ${periodKey}`, `الحالة: ${reports.tbTotals?.isBalanced ? 'متوازن 100%' : 'مراجعة'}`],
            ['', '', '', ''],
            ['[1] ميزان المراجعة', 'الرمز', 'إجمالي مدين', 'إجمالي دائن / الرصيد'],
            ...(reports.trialBalance || []).map((r: any) => [r.name, r.code, r.totalDebit, `${r.totalCredit} (صافي: ${r.netBalance})`]),
            ['', '', '', ''],
            ['[2] قائمة الدخل (P&L)', 'صافي الإيرادات', p.netRevenue || 0, `مجمل الربح: ${p.grossProfit || 0}`],
            ['[2] قائمة الدخل (P&L)', 'تكلفة المبيعات (COGS)', p.totalCOGS || 0, `صافي الربح: ${p.netIncome || 0} (${p.netMarginPct || 0}%)`],
            ['', '', '', ''],
            ['[3] المركز المالي (Balance Sheet)', 'إجمالي الأصول', b.totalAssets || 0, `الالتزامات: ${b.totalLiabilities || 0}`],
            ['[3] المركز المالي (Balance Sheet)', 'حقوق الملكية + أرباح الفترة', b.totalEquityWithEarnings || 0, `إجمالي الخصوم وحقوق الملكية: ${b.totalLiabilitiesAndEquity || 0}`],
            ['', '', '', ''],
            ['[4] التدفقات النقدية (IAS 7)', 'التشغيلي (CFO)', cfData.operating?.netOperatingCash || 0, `الاستثماري (CFI): ${cfData.investing?.netInvestingCash || 0}`],
            ['[4] التدفقات النقدية (IAS 7)', 'التمويلي (CFF)', cfData.financing?.netFinancingCash || 0, `النقد والبنوك الختامي: ${cfData.closingCashAndBanks || 0}`],
            ['[5] النسب المالية (CFO)', `التداول: ${frData.currentRatio || 0}x`, `ROA: ${frData.roaPct || 0}%`, `ROE: ${frData.roePct || 0}% | DSO: ${frData.dsoDays || 0}d`],
            ['', '', '', ''],
            ['[6] سجل القيود اليومية المعتمدة', 'التاريخ', 'البيان', 'القيمة المتوازنة'],
            ...journalsData.entries.map((j: any) => [`#JV-${String(j.entryNumber).padStart(5, '0')}`, new Date(j.entryDate).toLocaleDateString('en-GB'), j.description, j.totalDebit])
        ]
        downloadExcelCsv(`حزمة-المراجع-الخارجي-${closingYear}-${periodKey}.csv`, ['القسم / المرجع', 'الحساب / البيان', 'القيمة 1', 'القيمة 2 / ملاحظات'], rows)
    }

    const handleSyncHistorical = async () => {
        if (!isAdmin) return
        setSyncing(true)
        try {
            const res = await fetch('/api/accounting/sync', { method: 'POST' })
            const data = await res.json()
            if (res.ok) {
                alert(`اكتملت مزامنة دفتر الأستاذ العام بنجاح!\nتم ترحيل (${data.summary?.totalCreated || 0}) قيد محاسبي جديد.`)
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
        const reason = prompt(`أدخل سبب عكس القيد المحاسبي #${entry.entryNumber}:`, 'تصحيح قيد محاسبي')
        if (reason === null) return
        const res = await fetch('/api/accounting/journals', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ entryId: entry.id, reason })
        })
        const data = await res.json()
        if (res.ok) {
            alert(`تم عكس القيد #${entry.entryNumber} وإنشاء قيد عكسي #${data.reversal?.entryNumber}.`)
            loadAll()
        } else {
            alert(data.error || 'فشل عكس القيد')
        }
    }

    const handleTogglePeriod = async (p: any) => {
        if (!isAdmin) return
        const isClosed = p.status === 'CLOSED'
        const action = isClosed ? 'REOPEN' : 'CLOSE'
        if (
            !confirm(
                isClosed
                    ? `هل تريد إعادة فتح الفترة المحاسبية (${p.label})؟`
                    : `هل تريد إقفال الفترة (${p.label})؟ سيمنع النظام أي إضافة أو تعديل خلال هذا الشهر.`
            )
        )
            return

        const res = await fetch('/api/accounting/periods', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ periodKey: p.periodKey, action })
        })
        const data = await res.json()
        if (res.ok) loadAll()
        else alert(data.error || 'فشل تحديث حالة الفترة')
    }

    const manualTotals = useMemo(() => {
        const debit = manualForm.lines.reduce((s, l) => s + (parseFloat(l.debit) || 0), 0)
        const credit = manualForm.lines.reduce((s, l) => s + (parseFloat(l.credit) || 0), 0)
        const diff = Math.round((debit - credit) * 100) / 100
        return { debit, credit, diff, balanced: debit > 0 && Math.abs(diff) <= 0.01 }
    }, [manualForm.lines])

    const handleSaveManualJournal = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!manualTotals.balanced) return alert('يجب أن يتساوى إجمالي المدين مع إجمالي الدائن!')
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
        if (activeTab === 'STATEMENTS' && reports?.incomeStatement && reports?.balanceSheet) {
            const p = reports.incomeStatement
            const b = reports.balanceSheet
            downloadExcelCsv(
                `القوائم-المالية-الدخل-والميزانية-${periodKey}.csv`,
                ['القائمة', 'البند', 'الرمز', 'القيمة'],
                [
                    ['قائمة الدخل', 'إجمالي إيرادات المبيعات', '4100', p.grossSalesRevenue],
                    ['قائمة الدخل', 'مرتجعات المبيعات', '4110', -p.salesReturns],
                    ['قائمة الدخل', 'إيرادات أخرى', '4200', p.otherRevenue],
                    ['قائمة الدخل', 'صافي الإيرادات', '', p.netRevenue],
                    ['قائمة الدخل', 'تكلفة البضاعة المباعة (COGS)', '5100', -p.totalCOGS],
                    ['قائمة الدخل', 'مجمل الربح', '', p.grossProfit],
                    ...(p.opexRows || []).map((r: any) => ['المصروفات التشغيلية', r.name, r.code, -(r.totalDebit - r.totalCredit)]),
                    ['قائمة الدخل', 'صافي الربح (Net Income)', '', p.netIncome],
                    ['', '', '', ''],
                    ...(b.assetRows || []).map((r: any) => ['الميزانية — الأصول', r.name, r.code, r.totalDebit - r.totalCredit]),
                    ['الميزانية — الأصول', 'إجمالي الأصول', '', b.totalAssets],
                    ...(b.liabilityRows || []).map((r: any) => ['الميزانية — الالتزامات', r.name, r.code, r.totalCredit - r.totalDebit]),
                    ...(b.equityRows || []).map((r: any) => ['الميزانية — حقوق الملكية', r.name, r.code, r.totalCredit - r.totalDebit]),
                    ['الميزانية — حقوق الملكية', 'أرباح الفترة الحالية', '', b.currentPeriodEarnings],
                    ['الميزانية', 'إجمالي الالتزامات وحقوق الملكية', '', b.totalLiabilitiesAndEquity]
                ]
            )
            return
        }
        if (activeTab === 'CASH_FLOW' && reports?.cashFlowStatement) {
            const cf = reports.cashFlowStatement
            const fr = reports.financialRatios || {}
            downloadExcelCsv(
                `التدفقات-النقدية-IAS7-والنسب-المالية-${periodKey}.csv`,
                ['القسم', 'البند', 'القيمة'],
                [
                    ['الأنشطة التشغيلية (CFO)', 'صافي الربح المحاسبي', cf.operating.netIncome],
                    ['الأنشطة التشغيلية (CFO)', 'إضافة: إهلاك الأصول الثابتة (غير نقدي 1290)', cf.operating.depreciationAddBack],
                    ['الأنشطة التشغيلية (CFO)', 'التغير في ذمم العملاء وأوراق القبض', cf.operating.receivablesEffect],
                    ['الأنشطة التشغيلية (CFO)', 'التغير في المخزون', cf.operating.inventoryEffect],
                    ['الأنشطة التشغيلية (CFO)', 'التغير في الدفعات المقدمة والسلف', cf.operating.otherOperatingAssetsEffect],
                    ['الأنشطة التشغيلية (CFO)', 'التغير في الالتزامات وذمم الموردين', cf.operating.liabilitiesEffect],
                    ['الأنشطة التشغيلية (CFO)', 'صافي التدفق النقدي التشغيلي', cf.operating.netOperatingCash],
                    ['الأنشطة الاستثمارية (CFI)', 'اقتناء ورسملة أصول ثابتة (1210)', cf.investing.fixedAssetsAcquisitions],
                    ['الأنشطة الاستثمارية (CFI)', 'صافي التدفق النقدي الاستثماري', cf.investing.netInvestingCash],
                    ['الأنشطة التمويلية (CFF)', 'رأس المال والتمويل الافتتاحي (3xxx)', cf.financing.capitalAndEquityInflows],
                    ['الأنشطة التمويلية (CFF)', 'صافي التدفق النقدي التمويلي', cf.financing.netFinancingCash],
                    ['المطابقة النقدية', 'صافي التغير في النقدية (CFO + CFI + CFF)', cf.netChangeInCash],
                    ['المطابقة النقدية', 'رصيد النقد والبنوك الدفتري (1110 + 112x)', cf.closingCashAndBanks],
                    ['النسب المالية', 'نسبة التداول / السيولة الجارية', `${fr.currentRatio || 0}x`],
                    ['النسب المالية', 'العائد على الأصول (ROA %)', `${fr.roaPct || 0}%`],
                    ['النسب المالية', 'العائد على حقوق الملكية (ROE %)', `${fr.roePct || 0}%`],
                    ['النسب المالية', 'نسبة المديونية لحقوق الملكية %', `${fr.debtToEquityPct || 0}%`],
                    ['النسب المالية', 'متوسط فترة التحصيل (DSO يوم)', fr.dsoDays || 0]
                ]
            )
            return
        }
        if (activeTab === 'ACCOUNTS' && accounts.length > 0) {
            downloadExcelCsv(
                `شجرة-الحسابات.csv`,
                ['رمز الحساب', 'اسم الحساب', 'الاسم بالإنجليزية', 'التصنيف', 'الطبيعة', 'الرصيد الحالي'],
                accounts.map((a: any) => [
                    a.code,
                    a.name,
                    a.nameEn || '',
                    ACCOUNT_TYPE_LABELS[a.type]?.label || a.type,
                    a.normalSide === 'DEBIT' ? 'مدين' : 'دائن',
                    a.balance ?? 0
                ])
            )
            return
        }
        if (activeTab === 'COST_CENTERS' && reports?.costCenters) {
            downloadExcelCsv(
                `مراكز-التكلفة-${periodKey}.csv`,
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
                <div className="max-w-lg mx-auto px-4 py-12 text-center">
                    <div className="p-6 rounded-xl space-y-2 border border-slate-200 bg-white">
                        <Lock className="mx-auto text-rose-600" size={34} />
                        <h1 className="text-base font-extrabold text-slate-900">صلاحية غير كافية</h1>
                        <p className="text-xs text-slate-500">
                            مركز المحاسبة العامة والقوائم المالية مخصص لمدير المنشأة والمخوّلين بالرقابة المالية.
                        </p>
                    </div>
                </div>
            </main>
        )
    }

    const tbTotals = reports?.tbTotals
    const pl = reports?.incomeStatement
    const bs = reports?.balanceSheet
    const cf = reports?.cashFlowStatement
    const fr = reports?.financialRatios
    const closedPeriodsCount = periods.filter(p => p.status === 'CLOSED').length

    const tabs: Array<{ id: ActiveTab; label: string; icon: any }> = [
        { id: 'TRIAL_BALANCE', label: 'ميزان المراجعة', icon: Scale },
        { id: 'STATEMENTS', label: 'الدخل والميزانية', icon: FileSpreadsheet },
        { id: 'CASH_FLOW', label: 'التدفقات والنسب (IAS 7)', icon: Activity },
        { id: 'JOURNALS', label: `دفتر اليومية (${journalsData.totalCount})`, icon: BookOpen },
        { id: 'COST_CENTERS', label: 'مراكز التكلفة', icon: Building2 },
        { id: 'ACCOUNTS', label: `الشجرة (${accounts.length})`, icon: Layers },
        { id: 'PERIODS', label: `الفترات وإقفال السنة (${closedPeriodsCount})`, icon: Lock }
    ]

    return (
        <main className="min-h-screen lg:h-[100dvh] lg:overflow-hidden flex flex-col bg-[#f6f8fa] font-sans print:h-auto print:overflow-visible print:bg-white">
            <div className="shrink-0 print:hidden">
                <Navbar />
            </div>

            <div className="flex-1 min-h-0 flex flex-col max-w-[1460px] w-full mx-auto px-2 sm:px-3 py-1.5 gap-1.5 print:p-4">
                {/* Print Header */}
                <div className="hidden print:block text-center border-b-2 border-slate-800 pb-3 mb-3">
                    <h2 className="text-xl font-black text-slate-900">{companyName} — القوائم المالية ودفتر الأستاذ الموحد</h2>
                    <p className="text-xs font-bold text-slate-600 mt-1">
                        الفترة: {periodKey === 'ALL' ? 'جميع الفترات' : periodKey} · الفرع:{' '}
                        {branchId === 'ALL'
                            ? 'جميع الفروع'
                            : reports?.branches?.find((b: any) => String(b.id) === branchId)?.name || branchId}
                    </p>
                </div>

                {/* 1. COMPACT TOP SAP FI/CO WORKBENCH BAR */}
                <div className="shrink-0 bg-white border border-slate-200 border-t-2 border-t-blue-700 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5 print:hidden">
                    <div className="flex items-center gap-1 flex-wrap">
                        {tabs.map(t => {
                            const Icon = t.icon
                            const active = activeTab === t.id
                            return (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setActiveTab(t.id)}
                                    className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold flex items-center gap-1.5 transition-colors ${
                                        active
                                            ? 'bg-blue-700 text-white shadow-2xs'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                >
                                    <Icon size={13} />
                                    <span>{t.label}</span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                        <select
                            value={periodKey}
                            onChange={e => setPeriodKey(e.target.value)}
                            className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none"
                        >
                            <option value="ALL">كل الفترات</option>
                            {periods.map(p => (
                                <option key={p.periodKey} value={p.periodKey}>
                                    {p.label} ({p.periodKey}){p.status === 'CLOSED' ? ' — مقفلة' : ''}
                                </option>
                            ))}
                        </select>

                        <select
                            value={branchId}
                            onChange={e => setBranchId(e.target.value)}
                            className="h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-800 outline-none"
                        >
                            <option value="ALL">كل الفروع</option>
                            {(reports?.branches || []).map((b: any) => (
                                <option key={b.id} value={String(b.id)}>
                                    {b.name}
                                </option>
                            ))}
                        </select>

                        {isAdmin && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleSyncHistorical}
                                disabled={syncing}
                                className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-300 font-bold text-[11px] flex items-center gap-1"
                            >
                                <Sparkles size={12} className={syncing ? 'animate-spin' : ''} />
                                <span>{syncing ? 'ترحيل...' : 'مزامنة القيود'}</span>
                            </Button>
                        )}
                        {isAdmin && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setShowManualModal(true)}
                                className="h-7 px-2.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-extrabold text-[11px] flex items-center gap-1"
                            >
                                <Plus size={13} />
                                <span>قيد يدوي</span>
                            </Button>
                        )}
                        <button
                            type="button"
                            onClick={handleExportExcel}
                            className="h-7 px-2 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-[11px] flex items-center gap-1"
                            title="تصدير Excel"
                        >
                            <Download size={12} />
                            <span>Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="h-7 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-[11px] flex items-center gap-1"
                            title="طباعة A4"
                        >
                            <Printer size={12} />
                        </button>
                    </div>
                </div>

                {/* 2. COMPACT SINGLE-ROW EXECUTIVE KPI STRIP */}
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center gap-1 font-bold">
                            {tbTotals?.isBalanced !== false ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold">
                                    <CheckCircle2 size={11} /> متوازن
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-extrabold">
                                    <AlertTriangle size={11} /> فرق
                                </span>
                            )}
                            <span className="text-slate-600">
                                ميزان: <strong className="font-mono text-slate-900">{fmt(tbTotals?.totalDebit)}</strong> {currencySym}
                            </span>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-blue-800">
                            الإيرادات: <strong className="font-mono">{fmt(pl?.netRevenue)}</strong> {currencySym}
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            مجمل الربح: <strong className="font-mono">{fmt(pl?.grossProfit)}</strong> ({pl?.grossMarginPct || 0}%)
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className={`font-extrabold ${(pl?.netIncome || 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            صافي الربح: <strong className="font-mono">{fmt(pl?.netIncome)}</strong> {currencySym} ({pl?.netMarginPct || 0}%)
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="font-bold text-slate-700">
                            الأصول: <strong className="font-mono">{fmt(bs?.totalAssets)}</strong> {currencySym}
                        </span>
                    </div>

                    <div className="flex items-center gap-1.5 print:hidden">
                        {activeTab === 'JOURNALS' && (
                            <>
                                <div className="relative">
                                    <Search size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        onKeyDown={e => e.key === 'Enter' && loadAll()}
                                        placeholder="بحث في القيود..."
                                        className="h-6 w-40 pr-7 pl-2 rounded border border-slate-300 bg-slate-50 focus:bg-white text-[11px] font-semibold outline-none"
                                    />
                                </div>
                                <select
                                    value={sourceTypeFilter}
                                    onChange={e => setSourceTypeFilter(e.target.value)}
                                    className="h-6 px-1.5 rounded border border-slate-300 bg-slate-50 text-[10.5px] font-bold outline-none"
                                >
                                    <option value="ALL">كل المصادر</option>
                                    {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                                        <option key={k} value={k}>
                                            {v.label}
                                        </option>
                                    ))}
                                </select>
                            </>
                        )}
                        <button
                            type="button"
                            onClick={() => loadAll()}
                            className="h-6 w-6 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center"
                            title="تحديث"
                        >
                            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                        </button>
                    </div>
                </div>

                {/* 3. MAIN WORKSPACE CONTENT AREA (ZERO OUTER SCROLL ON 1366×640!) */}
                <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-lg shadow-2xs flex flex-col overflow-hidden print:overflow-visible print:border-0">
                    {/* Empty State Banner */}
                    {!loading && (reports?.totalEntriesCount || 0) === 0 && activeTab !== 'ACCOUNTS' && activeTab !== 'PERIODS' ? (
                        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                            <Sparkles className="text-blue-700" size={28} />
                            <h3 className="text-sm font-extrabold text-slate-900">دفتر الأستاذ العام جاهز للمزامنة</h3>
                            <p className="text-xs text-slate-600 max-w-md">
                                اضغط مزامنة لترحيل كافة فواتير المبيعات والمشتريات والمنصرفات المسجلة تلقائياً وبناء ميزان المراجعة والقوائم المالية.
                            </p>
                            {isAdmin && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleSyncHistorical}
                                    disabled={syncing}
                                    className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs"
                                >
                                    {syncing ? 'جاري الترحيل...' : 'مزامنة وترحيل القيود الآن'}
                                </Button>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* TAB 1: TRIAL BALANCE */}
                            {activeTab === 'TRIAL_BALANCE' && (
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11.5px]">
                                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                            <tr>
                                                <th className="py-1.5 px-2.5 w-16">الرمز</th>
                                                <th className="py-1.5 px-2.5">اسم الحساب</th>
                                                <th className="py-1.5 px-2.5">التصنيف</th>
                                                <th className="py-1.5 px-2.5 text-left">مجموع مدين</th>
                                                <th className="py-1.5 px-2.5 text-left">مجموع دائن</th>
                                                <th className="py-1.5 px-2.5 text-left">رصيد مدين</th>
                                                <th className="py-1.5 px-2.5 text-left">رصيد دائن</th>
                                                <th className="py-1.5 px-2.5 text-center w-28 print:hidden">كشف الأستاذ</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {(reports?.trialBalance || []).map((row: any) => (
                                                <tr key={row.id} className="hover:bg-blue-50/30">
                                                    <td className="py-1.5 px-2.5 font-mono font-bold text-blue-800">{row.code}</td>
                                                    <td className="py-1.5 px-2.5 font-bold text-slate-900">
                                                        {row.name}
                                                        {row.nameEn && <span className="text-[10px] text-slate-400 mr-1.5">{row.nameEn}</span>}
                                                    </td>
                                                    <td className="py-1.5 px-2.5">
                                                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${ACCOUNT_TYPE_LABELS[row.type]?.color || 'bg-slate-100'}`}>
                                                            {ACCOUNT_TYPE_LABELS[row.type]?.label || row.type}
                                                        </span>
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-left font-mono font-bold text-slate-800">
                                                        {row.totalDebit > 0 ? fmt(row.totalDebit) : '—'}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-left font-mono font-bold text-slate-800">
                                                        {row.totalCredit > 0 ? fmt(row.totalCredit) : '—'}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-left font-mono font-extrabold text-blue-900 bg-blue-50/20">
                                                        {row.closingDebit > 0 ? fmt(row.closingDebit) : '—'}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-left font-mono font-extrabold text-emerald-900 bg-emerald-50/20">
                                                        {row.closingCredit > 0 ? fmt(row.closingCredit) : '—'}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-center print:hidden">
                                                        <button
                                                            type="button"
                                                            onClick={() => openAccountLedger(row.id)}
                                                            className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors"
                                                        >
                                                            <Eye size={11} />
                                                            <span>({row.lineCount})</span>
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        {(reports?.trialBalance?.length || 0) > 0 && (
                                            <tfoot className="sticky bottom-0 z-10">
                                                <tr className="bg-slate-900 text-white font-extrabold text-xs">
                                                    <td colSpan={3} className="py-2 px-2.5">الإجمالي الكلي لميزان المراجعة</td>
                                                    <td className="py-2 px-2.5 text-left font-mono">{fmt(tbTotals?.totalDebit)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono">{fmt(tbTotals?.totalCredit)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-blue-200">{fmt(tbTotals?.closingDebit)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-emerald-200">{fmt(tbTotals?.closingCredit)}</td>
                                                    <td className="py-2 px-2.5 print:hidden"></td>
                                                </tr>
                                            </tfoot>
                                        )}
                                    </table>
                                </div>
                            )}

                            {/* TAB 2: P&L + BALANCE SHEET */}
                            {activeTab === 'STATEMENTS' && (
                                <div className="flex-1 min-h-0 overflow-auto p-2.5 grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
                                    {/* P&L */}
                                    <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                                        <div className="px-3 py-2 border-b border-slate-200 bg-emerald-50/70 flex items-center justify-between">
                                            <h2 className="font-extrabold text-emerald-950">قائمة الدخل والأرباح والخسائر (P&amp;L)</h2>
                                            <span className="font-mono font-bold text-emerald-800">هامش {pl?.netMarginPct || 0}%</span>
                                        </div>
                                        <div className="p-3 space-y-2.5 flex-1">
                                            <div className="space-y-1">
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">إيرادات المبيعات (4100)</span>
                                                    <span className="font-mono font-bold">{fmt(pl?.grossSalesRevenue)} {currencySym}</span>
                                                </div>
                                                {(pl?.salesReturns || 0) > 0 && (
                                                    <div className="flex justify-between text-rose-700">
                                                        <span>يُخصم: مرتجعات المبيعات (4110)</span>
                                                        <span className="font-mono font-bold">({fmt(pl?.salesReturns)}) {currencySym}</span>
                                                    </div>
                                                )}
                                                <div className="flex justify-between pt-1 border-t border-slate-200 font-extrabold">
                                                    <span>صافي الإيرادات</span>
                                                    <span className="font-mono">{fmt(pl?.netRevenue)} {currencySym}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1">
                                                <div className="flex justify-between text-amber-900">
                                                    <span className="font-bold">تكلفة البضاعة المباعة (5100 COGS)</span>
                                                    <span className="font-mono font-bold">({fmt(pl?.totalCOGS)}) {currencySym}</span>
                                                </div>
                                                <div className="flex justify-between p-1.5 rounded bg-blue-50 border border-blue-200 font-extrabold text-blue-950">
                                                    <span>مجمل الربح ({pl?.grossMarginPct || 0}%)</span>
                                                    <span className="font-mono">{fmt(pl?.grossProfit)} {currencySym}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1">
                                                <div className="font-bold text-slate-700 border-b border-slate-100 pb-0.5">المصروفات التشغيلية</div>
                                                {(pl?.opexRows || []).map((r: any) => (
                                                    <div key={r.id} className="flex justify-between">
                                                        <span className="text-slate-600">{r.code} — {r.name}</span>
                                                        <span className="font-mono font-bold text-rose-800">{fmt(r.totalDebit - r.totalCredit)}</span>
                                                    </div>
                                                ))}
                                                <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-rose-800">
                                                    <span>إجمالي المصروفات</span>
                                                    <span className="font-mono">({fmt(pl?.totalOpex)}) {currencySym}</span>
                                                </div>
                                            </div>
                                            <div className={`flex justify-between p-2.5 rounded-lg font-black text-sm ${(pl?.netIncome || 0) >= 0 ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'}`}>
                                                <span>صافي الربح / (الخسارة)</span>
                                                <span className="font-mono">{fmt(pl?.netIncome)} {currencySym}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Balance Sheet */}
                                    <div className="border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                                        <div className="px-3 py-2 border-b border-slate-200 bg-blue-50/70 flex items-center justify-between">
                                            <h2 className="font-extrabold text-blue-950">الميزانية العمومية (Balance Sheet)</h2>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${bs?.isBalanced !== false ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'}`}>
                                                {bs?.isBalanced !== false ? 'متوازنة ✓' : 'مراجعة'}
                                            </span>
                                        </div>
                                        <div className="p-3 space-y-2.5 flex-1">
                                            <div className="space-y-1">
                                                <div className="font-extrabold text-blue-800 border-b border-blue-100 pb-0.5">الأصول (Assets)</div>
                                                {(bs?.assetRows || []).map((r: any) => (
                                                    <div key={r.id} className="flex justify-between">
                                                        <span className="text-slate-700"><span className="font-mono text-slate-400 ml-1">{r.code}</span>{r.name}</span>
                                                        <span className="font-mono font-bold">{fmt(r.totalDebit - r.totalCredit)}</span>
                                                    </div>
                                                ))}
                                                <div className="flex justify-between p-1.5 rounded bg-blue-50 border border-blue-200 font-extrabold text-blue-950">
                                                    <span>إجمالي الأصول</span>
                                                    <span className="font-mono">{fmt(bs?.totalAssets)} {currencySym}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1">
                                                <div className="font-extrabold text-amber-800 border-b border-amber-100 pb-0.5">الالتزامات (Liabilities)</div>
                                                {(bs?.liabilityRows || []).map((r: any) => (
                                                    <div key={r.id} className="flex justify-between">
                                                        <span className="text-slate-700"><span className="font-mono text-slate-400 ml-1">{r.code}</span>{r.name}</span>
                                                        <span className="font-mono font-bold">{fmt(r.totalCredit - r.totalDebit)}</span>
                                                    </div>
                                                ))}
                                                <div className="flex justify-between pt-1 border-t border-slate-200 font-bold text-amber-900">
                                                    <span>إجمالي الالتزامات</span>
                                                    <span className="font-mono">{fmt(bs?.totalLiabilities)} {currencySym}</span>
                                                </div>
                                            </div>
                                            <div className="space-y-1">
                                                <div className="font-extrabold text-purple-800 border-b border-purple-100 pb-0.5">حقوق الملكية والأرباح</div>
                                                {(bs?.equityRows || []).map((r: any) => (
                                                    <div key={r.id} className="flex justify-between">
                                                        <span className="text-slate-700"><span className="font-mono text-slate-400 ml-1">{r.code}</span>{r.name}</span>
                                                        <span className="font-mono font-bold">{fmt(r.totalCredit - r.totalDebit)}</span>
                                                    </div>
                                                ))}
                                                <div className="flex justify-between text-emerald-800 font-bold">
                                                    <span>أرباح الفترة الحالية</span>
                                                    <span className="font-mono">{fmt(bs?.currentPeriodEarnings)}</span>
                                                </div>
                                                <div className="flex justify-between p-2 rounded-lg bg-slate-900 text-white font-extrabold">
                                                    <span>إجمالي الالتزامات وحقوق الملكية</span>
                                                    <span className="font-mono">{fmt(bs?.totalLiabilitiesAndEquity)} {currencySym}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 2B: IFRS IAS 7 CASH FLOW STATEMENT + 6 CFO FINANCIAL RATIOS */}
                            {activeTab === 'CASH_FLOW' && (
                                <div className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                                    {/* Right: Official IAS 7 Indirect Cash Flow Statement (7 cols) */}
                                    <div className="lg:col-span-7 border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                                        <div className="px-3 py-2 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
                                            <h2 className="font-extrabold">قائمة التدفقات النقدية الدولية (IFRS — IAS 7 Indirect)</h2>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cf?.isReconciled ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40' : 'bg-rose-500/20 text-rose-200'}`}>
                                                {cf?.isReconciled ? 'مطابقة للنقدية 100% ✓' : 'مراجعة'}
                                            </span>
                                        </div>
                                        <div className="p-3 space-y-2.5 flex-1">
                                            {/* Operating Activities */}
                                            <div className="space-y-1">
                                                <div className="font-extrabold text-blue-800 border-b border-blue-100 pb-0.5">1. التدفقات النقدية من الأنشطة التشغيلية (Operating)</div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-700">صافي الربح المحاسبي للفترة</span>
                                                    <span className="font-mono font-bold text-emerald-700">{fmt(cf?.operating?.netIncome)}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">يُضاف: إهلاك الأصول الثابتة (بند غير نقدي 1290)</span>
                                                    <span className="font-mono font-bold text-slate-800">+{fmt(cf?.operating?.depreciationAddBack)}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">التغير في ذمم العملاء وأوراق القبض (1130 + 1140)</span>
                                                    <span className="font-mono font-bold text-slate-800">{fmt(cf?.operating?.receivablesEffect)}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">التغير في رصيد المخزون والبضاعة (1150)</span>
                                                    <span className="font-mono font-bold text-slate-800">{fmt(cf?.operating?.inventoryEffect)}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">التغير في الدفعات المقدمة وسلف الموظفين (1160 + 1170)</span>
                                                    <span className="font-mono font-bold text-slate-800">{fmt(cf?.operating?.otherOperatingAssetsEffect)}</span>
                                                </div>
                                                <div className="flex justify-between">
                                                    <span className="text-slate-600">التغير في ذمم الموردين والالتزامات (2xxx)</span>
                                                    <span className="font-mono font-bold text-emerald-700">+{fmt(cf?.operating?.liabilitiesEffect)}</span>
                                                </div>
                                                <div className="flex justify-between p-1.5 rounded bg-blue-50 border border-blue-200 font-extrabold text-blue-950">
                                                    <span>صافي التدفق النقدي من الأنشطة التشغيلية (CFO)</span>
                                                    <span className="font-mono">{fmt(cf?.operating?.netOperatingCash)} {currencySym}</span>
                                                </div>
                                            </div>

                                            {/* Investing & Financing */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <div className="p-2 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1">
                                                    <div className="font-extrabold text-amber-900">2. الأنشطة الاستثمارية (Investing)</div>
                                                    <div className="flex justify-between text-[11px]">
                                                        <span className="text-slate-600">اقتناء أصول ثابتة (1210):</span>
                                                        <span className="font-mono font-black text-rose-800">{fmt(cf?.investing?.netInvestingCash)}</span>
                                                    </div>
                                                </div>
                                                <div className="p-2 rounded-lg border border-purple-200 bg-purple-50/40 space-y-1">
                                                    <div className="font-extrabold text-purple-900">3. الأنشطة التمويلية (Financing)</div>
                                                    <div className="flex justify-between text-[11px]">
                                                        <span className="text-slate-600">رأس المال والتمويل (3xxx):</span>
                                                        <span className="font-mono font-black text-emerald-800">+{fmt(cf?.financing?.netFinancingCash)}</span>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Net Reconciliation Footer */}
                                            <div className="p-2.5 rounded-lg bg-emerald-700 text-white flex items-center justify-between font-black">
                                                <div>
                                                    <div className="text-xs">صافي التدفق النقدي (CFO + CFI + CFF)</div>
                                                    <div className="text-[10px] text-emerald-100 font-normal">
                                                        رصيد النقد والبنوك الدفتري (1110 + 112x): {fmt(cf?.closingCashAndBanks)} {currencySym} • الفارق: {fmt(cf?.variance)}
                                                    </div>
                                                </div>
                                                <div className="text-sm font-mono">{fmt(cf?.netChangeInCash)} {currencySym}</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Left: 6 Executive CFO Financial Ratios (5 cols) */}
                                    <div className="lg:col-span-5 border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                                        <div className="px-3 py-2 border-b border-slate-200 bg-indigo-50/70 flex items-center justify-between">
                                            <h2 className="font-extrabold text-indigo-950">لوحة النسب المالية للرئيس التنفيذي (CFO Ratios)</h2>
                                            <span className="text-[10px] font-bold text-indigo-700">مؤشرات قياسية</span>
                                        </div>
                                        <div className="p-3 grid grid-cols-2 gap-2 flex-1 content-start">
                                            <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-emerald-800">نسبة السيولة الجارية (Current Ratio)</div>
                                                <div className="text-lg font-black font-mono text-emerald-950">{fr?.currentRatio || 0}x</div>
                                                <div className="text-[10px] text-emerald-700">المعيار الآمن ≥ 1.5x</div>
                                            </div>
                                            <div className="p-2.5 rounded-xl border border-blue-200 bg-blue-50/50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-blue-800">العائد على الأصول (ROA)</div>
                                                <div className="text-lg font-black font-mono text-blue-950">{fr?.roaPct || 0}%</div>
                                                <div className="text-[10px] text-blue-700">كفاءة توظيف الأصول</div>
                                            </div>
                                            <div className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-indigo-800">العائد على حقوق الملكية (ROE)</div>
                                                <div className="text-lg font-black font-mono text-indigo-950">{fr?.roePct || 0}%</div>
                                                <div className="text-[10px] text-indigo-700">عائد استثمار الملاك</div>
                                            </div>
                                            <div className="p-2.5 rounded-xl border border-teal-200 bg-teal-50/50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-teal-800">نسبة المديونية (Debt / Equity)</div>
                                                <div className="text-lg font-black font-mono text-teal-950">{fr?.debtToEquityPct || 0}%</div>
                                                <div className="text-[10px] text-teal-700">كلما قلّت زادت الملاءة</div>
                                            </div>
                                            <div className="p-2.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-amber-800">متوسط التحصيل (DSO)</div>
                                                <div className="text-lg font-black font-mono text-amber-950">{fr?.dsoDays || 0} يوم</div>
                                                <div className="text-[10px] text-amber-700">دورة تحصيل ذمم العملاء</div>
                                            </div>
                                            <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-0.5">
                                                <div className="text-[10px] font-bold text-slate-600">صافي رأس المال العامل</div>
                                                <div className="text-sm font-black font-mono text-slate-950 mt-1">{fmt(fr?.workingCapital)} {currencySym}</div>
                                                <div className="text-[10px] text-slate-500">هامش إجمالي {fr?.grossMarginPct || 0}% • صافي {fr?.netMarginPct || 0}%</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 3: UNIVERSAL JOURNALS */}
                            {activeTab === 'JOURNALS' && (
                                <div className="flex-1 min-h-0 overflow-auto divide-y divide-slate-200">
                                    {journalsData.entries.map((entry: any) => {
                                        const src = SOURCE_LABELS[entry.sourceType] || { label: entry.sourceType, badge: 'bg-slate-100 text-slate-700 border-slate-200' }
                                        return (
                                            <div key={entry.id} className="p-2.5 hover:bg-slate-50/70">
                                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono font-black text-[11px] text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                                                            JV-{String(entry.entryNumber).padStart(5, '0')}
                                                        </span>
                                                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${src.badge}`}>{src.label}</span>
                                                        {entry.status === 'REVERSED' && (
                                                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-bold">معكوس</span>
                                                        )}
                                                        <span className="text-xs font-extrabold text-slate-900">{entry.description}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2 text-[10.5px] text-slate-500">
                                                        <span className="font-bold">{entry.branch?.name || '-'}</span>
                                                        <span>·</span>
                                                        <span className="font-mono">{new Date(entry.entryDate).toLocaleDateString('en-GB')}</span>
                                                        {isAdmin && entry.status === 'POSTED' && entry.sourceType !== 'REVERSAL' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleReverseEntry(entry)}
                                                                className="h-5 px-2 rounded bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border border-rose-300 text-[10px] font-bold inline-flex items-center gap-1 print:hidden"
                                                            >
                                                                <RotateCcw size={10} /> عكس
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                                <table className="w-full text-right text-[11px] bg-slate-50/80 border border-slate-200/80 rounded overflow-hidden">
                                                    <tbody className="divide-y divide-slate-200/60">
                                                        {entry.lines.map((line: any) => (
                                                            <tr key={line.id}>
                                                                <td className="py-1 px-2 font-mono font-bold text-blue-700 w-16">{line.account?.code}</td>
                                                                <td className="py-1 px-2 font-bold text-slate-800 w-56">{line.account?.name}</td>
                                                                <td className="py-1 px-2 text-slate-500">{line.memo || '—'}</td>
                                                                <td className="py-1 px-2 text-left font-mono font-bold text-slate-900 w-24">
                                                                    {line.debit > 0 ? fmt(line.debit) : ''}
                                                                </td>
                                                                <td className="py-1 px-2 text-left font-mono font-bold text-emerald-800 w-24">
                                                                    {line.credit > 0 ? fmt(line.credit) : ''}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}

                            {/* TAB 4: COST CENTERS */}
                            {activeTab === 'COST_CENTERS' && (
                                <div className="flex-1 min-h-0 overflow-auto">
                                    <table className="w-full text-right border-collapse text-[11.5px]">
                                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                            <tr>
                                                <th className="py-1.5 px-2.5">الفرع (مركز التكلفة)</th>
                                                <th className="py-1.5 px-2.5 text-left">صافي الإيرادات</th>
                                                <th className="py-1.5 px-2.5 text-left">تكلفة البضاعة</th>
                                                <th className="py-1.5 px-2.5 text-left">مجمل الربح</th>
                                                <th className="py-1.5 px-2.5 text-left">المرتبات</th>
                                                <th className="py-1.5 px-2.5 text-left">العتالة والترحيل</th>
                                                <th className="py-1.5 px-2.5 text-left">مصروفات أخرى</th>
                                                <th className="py-1.5 px-2.5 text-left">صافي الربح</th>
                                                <th className="py-1.5 px-2.5 text-center">الهامش</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {(reports?.costCenters || []).map((cc: any) => (
                                                <tr key={cc.branchId} className="hover:bg-slate-50">
                                                    <td className="py-2 px-2.5 font-extrabold text-slate-900">{cc.branchName}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono font-bold text-blue-800">{fmt(cc.netRevenue)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-slate-700">{fmt(cc.cogs)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono font-bold text-slate-900">{fmt(cc.grossProfit)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-rose-700">{fmt(cc.payroll)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-amber-800">{fmt(cc.logistics)}</td>
                                                    <td className="py-2 px-2.5 text-left font-mono text-slate-600">{fmt(cc.otherOpex)}</td>
                                                    <td className={`py-2 px-2.5 text-left font-mono font-black ${cc.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                                        {fmt(cc.netProfit)}
                                                    </td>
                                                    <td className="py-2 px-2.5 text-center">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold ${cc.marginPct >= 10 ? 'bg-emerald-50 text-emerald-800' : cc.marginPct > 0 ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'}`}>
                                                            {cc.marginPct}%
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* TAB 5: CHART OF ACCOUNTS */}
                            {activeTab === 'ACCOUNTS' && (
                                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                                    <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                                        <span className="font-extrabold text-slate-800">دليل وشجرة الحسابات ({accounts.length})</span>
                                        {isAdmin && (
                                            <Button type="button" size="sm" onClick={() => setShowAccountModal(true)} className="h-6 px-2.5 bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold">
                                                <Plus size={12} /> <span>حساب جديد</span>
                                            </Button>
                                        )}
                                    </div>
                                    <div className="flex-1 min-h-0 overflow-auto">
                                        <table className="w-full text-right border-collapse text-[11.5px]">
                                            <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10.5px] text-slate-700 font-extrabold">
                                                <tr>
                                                    <th className="py-1.5 px-2.5">الرمز</th>
                                                    <th className="py-1.5 px-2.5">اسم الحساب</th>
                                                    <th className="py-1.5 px-2.5">التصنيف</th>
                                                    <th className="py-1.5 px-2.5">الطبيعة</th>
                                                    <th className="py-1.5 px-2.5 text-left">الرصيد الحالي</th>
                                                    <th className="py-1.5 px-2.5 text-center">الحركات</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {accounts.map(acc => (
                                                    <tr key={acc.id} className="hover:bg-slate-50">
                                                        <td className="py-1.5 px-2.5 font-mono font-bold text-blue-800">{acc.code}</td>
                                                        <td className="py-1.5 px-2.5 font-bold text-slate-900">{acc.name}</td>
                                                        <td className="py-1.5 px-2.5">
                                                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${ACCOUNT_TYPE_LABELS[acc.type]?.color || 'bg-slate-100'}`}>
                                                                {ACCOUNT_TYPE_LABELS[acc.type]?.label || acc.type}
                                                            </span>
                                                        </td>
                                                        <td className="py-1.5 px-2.5 text-[11px] text-slate-600">{acc.normalSide === 'DEBIT' ? 'مدين' : 'دائن'}</td>
                                                        <td className="py-1.5 px-2.5 text-left font-mono font-extrabold text-slate-900">{fmt(acc.balance)}</td>
                                                        <td className="py-1.5 px-2.5 text-center">
                                                            <button
                                                                type="button"
                                                                onClick={() => openAccountLedger(acc.id)}
                                                                className="h-6 px-2 rounded bg-blue-50 hover:bg-blue-700 text-blue-800 hover:text-white border border-blue-300 text-[10.5px] font-bold"
                                                            >
                                                                كشف ({acc.lineCount || 0})
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* TAB 6: FISCAL PERIODS (OB52) + YEAR-END CLOSING (FAGLGVTR) & AUDITOR PACK */}
                            {activeTab === 'PERIODS' && (
                                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 p-2.5 overflow-hidden">
                                    {/* Right: Monthly OB52 Period Locks */}
                                    <div className="lg:col-span-5 border border-slate-200 rounded-lg overflow-hidden flex flex-col min-h-0 bg-white">
                                        <div className="shrink-0 px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                                            <span className="text-[11.5px] font-extrabold text-slate-900 flex items-center gap-1.5">
                                                <Lock size={13} className="text-rose-700" />
                                                <span>إقفال الفترات الشهرية (OB52)</span>
                                            </span>
                                            <span className="text-[10px] font-mono text-slate-500">{periods.length} فترة</span>
                                        </div>
                                        <div className="flex-1 min-h-0 overflow-auto">
                                            <table className="w-full text-right border-collapse text-[11px]">
                                                <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10px] text-slate-700 font-extrabold">
                                                    <tr>
                                                        <th className="py-1.5 px-2">الفترة</th>
                                                        <th className="py-1.5 px-2 text-center">القيود</th>
                                                        <th className="py-1.5 px-2 text-center">الحالة</th>
                                                        <th className="py-1.5 px-2 text-center">إجراء</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {periods.map(p => {
                                                        const isClosed = p.status === 'CLOSED'
                                                        return (
                                                            <tr key={p.periodKey} className="hover:bg-slate-50">
                                                                <td className="py-2 px-2">
                                                                    <div className="font-extrabold text-slate-900">{p.label}</div>
                                                                    <div className="text-[10px] font-mono text-slate-500">{p.periodKey} • {fmt(p.totalVolume)}</div>
                                                                </td>
                                                                <td className="py-2 px-2 text-center font-mono font-bold">{p.entriesCount}</td>
                                                                <td className="py-2 px-2 text-center">
                                                                    {isClosed ? (
                                                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                                                            <Lock size={9} /> مقفلة
                                                                        </span>
                                                                    ) : (
                                                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                                                            <Unlock size={9} /> مفتوحة
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td className="py-2 px-2 text-center">
                                                                    {isAdmin && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleTogglePeriod(p)}
                                                                            className={`h-6 px-2 rounded text-[10px] font-bold inline-flex items-center gap-1 border ${
                                                                                isClosed
                                                                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-300'
                                                                                    : 'bg-rose-50 hover:bg-rose-600 text-rose-800 hover:text-white border-rose-300'
                                                                            }`}
                                                                        >
                                                                            {isClosed ? 'فتح' : 'إقفال'}
                                                                        </button>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        )
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Left: SAP FI Year-End Closing Wizard (FAGLGVTR) & External Auditor Pack */}
                                    <div className="lg:col-span-7 border border-purple-200 rounded-lg overflow-hidden flex flex-col min-h-0 bg-white">
                                        <div className="shrink-0 px-3 py-2 bg-purple-50/70 border-b border-purple-200 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <Sparkles size={14} className="text-purple-700" />
                                                <span className="text-[11.5px] font-black text-purple-950">
                                                    معالج إقفال السنة المالية وترحيل الأرباح (SAP FAGLGVTR)
                                                </span>
                                                <select
                                                    value={closingYear}
                                                    onChange={e => setClosingYear(parseInt(e.target.value, 10))}
                                                    className="h-6 px-2 rounded border border-purple-300 bg-white text-[11px] font-mono font-black text-purple-900 outline-none"
                                                >
                                                    {(yearEndData?.availableYears || [new Date().getFullYear()]).map((yr: number) => (
                                                        <option key={yr} value={yr}>
                                                            سنة {yr}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={handleExportAuditorPack}
                                                className="h-6 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[10.5px] font-black flex items-center gap-1 shadow-2xs"
                                            >
                                                <Download size={11} />
                                                <span>حزمة المراجع الخارجي (Auditor Pack)</span>
                                            </button>
                                        </div>

                                        {yearEndLoading && !yearEndData ? (
                                            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 font-bold">
                                                جاري احتساب أرصدة الإيرادات والمصروفات...
                                            </div>
                                        ) : yearEndData ? (
                                            <>
                                                {/* 3 Summary KPIs */}
                                                <div className="shrink-0 grid grid-cols-3 gap-2 p-2.5 border-b border-slate-100 bg-slate-50/50">
                                                    <div className="rounded-lg bg-white border border-slate-200 p-2">
                                                        <div className="text-[10px] font-bold text-slate-500">إيرادات السنة (4xxx)</div>
                                                        <div className="text-xs font-black font-mono text-emerald-700 mt-0.5">
                                                            {fmt(yearEndData.summary?.totalRevenue)} {currencySym}
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-white border border-slate-200 p-2">
                                                        <div className="text-[10px] font-bold text-slate-500">مصروفات السنة (5xxx)</div>
                                                        <div className="text-xs font-black font-mono text-rose-700 mt-0.5">
                                                            {fmt(yearEndData.summary?.totalExpenses)} {currencySym}
                                                        </div>
                                                    </div>
                                                    <div className="rounded-lg bg-purple-50 border border-purple-200 p-2">
                                                        <div className="text-[10px] font-bold text-purple-800">المرحّل للأرباح المحتجزة (3200)</div>
                                                        <div className="text-xs font-black font-mono text-purple-950 mt-0.5">
                                                            {fmt(yearEndData.summary?.netIncome)} {currencySym}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Closing Entry Preview Table */}
                                                <div className="flex-1 min-h-0 overflow-auto">
                                                    <table className="w-full text-right text-[11px] border-collapse">
                                                        <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10px] text-slate-700 font-extrabold">
                                                            <tr>
                                                                <th className="py-1.5 px-2.5">الرمز</th>
                                                                <th className="py-1.5 px-2.5">الحساب في قيد الإقفال السنوي</th>
                                                                <th className="py-1.5 px-2.5 text-left">مدين الإقفال</th>
                                                                <th className="py-1.5 px-2.5 text-left">دائن الإقفال</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-slate-100">
                                                            {(yearEndData.closingLines || []).map((l: any, idx: number) => (
                                                                <tr
                                                                    key={l.accountCode + idx}
                                                                    className={l.accountCode === '3200' ? 'bg-purple-50/70 font-black' : 'hover:bg-slate-50'}
                                                                >
                                                                    <td className="py-1.5 px-2.5 font-mono font-bold text-purple-800">{l.accountCode}</td>
                                                                    <td className="py-1.5 px-2.5 text-slate-900">{l.accountName}</td>
                                                                    <td className="py-1.5 px-2.5 text-left font-mono font-bold text-slate-800">
                                                                        {l.closingDebit > 0 ? fmt(l.closingDebit) : '—'}
                                                                    </td>
                                                                    <td className="py-1.5 px-2.5 text-left font-mono font-bold text-emerald-800">
                                                                        {l.closingCredit > 0 ? fmt(l.closingCredit) : '—'}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                            {(yearEndData.closingLines || []).length === 0 && (
                                                                <tr>
                                                                    <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                                                                        لا توجد أرصدة إيرادات أو مصروفات للسنة {closingYear}.
                                                                    </td>
                                                                </tr>
                                                            )}
                                                        </tbody>
                                                    </table>
                                                </div>

                                                {/* Action Footer */}
                                                <div className="shrink-0 px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                                    {yearEndData.isClosed ? (
                                                        <>
                                                            <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-emerald-800">
                                                                <CheckCircle2 size={14} className="text-emerald-600" />
                                                                <span>
                                                                    السنة {closingYear} مقفلة بالقيد #JV-{String(yearEndData.closingEntry?.entryNumber || 0).padStart(5, '0')}
                                                                </span>
                                                            </span>
                                                            {isAdmin && (
                                                                <button
                                                                    type="button"
                                                                    disabled={yearEndBusy}
                                                                    onClick={handleReverseYearEndClose}
                                                                    className="h-7 px-3 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-black flex items-center gap-1"
                                                                >
                                                                    <RotateCcw size={12} />
                                                                    <span>{yearEndBusy ? 'جاري العكس...' : 'عكس الإقفال وإعادة الفتح'}</span>
                                                                </button>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={lockAllOnClose}
                                                                    onChange={e => setLockAllOnClose(e.target.checked)}
                                                                    className="accent-purple-700"
                                                                />
                                                                <span>قفل فترات السنة تلقائياً (OB52)</span>
                                                            </label>
                                                            {isAdmin && (
                                                                <button
                                                                    type="button"
                                                                    disabled={yearEndBusy || (yearEndData.closingLines || []).length < 2}
                                                                    onClick={handleRunYearEndClose}
                                                                    className="h-7 px-3 rounded-md bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-[11px] font-black flex items-center gap-1 shadow-xs"
                                                                >
                                                                    <Lock size={12} />
                                                                    <span>{yearEndBusy ? 'جاري الترحيل...' : `ترحيل قيد الإقفال السنوي (${closingYear})`}</span>
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            </>
                                        ) : null}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </section>
            </div>

            {/* GL ACCOUNT LEDGER MODAL (SAP FBL3N) */}
            {ledgerModal.open && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-extrabold">
                                    كشف حساب الأستاذ: {ledgerModal.data?.account?.code} — {ledgerModal.data?.account?.name}
                                </h3>
                                <p className="text-[11px] text-slate-300">
                                    الرصيد: {fmt(ledgerModal.data?.closingBalance)} {currencySym} · مدين: {fmt(ledgerModal.data?.totalDebit)} · دائن: {fmt(ledgerModal.data?.totalCredit)}
                                </p>
                            </div>
                            <button type="button" onClick={() => setLedgerModal({ open: false, loading: false, data: null })} className="text-slate-300 hover:text-white">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-3">
                            {ledgerModal.loading ? (
                                <div className="py-10 text-center text-xs font-bold text-slate-400">جاري تحميل حركات الحساب...</div>
                            ) : (ledgerModal.data?.ledger?.length || 0) === 0 ? (
                                <div className="py-10 text-center text-xs font-bold text-slate-400">لا توجد قيود على هذا الحساب.</div>
                            ) : (
                                <table className="w-full text-right text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                            <th className="py-1.5 px-2">التاريخ</th>
                                            <th className="py-1.5 px-2">القيد</th>
                                            <th className="py-1.5 px-2">الفرع</th>
                                            <th className="py-1.5 px-2">البيان</th>
                                            <th className="py-1.5 px-2 text-left">مدين</th>
                                            <th className="py-1.5 px-2 text-left">دائن</th>
                                            <th className="py-1.5 px-2 text-left">الرصيد</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {ledgerModal.data.ledger.map((row: any) => (
                                            <tr key={row.id} className="hover:bg-slate-50">
                                                <td className="py-1.5 px-2 font-mono text-slate-600">{new Date(row.entryDate).toLocaleDateString('en-GB')}</td>
                                                <td className="py-1.5 px-2 font-mono font-bold text-blue-700">JV-{String(row.entryNumber).padStart(5, '0')}</td>
                                                <td className="py-1.5 px-2 text-slate-600">{row.branchName}</td>
                                                <td className="py-1.5 px-2 text-slate-800">{row.description}</td>
                                                <td className="py-1.5 px-2 text-left font-mono font-bold">{row.debit > 0 ? fmt(row.debit) : '—'}</td>
                                                <td className="py-1.5 px-2 text-left font-mono font-bold text-emerald-800">{row.credit > 0 ? fmt(row.credit) : '—'}</td>
                                                <td className="py-1.5 px-2 text-left font-mono font-black text-blue-950 bg-slate-50/70">{fmt(row.runningBalance)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MANUAL JOURNAL MODAL */}
            {showManualModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3">
                    <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                            <h3 className="text-sm font-extrabold">تسجيل قيد محاسبي مزدوج</h3>
                            <button type="button" onClick={() => setShowManualModal(false)} className="text-slate-300 hover:text-white"><X size={18} /></button>
                        </div>
                        <form onSubmit={handleSaveManualJournal} className="p-3.5 space-y-2.5 overflow-y-auto text-xs">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">التاريخ</label>
                                    <input type="date" required value={manualForm.entryDate} onChange={e => setManualForm(p => ({ ...p, entryDate: e.target.value }))} className="w-full h-8 px-2 rounded border border-slate-300 font-mono font-bold" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">النوع</label>
                                    <select value={manualForm.sourceType} onChange={e => setManualForm(p => ({ ...p, sourceType: e.target.value as any }))} className="w-full h-8 px-2 rounded border border-slate-300 font-bold">
                                        <option value="MANUAL">قيد يومية يدوي</option>
                                        <option value="OPENING_BALANCE">أرصدة افتتاحية</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">الفرع</label>
                                    <select value={manualForm.branchId} onChange={e => setManualForm(p => ({ ...p, branchId: e.target.value }))} className="w-full h-8 px-2 rounded border border-slate-300 font-bold">
                                        {(reports?.branches || []).map((b: any) => (
                                            <option key={b.id} value={String(b.id)}>{b.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">مرجع</label>
                                    <input type="text" value={manualForm.sourceRef} onChange={e => setManualForm(p => ({ ...p, sourceRef: e.target.value }))} placeholder="اختياري..." className="w-full h-8 px-2 rounded border border-slate-300 font-bold" />
                                </div>
                            </div>
                            <input type="text" required value={manualForm.description} onChange={e => setManualForm(p => ({ ...p, description: e.target.value }))} placeholder="البيان العام للقيد *" className="w-full h-8 px-2.5 rounded border border-slate-300 font-bold" />
                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-right">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                            <th className="py-1.5 px-2">الحساب</th>
                                            <th className="py-1.5 px-2 w-24">مدين</th>
                                            <th className="py-1.5 px-2 w-24">دائن</th>
                                            <th className="py-1.5 px-2">ملاحظة</th>
                                            <th className="py-1.5 px-2 w-7"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {manualForm.lines.map((line, idx) => (
                                            <tr key={idx}>
                                                <td className="p-1">
                                                    <select value={line.accountCode} onChange={e => setManualForm(p => ({ ...p, lines: p.lines.map((l, i) => i === idx ? { ...l, accountCode: e.target.value } : l) }))} className="w-full h-7 px-1.5 rounded border border-slate-300 font-bold bg-white">
                                                        {accounts.map(a => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
                                                    </select>
                                                </td>
                                                <td className="p-1"><input type="number" step="any" min="0" value={line.debit} onChange={e => setManualForm(p => ({ ...p, lines: p.lines.map((l, i) => i === idx ? { ...l, debit: e.target.value, credit: e.target.value ? '' : l.credit } : l) }))} className="w-full h-7 px-1.5 rounded border border-slate-300 font-mono font-bold text-left" /></td>
                                                <td className="p-1"><input type="number" step="any" min="0" value={line.credit} onChange={e => setManualForm(p => ({ ...p, lines: p.lines.map((l, i) => i === idx ? { ...l, credit: e.target.value, debit: e.target.value ? '' : l.debit } : l) }))} className="w-full h-7 px-1.5 rounded border border-slate-300 font-mono font-bold text-left" /></td>
                                                <td className="p-1"><input type="text" value={line.memo} onChange={e => setManualForm(p => ({ ...p, lines: p.lines.map((l, i) => i === idx ? { ...l, memo: e.target.value } : l) }))} className="w-full h-7 px-1.5 rounded border border-slate-200" /></td>
                                                <td className="p-1 text-center">{manualForm.lines.length > 2 && <button type="button" onClick={() => setManualForm(p => ({ ...p, lines: p.lines.filter((_, i) => i !== idx) }))} className="text-slate-400 hover:text-rose-600"><X size={13} /></button>}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setManualForm(p => ({ ...p, lines: [...p.lines, { accountCode: '1110', debit: '', credit: '', memo: '' }] }))} className="h-7 px-2.5 text-xs font-bold"><Plus size={12} /> سطر</Button>
                                <div className={`px-2.5 py-1 rounded border font-mono font-bold ${manualTotals.balanced ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-rose-50 border-rose-300 text-rose-800'}`}>
                                    مدين: {fmt(manualTotals.debit)} | دائن: {fmt(manualTotals.credit)} {manualTotals.balanced ? '✓' : `(فرق: ${fmt(Math.abs(manualTotals.diff))})`}
                                </div>
                            </div>
                            <div className="flex justify-end gap-1.5 pt-2 border-t border-slate-100">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowManualModal(false)} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingManual || !manualTotals.balanced} className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold">
                                    {savingManual ? 'جاري الترحيل...' : 'ترحيل القيد'}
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
                        <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between">
                            <h3 className="text-sm font-extrabold">إضافة حساب جديد</h3>
                            <button type="button" onClick={() => setShowAccountModal(false)} className="text-slate-300 hover:text-white"><X size={18} /></button>
                        </div>
                        <form onSubmit={handleCreateAccount} className="p-3.5 space-y-2.5 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">الرمز *</label>
                                    <input type="text" required value={newAccountForm.code} onChange={e => setNewAccountForm(p => ({ ...p, code: e.target.value }))} placeholder="5260" className="w-full h-8 px-2 rounded border border-slate-300 font-mono font-bold" />
                                </div>
                                <div>
                                    <label className="block font-bold text-slate-700 mb-0.5">التصنيف *</label>
                                    <select value={newAccountForm.type} onChange={e => setNewAccountForm(p => ({ ...p, type: e.target.value }))} className="w-full h-8 px-2 rounded border border-slate-300 font-bold">
                                        <option value="ASSET">أصول</option>
                                        <option value="LIABILITY">التزامات</option>
                                        <option value="EQUITY">حقوق ملكية</option>
                                        <option value="REVENUE">إيرادات</option>
                                        <option value="EXPENSE">مصروفات</option>
                                    </select>
                                </div>
                            </div>
                            <input type="text" required value={newAccountForm.name} onChange={e => setNewAccountForm(p => ({ ...p, name: e.target.value }))} placeholder="اسم الحساب بالعربية *" className="w-full h-8 px-2.5 rounded border border-slate-300 font-bold" />
                            <input type="text" value={newAccountForm.nameEn} onChange={e => setNewAccountForm(p => ({ ...p, nameEn: e.target.value }))} placeholder="الاسم بالإنجليزية (اختياري)" className="w-full h-8 px-2.5 rounded border border-slate-300" />
                            <div className="flex justify-end gap-1.5 pt-2 border-t border-slate-100">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowAccountModal(false)} className="h-8 px-3 text-xs font-bold">إلغاء</Button>
                                <Button type="submit" size="sm" disabled={savingAccount} className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold">حفظ الحساب</Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}
