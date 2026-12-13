export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { getMonthDateBoundsSudan, normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const json = await request.json()

        const monthKey = normalizeMonthKey(json.monthKey || json.month)
        const paymentMethod = json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const mode = json.mode === 'BULK_SETTLE' ? 'BULK_SETTLE' : 'SINGLE'
        const isBonus = mode === 'SINGLE' && (json.disbursementType === 'BONUS' || json.category === 'النثريات')
        const inputCurrency = json.inputCurrency === 'USD' ? 'USD' : 'SDG'

        const rateInfo = await resolveFirstOfMonthRate(monthKey, activeBranchId, auth!.tenantId, auth!.tenantBranchIds)
        const rate = rateInfo.rate
        if ((!isBonus || inputCurrency === 'USD') && (!rate || rate <= 0)) {
            return NextResponse.json(
                { error: 'يرجى تحديد وتثبيت سعر صرف أول الشهر أولاً قبل صرف المرتبات أو السلفيات.' },
                { status: 400 }
            )
        }

        // Auto-lock the month's rate strictly within this Tenant
        if (!isBonus && !rateInfo.isLocked && rate > 0) {
            await prisma.monthlyPayrollRate.upsert({
                where: { tenantId_monthKey: { tenantId: auth!.tenantId, monthKey } },
                create: {
                    tenantId: auth!.tenantId,
                    monthKey,
                    rate,
                    source: rateInfo.source,
                    effectiveDate: `${monthKey}-01`,
                    notes: 'تثبيت تلقائي عند أول عملية صرف مرتبات/سلفيات في الشهر',
                    setById: auth!.userId,
                    setByName: auth!.displayName
                },
                update: {}
            })
        }

        const { startOfMonth, endOfMonth } = getMonthDateBoundsSudan(monthKey)

        // MODE 1: Single Advance / Salary Disbursement OR Overtime/Bonus (النثريات)
        if (mode === 'SINGLE') {
            const employeeId = parseInt(json.employeeId, 10)
            if (isNaN(employeeId)) {
                return NextResponse.json({ error: 'يرجى تحديد الموظف' }, { status: 400 })
            }

            const employee = await prisma.employee.findUnique({
                where: { id: employeeId },
                include: { branch: { select: { id: true, name: true } } }
            })
            if (!employee || !auth!.tenantBranchIds.includes(employee.branchId)) {
                return NextResponse.json({ error: 'الموظف غير موجود داخل منشأتك' }, { status: 404 })
            }

            const rawInputAmount = parseFloat(json.amount)
            if (isNaN(rawInputAmount) || rawInputAmount <= 0) {
                return NextResponse.json({ error: 'يرجى إدخال مبلغ صرف صالح أكبر من صفر' }, { status: 400 })
            }

            const amountSDG =
                inputCurrency === 'USD' ? Math.round(rawInputAmount * rate) : Math.round(rawInputAmount)
            const amountUSD =
                inputCurrency === 'USD'
                    ? Number(rawInputAmount.toFixed(2))
                    : rate > 0
                    ? Number((amountSDG / rate).toFixed(2))
                    : null

            const expenseCategory = isBonus ? 'النثريات' : 'الرواتب'
            const description =
                String(json.description || '').trim() ||
                (isBonus
                    ? `أوفرتايم / حافز (${monthKey}) — ${employee.name}`
                    : `سلفة / دفعة راتب (${monthKey}) — ${employee.name}`)

            const expense = await prisma.expense.create({
                data: {
                    description,
                    amount: amountSDG,
                    amountUSD,
                    exchangeRateUsed: rate > 0 ? rate : null,
                    payrollMonth: monthKey,
                    paymentMethod,
                    category: expenseCategory,
                    date: json.date ? new Date(json.date) : new Date(),
                    employeeId: employee.id,
                    createdById: auth?.userId ?? null,
                    branchId: employee.branchId
                }
            })

            await recordAuditLog({
                action: isBonus ? 'EMPLOYEE_BONUS_OVERTIME' : 'PAYROLL_DISBURSEMENT',
                severity: 'INFO',
                entityType: 'EXPENSE',
                entityId: expense.id,
                summary: isBonus
                    ? `صرف أوفرتايم/حافز (${description}) للموظف (${employee.name}) تحت بند النثريات: ${amountSDG.toLocaleString()} ج.س (لا يُخصم من الراتب)`
                    : `صرف (${description}) للموظف (${employee.name}) لشهر ${monthKey}: ${amountSDG.toLocaleString()} ج.س (${amountUSD} دولار بسعر ${rate.toLocaleString()})`,
                details: { employeeId: employee.id, monthKey, amountSDG, amountUSD, rate, paymentMethod, category: expenseCategory },
                auth,
                branchId: employee.branchId
            })

            return NextResponse.json({ success: true, expense })
        }

        // MODE 2: Bulk Settle Remaining Salaries strictly within this Tenant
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
                        OR: [
                            { payrollMonth: monthKey },
                            { payrollMonth: null, date: { gte: startOfMonth, lte: endOfMonth } }
                        ]
                    }
                }
            }
        })

        const toPay = employees
            .map(emp => {
                const salarySDG =
                    emp.monthlySalaryUSD > 0
                        ? Math.round(emp.monthlySalaryUSD * rate)
                        : Math.round(emp.monthlySalary)
                const withdrawnSDG = Math.round(emp.expenses.reduce((s, e) => s + (e.amount || 0), 0))
                const remainingSDG = Math.round(salarySDG - withdrawnSDG)
                return { emp, remainingSDG }
            })
            .filter(item => item.remainingSDG > 0)

        if (toPay.length === 0) {
            return NextResponse.json({ error: 'لا توجد مستحقات متبقية للصرف في هذا الشهر.' }, { status: 400 })
        }

        const created = await prisma.$transaction(async tx => {
            const rows = []
            for (const { emp, remainingSDG } of toPay) {
                const remUSD = Number((remainingSDG / rate).toFixed(2))
                const row = await tx.expense.create({
                    data: {
                        description: `صرف صافي متبقي راتب شهر ${monthKey} — ${emp.name}`,
                        amount: remainingSDG,
                        amountUSD: remUSD,
                        exchangeRateUsed: rate,
                        payrollMonth: monthKey,
                        paymentMethod,
                        category: 'الرواتب',
                        date: new Date(),
                        employeeId: emp.id,
                        createdById: auth?.userId ?? null,
                        branchId: emp.branchId
                    }
                })
                rows.push(row)
            }
            return rows
        })

        const grandTotalSDG = created.reduce((s, r) => s + r.amount, 0)
        await recordAuditLog({
            action: 'PAYROLL_BULK_SETTLE',
            severity: 'WARNING',
            entityType: 'PAYROLL',
            entityId: monthKey,
            summary: `تصفية وصرف متبقي رواتب شهر (${monthKey}) لعدد (${created.length}) موظفين بإجمالي ${grandTotalSDG.toLocaleString()} ج.س بسعر ${rate.toLocaleString()} ج.س/دولار`,
            details: { monthKey, count: created.length, grandTotalSDG, rate, paymentMethod },
            auth,
            branchId: activeBranchId
        })

        return NextResponse.json({
            success: true,
            count: created.length,
            totalSDG: grandTotalSDG,
            totalUSD: Number((grandTotalSDG / rate).toFixed(2))
        })
    } catch (error) {
        console.error('Payroll disbursement error:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل صرف المرتبات' }, { status: 500 })
    }
}
