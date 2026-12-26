'use client'

import { X, Printer, MessageCircle, FileText, Building2 } from 'lucide-react'
import Button from '@/components/ui/Button'

export interface PayslipEmployee {
    id: number
    employeeCode: string
    name: string
    jobTitle?: string | null
    department?: string | null
    phone?: string | null
    hireDate?: string | null
    bankName?: string | null
    bankAccountNumber?: string | null
    branch?: { id: number; name: string } | null
    monthlySalaryUSD: number
    housingAllowanceUSD: number
    transportAllowanceUSD: number
    otherAllowanceUSD: number
    allowancesUSD: number
    grossSalaryUSD: number
    salarySDG: number
    attendanceSummary: {
        presentDays: number
        lateDays: number
        absentDays: number
        halfDays: number
        leaveDays: number
        overtimeHours: number
        deductionDays: number
        deductionUSD: number
        deductionSDG: number
    }
    activeLoanBalanceSDG: number
    pendingLoanInstallmentSDG: number
    paidLoanInstallmentThisMonthSDG: number
    cashWithdrawnSDG: number
    withdrawnSDG: number
    netAfterAttendanceSDG: number
    remainingSDG: number
    remainingUSD: number
    bonusesSDG?: number
    bonusesUSD?: number
    exchangeRateUsed: number
    disbursements: Array<{
        id: number
        description: string
        amount: number
        date: string
        paymentMethod: string
    }>
    bonuses?: Array<{
        id: number
        description: string
        amount: number
        date: string
    }>
}

interface EmployeePayslipModalProps {
    isOpen: boolean
    onClose: () => void
    employee: PayslipEmployee | null
    monthKey: string
    monthLabel: string
    rate: number
}

