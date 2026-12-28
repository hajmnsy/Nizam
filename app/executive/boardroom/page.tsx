'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Printer,
    ArrowRight,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    ShieldAlert,
    Building2,
    Landmark,
    Factory,
    Briefcase,
    Scale,
    Loader2
} from 'lucide-react'

function fmt(n: number | null | undefined) {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export default function ExecutiveBoardroomPackPage() {
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [data, setData] = useState<any>(null)

    const loadPack = async () => {
        setLoading(true)
        setError(null)
        try {
            const res = await fetch('/api/executive/boardroom', { cache: 'no-store' })
            const json = await res.json()
            if (!res.ok) {
                setError(json.error || 'تعذر تحميل التقرير التنفيذي')
                return
            }
            setData(json)
        } catch {
            setError('تعذر الاتصال بالخادم')
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadPack()
    }, [])

    const cur = data?.tenant?.baseCurrencySymbol || 'ج.س'

    return (
        <main className="min-h-screen bg-[#edf1f7] print:bg-white font-sans pb-8 print:pb-0" dir="rtl">
            <div className="print:hidden">
                <Navbar />
            </div>

            {/* Print Action Toolbar */}
            <div className="print:hidden max-w-[960px] mx-auto px-4 pt-3 pb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <Link
                        href="/executive"
                        className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                        <ArrowRight className="w-3.5 h-3.5" />
                        العودة للوحة التنفيذية
                    </Link>
                    <span className="text-xs font-bold text-slate-500">
                        تقرير A4 موحد عبر جميع منظومات ميزان ERP الـ 11
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="secondary" onClick={loadPack} className="h-8 px-2.5 text-xs">
                        <RefreshCw className={`w-3.5 h-3.5 ml-1 ${loading ? 'animate-spin' : ''}`} />
                        تحديث الأرقام
                    </Button>
                    <Button size="sm" onClick={() => window.print()} className="h-8 px-3.5 text-xs bg-slate-900 hover:bg-slate-800 text-white">
                        <Printer className="w-3.5 h-3.5 ml-1.5" />
                        طباعة / حفظ PDF (A4)
                    </Button>
                </div>
            </div>

            {loading ? (
                <div className="max-w-[960px] mx-auto bg-white rounded-2xl border border-slate-200 p-16 flex items-center justify-center gap-2 text-sm text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                    جاري تجميع ملف مجلس الإدارة التنفيذي من دفتر الأستاذ وجميع المنظومات...
                </div>
            ) : error ? (
                <div className="max-w-[960px] mx-auto bg-white rounded-2xl border border-rose-200 p-12 text-center text-rose-700 font-bold">
                    {error}
                </div>
            ) : data ? (
                <article className="max-w-[960px] mx-auto bg-white border border-slate-200 print:border-0 rounded-2xl print:rounded-none shadow-lg print:shadow-none p-6 print:p-4 space-y-4">
                    {/* Official Boardroom Header */}
                    <header className="border-b-2 border-slate-900 pb-3 flex items-center justify-between gap-4">
                        <div>
                            <div className="text-[11px] font-black text-blue-700 tracking-wide">
                                ملف مجلس الإدارة التنفيذي — EXECUTIVE BOARDROOM PACK (MIZAN ERP)
                            </div>
                            <h1 className="text-xl font-black text-slate-950 mt-0.5">{data.tenant?.name || 'ميزان ERP'}</h1>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                                الفترة المالية: <strong>{data.periodLabel} ({data.periodKey})</strong>
                                {data.tenant?.taxNumber ? ` • الرقم الضريبي: ${data.tenant.taxNumber}` : ''}
                                {` • تاريخ الإصدار: ${new Date(data.generatedAt).toLocaleString('ar-EG')}`}
                            </div>
                        </div>
                        <div className="text-left shrink-0">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black border ${
                                data.finance.isBalanced
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                    : 'bg-rose-50 text-rose-800 border-rose-300'
                            }`}>
                                <Scale className="w-3.5 h-3.5" />
                                {data.finance.isBalanced ? 'ميزان المراجعة متوازن 100%' : 'يتطلب مراجعة التوازن'}
                            </span>
                            <div className="text-[10.5px] font-mono text-slate-500 mt-1">
                                إجمالي الحركة: {fmt(data.finance.trialBalanceTotal)} {cur}
                            </div>
                        </div>
                    </header>

                    {/* Section 1: Headline Executive KPIs (6 cards) */}
                    <section className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        <div className="p-2.5 rounded-xl border border-blue-200 bg-blue-50/50">
                            <div className="text-[10px] font-bold text-blue-800">إجمالي الإيرادات</div>
                            <div className="text-sm font-black font-mono text-blue-950 mt-0.5">{fmt(data.finance.totalRevenue)}</div>
                            <div className="text-[9.5px] text-blue-700 font-bold">{cur}</div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50">
                            <div className="text-[10px] font-bold text-emerald-800">صافي الربح (FI)</div>
                            <div className="text-sm font-black font-mono text-emerald-950 mt-0.5">{fmt(data.finance.netProfit)}</div>
                            <div className="text-[9.5px] text-emerald-700 font-bold">هامش {data.finance.netMarginPct}%</div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50">
                            <div className="text-[10px] font-bold text-slate-600">إجمالي الأصول</div>
                            <div className="text-sm font-black font-mono text-slate-950 mt-0.5">{fmt(data.finance.totalAssets)}</div>
                            <div className="text-[9.5px] text-slate-500 font-bold">أصول ثابتة: {fmt(data.assetsAndPm.netBookValue)}</div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-sky-200 bg-sky-50/50">
                            <div className="text-[10px] font-bold text-sky-800">النقد والبنوك</div>
                            <div className="text-sm font-black font-mono text-sky-950 mt-0.5">{fmt(data.finance.cashAndBanks)}</div>
                            <div className="text-[9.5px] text-sky-700 font-bold">ذمم عملاء: {fmt(data.finance.accountsReceivable)}</div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-cyan-200 bg-cyan-50/50">
                            <div className="text-[10px] font-bold text-cyan-800">محفظة العقود (PS)</div>
                            <div className="text-sm font-black font-mono text-cyan-950 mt-0.5">{fmt(data.commercialAndPs.contractsTotalValue)}</div>
                            <div className="text-[9.5px] text-cyan-700 font-bold">إنجاز {data.commercialAndPs.contractsAvgProgressPct}%</div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50">
                            <div className="text-[10px] font-bold text-indigo-800">فرص المبيعات (CRM)</div>
                            <div className="text-sm font-black font-mono text-indigo-950 mt-0.5">{fmt(data.commercialAndPs.crmOpenPipelineValue)}</div>
                            <div className="text-[9.5px] text-indigo-700 font-bold">متوقع: {fmt(data.commercialAndPs.crmWeightedForecast)}</div>
                        </div>
                    </section>

                    {/* Section 2: 4-Quadrant ERP Pillar Scorecard */}
                    <section className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        {/* Q1: Financial Position */}
                        <div className="border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <h2 className="font-black text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-1">
                                <Landmark className="w-4 h-4 text-blue-700" />
                                1. المركز المالي وقائمة الدخل (SAP FI / CO-OM)
                            </h2>
                            <div className="grid grid-cols-2 gap-y-1 text-[11.5px]">
                                <span className="text-slate-500">تكلفة البضاعة المباعة (COGS):</span>
                                <span className="font-mono font-bold text-left">{fmt(data.finance.totalCogs)} {cur}</span>
                                <span className="text-slate-500">مجمل الربح التشغيلي:</span>
                                <span className="font-mono font-black text-emerald-700 text-left">{fmt(data.finance.grossProfit)} ({data.finance.grossMarginPct}%)</span>
                                <span className="text-slate-500">المصروفات التشغيلية والإدارية:</span>
                                <span className="font-mono font-bold text-rose-700 text-left">{fmt(data.finance.operatingExpenses)} {cur}</span>
                                <span className="text-slate-500">إجمالي الالتزامات / حقوق الملكية:</span>
                                <span className="font-mono font-bold text-left">{fmt(data.finance.totalLiabilities)} / {fmt(data.finance.totalEquity)}</span>
                                <span className="text-slate-500">تجاوزات الموازنة التقديرية (CO-OM):</span>
                                <span className={`font-mono font-black text-left ${data.budgets.overrunsCount > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                    {data.budgets.overrunsCount} بند (من {data.budgets.itemsCount})
                                </span>
                            </div>
                        </div>

                        {/* Q2: Industrial Operations (PP / QM / FI-AA / PM) */}
                        <div className="border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <h2 className="font-black text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-1">
                                <Factory className="w-4 h-4 text-teal-700" />
                                2. التصنيع والجودة والأصول والصيانة (PP / QM / FI-AA / PM)
                            </h2>
                            <div className="grid grid-cols-2 gap-y-1 text-[11.5px]">
                                <span className="text-slate-500">أوامر الإنتاج المكتملة (PP):</span>
                                <span className="font-mono font-bold text-left">{data.manufacturingAndQm.completedOrders} / {data.manufacturingAndQm.totalOrders} ({fmt(data.manufacturingAndQm.unitsProduced)} وحدة)</span>
                                <span className="text-slate-500">معدل قبول شهادات الجودة (QM):</span>
                                <span className="font-mono font-black text-teal-700 text-left">{data.manufacturingAndQm.qcPassRatePct}% ({data.manufacturingAndQm.qcInspectionsCount} فحوصات)</span>
                                <span className="text-slate-500">القيمة الدفترية للأصول الثابتة (FI-AA):</span>
                                <span className="font-mono font-bold text-left">{fmt(data.assetsAndPm.netBookValue)} ({data.assetsAndPm.assetsCount} أصول)</span>
                                <span className="text-slate-500">مجمع الإهلاك المرحّل:</span>
                                <span className="font-mono font-bold text-left">{fmt(data.assetsAndPm.accumulatedDepreciation)} {cur}</span>
                                <span className="text-slate-500">تكلفة الصيانة المرحّلة (5245) والتوقف:</span>
                                <span className="font-mono font-bold text-orange-800 text-left">{fmt(data.assetsAndPm.pmTotalCost)} {cur} ({data.assetsAndPm.pmDowntimeHours} س)</span>
                            </div>
                        </div>

                        {/* Q3: Commercial, Contracts & Supply */}
                        <div className="border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <h2 className="font-black text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-1">
                                <Briefcase className="w-4 h-4 text-cyan-700" />
                                3. المشاريع والعقود والمشتريات (PS / CRM / MM)
                            </h2>
                            <div className="grid grid-cols-2 gap-y-1 text-[11.5px]">
                                <span className="text-slate-500">العقود النشطة وإجمالي المحفظة (PS):</span>
                                <span className="font-mono font-bold text-left">{data.commercialAndPs.activeContractsCount} نشط / {fmt(data.commercialAndPs.contractsTotalValue)} {cur}</span>
                                <span className="text-slate-500">المحصّل من العقود والمشاريع:</span>
                                <span className="font-mono font-black text-emerald-700 text-left">{fmt(data.commercialAndPs.contractsCollectedAmount)} {cur}</span>
                                <span className="text-slate-500">الفرص البيعية المفتوحة (CRM):</span>
                                <span className="font-mono font-bold text-left">{data.commercialAndPs.crmOpenDealsCount} فرصة ({fmt(data.commercialAndPs.crmOpenPipelineValue)})</span>
                                <span className="text-slate-500">الموردون وعروض الأسعار المفتوحة (RFQ):</span>
                                <span className="font-mono font-bold text-left">{data.supplyAndGovernance.suppliersCount} مورد • {data.supplyAndGovernance.openRfqsCount} RFQ</span>
                            </div>
                        </div>

                        {/* Q4: HCM, Governance & Control */}
                        <div className="border border-slate-200 rounded-xl p-3 space-y-1.5">
                            <h2 className="font-black text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-1">
                                <Building2 className="w-4 h-4 text-indigo-700" />
                                4. رأس المال البشري والحوكمة والرقابة (HCM / GRC)
                            </h2>
                            <div className="grid grid-cols-2 gap-y-1 text-[11.5px]">
                                <span className="text-slate-500">الموظفون النشطون (HCM):</span>
                                <span className="font-mono font-bold text-left">{data.supplyAndGovernance.activeEmployeesCount} موظف</span>
                                <span className="text-slate-500">حسابات النظام بمصفوفة الصلاحيات (RBAC):</span>
                                <span className="font-mono font-bold text-left">{data.supplyAndGovernance.rbacUsersCount} مستخدم</span>
                                <span className="text-slate-500">سجل التدقيق السيادي (Audit Logs):</span>
                                <span className="font-mono font-bold text-left">{data.supplyAndGovernance.auditLogsCount} حركة موثقة</span>
                                <span className="text-slate-500">أصناف تحت الحد الأدنى (MRP) / اعتمادات FD32:</span>
                                <span className="font-mono font-bold text-amber-800 text-left">{data.supplyAndGovernance.lowStockCount} نواقص • {data.supplyAndGovernance.pendingApprovalsCount} معلقة</span>
                            </div>
                        </div>
                    </section>

                    {/* Section 3: Branch Comparison Table */}
                    <section className="space-y-1.5">
                        <h2 className="text-xs font-black text-slate-900">مقارنة أداء الفروع والمستودعات</h2>
                        <div className="border border-slate-200 rounded-xl overflow-hidden">
                            <table className="w-full text-right text-[11px]">
                                <thead className="bg-slate-900 text-white">
                                    <tr>
                                        <th className="py-1.5 px-3 font-bold">الفرع / المستودع</th>
                                        <th className="py-1.5 px-2 font-bold text-center">الفواتير</th>
                                        <th className="py-1.5 px-2 font-bold text-center">إجمالي المبيعات</th>
                                        <th className="py-1.5 px-2 font-bold text-center">المحصّل</th>
                                        <th className="py-1.5 px-2 font-bold text-center">الذمم الآجلة</th>
                                        <th className="py-1.5 px-2 font-bold text-center">قيمة المخزون ({cur})</th>
                                        <th className="py-1.5 px-2 font-bold text-center">نواقص</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(data.branchComparison || []).map((b: any) => (
                                        <tr key={b.branchId}>
                                            <td className="py-1.5 px-3 font-black text-slate-900">{b.branchName}</td>
                                            <td className="py-1.5 px-2 text-center font-mono">{b.invoicesCount}</td>
                                            <td className="py-1.5 px-2 text-center font-mono font-black text-blue-900">{fmt(b.salesTotal)}</td>
                                            <td className="py-1.5 px-2 text-center font-mono text-emerald-700 font-bold">{fmt(b.collectedTotal)}</td>
                                            <td className="py-1.5 px-2 text-center font-mono text-amber-800">{fmt(b.receivablesTotal)}</td>
                                            <td className="py-1.5 px-2 text-center font-mono font-bold">{fmt(b.inventoryRetailValue)}</td>
                                            <td className="py-1.5 px-2 text-center font-mono font-bold text-rose-700">{b.lowStockCount}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {/* Section 4: Smart Executive Insights */}
                    <section className="space-y-1.5">
                        <h2 className="text-xs font-black text-slate-900">التوصيات التنفيذية وملاحظات الرادار الذكي</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {(data.executiveInsights || []).map((ins: any, idx: number) => (
                                <div
                                    key={idx}
                                    className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                                        ins.level === 'CRITICAL'
                                            ? 'bg-rose-50/70 border-rose-200 text-rose-950'
                                            : ins.level === 'WARNING'
                                            ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                                            : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                                    }`}
                                >
                                    {ins.level === 'CRITICAL' ? (
                                        <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                    ) : ins.level === 'WARNING' ? (
                                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                    ) : (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                    )}
                                    <div>
                                        <div className="font-black">{ins.title}</div>
                                        <div className="opacity-85 mt-0.5">{ins.detail}</div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    {/* Section 5: Official Board Signatures */}
                    <footer className="pt-4 border-t border-slate-200 grid grid-cols-3 gap-6 text-center text-[11px] text-slate-600">
                        <div>
                            <div className="font-black text-slate-900">المدير المالي (CFO)</div>
                            <div className="mt-7 border-b border-dashed border-slate-400 mx-6" />
                        </div>
                        <div>
                            <div className="font-black text-slate-900">المدير العام التنفيذي (CEO)</div>
                            <div className="mt-7 border-b border-dashed border-slate-400 mx-6" />
                        </div>
                        <div>
                            <div className="font-black text-slate-900">رئيس مجلس الإدارة / الختم</div>
                            <div className="mt-7 border-b border-dashed border-slate-400 mx-6" />
                        </div>
                    </footer>
                </article>
            ) : null}
        </main>
    )
}
