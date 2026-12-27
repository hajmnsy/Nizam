export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { getMonthDateBoundsSudan, normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postEmployeeLoanRepaymentJournal, postExpenseJournal } from '@/lib/accounting'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const json = await request.json()

        const monthKey = normalizeMonthKey(json.monthKey || json.month)
        const paymentMethod = json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const bankName = paymentMethod === 'BANK' && json.bankName ? String(json.bankName).trim() : null
        const mode = json.mode === 'BULK_SETTLE' ? 'BULK_SETTLE' : 'SINGLE'
        const isBonus = mode === 'SINGLE' && (json.disbursementType === 'BONUS' || json.category === 'النثريات')
        const inputCurrency = json.inputCurrency === 'USD' ? 'USD' : 'SDG'
        const deductScheduledLoans = json.deductScheduledLoans !== false
        const txDate = json.date ? new Date(json.date) : new Date()

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, txDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const rateInfo = await resolveFirstOfMonthRate(monthKey, activeBranchId, auth!.tenantId, auth!.tenantBranchIds)
        const rate = rateInfo.rate
        if ((!isBonus || inputCurrency === 'USD') && (!rate || rate <= 0)) {
            return NextResponse.json({ error: 'يرجى تحديد وتثبيت سعر صرف أول الشهر أولاً.' }, { status: 400 })
        }

        if (!isBonus && !rateInfo.isLocked && rate > 0) {
            await prisma.monthlyPayrollRate.upsert({
                where: { tenantId_monthKey: { tenantId: auth!.tenantId, monthKey } },
                create: {
                    tenantId: auth!.tenantId,
                    monthKey,
                    rate,
                    source: rateInfo.source,
                    effectiveDate: `${monthKey}-01`,
                    notes: 'تثبيت تلقائي عند أول عملية صرف مرتبات',
                    setById: auth!.userId,
                    setByName: auth!.displayName
                },
                update: {}
            })
        }

        const { startOfMonth, endOfMonth } = getMonthDateBoundsSudan(monthKey)

        if (mode === 'SINGLE') {
            const employeeId = parseInt(json.employeeId, 10)
            if (isNaN(employeeId)) return NextResponse.json({ error: 'يرجى تحديد الموظف' }, { status: 400 })

            const employee = await prisma.employee.findUnique({
                where: { id: employeeId },
                include: {
                    branch: { select: { id: true, name: true } },
                    loans: {
                        where: { tenantId: auth!.tenantId, status: 'ACTIVE', remainingAmount: { gt: 0 }, startMonth: { lte: monthKey } },
                        include: { repayments: { where: { monthKey, source: 'PAYROLL_DEDUCTION' } } }
                    }
                }
            })
            if (!employee || !auth!.tenantBranchIds.includes(employee.branchId)) {
                return NextResponse.json({ error: 'الموظف غير موجود داخل منشأتك' }, { status: 404 })
            }

            const rawInputAmount = parseFloat(json.amount)
            if (isNaN(rawInputAmount) || rawInputAmount <= 0) return NextResponse.json({ error: 'يرجى إدخال مبلغ صالح' }, { status: 400 })

            const amountSDG = inputCurrency === 'USD' ? Math.round(rawInputAmount * rate) : Math.round(rawInputAmount)
            const amountUSD = inputCurrency === 'USD' ? Number(rawInputAmount.toFixed(2)) : rate > 0 ? Number((amountSDG / rate).toFixed(2)) : null
            const expenseCategory = isBonus ? 'النثريات' : 'الرواتب'
            const description =
                String(json.description || '').trim() ||
                (isBonus ? `أوفرتايم / حافز (${monthKey}) — ${employee.name}` : `سلفة / دفعة راتب (${monthKey}) — ${employee.name}`)

            const expense = await prisma.expense.create({
                data: {
                    description,
                    amount: amountSDG,
                    amountUSD,
                    exchangeRateUsed: rate > 0 ? rate : null,
                    payrollMonth: monthKey,
                    paymentMethod,
                    bankName,
                    category: expenseCategory,
                    date: txDate,
                    employeeId: employee.id,
                    createdById: auth?.userId ?? null,
                    branchId: employee.branchId
                }
            })

            await postExpenseJournal(expense.id)

            let loanDeductedSDG = 0
            if (!isBonus && json.settleLoansForMonth === true && employee.loans.length > 0) {
                for (const ln of employee.loans) {
                    if (ln.repayments.length > 0) continue
                    const lnRate = ln.currency === 'USD' ? (rate > 0 ? rate : ln.exchangeRate || 1) : 1
                    const instCurr = Math.min(ln.remainingAmount, ln.monthlyInstallment || ln.remainingAmount)
                    if (instCurr <= 0) continue
                    const instSDG = Math.round(instCurr * lnRate)
                    const nextPaid = Number((ln.paidAmount + instCurr).toFixed(2))
                    const nextRem = Math.max(0, Number((ln.principalAmount - nextPaid).toFixed(2)))

                    const rep = await prisma.$transaction(async tx => {
                        const createdRep = await tx.employeeLoanRepayment.create({
                            data: {
                                loanId: ln.id,
                                monthKey,
                                amount: instCurr,
                                amountSDG: instSDG,
                                source: 'PAYROLL_DEDUCTION',
                                paymentMethod: 'PAYROLL',
                                notes: `استقطاع تلقائي من راتب شهر ${monthKey}`,
                                recordedById: auth?.userId ?? null,
                                recordedBy: auth?.displayName ?? 'النظام',
                                paidAt: txDate
                            }
                        })
                        await tx.employeeLoan.update({
                            where: { id: ln.id },
                            data: { paidAmount: nextPaid, remainingAmount: nextRem, status: nextRem <= 0.01 ? 'PAID' : 'ACTIVE' }
                        })
                        return createdRep
                    })
                    loanDeductedSDG += instSDG
                    await postEmployeeLoanRepaymentJournal(rep.id)
                }
            }

            await recordAuditLog({
                action: isBonus ? 'EMPLOYEE_BONUS_OVERTIME' : 'PAYROLL_DISBURSEMENT',
                severity: 'INFO',
                entityType: 'EXPENSE',
                entityId: expense.id,
                summary: `${description}: ${amountSDG.toLocaleString()}`,
                details: { employeeId: employee.id, monthKey, amountSDG, loanDeductedSDG, paymentMethod, bankName },
                auth,
                branchId: employee.branchId
            })

            return NextResponse.json({ success: true, expense, loanDeductedSDG })
        }

        const targetBranchParam = json.branchId
        const empWhere: any = { isActive: true, branchId: { in: auth!.tenantBranchIds } }
        if (!auth!.isAdmin) {
            empWhere.branchId = activeBranchId
        } else if (targetBranchParam && targetBranchParam !== 'ALL') {
            const parsedB = parseInt(targetBranchParam, 10)
            if (!isNaN(parsedB) && auth!.tenantBranchIds.includes(parsedB)) empWhere.branchId = parsedB
        }

        const employees = await prisma.employee.findMany({
            where: empWhere,
            include: {
                expenses: {
                    where: {
                        category: { not: 'النثريات' },
                        OR: [{ payrollMonth: monthKey }, { payrollMonth: null, date: { gte: startOfMonth, lte: endOfMonth } }]
                    }
                },
                attendances: { where: { tenantId: auth!.tenantId, monthKey } },
                loans: {
                    where: { tenantId: auth!.tenantId, status: 'ACTIVE', remainingAmount: { gt: 0 }, startMonth: { lte: monthKey } },
                    include: { repayments: { where: { monthKey, source: 'PAYROLL_DEDUCTION' } } }
                }
            }
        })

        const plan = employees
            .map(emp => {
                const grossUSD = (emp.monthlySalaryUSD || 0) + (emp.housingAllowanceUSD || 0) + (emp.transportAllowanceUSD || 0) + (emp.otherAllowanceUSD || 0)
                const salarySDG = grossUSD > 0 ? Math.round(grossUSD * rate) : Math.round(emp.monthlySalary)
                const deductionDays = emp.attendances.reduce((s, a) => s + (a.deductionDays || 0), 0)
                const attendanceDeductionSDG = deductionDays > 0 && grossUSD > 0 ? Math.round(((grossUSD / 30) * deductionDays) * rate) : 0
                const netAfterAttendanceSDG = Math.max(0, salarySDG - attendanceDeductionSDG)
                const cashWithdrawnSDG = Math.round(emp.expenses.reduce((s, e) => s + (e.amount || 0), 0))
                const alreadyDeductedLoanSDG = emp.loans.reduce((s, ln) => s + ln.repayments.reduce((rs, r) => rs + (r.amountSDG || 0), 0), 0)

                const dueLoans = deductScheduledLoans
                    ? emp.loans
                          .filter(ln => ln.repayments.length === 0)
                          .map(ln => {
                              const lnRate = ln.currency === 'USD' ? (rate > 0 ? rate : ln.exchangeRate || 1) : 1
                              const instCurr = Math.min(ln.remainingAmount, ln.monthlyInstallment || ln.remainingAmount)
                              return { loan: ln, instCurr, instSDG: Math.round(instCurr * lnRate) }
                          })
                          .filter(d => d.instSDG > 0)
                    : []

                const totalDueLoanSDG = dueLoans.reduce((s, d) => s + d.instSDG, 0)
                const remainingSDG = Math.round(netAfterAttendanceSDG - cashWithdrawnSDG - alreadyDeductedLoanSDG - totalDueLoanSDG)
                return { emp, remainingSDG, dueLoans }
            })
            .filter(item => item.remainingSDG > 0 || item.dueLoans.length > 0)

        if (plan.length === 0) {
            return NextResponse.json({ error: 'لا توجد مستحقات متبقية للصرف في هذا الشهر.' }, { status: 400 })
        }

        const createdExpenseIds: number[] = []
        const createdRepaymentIds: number[] = []
        let grandTotalSDG = 0
        let totalLoanDeductedSDG = 0

        await prisma.$transaction(async tx => {
            for (const { emp, remainingSDG, dueLoans } of plan) {
                if (remainingSDG > 0) {
                    const row = await tx.expense.create({
                        data: {
                            description: `صرف صافي متبقي راتب شهر ${monthKey} — ${emp.name}`,
                            amount: remainingSDG,
                            amountUSD: rate > 0 ? Number((remainingSDG / rate).toFixed(2)) : null,
                            exchangeRateUsed: rate,
                            payrollMonth: monthKey,
                            paymentMethod,
                            bankName,
                            category: 'الرواتب',
                            date: txDate,
                            employeeId: emp.id,
                            createdById: auth?.userId ?? null,
                            branchId: emp.branchId
                        }
                    })
                    createdExpenseIds.push(row.id)
                    grandTotalSDG += remainingSDG
                }
                for (const d of dueLoans) {
                    const nextPaid = Number((d.loan.paidAmount + d.instCurr).toFixed(2))
                    const nextRem = Math.max(0, Number((d.loan.principalAmount - nextPaid).toFixed(2)))
                    const rep = await tx.employeeLoanRepayment.create({
                        data: {
                            loanId: d.loan.id,
                            monthKey,
                            amount: d.instCurr,
                            amountSDG: d.instSDG,
                            source: 'PAYROLL_DEDUCTION',
                            paymentMethod: 'PAYROLL',
                            notes: `استقطاع قسط تلقائي عند تصفية رواتب ${monthKey}`,
                            recordedById: auth?.userId ?? null,
                            recordedBy: auth?.displayName ?? 'النظام',
                            paidAt: txDate
                        }
                    })
                    await tx.employeeLoan.update({
                        where: { id: d.loan.id },
                        data: { paidAmount: nextPaid, remainingAmount: nextRem, status: nextRem <= 0.01 ? 'PAID' : 'ACTIVE' }
                    })
                    createdRepaymentIds.push(rep.id)
                    totalLoanDeductedSDG += d.instSDG
                }
            }
        })

        for (const expId of createdExpenseIds) await postExpenseJournal(expId)
        for (const repId of createdRepaymentIds) await postEmployeeLoanRepaymentJournal(repId)

        await recordAuditLog({
            action: 'PAYROLL_BULK_SETTLE',
            severity: 'WARNING',
            entityType: 'PAYROLL',
            entityId: monthKey,
            summary: `تصفية رواتب (${monthKey}) لعدد (${plan.length}) موظفين بإجمالي ${grandTotalSDG.toLocaleString()} وترحيل القيود تلقائياً`,
            details: { monthKey, count: plan.length, grandTotalSDG, totalLoanDeductedSDG, rate, paymentMethod, bankName },
            auth,
            branchId: activeBranchId
        })

        return NextResponse.json({
            success: true,
            count: plan.length,
            totalSDG: grandTotalSDG,
            totalLoanDeductedSDG,
            totalUSD: rate > 0 ? Number((grandTotalSDG / rate).toFixed(2)) : 0
        })
    } catch (error) {
        console.error('Payroll disbursement error:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل صرف المرتبات' }, { status: 500 })
    }
}
