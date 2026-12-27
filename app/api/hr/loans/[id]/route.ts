export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postEmployeeLoanRepaymentJournal } from '@/lib/accounting'

export async function POST(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, new Date())
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const loan = await prisma.employeeLoan.findUnique({ where: { id }, include: { employee: true } })
        if (!loan || loan.tenantId !== auth!.tenantId) return NextResponse.json({ error: 'القرض غير موجود' }, { status: 404 })
        if (loan.remainingAmount <= 0 || loan.status === 'PAID') return NextResponse.json({ error: 'هذا القرض مسدد بالكامل' }, { status: 400 })

        const json = await request.json()
        const rawAmount = parseFloat(String(json.amount || loan.monthlyInstallment || loan.remainingAmount))
        if (isNaN(rawAmount) || rawAmount <= 0) return NextResponse.json({ error: 'يرجى إدخال مبلغ سداد صالح' }, { status: 400 })

        const appliedAmount = Math.min(loan.remainingAmount, rawAmount)
        const monthKey = normalizeMonthKey(json.monthKey)
        const source = json.source === 'PAYROLL_DEDUCTION' ? 'PAYROLL_DEDUCTION' : 'CASH_REPAYMENT'
        const paymentMethod = source === 'PAYROLL_DEDUCTION' ? 'PAYROLL' : json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const bankName = paymentMethod === 'BANK' && json.bankName ? String(json.bankName).trim() : null

        let rate = 1
        if (loan.currency === 'USD') {
            const rateInfo = await resolveFirstOfMonthRate(monthKey, loan.branchId, auth!.tenantId, auth!.tenantBranchIds)
            rate = rateInfo.rate || loan.exchangeRate || 1
        }
        const amountSDG = Math.round(loan.currency === 'USD' ? appliedAmount * rate : appliedAmount)
        const nextPaid = Number((loan.paidAmount + appliedAmount).toFixed(2))
        const nextRem = Math.max(0, Number((loan.principalAmount - nextPaid).toFixed(2)))
        const nextStatus = nextRem <= 0.01 ? 'PAID' : 'ACTIVE'

        const { repayment, updatedLoan } = await prisma.$transaction(async tx => {
            const rep = await tx.employeeLoanRepayment.create({
                data: {
                    loanId: loan.id,
                    monthKey,
                    amount: appliedAmount,
                    amountSDG,
                    source,
                    paymentMethod,
                    bankName,
                    notes: json.notes ? String(json.notes).trim() : null,
                    recordedById: auth?.userId ?? null,
                    recordedBy: auth?.displayName ?? 'الإدارة',
                    paidAt: new Date()
                }
            })
            const updated = await tx.employeeLoan.update({
                where: { id: loan.id },
                data: { paidAmount: nextPaid, remainingAmount: nextRem, status: nextStatus },
                include: {
                    employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                    branch: { select: { id: true, name: true } },
                    repayments: { orderBy: { paidAt: 'desc' } }
                }
            })
            return { repayment: rep, updatedLoan: updated }
        })

        await postEmployeeLoanRepaymentJournal(repayment.id)

        await recordAuditLog({
            action: 'HR_LOAN_REPAYMENT',
            severity: 'INFO',
            entityType: 'EMPLOYEE_LOAN',
            entityId: loan.id,
            summary: `تسديد قسط على قرض #LN-${String(loan.loanNumber).padStart(4, '0')} للموظف (${loan.employee.name}) بمبلغ ${amountSDG.toLocaleString()}`,
            auth,
            branchId: loan.branchId
        })

        return NextResponse.json({ success: true, repayment, loan: updatedLoan })
    } catch (error) {
        console.error('Failed to record loan repayment:', error)
        return NextResponse.json({ error: 'تعذر تسجيل سداد القسط' }, { status: 500 })
    }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        const existing = await prisma.employeeLoan.findUnique({ where: { id } })
        if (!existing || existing.tenantId !== auth!.tenantId) return NextResponse.json({ error: 'غير موجود' }, { status: 404 })
        const json = await request.json()
        const status = ['ACTIVE', 'PAUSED', 'PAID', 'CANCELLED'].includes(json.status) ? json.status : undefined
        const updated = await prisma.employeeLoan.update({ where: { id }, data: { status } })
        return NextResponse.json({ success: true, loan: updated })
    } catch (error) {
        console.error('Failed to update loan status:', error)
        return NextResponse.json({ error: 'تعذر تحديث حالة القرض' }, { status: 500 })
    }
}
