export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getMonthDateBoundsSudan, normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

/**
 * Computes Sudan Labor Law standard tiered End-of-Service Indemnity (months of gross salary):
 * - Years 1..5: 1.0 month per year
 * - Years 6..10: 1.5 months per year
 * - Beyond 10 years: 2.0 months per year
 */
function computeServiceAndEOS(hireDate: Date | null, grossSalaryUSD: number, rate: number) {
    if (!hireDate) {
        return { serviceYears: 0, eosMonths: 0, eosUSD: 0, eosSDG: 0 }
    }
    const diffMs = Math.max(0, Date.now() - new Date(hireDate).getTime())
    const serviceYears = Number((diffMs / (365.25 * 24 * 60 * 60 * 1000)).toFixed(2))
    let eosMonths = 0
    if (serviceYears <= 5) {
        eosMonths = serviceYears * 1
    } else if (serviceYears <= 10) {
        eosMonths = 5 * 1 + (serviceYears - 5) * 1.5
    } else {
        eosMonths = 5 * 1 + 5 * 1.5 + (serviceYears - 10) * 2
    }
    const eosUSD = Number((eosMonths * grossSalaryUSD).toFixed(2))
    const eosSDG = Math.round(eosUSD * rate)
    return { serviceYears, eosMonths: Number(eosMonths.toFixed(2)), eosUSD, eosSDG }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()

        const { searchParams } = new URL(request.url)
        const monthParam = searchParams.get('month') || searchParams.get('date')
        const branchParam = searchParams.get('branchId')
        const includeInactive = searchParams.get('includeInactive') === 'true'
        const detailed = searchParams.get('detailed') === 'true'

        const monthKey = normalizeMonthKey(monthParam)
        const currentYearPrefix = monthKey.slice(0, 4)
        const { startOfMonth, endOfMonth } = getMonthDateBoundsSudan(monthKey)

        const whereClause: any = {}
        if (!includeInactive) {
            whereClause.isActive = true
        }
        if (auth && auth.role !== 'ADMIN') {
            whereClause.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB)) whereClause.branchId = parsedB
        } else if (!branchParam && !detailed) {
            whereClause.branchId = activeBranchId
        }

        const [payrollRate, employees] = await Promise.all([
            resolveFirstOfMonthRate(monthKey, activeBranchId),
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
                    },
                    attendances: {
                        where: { monthKey }
                    },
                    leaves: {
                        where: {
                            status: 'APPROVED',
                            startDate: { startsWith: currentYearPrefix }
                        }
                    },
                    loans: {
                        where: { status: { in: ['ACTIVE', 'PAUSED'] } },
                        include: {
                            repayments: {
                                where: { monthKey }
                            }
                        }
                    },
                    custodies: {
                        where: { status: 'ASSIGNED' }
                    }
                },
                orderBy: [{ isActive: 'desc' }, { branchId: 'asc' }, { createdAt: 'asc' }]
            })
        ])

        const rate = payrollRate.rate || 0

        const employeesWithBalance = employees.map(emp => {
            const basicUSD =
                emp.monthlySalaryUSD > 0
                    ? emp.monthlySalaryUSD
                    : rate > 0 && emp.monthlySalary > 0
                    ? Number((emp.monthlySalary / rate).toFixed(2))
                    : 0

            const housingUSD = emp.housingAllowanceUSD || 0
            const transportUSD = emp.transportAllowanceUSD || 0
            const otherUSD = emp.otherAllowanceUSD || 0
            const allowancesUSD = Number((housingUSD + transportUSD + otherUSD).toFixed(2))
            const grossSalaryUSD = Number((basicUSD + allowancesUSD).toFixed(2))

            const salarySDG =
                grossSalaryUSD > 0
                    ? Math.round(grossSalaryUSD * rate)
                    : Math.round(emp.monthlySalary)

            // Attendance & Absence deduction for this monthKey
            let presentDays = 0
            let lateDays = 0
            let absentDays = 0
            let halfDays = 0
            let leaveDays = 0
            let overtimeHours = 0
            let deductionDays = 0

            for (const att of emp.attendances) {
                if (att.status === 'PRESENT') presentDays++
                else if (att.status === 'LATE') lateDays++
                else if (att.status === 'ABSENT') absentDays++
                else if (att.status === 'HALF_DAY') halfDays++
                else if (att.status === 'LEAVE') leaveDays++
                overtimeHours += att.overtimeHours || 0
                deductionDays += att.deductionDays || 0
            }

            const attendanceDeductionUSD =
                deductionDays > 0 && grossSalaryUSD > 0
                    ? Number(((grossSalaryUSD / 30) * deductionDays).toFixed(2))
                    : 0
            const attendanceDeductionSDG = Math.round(attendanceDeductionUSD * rate)

            // Scheduled Active Loans & Monthly Installments
            let activeLoanBalanceSDG = 0
            let pendingLoanInstallmentSDG = 0
            let paidLoanInstallmentThisMonthSDG = 0

            for (const ln of emp.loans) {
                const lnRate = ln.currency === 'USD' ? (rate > 0 ? rate : ln.exchangeRate || 1) : 1
                const remSDG = Math.round(Math.max(0, ln.remainingAmount || 0) * lnRate)
                activeLoanBalanceSDG += remSDG

                const paidThisMonth = ln.repayments
                    .filter(r => r.source === 'PAYROLL_DEDUCTION')
                    .reduce((s, r) => s + (r.amountSDG || 0), 0)
                paidLoanInstallmentThisMonthSDG += Math.round(paidThisMonth)

                if (
                    ln.status === 'ACTIVE' &&
                    ln.remainingAmount > 0 &&
                    ln.startMonth <= monthKey &&
                    paidThisMonth <= 0
                ) {
                    const instCurr = Math.min(ln.remainingAmount, ln.monthlyInstallment || ln.remainingAmount)
                    pendingLoanInstallmentSDG += Math.round(instCurr * lnRate)
                }
            }

            // Separate base salary disbursements from overtime/incentive bonuses (النثريات)
            const salaryExpenses = emp.expenses.filter(exp => exp.category !== 'النثريات')
            const bonusExpenses = emp.expenses.filter(exp => exp.category === 'النثريات')

            const cashWithdrawnSDG = Math.round(salaryExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0))
            const withdrawnSDG = cashWithdrawnSDG + paidLoanInstallmentThisMonthSDG
            const withdrawnUSD = rate > 0 ? Number((withdrawnSDG / rate).toFixed(2)) : 0

            const netAfterAttendanceSDG = Math.max(0, salarySDG - attendanceDeductionSDG)
            const remainingBeforeLoanSDG = Math.round(netAfterAttendanceSDG - withdrawnSDG)
            const remainingSDG = Math.round(netAfterAttendanceSDG - withdrawnSDG - pendingLoanInstallmentSDG)
            const remainingUSD =
                rate > 0
                    ? Number((remainingSDG / rate).toFixed(2))
                    : Number((grossSalaryUSD - attendanceDeductionUSD - withdrawnUSD).toFixed(2))

            const bonusesSDG = Math.round(bonusExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0))
            const bonusesUSD = rate > 0 ? Number((bonusesSDG / rate).toFixed(2)) : 0

            // Annual Leave Quota usage for the year
            const usedAnnualLeaveDays = emp.leaves
                .filter(l => l.leaveType === 'ANNUAL')
                .reduce((s, l) => s + (l.days || 0), 0)
            const remainingAnnualLeaveDays = Math.max(0, (emp.annualLeaveQuota || 21) - usedAnnualLeaveDays)

            // Active Custody
            const activeCustodyCount = emp.custodies.length
            const activeCustodyValueSDG = Math.round(
                emp.custodies.reduce((s, c) => s + (c.estimatedValue || 0), 0)
            )

            // Service tenure & EOS
            const eos = computeServiceAndEOS(emp.hireDate, grossSalaryUSD, rate)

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
                bankName: exp.bankName || null,
                date: exp.date
            })

            return {
                id: emp.id,
                employeeCode: emp.employeeCode || `EMP-${String(emp.id).padStart(3, '0')}`,
                name: emp.name,
                jobTitle: emp.jobTitle,
                department: emp.department || 'العمليات',
                phone: emp.phone,
                nationalId: emp.nationalId,
                hireDate: emp.hireDate ? emp.hireDate.toISOString().slice(0, 10) : null,
                contractType: emp.contractType || 'FULL_TIME',
                annualLeaveQuota: emp.annualLeaveQuota || 21,
                usedAnnualLeaveDays,
                remainingAnnualLeaveDays,
                bankName: emp.bankName,
                bankAccountNumber: emp.bankAccountNumber,
                emergencyContact: emp.emergencyContact,
                notes: emp.notes,
                branchId: emp.branchId,
                branch: emp.branch,
                isActive: emp.isActive,
                monthlySalaryUSD: basicUSD,
                housingAllowanceUSD: housingUSD,
                transportAllowanceUSD: transportUSD,
                otherAllowanceUSD: otherUSD,
                allowancesUSD,
                grossSalaryUSD,
                monthlySalary: salarySDG,
                salarySDG,
                attendanceSummary: {
                    presentDays,
                    lateDays,
                    absentDays,
                    halfDays,
                    leaveDays,
                    overtimeHours: Number(overtimeHours.toFixed(1)),
                    deductionDays: Number(deductionDays.toFixed(2)),
                    deductionUSD: attendanceDeductionUSD,
                    deductionSDG: attendanceDeductionSDG
                },
                activeLoanBalanceSDG,
                pendingLoanInstallmentSDG,
                paidLoanInstallmentThisMonthSDG,
                activeCustodyCount,
                activeCustodyValueSDG,
                eos,
                withdrawnAmount: withdrawnSDG,
                cashWithdrawnSDG,
                withdrawnSDG,
                withdrawnUSD,
                netAfterAttendanceSDG,
                remainingBeforeLoanSDG,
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
            totalSalaryUSD: Number(activeOnly.reduce((s, e) => s + e.grossSalaryUSD, 0).toFixed(2)),
            totalSalarySDG: activeOnly.reduce((s, e) => s + e.salarySDG, 0),
            totalAttendanceDeductionsSDG: activeOnly.reduce((s, e) => s + e.attendanceSummary.deductionSDG, 0),
            totalLoanDeductionsDueSDG: activeOnly.reduce((s, e) => s + e.pendingLoanInstallmentSDG, 0),
            totalActiveLoansSDG: activeOnly.reduce((s, e) => s + e.activeLoanBalanceSDG, 0),
            totalWithdrawnSDG: activeOnly.reduce((s, e) => s + e.withdrawnSDG, 0),
            totalWithdrawnUSD: Number(activeOnly.reduce((s, e) => s + e.withdrawnUSD, 0).toFixed(2)),
            totalRemainingSDG: activeOnly.reduce((s, e) => s + Math.max(0, e.remainingSDG), 0),
            totalRemainingUSD: Number(
                activeOnly.reduce((s, e) => s + Math.max(0, e.remainingUSD), 0).toFixed(2)
            ),
            totalBonusesSDG: activeOnly.reduce((s, e) => s + (e.bonusesSDG || 0), 0),
            activeCount: activeOnly.length,
            fullyPaidCount: activeOnly.filter(e => e.remainingSDG <= 0 && e.grossSalaryUSD > 0).length,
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
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const json = await request.json()

        const name = String(json.name || '').trim()
        if (!name) {
            return NextResponse.json({ error: 'اسم الموظف مطلوب' }, { status: 400 })
        }

        const salaryUSD = parseFloat(json.monthlySalaryUSD ?? json.monthlySalary ?? '0')
        if (isNaN(salaryUSD) || salaryUSD < 0) {
            return NextResponse.json({ error: 'يرجى إدخال راتب شهري صالح بالدولار' }, { status: 400 })
        }

        const housingUSD = Math.max(0, parseFloat(json.housingAllowanceUSD ?? '0') || 0)
        const transportUSD = Math.max(0, parseFloat(json.transportAllowanceUSD ?? '0') || 0)
        const otherUSD = Math.max(0, parseFloat(json.otherAllowanceUSD ?? '0') || 0)
        const grossUSD = salaryUSD + housingUSD + transportUSD + otherUSD

        const targetBranchId =
            auth?.role === 'ADMIN' && json.branchId && !isNaN(parseInt(json.branchId, 10))
                ? parseInt(json.branchId, 10)
                : activeBranchId

        const currentRateInfo = await resolveFirstOfMonthRate(null, targetBranchId)
        const salarySDG = Math.round(grossUSD * (currentRateInfo.rate || 0))

        // Auto-generate clean employeeCode if omitted
        let employeeCode = json.employeeCode ? String(json.employeeCode).trim().toUpperCase() : ''
        if (!employeeCode) {
            const count = await prisma.employee.count()
            employeeCode = `EMP-${String(count + 1).padStart(3, '0')}`
        }

        const employee = await prisma.employee.create({
            data: {
                employeeCode,
                name,
                jobTitle: json.jobTitle ? String(json.jobTitle).trim() : null,
                department: json.department ? String(json.department).trim() : 'العمليات',
                phone: json.phone ? String(json.phone).trim() : null,
                nationalId: json.nationalId ? String(json.nationalId).trim() : null,
                hireDate: json.hireDate ? new Date(json.hireDate) : new Date(),
                contractType: ['FULL_TIME', 'CONTRACT', 'DAILY'].includes(json.contractType)
                    ? json.contractType
                    : 'FULL_TIME',
                monthlySalaryUSD: salaryUSD,
                housingAllowanceUSD: housingUSD,
                transportAllowanceUSD: transportUSD,
                otherAllowanceUSD: otherUSD,
                monthlySalary: salarySDG,
                annualLeaveQuota: parseInt(json.annualLeaveQuota ?? '21', 10) || 21,
                bankName: json.bankName ? String(json.bankName).trim() : null,
                bankAccountNumber: json.bankAccountNumber ? String(json.bankAccountNumber).trim() : null,
                emergencyContact: json.emergencyContact ? String(json.emergencyContact).trim() : null,
                notes: json.notes ? String(json.notes).trim() : null,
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
            summary: `إضافة ملف الموظف (${employee.employeeCode} — ${employee.name}) بإجمالي راتب ${grossUSD.toLocaleString()} دولار في (${employee.branch?.name || 'الفرع'})`,
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json(employee)
    } catch (error) {
        console.error('Failed to create employee:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء تسجيل الموظف' }, { status: 500 })
    }
}
