export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked } from '@/lib/accounting'

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.expense.findUnique({ where: { id }, select: { branchId: true, date: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'المنصرف غير موجود' }, { status: 404 })
        }

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, existing.date)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        await prisma.expense.delete({
            where: { id }
        })
        return NextResponse.json({ success: true })
    } catch (error) {
        return NextResponse.json({ error: 'Error deleting expense' }, { status: 500 })
    }
}

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        }

        const existing = await prisma.expense.findUnique({ where: { id }, select: { branchId: true, date: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'المنصرف غير موجود' }, { status: 404 })
        }

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, existing.date)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const json = await request.json()
        const { description, amount, date, category, employeeId, supplierId, paymentMethod, bankName } = json

        if (!description || !amount) {
            return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
        }

        const nextDate = new Date(date)
        const nextPeriodCheck = await checkFiscalPeriodLocked(auth!.tenantId, nextDate)
        if (nextPeriodCheck.locked) {
            return NextResponse.json({ error: nextPeriodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const expense = await prisma.expense.update({
            where: { id },
            data: {
                description,
                amount: parseFloat(amount),
                date: nextDate,
                category: category || 'عام',
                ...(paymentMethod ? { paymentMethod: paymentMethod === 'BANK' ? 'BANK' : 'CASH' } : {}),
                ...(bankName !== undefined ? { bankName: paymentMethod === 'BANK' && bankName ? String(bankName).trim() : null } : {}),
                employeeId: employeeId ? parseInt(employeeId) : null,
                ...(supplierId !== undefined ? { supplierId: supplierId ? parseInt(supplierId) : null } : {}),
            },
            include: { employee: true, supplier: true }
        })

        return NextResponse.json(expense)
    } catch (error) {
        console.error('Error updating expense:', error)
        return NextResponse.json({ error: 'Failed to update expense' }, { status: 500 })
    }
}
