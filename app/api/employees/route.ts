export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { getMonthDateBoundsSudan, normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const activeBranchId = auth.activeBranchId

        const { searchParams } = new URL(request.url)
        const monthParam = searchParams.get('month') || searchParams.get('date')
        const branchParam = searchParams.get('branchId')
        const includeInactive = searchParams.get('includeInactive') === 'true'
        const detailed = searchParams.get('detailed') === 'true'

        const monthKey = normalizeMonthKey(monthParam)
        const { startOfMonth, endOfMonth } = getMonthDateBoundsSudan(monthKey)

        // Branch scoping: strictly within auth.tenantBranchIds
        const whereClause: any = { branchId: { in: auth.tenantBranchIds } }
        if (!includeInactive) {
            whereClause.isActive = true
        }
        if (!auth.isAdmin) {
            whereClause.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB) && auth.tenantBranchIds.includes(parsedB)) whereClause.branchId = parsedB
        } else if (!branchParam && !detailed) {
            whereClause.branchId = activeBranchId
        }

        const [payrollRate, employees] = await Promise.all([
            resolveFirstOfMonthRate(monthKey, activeBranchId, auth.tenantId, auth.tenantBranchIds),
            prisma.employee.findMany({
                where: whereClause,
                include: {
                    branch: { select: { id: true, name: true, code: true } },
                    expenses: {
                        where: {
                            OR: [
                                { payrollMonth: monthKey },
                                {
                                    payrollMonth: null,
                                    date: {
                                        gte: startOfMonth,
                                        lte: endOfMonth
                                    }
                                }
                            ]
                        },
                        orderBy: { date: 'desc' }
                    }
                },
                orderBy: [{ isActive: 'desc' }, { branchId: 'asc' }, { createdAt: 'asc' }]
            })
        ])

        const rate = payrollRate.rate || 0

        const employeesWithBalance = employees.map(emp => {
            // If legacy employee had only SDG monthlySalary and 0 USD, convert gracefully for display
            const salaryUSD =
                emp.monthlySalaryUSD > 0
                    ? emp.monthlySalaryUSD
                    : rate > 0 && emp.monthlySalary > 0
                    ? Number((emp.monthlySalary / rate).toFixed(2))
                    : 0

            const salarySDG =
                emp.monthlySalaryUSD > 0
                    ? Math.round(emp.monthlySalaryUSD * rate)
                    : Math.round(emp.monthlySalary)

            // Separate base salary disbursements from overtime/incentive bonuses (النثريات)
            // so overtime/bonuses NEVER deduct from the employee's regular monthly salary.
            const salaryExpenses = emp.expenses.filter(exp => exp.category !== 'النثريات')
            const bonusExpenses = emp.expenses.filter(exp => exp.category === 'النثريات')

            const withdrawnSDG = Math.round(salaryExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0))
            const withdrawnUSD = rate > 0 ? Number((withdrawnSDG / rate).toFixed(2)) : 0
            const remainingSDG = Math.round(salarySDG - withdrawnSDG)
            const remainingUSD =
                rate > 0
                    ? Number((remainingSDG / rate).toFixed(2))
                    : Number((salaryUSD - withdrawnUSD).toFixed(2))

            const bonusesSDG = Math.round(bonusExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0))
            const bonusesUSD = rate > 0 ? Number((bonusesSDG / rate).toFixed(2)) : 0

            const mapExpenseItem = (exp: any) => ({
                id: exp.id,
                description: exp.description,
                amount: exp.amount,
                category: exp.category,
                amountUSD:
                    exp.amountUSD !== null && exp.amountUSD !== undefined
                        ? exp.amountUSD
                        : rate > 0
                        ? Number((exp.amount / rate).toFixed(2))
                        : 0,
                exchangeRateUsed: exp.exchangeRateUsed || rate,
                payrollMonth: exp.payrollMonth || monthKey,
                paymentMethod: exp.paymentMethod || 'CASH',
                date: exp.date
            })

            return {
                id: emp.id,
                name: emp.name,
                jobTitle: emp.jobTitle,
                phone: emp.phone,
                branchId: emp.branchId,
                branch: emp.branch,
                isActive: emp.isActive,
                monthlySalaryUSD: salaryUSD,
                monthlySalary: salarySDG, // Backwards-compatible SDG value at 1st-of-month rate
                salarySDG,
                withdrawnAmount: withdrawnSDG,
                withdrawnSDG,
                withdrawnUSD,
                remainingBalance: remainingSDG,
                remainingSDG,
                remainingUSD,
                bonusesSDG,
                bonusesUSD,
                exchangeRateUsed: rate,
                disbursements: salaryExpenses.map(mapExpenseItem),
                bonuses: bonusExpenses.map(mapExpenseItem)
            }
        })

        if (!detailed) {
            return NextResponse.json(employeesWithBalance)
        }

        const activeOnly = employeesWithBalance.filter(e => e.isActive)
        const summary = {
            totalSalaryUSD: Number(activeOnly.reduce((s, e) => s + e.monthlySalaryUSD, 0).toFixed(2)),
            totalSalarySDG: activeOnly.reduce((s, e) => s + e.salarySDG, 0),
            totalWithdrawnSDG: activeOnly.reduce((s, e) => s + e.withdrawnSDG, 0),
            totalWithdrawnUSD: Number(activeOnly.reduce((s, e) => s + e.withdrawnUSD, 0).toFixed(2)),
            totalRemainingSDG: activeOnly.reduce((s, e) => s + Math.max(0, e.remainingSDG), 0),
            totalRemainingUSD: Number(
                activeOnly.reduce((s, e) => s + Math.max(0, e.remainingUSD), 0).toFixed(2)
            ),
            totalBonusesSDG: activeOnly.reduce((s, e) => s + (e.bonusesSDG || 0), 0),
            activeCount: activeOnly.length,
            fullyPaidCount: activeOnly.filter(e => e.remainingSDG <= 0 && e.monthlySalaryUSD > 0).length,
            pendingCount: activeOnly.filter(e => e.remainingSDG > 0).length
        }

        return NextResponse.json({
            monthKey,
            payrollRate,
            summary,
            employees: employeesWithBalance
        })
    } catch (error) {
        console.error('Failed to fetch employees:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات الموظفين والمرتبات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const json = await request.json()

        const name = String(json.name || '').trim()
        if (!name) {
            return NextResponse.json({ error: 'اسم الموظف مطلوب' }, { status: 400 })
        }

        const salaryUSD = parseFloat(json.monthlySalaryUSD ?? json.monthlySalary ?? '0')
        if (isNaN(salaryUSD) || salaryUSD < 0) {
            return NextResponse.json({ error: 'يرجى إدخال راتب شهري صالح بالدولار' }, { status: 400 })
        }

        const parsedBranch = json.branchId ? parseInt(json.branchId, 10) : NaN
        const targetBranchId =
            auth!.isAdmin && !isNaN(parsedBranch) && auth!.tenantBranchIds.includes(parsedBranch)
                ? parsedBranch
                : activeBranchId

        const currentRateInfo = await resolveFirstOfMonthRate(null, targetBranchId, auth!.tenantId, auth!.tenantBranchIds)
        const salarySDG = Math.round(salaryUSD * (currentRateInfo.rate || 0))

        const employee = await prisma.employee.create({
            data: {
                name,
                jobTitle: json.jobTitle ? String(json.jobTitle).trim() : null,
                phone: json.phone ? String(json.phone).trim() : null,
                monthlySalaryUSD: salaryUSD,
                monthlySalary: salarySDG,
                branchId: targetBranchId
            },
            include: {
                branch: { select: { id: true, name: true, code: true } }
            }
        })

        await recordAuditLog({
            action: 'CREATE_EMPLOYEE',
            severity: 'INFO',
            entityType: 'EMPLOYEE',
            entityId: employee.id,
            summary: `إضافة الموظف (${employee.name}) براتب شهري ${salaryUSD.toLocaleString()} دولار في (${employee.branch?.name || 'الفرع'})`,
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json(employee)
    } catch (error) {
        console.error('Failed to create employee:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل الموظف' }, { status: 500 })
    }
}