export default function EmployeePayslipModal({
    isOpen,
    onClose,
    employee,
    monthKey,
    monthLabel,
    rate
}: EmployeePayslipModalProps) {
    if (!isOpen || !employee) return null

    const fmt = (n: number) => Math.round(n || 0).toLocaleString('en-US')
    const fmtUSD = (n: number) =>
        Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

    const totalLoanForMonth =
        (employee.paidLoanInstallmentThisMonthSDG || 0) + (employee.pendingLoanInstallmentSDG || 0)
    const totalDeductionsSDG =
        (employee.attendanceSummary?.deductionSDG || 0) +
        totalLoanForMonth +
        (employee.cashWithdrawnSDG || 0)

    const handlePrintPayslip = () => {
        const win = window.open('', '_blank', 'width=840,height=720')
        if (!win) {
            window.print()
            return
        }
        const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>قسيمة راتب — ${employee.name} (${monthKey})</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 12px; }
  .sheet { border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 18px 22px; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1d4ed8; padding-bottom: 10px; margin-bottom: 14px; }
  .brand h1 { margin: 0; font-size: 18px; color: #0f172a; }
  .brand p { margin: 2px 0 0; font-size: 11px; color: #475569; }
  .meta { text-align: left; font-size: 11px; color: #334155; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; margin-bottom: 14px; }
  .grid div { font-size: 11.5px; }
  .grid span { color: #64748b; display: block; font-size: 10px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 8px; text-align: right; }
  td { border: 1px solid #e2e8f0; padding: 6px 8px; }
  .num { text-align: left; font-family: monospace; font-weight: bold; }
  .net-box { display: flex; justify-content: space-between; align-items: center; background: #0f172a; color: #fff; padding: 12px 16px; border-radius: 8px; margin-top: 10px; }
  .net-box .val { font-size: 18px; font-family: monospace; font-weight: bold; }
  .sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 34px; text-align: center; font-size: 11px; color: #475569; }
  .sigs div { border-top: 1px dashed #94a3b8; padding-top: 6px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <h1>المصنع السوداني الماليزي</h1>
        <p>قسيمة راتب شهرية رسمية — وحدة الموارد البشرية والرواتب</p>
      </div>
      <div class="meta">
        <div><strong>الشهر:</strong> ${monthLabel} (${monthKey})</div>
        <div><strong>سعر صرف أول الشهر:</strong> ${fmt(rate)} ج.س / دولار</div>
        <div><strong>تاريخ الطباعة:</strong> ${new Date().toLocaleDateString('en-GB')}</div>
      </div>
    </div>

    <div class="grid">
      <div><span>اسم الموظف</span><strong>${employee.name}</strong></div>
      <div><span>الكود الوظيفي</span><strong>${employee.employeeCode}</strong></div>
      <div><span>الفرع / مركز التكلفة</span><strong>${employee.branch?.name || '—'}</strong></div>
      <div><span>المسمى الوظيفي</span><strong>${employee.jobTitle || '—'}</strong></div>
      <div><span>القسم</span><strong>${employee.department || '—'}</strong></div>
      <div><span>الحساب البنكي</span><strong>${employee.bankName ? `${employee.bankName} ${employee.bankAccountNumber || ''}` : 'نقدي / غير محدد'}</strong></div>
    </div>

    <div class="cols">
      <div>
        <table>
          <thead><tr><th>المستحقات والبدلات</th><th class="num">بالدولار ($)</th><th class="num">بالجنيه (ج.س)</th></tr></thead>
          <tbody>
            <tr><td>الراتب الأساسي</td><td class="num">$${fmtUSD(employee.monthlySalaryUSD)}</td><td class="num">${fmt(employee.monthlySalaryUSD * rate)}</td></tr>
            ${employee.housingAllowanceUSD > 0 ? `<tr><td>بدل السكن</td><td class="num">$${fmtUSD(employee.housingAllowanceUSD)}</td><td class="num">${fmt(employee.housingAllowanceUSD * rate)}</td></tr>` : ''}
            ${employee.transportAllowanceUSD > 0 ? `<tr><td>بدل الترحيل</td><td class="num">$${fmtUSD(employee.transportAllowanceUSD)}</td><td class="num">${fmt(employee.transportAllowanceUSD * rate)}</td></tr>` : ''}
            ${employee.otherAllowanceUSD > 0 ? `<tr><td>بدلات أخرى</td><td class="num">$${fmtUSD(employee.otherAllowanceUSD)}</td><td class="num">${fmt(employee.otherAllowanceUSD * rate)}</td></tr>` : ''}
            <tr style="background:#f8fafc;font-weight:bold;"><td>إجمالي الراتب الشهري</td><td class="num">$${fmtUSD(employee.grossSalaryUSD)}</td><td class="num">${fmt(employee.salarySDG)}</td></tr>
            ${(employee.bonusesSDG || 0) > 0 ? `<tr><td>حوافز وأوفرتايم (النثريات — منفصل)</td><td class="num">$${fmtUSD(employee.bonusesUSD || 0)}</td><td class="num">${fmt(employee.bonusesSDG || 0)}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
      <div>
        <table>
          <thead><tr><th>الاستقطاعات والمسحوبات</th><th class="num">القيمة (ج.س)</th></tr></thead>
          <tbody>
            <tr><td>خصم غياب وتأخير (${employee.attendanceSummary.deductionDays} يوم)</td><td class="num">${fmt(employee.attendanceSummary.deductionSDG)}</td></tr>
            <tr><td>أقساط القروض المجدولة للشهر</td><td class="num">${fmt(totalLoanForMonth)}</td></tr>
            <tr><td>السلف والدفعات المسحوبة خلال الشهر</td><td class="num">${fmt(employee.cashWithdrawnSDG)}</td></tr>
            <tr style="background:#fef2f2;font-weight:bold;"><td>إجمالي الاستقطاعات والمدفوع</td><td class="num">${fmt(totalDeductionsSDG)}</td></tr>
            ${employee.activeLoanBalanceSDG > 0 ? `<tr><td>إجمالي رصيد القروض المتبقي عليه</td><td class="num">${fmt(employee.activeLoanBalanceSDG)}</td></tr>` : ''}
          </tbody>
        </table>
      </div>
    </div>

    <div class="net-box">
      <div>
        <div style="font-size:13px;font-weight:bold;">صافي المتبقي المستحق للصرف عن شهر ${monthLabel}</div>
        <div style="font-size:11px;color:#94a3b8;">المعادل بالدولار: $${fmtUSD(Math.max(0, employee.remainingUSD))} (بسعر ${fmt(rate)} ج.س)</div>
      </div>
      <div class="val">${fmt(Math.max(0, employee.remainingSDG))} ج.س</div>
    </div>

    <div class="sigs">
      <div>توقيع الموظف بالاستلام</div>
      <div>المحاسب / شؤون الموظفين</div>
      <div>اعتماد المدير العام</div>
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`
        win.document.write(html)
        win.document.close()
    }

    const handleWhatsAppShare = () => {
        const lines = [
            `*المصنع السوداني الماليزي — قسيمة راتب*`,
            `الموظف: ${employee.name} (${employee.employeeCode})`,
            `الشهر: ${monthLabel} (${monthKey})`,
            `سعر الصرف المثبت: ${fmt(rate)} ج.س/$`,
            `-------------------`,
            `إجمالي الراتب: $${fmtUSD(employee.grossSalaryUSD)} (${fmt(employee.salarySDG)} ج.س)`,
            employee.attendanceSummary.deductionSDG > 0
                ? `خصم غياب (${employee.attendanceSummary.deductionDays} يوم): -${fmt(employee.attendanceSummary.deductionSDG)} ج.س`
                : null,
            totalLoanForMonth > 0 ? `قسط قرض الشهر: -${fmt(totalLoanForMonth)} ج.س` : null,
            employee.cashWithdrawnSDG > 0 ? `سلف ودفعات مستلمة: -${fmt(employee.cashWithdrawnSDG)} ج.س` : null,
            (employee.bonusesSDG || 0) > 0 ? `حوافز/أوفرتايم (منفصل): +${fmt(employee.bonusesSDG || 0)} ج.س` : null,
            `-------------------`,
            `*صافي المتبقي للصرف: ${fmt(Math.max(0, employee.remainingSDG))} ج.س ($${fmtUSD(Math.max(0, employee.remainingUSD))})*`
        ].filter(Boolean)

        const rawPhone = (employee.phone || '').replace(/[^\d]/g, '')
        const waPhone = rawPhone.startsWith('0') ? `249${rawPhone.slice(1)}` : rawPhone
        const url = waPhone
            ? `https://wa.me/${waPhone}?text=${encodeURIComponent(lines.join('\n'))}`
            : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`
        window.open(url, '_blank', 'noopener,noreferrer')
    }

    return (
        <div
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-3 print:hidden"
            onClick={e => {
                if (e.target === e.currentTarget) onClose()
            }}
        >
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[94dvh] overflow-hidden flex flex-col border border-slate-200 border-t-2 border-t-blue-700">
                {/* Compact Header */}
                <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                        <FileText size={17} className="text-blue-700 shrink-0" />
                        <h3 className="font-extrabold text-slate-900 text-sm">قسيمة الراتب الشهرية</h3>
                        <span className="font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                            {employee.employeeCode}
                        </span>
                        <span className="text-xs font-bold text-slate-700 truncate">{employee.name}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-6 w-6 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200 flex items-center justify-center"
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Compact Body (Fits 1366×640 without scrolling!) */}
                <div className="p-3 space-y-2.5 flex-1 min-h-0 overflow-y-auto text-xs">
                    {/* Employee Meta Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2 text-[11px]">
                        <div>
                            <span className="text-slate-500 block text-[10px]">الشهر وسعر الصرف</span>
                            <strong className="text-slate-900">{monthLabel} · {fmt(rate)} ج.س</strong>
                        </div>
                        <div>
                            <span className="text-slate-500 block text-[10px]">الفرع / القسم</span>
                            <strong className="text-slate-900 flex items-center gap-1">
                                <Building2 size={11} className="text-blue-600" />
                                {employee.branch?.name || '—'} · {employee.department || '—'}
                            </strong>
                        </div>
                        <div>
                            <span className="text-slate-500 block text-[10px]">الوظيفة</span>
                            <strong className="text-slate-900">{employee.jobTitle || '—'}</strong>
                        </div>
                        <div>
                            <span className="text-slate-500 block text-[10px]">الحضور في الشهر</span>
                            <strong className="text-slate-900">
                                حضور {employee.attendanceSummary.presentDays} · غياب {employee.attendanceSummary.absentDays} · خصم {employee.attendanceSummary.deductionDays} يوم
                            </strong>
                        </div>
                    </div>

                    {/* Two-Column Breakdown */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* Earnings */}
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-emerald-50 border-b border-emerald-200 px-2.5 py-1 text-[11px] font-extrabold text-emerald-900">
                                المستحقات والبدلات
                            </div>
                            <div className="divide-y divide-slate-100 text-[11.5px]">
                                <div className="px-2.5 py-1.5 flex justify-between">
                                    <span className="text-slate-600 font-semibold">الراتب الأساسي</span>
                                    <span className="font-mono font-bold text-slate-900">
                                        ${fmtUSD(employee.monthlySalaryUSD)} ({fmt(employee.monthlySalaryUSD * rate)})
                                    </span>
                                </div>
                                {employee.housingAllowanceUSD > 0 && (
                                    <div className="px-2.5 py-1.5 flex justify-between">
                                        <span className="text-slate-600 font-semibold">بدل السكن</span>
                                        <span className="font-mono font-bold text-slate-900">
                                            ${fmtUSD(employee.housingAllowanceUSD)} ({fmt(employee.housingAllowanceUSD * rate)})
                                        </span>
                                    </div>
                                )}
                                {employee.transportAllowanceUSD > 0 && (
                                    <div className="px-2.5 py-1.5 flex justify-between">
                                        <span className="text-slate-600 font-semibold">بدل الترحيل</span>
                                        <span className="font-mono font-bold text-slate-900">
                                            ${fmtUSD(employee.transportAllowanceUSD)} ({fmt(employee.transportAllowanceUSD * rate)})
                                        </span>
                                    </div>
                                )}
                                {employee.otherAllowanceUSD > 0 && (
                                    <div className="px-2.5 py-1.5 flex justify-between">
                                        <span className="text-slate-600 font-semibold">بدلات أخرى</span>
                                        <span className="font-mono font-bold text-slate-900">
                                            ${fmtUSD(employee.otherAllowanceUSD)} ({fmt(employee.otherAllowanceUSD * rate)})
                                        </span>
                                    </div>
                                )}
                                <div className="px-2.5 py-1.5 flex justify-between bg-slate-50 font-extrabold">
                                    <span>إجمالي الراتب الشهري</span>
                                    <span className="font-mono text-emerald-800">
                                        ${fmtUSD(employee.grossSalaryUSD)} · {fmt(employee.salarySDG)} ج.س
                                    </span>
                                </div>
                                {(employee.bonusesSDG || 0) > 0 && (
                                    <div className="px-2.5 py-1.5 flex justify-between bg-amber-50/60">
                                        <span className="text-amber-900 font-bold">حوافز/أوفرتايم (منفصل)</span>
                                        <span className="font-mono font-extrabold text-amber-800">
                                            +{fmt(employee.bonusesSDG || 0)} ج.س
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Deductions & Advances */}
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-rose-50 border-b border-rose-200 px-2.5 py-1 text-[11px] font-extrabold text-rose-900">
                                الاستقطاعات والسلف
                            </div>
                            <div className="divide-y divide-slate-100 text-[11.5px]">
                                <div className="px-2.5 py-1.5 flex justify-between">
                                    <span className="text-slate-600 font-semibold">خصم الغياب والتأخير</span>
                                    <span className="font-mono font-bold text-rose-700">
                                        {employee.attendanceSummary.deductionSDG > 0
                                            ? `-${fmt(employee.attendanceSummary.deductionSDG)} ج.س`
                                            : '0'}
                                    </span>
                                </div>
                                <div className="px-2.5 py-1.5 flex justify-between">
                                    <span className="text-slate-600 font-semibold">قسط القروض المجدولة</span>
                                    <span className="font-mono font-bold text-rose-700">
                                        {totalLoanForMonth > 0 ? `-${fmt(totalLoanForMonth)} ج.س` : '0'}
                                    </span>
                                </div>
                                <div className="px-2.5 py-1.5 flex justify-between">
                                    <span className="text-slate-600 font-semibold">
                                        السلف والدفعات ({employee.disbursements.length})
                                    </span>
                                    <span className="font-mono font-bold text-rose-700">
                                        {employee.cashWithdrawnSDG > 0 ? `-${fmt(employee.cashWithdrawnSDG)} ج.س` : '0'}
                                    </span>
                                </div>
                                <div className="px-2.5 py-1.5 flex justify-between bg-rose-50/70 font-extrabold">
                                    <span>إجمالي المخصوم والمدفوع</span>
                                    <span className="font-mono text-rose-800">{fmt(totalDeductionsSDG)} ج.س</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Net Payable Banner */}
                    <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <div className="text-xs font-extrabold">صافي المتبقي المستحق للصرف</div>
                            <div className="text-[10.5px] text-slate-300">
                                المعادل بالدولار: <span className="font-mono font-bold text-emerald-400" dir="ltr">${fmtUSD(Math.max(0, employee.remainingUSD))}</span>
                                {employee.activeLoanBalanceSDG > 0 && (
                                    <span className="mr-2 text-amber-300">
                                        · رصيد قروض قائم: {fmt(employee.activeLoanBalanceSDG)} ج.س
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="font-mono font-black text-lg text-emerald-400 tabular-nums">
                            {fmt(Math.max(0, employee.remainingSDG))} <span className="text-xs font-sans text-slate-300">ج.س</span>
                        </div>
                    </div>
                </div>

                {/* Compact Footer */}
                <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={onClose} className="h-8 px-3 text-xs font-bold">
                        إغلاق
                    </Button>
                    <div className="flex items-center gap-1.5">
                        <Button
                            size="sm"
                            onClick={handleWhatsAppShare}
                            className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5"
                        >
                            <MessageCircle size={13} />
                            <span>إرسال واتساب</span>
                        </Button>
                        <Button
                            size="sm"
                            onClick={handlePrintPayslip}
                            className="h-8 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-1.5"
                        >
                            <Printer size={13} />
                            <span>طباعة قسيمة A4</span>
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
