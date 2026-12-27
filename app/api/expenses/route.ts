export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postExpenseJournal } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const branchId = await resolveBranchId()
        const { searchParams } = new URL(request.url)
        const startDateParam = searchParams.get('startDate')
        const endDateParam = searchParams.get('endDate')
        const dateParam = searchParams.get('date')

        const whereClause: any = {
            branchId,
            category: { not: 'سعر الصرف' }
        }

        if (dateParam) {
            const specificDate = new Date(dateParam)
            specificDate.setUTCHours(0, 0, 0, 0)
            const nextDay = new Date(specificDate)
            nextDay.setUTCHours(23, 59, 59, 999)
            whereClause.date = { gte: specificDate, lte: nextDay }
        } else if (startDateParam && endDateParam) {
            const startDate = new Date(startDateParam)
            startDate.setUTCHours(0, 0, 0, 0)
            const endDate = new Date(endDateParam)
            endDate.setUTCHours(23, 59, 59, 999)
            whereClause.date = { gte: startDate, lte: endDate }
        }

        const expenses = await prisma.expense.findMany({
            where: whereClause,
            include: { employee: true, supplier: true },
            orderBy: { date: 'asc' }
        })
        return NextResponse.json(expenses)
    } catch (error) {
        console.error('API Error:', error)
        return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const json = await request.json()
        const {
            description,
            amount,
            date,
            category,
            employeeId,
            supplierId,
            payrollMonth,
            amountUSD,
            exchangeRateUsed,
            paymentMethod,
            bankName
        } = json

        if (!description || !amount) {
            return NextResponse.json({ error: 'الوصف والمبلغ مطلوبان' }, { status: 400 })
        }

        const expDate = date ? new Date(date) : new Date()
        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, expDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const expense = await prisma.expense.create({
            data: {
                description,
                amount: parseFloat(amount),
                amountUSD: amountUSD !== undefined && amountUSD !== null && amountUSD !== '' ? parseFloat(amountUSD) : null,
                exchangeRateUsed:
                    exchangeRateUsed !== undefined && exchangeRateUsed !== null && exchangeRateUsed !== ''
                        ? parseFloat(exchangeRateUsed)
                        : null,
                payrollMonth: payrollMonth ? String(payrollMonth).slice(0, 7) : null,
                paymentMethod: paymentMethod === 'BANK' ? 'BANK' : 'CASH',
                bankName: paymentMethod === 'BANK' && bankName ? String(bankName).trim() : null,
                category: category || 'تشغيلية',
                date: expDate,
                employeeId: employeeId ? parseInt(employeeId) : null,
                supplierId: supplierId ? parseInt(supplierId) : null,
                createdById: auth?.userId ?? null,
                branchId
            },
            include: { employee: true, supplier: true }
        })

        // SAP FI Automatic Journal Entry for Expense
        await postExpenseJournal(expense.id)

        await recordAuditLog({
            action: 'CREATE_EXPENSE',
            severity: 'INFO',
            entityType: 'EXPENSE',
            entityId: expense.id,
            summary: `تسجيل منصرف (${expense.description}) بمبلغ ${expense.amount.toLocaleString()} ج.س`,
            auth,
            branchId
        })

        return NextResponse.json(expense)
    } catch (error) {
        console.error('Error creating expense:', error)
        return NextResponse.json({ error: 'Failed to create expense' }, { status: 500 })
    }
}
