'use client'

import { useEffect, useState } from 'react'
import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
    Wallet,
    Building2,
    ShieldCheck,
    CheckCircle2,
    AlertTriangle,
    TrendingDown,
    Lock,
    History,
    RefreshCw,
    ArrowLeftRight,
    Plus,
    Trash2,
    Landmark,
    X,
    Pencil
} from 'lucide-react'

export default function TreasuryAndAuditPage() {
    const [data, setData] = useState<any>(null)
    const [branches, setBranches] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [actualCashInput, setActualCashInput] = useState('')
    const [shiftNotes, setShiftNotes] = useState('')
    const [submittingShift, setSubmittingShift] = useState(false)
    const [activeTab, setActiveTab] = useState<'ACCOUNTS' | 'SHIFT' | 'AUDIT'>('ACCOUNTS')

    // New/Edit Account Modal
    const [showAccountModal, setShowAccountModal] = useState(false)
    const [editingAccount, setEditingAccount] = useState<any>(null)
    const [accForm, setAccForm] = useState({
        name: '',
        type: 'BANK',
        bankKey: 'BOK',
        accountNumber: '',
        openingBalance: '',
        branchId: '',
        notes: ''
    })
    const [savingAccount, setSavingAccount] = useState(false)

    // Internal Cash <-> Bank Transfer Modal
    const [showTransferModal, setShowTransferModal] = useState(false)
    const [transferForm, setTransferForm] = useState({
        fromAccountId: '',
        toAccountId: '',
        amount: '',
        bankRef: '',
        transferDate: new Date().toISOString().split('T')[0],
        notes: ''
    })
    const [savingTransfer, setSavingTransfer] = useState(false)

    const loadData = async () => {
        setLoading(true)
        try {
            const [res, brRes] = await Promise.all([
                fetch('/api/treasury', { cache: 'no-store' }),
                fetch('/api/branches', { cache: 'no-store' })
            ])
            const json = await res.json()
            if (res.ok) {
                setData(json)
                if (actualCashInput === '' && json.today?.expectedDrawerCash !== undefined) {
                    setActualCashInput(String(Math.max(0, json.today.expectedDrawerCash)))
                }
            }
            if (brRes.ok) {
                const br = await brRes.json()
                if (Array.isArray(br)) setBranches(br)
            }
        } catch (err) {
            console.error(err)
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadData()
    }, [])

    const accounts: any[] = data?.financialAccounts || []
    const transfers: any[] = data?.treasuryTransfers || []
    const liquidity = data?.liquidityTotals || { totalCashBalance: 0, totalBankBalance: 0, grandTotalLiquidity: 0 }
    const expectedCash = data?.today?.expectedDrawerCash || 0
    const parsedActualCash = parseFloat(actualCashInput || '0') || 0
    const liveVariance = Math.round(parsedActualCash - expectedCash)

    const openQuickTransfer = (preset?: 'CASH_TO_BANK' | 'BANK_TO_CASH') => {
        const cashAcc = accounts.find(a => a.type === 'CASH')
        const bankAcc = accounts.find(a => a.type === 'BANK')
        setTransferForm({
            fromAccountId: preset === 'BANK_TO_CASH' ? String(bankAcc?.id || '') : String(cashAcc?.id || accounts[0]?.id || ''),
            toAccountId: preset === 'BANK_TO_CASH' ? String(cashAcc?.id || '') : String(bankAcc?.id || accounts[1]?.id || ''),
            amount: '',
            bankRef: '',
            transferDate: new Date().toISOString().split('T')[0],
            notes: preset === 'CASH_TO_BANK' ? 'توريد نقدية من الخزنة إلى البنك' : preset === 'BANK_TO_CASH' ? 'سحب نقدية من البنك لتغذية الخزنة' : ''
        })
        setShowTransferModal(true)
    }

    const openNewAccount = () => {
        setEditingAccount(null)
        setAccForm({ name: '', type: 'BANK', bankKey: 'BOK', accountNumber: '', openingBalance: '0', branchId: '', notes: '' })
        setShowAccountModal(true)
    }

    const openEditAccount = (acc: any) => {
        setEditingAccount(acc)
        setAccForm({
            name: acc.name || '',
            type: acc.type || 'BANK',
            bankKey: acc.bankKey || 'BOK',
            accountNumber: acc.accountNumber || '',
            openingBalance: String(acc.openingBalance || 0),
            branchId: acc.branchId ? String(acc.branchId) : '',
            notes: acc.notes || ''
        })
        setShowAccountModal(true)
    }

    const handleSaveAccount = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingAccount(true)
        try {
            const method = editingAccount ? 'PUT' : 'POST'
            const payload = editingAccount ? { id: editingAccount.id, ...accForm } : accForm
            const res = await fetch('/api/treasury/accounts', {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            })
            const json = await res.json()
            if (res.ok) {
                setShowAccountModal(false)
                await loadData()
            } else {
                alert(json.error || 'فشل حفظ الحساب')
            }
        } finally {
            setSavingAccount(false)
        }
    }

    const handleSaveTransfer = async (e: React.FormEvent) => {
        e.preventDefault()
        setSavingTransfer(true)
        try {
            const res = await fetch('/api/treasury/transfers', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(transferForm)
            })
            const json = await res.json()
            if (res.ok) {
                setShowTransferModal(false)
                await loadData()
            } else {
                alert(json.error || 'فشل تنفيذ التحويل')
            }
        } finally {
            setSavingTransfer(false)
        }
    }

    const handleDeleteTransfer = async (tr: any) => {
        if (!confirm(`هل تريد إلغاء وحذف التحويل #${tr.transferNumber} (${Number(tr.amount).toLocaleString()} ج.س)؟`)) return
        const res = await fetch(`/api/treasury/transfers?id=${tr.id}`, { method: 'DELETE' })
        if (res.ok) loadData()
        else alert('فشل حذف التحويل')
    }

    const handleShiftClose = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmittingShift(true)
        try {
            const res = await fetch('/api/treasury', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    expectedCash,
                    actualCash: parsedActualCash,
                    totalBank: data?.today?.bankIn || 0,
                    totalCheque: data?.today?.chequeIn || 0,
                    totalExpenses: data?.today?.expensesOut || 0,
                    salesCount: data?.today?.salesCount || 0,
                    notes: shiftNotes
                })
            })
            if (res.ok) {
                alert('تم اعتماد تقفيل اليومية وتسجيله في سجل الرقابة بنجاح!')
                setShiftNotes('')
                loadData()
            } else {
                const err = await res.json()
                alert(err.error || 'فشل حفظ تقفيل اليومية')
            }
        } catch (error) {
            console.error(error)
        } finally {
            setSubmittingShift(false)
        }
    }

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-14">
            <Navbar />

            <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6 animate-fade-in">
                {/* Header */}
                <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                    <div>
                        <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                            الخزائن، الحسابات البنكية، وتقفيل اليومية
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 mt-1">
                            متابعة حية لأرصدة كل خزنة وحساب بنكي (بنكك / فوري)، التحويلات الداخلية بين الكاش والبنك، وتقفيل الوردية
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={openNewAccount}>
                            <Plus size={14} className="text-blue-700" />
                            <span>إضافة خزنة / بنك</span>
                        </Button>
                        <Button variant="primary" size="sm" onClick={() => openQuickTransfer('CASH_TO_BANK')}>
                            <ArrowLeftRight size={14} />
                            <span>تحويل كاش ↔ بنك</span>
                        </Button>
                    </div>
                </div>

                {/* Live Liquidity KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="p-5 border-t-2 border-t-blue-700">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">إجمالي السيولة المتاحة (كاش + بنوك)</span>
                            <Wallet size={17} className="text-blue-700" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-slate-900">
                            {Math.round(liquidity.grandTotalLiquidity).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                            خزائن: {Math.round(liquidity.totalCashBalance).toLocaleString('en-US')} • بنوك: {Math.round(liquidity.totalBankBalance).toLocaleString('en-US')}
                        </p>
                    </Card>

                    <Card className="p-5 border-t-2 border-t-emerald-600">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">صافي المتوقع بالدرج اليوم</span>
                            <Wallet size={17} className="text-emerald-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-emerald-700">
                            {expectedCash.toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                            وارد كاش ({(data?.today?.cashIn || 0).toLocaleString('en-US')}) - منصرف كاش ({(data?.today?.cashExpensesOut ?? data?.today?.expensesOut ?? 0).toLocaleString('en-US')})
                            {data?.today?.todayCashTransfersNet ? ` • تحويلات (${data.today.todayCashTransfersNet > 0 ? '+' : ''}${data.today.todayCashTransfersNet.toLocaleString('en-US')})` : ''}
                        </p>
                    </Card>

                    <Card className="p-5">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">تحصيلات بنوك الشركة اليوم</span>
                            <Building2 size={17} className="text-blue-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-blue-700">
                            {(data?.today?.bankIn || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                        {(data?.today?.supplierDirectTransfers || 0) > 0 && (
                            <p className="text-[11px] font-medium text-purple-700 mt-1.5">
                                + {(data.today.supplierDirectTransfers).toLocaleString('en-US')} ج.س حُوّلت مباشرة لموردين
                            </p>
                        )}
                    </Card>

                    <Card className="p-5">
                        <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-medium text-slate-500">منصرفات اليوم التشغيلية</span>
                            <TrendingDown size={17} className="text-rose-600" />
                        </div>
                        <div className="text-2xl font-bold font-mono text-rose-700">
                            {(data?.today?.expensesOut || 0).toLocaleString('en-US')}{' '}
                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1.5">
                            فواتير اليوم المعتمدة: <strong className="font-mono text-slate-800">{data?.today?.salesCount || 0}</strong>
                        </p>
                    </Card>
                </div>

                {/* Clean Tabs */}
                <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-xl border border-gray-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    <button
                        type="button"
                        onClick={() => setActiveTab('ACCOUNTS')}
                        className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                            activeTab === 'ACCOUNTS' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-gray-100'
                        }`}
                    >
                        <Landmark size={14} />
                        <span>أرصدة الخزائن والبنوك والتحويلات ({accounts.length})</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('SHIFT')}
                        className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                            activeTab === 'SHIFT' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-gray-100'
                        }`}
                    >
                        <Lock size={14} />
                        <span>تقفيل الوردية وتسليم العهدة</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('AUDIT')}
                        className={`flex-1 min-w-[160px] py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                            activeTab === 'AUDIT' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-gray-100'
                        }`}
                    >
                        <ShieldCheck size={14} />
                        <span>سجل الرقابة الأمني ({data?.auditLogs?.length || 0})</span>
                    </button>
                </div>

                {/* TAB 1: MULTI-ACCOUNT TREASURY & TRANSFERS */}
                {activeTab === 'ACCOUNTS' && (
                    <div className="space-y-6">
                        {/* Quick Transfer Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-gray-200 rounded-xl p-4">
                            <div>
                                <h2 className="text-sm font-bold text-slate-900">الحسابات المالية والخزائن النشطة</h2>
                                <p className="text-xs text-slate-500">الرصيد الحي = الرصيد الافتتاحي + صافي المبيعات والتحصيلات − المنصرفات ± التحويلات الداخلية</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button variant="secondary" size="sm" onClick={() => openQuickTransfer('CASH_TO_BANK')}>
                                    <span>توريد كاش للبنك</span>
                                </Button>
                                <Button variant="secondary" size="sm" onClick={() => openQuickTransfer('BANK_TO_CASH')}>
                                    <span>سحب كاش من البنك</span>
                                </Button>
                                <Button variant="secondary" size="sm" onClick={loadData}>
                                    <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                                    <span>تحديث</span>
                                </Button>
                            </div>
                        </div>

                        {/* Account Cards Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {accounts.map((acc: any) => (
                                <Card
                                    key={acc.id}
                                    className={`p-5 space-y-3 border-t-2 ${
                                        acc.type === 'CASH' ? 'border-t-emerald-600' : 'border-t-blue-700'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div
                                                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                                    acc.type === 'CASH'
                                                        ? 'bg-emerald-50 text-emerald-700'
                                                        : 'bg-blue-50 text-blue-700'
                                                }`}
                                            >
                                                {acc.type === 'CASH' ? <Wallet size={17} /> : <Landmark size={17} />}
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className="text-sm font-bold text-slate-900 truncate">{acc.name}</h3>
                                                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                                    <span>{acc.type === 'CASH' ? 'خزنة نقدية' : 'حساب بنكي'}</span>
                                                    {acc.accountNumber && (
                                                        <span dir="ltr" className="font-mono text-slate-400">• {acc.accountNumber}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => openEditAccount(acc)}
                                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                                            title="تعديل الرصيد الافتتاحي أو الاسم"
                                        >
                                            <Pencil size={14} />
                                        </button>
                                    </div>

                                    <div>
                                        <div className="text-[11px] text-slate-500">الرصيد الحي الحالي</div>
                                        <div
                                            className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                                                acc.currentBalance >= 0 ? 'text-slate-900' : 'text-rose-700'
                                            }`}
                                        >
                                            {acc.currentBalance.toLocaleString('en-US')}{' '}
                                            <span className="text-xs font-sans font-normal text-slate-400">ج.س</span>
                                        </div>
                                    </div>

                                    <div className="pt-3 border-t border-gray-100 grid grid-cols-2 gap-2 text-[11px]">
                                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                                            <span className="text-slate-400 block">افتتاحي</span>
                                            <span className="font-mono font-semibold text-slate-700">
                                                {(acc.openingBalance || 0).toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                                            <span className="text-slate-400 block">صافي حركة اليوم</span>
                                            <span
                                                dir="ltr"
                                                className={`inline-block font-mono font-semibold ${
                                                    acc.todayNet >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                                }`}
                                            >
                                                {acc.todayNet > 0 ? '+' : ''}
                                                {(acc.todayNet || 0).toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                                            <span className="text-slate-400 block">تحصيلات / وارد</span>
                                            <span className="font-mono font-semibold text-emerald-700">
                                                +{(acc.operationalIn + acc.transfersIn).toLocaleString('en-US')}
                                            </span>
                                        </div>
                                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                                            <span className="text-slate-400 block">منصرفات / صادر</span>
                                            <span className="font-mono font-semibold text-rose-700">
                                                -{(acc.operationalOut + acc.transfersOut).toLocaleString('en-US')}
                                            </span>
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </div>

                        {/* Transfers History Table */}
                        <Card className="p-0 overflow-hidden">
                            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <ArrowLeftRight size={16} className="text-blue-700" />
                                    <h3 className="text-sm font-bold text-slate-900">سجل التحويلات الداخلية (خزنة ↔ بنك)</h3>
                                </div>
                                <span className="text-xs text-slate-500">{transfers.length} حركة</span>
                            </div>

                            {transfers.length === 0 ? (
                                <div className="p-10 text-center text-xs text-slate-400">
                                    لا توجد تحويلات داخلية مسجلة حتى الآن. استخدم زر «تحويل كاش ↔ بنك» لتوثيق التوريد للبنك أو السحب النقدي.
                                </div>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="premium-table">
                                        <thead>
                                            <tr>
                                                <th>رقم الحركة</th>
                                                <th>التاريخ</th>
                                                <th>من حساب</th>
                                                <th>إلى حساب</th>
                                                <th>المبلغ</th>
                                                <th>مرجع / إشعار</th>
                                                <th>ملاحظات</th>
                                                <th className="w-10" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {transfers.map((tr: any) => (
                                                <tr key={tr.id}>
                                                    <td className="font-mono font-semibold text-slate-700">#{tr.transferNumber}</td>
                                                    <td className="text-slate-500 whitespace-nowrap">
                                                        {new Date(tr.transferDate).toLocaleDateString('ar-SD')}
                                                    </td>
                                                    <td className="font-semibold text-rose-700">{tr.fromAccount?.name}</td>
                                                    <td className="font-semibold text-emerald-700">{tr.toAccount?.name}</td>
                                                    <td className="font-mono font-bold text-slate-900">
                                                        {Number(tr.amount).toLocaleString('en-US')} ج.س
                                                    </td>
                                                    <td className="font-mono text-slate-600">{tr.bankRef || '—'}</td>
                                                    <td className="text-slate-500">{tr.notes || '—'}</td>
                                                    <td>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteTransfer(tr)}
                                                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                                            title="حذف التحويل"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Card>

                        {/* Direct-to-Supplier Transfers Info Card */}
                        {(data?.supplierDirectTransfers || []).length > 0 && (
                            <Card className="p-5 space-y-3">
                                <h3 className="text-sm font-bold text-slate-900">
                                    حوالات العملاء المباشرة لحسابات الموردين (تُخصم من حساب المورد ولا تدخل خزائن الشركة)
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {(data.supplierDirectTransfers || []).map((st: any, idx: number) => (
                                        <div key={idx} className="p-3.5 rounded-lg bg-purple-50/70 border border-purple-200/80 space-y-1">
                                            <div className="flex justify-between items-center">
                                                <span className="text-xs font-bold text-purple-950">{st.supplierName}</span>
                                                <span className="text-[11px] font-semibold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                                                    {st.count} إشعار
                                                </span>
                                            </div>
                                            <div className="text-lg font-bold font-mono text-purple-800">
                                                {Math.round(st.totalAmount).toLocaleString('en-US')}{' '}
                                                <span className="text-xs font-sans font-normal">ج.س</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}
                    </div>
                )}

                {/* TAB 2: SHIFT CLOSE + 30-SECOND 5-BANK RECONCILIATION */}
                {activeTab === 'SHIFT' && (
                    <div className="space-y-5">
                        {/* Fast 30-Second All-Channels & 5-Company-Banks Daily Reconciliation Summary */}
                        <Card className="p-0 overflow-hidden border-t-2 border-t-blue-700">
                            <div className="px-5 py-3.5 border-b border-gray-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <Landmark size={16} className="text-blue-700" />
                                    <div>
                                        <h2 className="text-sm font-bold text-slate-900">
                                            ملخص مطابقة اليومية السريع — البنوك الخمسة وكافة القنوات
                                        </h2>
                                        <p className="text-[11px] text-slate-500">
                                            تاريخ اليوم ({data?.today?.date || '—'}) · مراجعة فورية قبل اعتماد تقفيل الوردية
                                        </p>
                                    </div>
                                </div>
                                <Button variant="secondary" size="sm" onClick={loadData}>
                                    <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                                    <span>تحديث الأرقام</span>
                                </Button>
                            </div>

                            {/* Channel Summary Strip (Cash | Company Banks | Customer Balance | Supplier Direct) */}
                            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-b border-gray-100">
                                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
                                    <span className="text-[11px] font-semibold text-emerald-900 block">
                                        صافي الكاش المتوقع بالدرج
                                    </span>
                                    <div className="font-mono font-bold text-lg text-emerald-800 tabular-nums mt-0.5">
                                        {expectedCash.toLocaleString('en-US')}{' '}
                                        <span className="text-[10px] font-sans font-normal">ج.س</span>
                                    </div>
                                    <span className="text-[10px] text-emerald-800/80 block mt-0.5">
                                        مبيعات ({(data?.today?.cashSales || 0).toLocaleString('en-US')}) + إيداعات ({(data?.today?.cashDeposits || 0).toLocaleString('en-US')}) − منصرف كاش ({(data?.today?.cashExpensesOut || 0).toLocaleString('en-US')})
                                    </span>
                                </div>

                                <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200">
                                    <span className="text-[11px] font-semibold text-blue-900 block">
                                        تحصيلات البنوك الخمسة اليوم
                                    </span>
                                    <div className="font-mono font-bold text-lg text-blue-800 tabular-nums mt-0.5">
                                        {(data?.today?.bankIn || 0).toLocaleString('en-US')}{' '}
                                        <span className="text-[10px] font-sans font-normal">ج.س</span>
                                    </div>
                                    <span className="text-[10px] text-blue-800/80 block mt-0.5">
                                        منصرفات بنكية اليوم: {(data?.today?.bankExpensesOut || 0).toLocaleString('en-US')} ج.س
                                    </span>
                                </div>

                                <div className="p-3 rounded-lg bg-teal-50/70 border border-teal-200">
                                    <span className="text-[11px] font-semibold text-teal-900 block">
                                        خصم من أرصدة العملاء اليوم
                                    </span>
                                    <div className="font-mono font-bold text-lg text-teal-800 tabular-nums mt-0.5">
                                        {(data?.today?.customerBalanceDeductions || 0).toLocaleString('en-US')}{' '}
                                        <span className="text-[10px] font-sans font-normal">ج.س</span>
                                    </div>
                                    <span className="text-[10px] text-teal-800/80 block mt-0.5">
                                        قيد غير نقدي (لا يدخل درج الخزينة){(data?.today?.autoSurplusTransferred || 0) > 0 ? ` · فائض مرحّل +${data.today.autoSurplusTransferred.toLocaleString('en-US')}` : ''}
                                    </span>
                                </div>

                                <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200">
                                    <span className="text-[11px] font-semibold text-indigo-900 block">
                                        تحويلات مباشرة لموردين اليوم
                                    </span>
                                    <div className="font-mono font-bold text-lg text-indigo-800 tabular-nums mt-0.5">
                                        {(data?.today?.supplierDirectTransfers || 0).toLocaleString('en-US')}{' '}
                                        <span className="text-[10px] font-sans font-normal">ج.س</span>
                                    </div>
                                    <span className="text-[10px] text-indigo-800/80 block mt-0.5">
                                        تُقيّد بحساب المورد مباشرة (لا تدخل بنوك الشركة)
                                    </span>
                                </div>
                            </div>

                            {/* 5 Company Banks Breakdown Table */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead className="bg-slate-50 border-b border-gray-200 text-[11px] font-semibold text-slate-600">
                                        <tr>
                                            <th className="py-2 px-4">الحساب البنكي (بنوك الشركة الخمسة)</th>
                                            <th className="py-2 px-3 text-center">إشعارات اليوم</th>
                                            <th className="py-2 px-3 text-center">وارد اليوم (+)</th>
                                            <th className="py-2 px-3 text-center">صادر / منصرف اليوم (−)</th>
                                            <th className="py-2 px-3 text-center">صافي اليوم</th>
                                            <th className="py-2 px-4 text-left">الرصيد الإجمالي الحالي</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {(data?.companyBanksToday || []).map((bank: any) => (
                                            <tr key={bank.key} className="hover:bg-slate-50/60">
                                                <td className="py-2.5 px-4 font-bold text-slate-900 flex items-center gap-2">
                                                    <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                                                    <span>{bank.name}</span>
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums">
                                                    {bank.receiptsCount}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono font-semibold text-emerald-700 tabular-nums">
                                                    +{Number(bank.todayIn || 0).toLocaleString('en-US')}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono font-semibold text-rose-700 tabular-nums">
                                                    -{Number(bank.todayOut || 0).toLocaleString('en-US')}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                                                    <span
                                                        dir="ltr"
                                                        className={
                                                            bank.todayNet > 0
                                                                ? 'text-emerald-700'
                                                                : bank.todayNet < 0
                                                                ? 'text-rose-700'
                                                                : 'text-slate-400'
                                                        }
                                                    >
                                                        {bank.todayNet > 0 ? '+' : ''}
                                                        {Number(bank.todayNet || 0).toLocaleString('en-US')}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-4 text-left font-mono font-bold text-slate-900 tabular-nums">
                                                    {Number(bank.currentBalance || 0).toLocaleString('en-US')}{' '}
                                                    <span className="text-[10px] font-sans font-normal text-slate-400">ج.س</span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Card>

                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <Card className="p-6 space-y-4">
                            <div className="flex items-center gap-2.5 border-b border-gray-100 pb-3">
                                <div className="p-2 rounded-lg bg-blue-50 text-blue-700">
                                    <Lock size={17} />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-slate-900">تقفيل اليومية وتسليم العهدة</h2>
                                    <p className="text-xs text-slate-500">مطابقة النقدية الفعلية بالخزنة نهاية الدوام</p>
                                </div>
                            </div>

                            <form onSubmit={handleShiftClose} className="space-y-4">
                                <div>
                                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                                        النقدية الفعلية المعدودة بالخزنة الآن (ج.س):
                                    </label>
                                    <input
                                        type="number"
                                        value={actualCashInput}
                                        onChange={e => setActualCashInput(e.target.value)}
                                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 font-mono font-bold text-lg outline-none"
                                        required
                                    />
                                </div>

                                <div
                                    className={`p-3 rounded-lg text-xs font-semibold flex justify-between items-center border ${
                                        liveVariance === 0
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : liveVariance > 0
                                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                                            : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                >
                                    <span>
                                        {liveVariance === 0
                                            ? 'الخزنة مطابقة تماماً'
                                            : liveVariance > 0
                                            ? 'زيادة في الصندوق:'
                                            : 'عجز في الصندوق:'}
                                    </span>
                                    <span dir="ltr" className="font-mono text-sm font-bold">
                                        {liveVariance > 0 ? `+${liveVariance.toLocaleString('en-US')}` : liveVariance.toLocaleString('en-US')} ج.س
                                    </span>
                                </div>

                                <div>
                                    <label className="text-xs font-medium text-slate-600 block mb-1">ملاحظات التسليم (اختياري):</label>
                                    <textarea
                                        value={shiftNotes}
                                        onChange={e => setShiftNotes(e.target.value)}
                                        rows={2}
                                        placeholder="مثال: تم تسليم النقدية للمدير المالي..."
                                        className="w-full p-2.5 rounded-lg border border-gray-200 text-xs outline-none focus:border-blue-600"
                                    />
                                </div>

                                <Button type="submit" disabled={submittingShift} variant="primary" className="w-full">
                                    {submittingShift ? 'جاري الاعتماد...' : 'اعتماد وتوثيق تقفيل اليومية'}
                                </Button>
                            </form>
                        </Card>

                        <div className="lg:col-span-2">
                            <Card className="p-0 overflow-hidden">
                                <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
                                    <History size={16} className="text-slate-500" />
                                    <h2 className="text-sm font-bold text-slate-900">سجل تقفيل الورديات السابقة</h2>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="premium-table">
                                        <thead>
                                            <tr>
                                                <th>التاريخ</th>
                                                <th>الموظف</th>
                                                <th>المتوقع</th>
                                                <th>الفعلي</th>
                                                <th>الفرق</th>
                                                <th>ملاحظات</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(data?.shiftCloses || []).length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} className="p-8 text-center text-slate-400">
                                                        لا توجد عمليات تقفيل مسجلة بعد
                                                    </td>
                                                </tr>
                                            ) : (
                                                (data?.shiftCloses || []).map((sc: any) => (
                                                    <tr key={sc.id}>
                                                        <td className="text-slate-600">{new Date(sc.createdAt).toLocaleString('ar-SD')}</td>
                                                        <td className="font-semibold">{sc.closedByName || 'النظام'}</td>
                                                        <td className="font-mono">{sc.expectedCash.toLocaleString('en-US')}</td>
                                                        <td className="font-mono">{sc.actualCash.toLocaleString('en-US')}</td>
                                                        <td
                                                            className={`font-mono font-bold ${
                                                                sc.varianceCash === 0
                                                                    ? 'text-emerald-600'
                                                                    : sc.varianceCash > 0
                                                                    ? 'text-blue-600'
                                                                    : 'text-rose-600'
                                                            }`}
                                                        >
                                                            {sc.varianceCash > 0 ? `+${sc.varianceCash.toLocaleString('en-US')}` : sc.varianceCash.toLocaleString('en-US')}
                                                        </td>
                                                        <td className="text-slate-500">{sc.notes || '—'}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        </div>
                        </div>
                    </div>
                )}

                {/* TAB 3: AUDIT LOG */}
                {activeTab === 'AUDIT' && (
                    <Card className="p-0 overflow-hidden">
                        <div className="px-5 py-4 border-b border-gray-100">
                            <h2 className="text-sm font-bold text-slate-900">سجل الرقابة والتدقيق الزمني (Audit Log)</h2>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="premium-table">
                                <thead>
                                    <tr>
                                        <th>المستوى</th>
                                        <th>العملية</th>
                                        <th>البيان التفصيلي</th>
                                        <th>المستخدم</th>
                                        <th>التوقيت</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(data?.auditLogs || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="p-8 text-center text-slate-400">
                                                لا توجد سجلات رقابية بعد
                                            </td>
                                        </tr>
                                    ) : (
                                        (data?.auditLogs || []).map((log: any) => (
                                            <tr key={log.id}>
                                                <td>
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                                                            log.severity === 'CRITICAL'
                                                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                                : log.severity === 'WARNING'
                                                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        }`}
                                                    >
                                                        {log.severity === 'CRITICAL' && <AlertTriangle size={11} />}
                                                        {log.severity}
                                                    </span>
                                                </td>
                                                <td className="font-mono text-blue-700 font-semibold">{log.action}</td>
                                                <td className="text-slate-800">{log.summary}</td>
                                                <td className="text-slate-600">{log.username || 'النظام'}</td>
                                                <td className="text-slate-500 whitespace-nowrap">
                                                    {new Date(log.createdAt).toLocaleString('ar-SD')}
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

            {/* MODAL: ADD / EDIT FINANCIAL ACCOUNT */}
            {showAccountModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-gray-200 shadow-2xl w-full max-w-md p-6 space-y-4">
                        <div className="flex justify-between items-center border-b border-gray-100 pb-3">
                            <h3 className="text-sm font-bold text-slate-900">
                                {editingAccount ? 'تعديل الحساب المالي' : 'إضافة خزنة أو حساب بنكي جديد'}
                            </h3>
                            <button type="button" onClick={() => setShowAccountModal(false)} className="text-slate-400 hover:text-slate-700">
                                <X size={17} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveAccount} className="space-y-3.5 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">اسم الحساب / الخزنة *</label>
                                <input
                                    type="text"
                                    required
                                    value={accForm.name}
                                    onChange={e => setAccForm(p => ({ ...p, name: e.target.value }))}
                                    placeholder="مثال: حساب بنكك الرئيسي أو خزنة فرع الإشلاق"
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600"
                                />
                            </div>

                            {!editingAccount && (
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block font-semibold text-slate-700 mb-1">نوع الحساب</label>
                                        <select
                                            value={accForm.type}
                                            onChange={e => setAccForm(p => ({ ...p, type: e.target.value }))}
                                            className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600 bg-white"
                                        >
                                            <option value="BANK">حساب بنكي</option>
                                            <option value="CASH">خزنة كاش</option>
                                        </select>
                                    </div>
                                    {accForm.type === 'BANK' ? (
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">تصنيف البنك</label>
                                            <select
                                                value={accForm.bankKey}
                                                onChange={e => setAccForm(p => ({ ...p, bankKey: e.target.value }))}
                                                className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600 bg-white"
                                            >
                                                <option value="BANK_SOUQ">بنك السوق</option>
                                                <option value="BANK_GHABAT">بنك الغابات</option>
                                                <option value="BANK_MANTIGA">بنك المنطقة</option>
                                                <option value="BANK_MANAGER">بنك المدير</option>
                                                <option value="BANK_RESERVE">بنك احتياطي</option>
                                                <option value="BOK">بنك الخرطوم (سابق)</option>
                                                <option value="FAISAL">بنك فيصل (سابق)</option>
                                                <option value="OMDURMAN">أم درمان (سابق)</option>
                                                <option value="OTHER">بنك آخر</option>
                                            </select>
                                        </div>
                                    ) : (
                                        <div>
                                            <label className="block font-semibold text-slate-700 mb-1">الفرع</label>
                                            <select
                                                value={accForm.branchId}
                                                onChange={e => setAccForm(p => ({ ...p, branchId: e.target.value }))}
                                                className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600 bg-white"
                                            >
                                                <option value="">الفرع النشط</option>
                                                {branches.map(b => (
                                                    <option key={b.id} value={b.id}>{b.name}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">الرصيد الافتتاحي (ج.س)</label>
                                    <input
                                        type="number"
                                        value={accForm.openingBalance}
                                        onChange={e => setAccForm(p => ({ ...p, openingBalance: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono font-semibold outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">رقم الحساب (اختياري)</label>
                                    <input
                                        type="text"
                                        dir="ltr"
                                        value={accForm.accountNumber}
                                        onChange={e => setAccForm(p => ({ ...p, accountNumber: e.target.value }))}
                                        placeholder="1234567"
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono text-left outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowAccountModal(false)}>
                                    إلغاء
                                </Button>
                                <Button type="submit" variant="primary" size="sm" disabled={savingAccount}>
                                    {savingAccount ? 'جاري الحفظ...' : 'حفظ الحساب'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: INTERNAL TRANSFER (CASH <-> BANK) */}
            {showTransferModal && (
                <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-gray-200 shadow-2xl w-full max-w-md p-6 space-y-4">
                        <div className="flex justify-between items-center border-b border-gray-100 pb-3">
                            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                                <ArrowLeftRight size={16} className="text-blue-700" />
                                <span>تسجيل تحويل مالي داخلي (خزنة ↔ بنك)</span>
                            </h3>
                            <button type="button" onClick={() => setShowTransferModal(false)} className="text-slate-400 hover:text-slate-700">
                                <X size={17} />
                            </button>
                        </div>

                        <form onSubmit={handleSaveTransfer} className="space-y-3.5 text-xs">
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">من حساب (المصدر) *</label>
                                <select
                                    required
                                    value={transferForm.fromAccountId}
                                    onChange={e => setTransferForm(p => ({ ...p, fromAccountId: e.target.value }))}
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600"
                                >
                                    <option value="">اختر حساب المصدر...</option>
                                    {accounts.map(a => (
                                        <option key={a.id} value={a.id}>
                                            {a.name} (الرصيد: {a.currentBalance.toLocaleString('en-US')} ج.س)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">إلى حساب (المستلم) *</label>
                                <select
                                    required
                                    value={transferForm.toAccountId}
                                    onChange={e => setTransferForm(p => ({ ...p, toAccountId: e.target.value }))}
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600"
                                >
                                    <option value="">اختر حساب الوجهة...</option>
                                    {accounts.map(a => (
                                        <option key={a.id} value={a.id}>
                                            {a.name} (الرصيد: {a.currentBalance.toLocaleString('en-US')} ج.س)
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">المبلغ (ج.س) *</label>
                                    <input
                                        type="number"
                                        required
                                        min="1"
                                        value={transferForm.amount}
                                        onChange={e => setTransferForm(p => ({ ...p, amount: e.target.value }))}
                                        placeholder="مثال: 2000000"
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono font-bold outline-none focus:border-blue-600"
                                    />
                                </div>
                                <div>
                                    <label className="block font-semibold text-slate-700 mb-1">تاريخ التحويل</label>
                                    <input
                                        type="date"
                                        value={transferForm.transferDate}
                                        onChange={e => setTransferForm(p => ({ ...p, transferDate: e.target.value }))}
                                        className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono outline-none focus:border-blue-600"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">رقم الإشعار / المرجع (اختياري)</label>
                                <input
                                    type="text"
                                    value={transferForm.bankRef}
                                    onChange={e => setTransferForm(p => ({ ...p, bankRef: e.target.value }))}
                                    placeholder="آخر 5 أرقام أو رقم إيصال الإيداع..."
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 font-mono outline-none focus:border-blue-600"
                                />
                            </div>

                            <div>
                                <label className="block font-semibold text-slate-700 mb-1">البيان / الملاحظات</label>
                                <input
                                    type="text"
                                    value={transferForm.notes}
                                    onChange={e => setTransferForm(p => ({ ...p, notes: e.target.value }))}
                                    placeholder="مثال: توريد مبيعات اليوم لبنك الخرطوم..."
                                    className="w-full border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="secondary" size="sm" onClick={() => setShowTransferModal(false)}>
                                    إلغاء
                                </Button>
                                <Button type="submit" variant="primary" size="sm" disabled={savingTransfer}>
                                    {savingTransfer ? 'جاري التنفيذ...' : 'اعتماد التحويل'}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </main>
    )
}
