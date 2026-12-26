export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postEmployeeLoanJournal } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const { searchParams } = new URL(request.url)

        const branchParam = searchParams.get('branchId')
        const statusParam = searchParams.get('status')

        const where: any = {}
        if (auth && auth.role !== 'ADMIN') {
            where.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB)) where.branchId = parsedB
        }
        if (statusParam && statusParam !== 'ALL') {
            where.status = statusParam
        }

        const loans = await prisma.employeeLoan.findMany({
            where,
            include: {
                employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                branch: { select: { id: true, name: true } },
                repayments: { orderBy: { paidAt: 'desc' } }
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
        })

        return NextResponse.json({ loans })
    } catch (error) {
        console.error('Failed to fetch employee loans:', error)
        return NextResponse.json({ error: 'تعذر تحميل سجل القروض والسلف المجدولة' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const json = await request.json()

        const periodCheck = await checkFiscalPeriodLocked(new Date())
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error }, { status: 423 })
        }

        const employeeId = parseInt(String(json.employeeId), 10)
        if (isNaN(employeeId)) {
            return NextResponse.json({ error: 'يرجى تحديد الموظف' }, { status: 400 })
        }

        const emp = await prisma.employee.findUnique({
            where: { id: employeeId },
            include: { branch: { select: { id: true, name: true } } }
        })
        if (!emp) return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })

        const principalAmount = parseFloat(String(json.principalAmount))
        if (isNaN(principalAmount) || principalAmount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ قرض صالح أكبر من صفر' }, { status: 400 })
        }

        const currency = json.currency === 'USD' ? 'USD' : 'SDG'
        const installmentsCount = Math.max(1, parseInt(String(json.installmentsCount || '1'), 10) || 1)
        const startMonth = normalizeMonthKey(json.startMonth)
        const paymentMethod = json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const bankName = paymentMethod === 'BANK' && json.bankName ? String(json.bankName).trim() : null

        let exchangeRate = 1
        if (currency === 'USD') {
            const explicitRate = parseFloat(String(json.exchangeRate || '0'))
            if (explicitRate > 0) {
                exchangeRate = explicitRate
            } else {
                const rateInfo = await resolveFirstOfMonthRate(startMonth, emp.branchId)
                exchangeRate = rateInfo.rate || 1
            }
        }

        const amountSDG = Math.round(currency === 'USD' ? principalAmount * exchangeRate : principalAmount)
        const monthlyInstallment = Number((principalAmount / installmentsCount).toFixed(2))

        const maxLoan = await prisma.employeeLoan.aggregate({ _max: { loanNumber: true } })
        const nextLoanNumber = (maxLoan._max.loanNumber || 0) + 1

        const loan = await prisma.employeeLoan.create({
            data: {
                loanNumber: nextLoanNumber,
                employeeId: emp.id,
                branchId: emp.branchId,
                principalAmount,
                currency,
                exchangeRate,
                amountSDG,
                installmentsCount,
                monthlyInstallment,
                paidAmount: 0,
                remainingAmount: principalAmount,
                startMonth,
                status: 'ACTIVE',
                paymentMethod,
                bankName,
                reason: json.reason ? String(json.reason).trim() : null,
                approvedById: auth?.userId ?? null,
                approvedByName: auth?.displayName ?? 'الإدارة'
            },
            include: {
                employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                branch: { select: { id: true, name: true } },
                repayments: true
            }
        })

        // Post automatically to SAP FI GL: Dr 1170 Employee Loans Receivable / Cr 1110 Cash or 112x Bank
        await postEmployeeLoanJournal(loan.id)

        await recordAuditLog({
            action: 'HR_LOAN_GRANT',
            severity: 'WARNING',
            entityType: 'EMPLOYEE_LOAN',
            entityId: loan.id,
            summary: `منح قرض مجدول #LN-${String(loan.loanNumber).padStart(4, '0')} للموظف (${emp.name}) بمبلغ ${amountSDG.toLocaleString()} ج.س على ${installmentsCount} أقساط بدءاً من ${startMonth} وترحيل القيد المحاسبي لحساب 1170`,
            details: { loanNumber: loan.loanNumber, principalAmount, currency, amountSDG, installmentsCount, startMonth },
            auth,
            branchId: emp.branchId
        })

        return NextResponse.json({ success: true, loan })
    } catch (error) {
        console.error('Failed to grant employee loan:', error)
        return NextResponse.json({ error: 'تعذر تسجيل القرض المجدول' }, { status: 500 })
    }
}
