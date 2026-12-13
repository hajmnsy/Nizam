export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials, getCategoryMeta } from '@/lib/logistics'

function parseDateTimeInput(val?: string | null): Date {
    if (!val || !String(val).trim()) return new Date()
    const str = String(val).trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return new Date(`${str}T12:00:00.000+02:00`)
    }
    const d = new Date(str)
    return isNaN(d.getTime()) ? new Date() : d
}

/**
 * POST /api/logistics/[id]/payments
 * Records a payment handed to the driver (full/partial freight, weighbridge, fuel, tolls, unloading, maintenance, etc.)
 * and optionally posts a linked Expense row in the branch treasury so cash drawer & profit stay synchronized.
 */
export async function POST(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const tripId = parseInt(params.id, 10)
        if (isNaN(tripId)) return NextResponse.json({ error: 'معرف الرحلة غير صالح' }, { status: 400 })

        const trip = await prisma.truckTrip.findUnique({
            where: { id: tripId },
            include: { payments: true }
        })
        if (!trip || !auth!.tenantBranchIds.includes(trip.branchId)) {
            return NextResponse.json({ error: 'رحلة العربة غير موجودة' }, { status: 404 })
        }

        const json = await request.json()
        const amount = parseFloat(json.amount)
        if (isNaN(amount) || amount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ صحيح أكبر من صفر' }, { status: 400 })
        }

        const category = String(json.category || 'FREIGHT')
        const catMeta = getCategoryMeta(category)
        const currency = json.currency === 'USD' ? 'USD' : json.currency === 'AED' ? 'AED' : 'SDG'
        const currencyRate = currency === 'SDG' ? 1 : parseFloat(json.currencyRate || '1') || 1
        const amountSDG = Math.round(amount * currencyRate)
        const paymentMethod = json.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const bankName = paymentMethod === 'BANK' ? (json.bankName?.trim() || null) : null
        const bankRef = paymentMethod === 'BANK' ? (json.bankRef?.trim() || null) : null
        const recipientName = json.recipientName?.trim() || trip.driverName
        const notes = json.notes?.trim() || null
        const paidAt = parseDateTimeInput(json.paidAt)
        const recordAsExpense = json.recordAsExpense !== false

        const updatedTrip = await prisma.$transaction(async tx => {
            let expenseId: number | null = null
            if (recordAsExpense) {
                const expenseCategory = category === 'ALLOWANCE' ? 'النثريات' : 'عتالة وترحيل'
                const exp = await tx.expense.create({
                    data: {
                        description: `عربة #${trip.tripNumber} (${trip.plateNumber}) — ${recipientName}: ${catMeta.shortLabel}${bankRef ? ` [إشعار #${bankRef}]` : ''}${notes ? ` (${notes})` : ''}`,
                        amount: amountSDG,
                        amountUSD: currency === 'USD' ? amount : null,
                        exchangeRateUsed: currency !== 'SDG' ? currencyRate : null,
                        paymentMethod,
                        category: expenseCategory,
                        date: paidAt,
                        createdById: auth?.userId ?? null,
                        branchId: activeBranchId
                    }
                })
                expenseId = exp.id
            }

            await tx.truckPayment.create({
                data: {
                    tripId,
                    category,
                    amount: Math.round(amount * 100) / 100,
                    currency,
                    currencyRate,
                    paymentMethod,
                    bankName,
                    bankRef,
                    recipientName,
                    notes,
                    paidAt,
                    recordAsExpense,
                    expenseId,
                    paidByUserId: auth?.userId ?? null,
                    paidByUserName: auth?.displayName ?? null,
                    branchId: activeBranchId
                }
            })

            const refreshed = await tx.truckTrip.findUnique({
                where: { id: tripId },
                include: {
                    destinationBranch: { select: { id: true, name: true, code: true } },
                    branch: { select: { id: true, name: true, code: true } },
                    payments: { orderBy: { paidAt: 'asc' } }
                }
            })

            if (refreshed && refreshed.status === 'UNLOADED') {
                const fin = computeTripFinancials(refreshed)
                if (fin.agreedFreightSDG > 0 && fin.remainingFreightSDG === 0) {
                    return tx.truckTrip.update({
                        where: { id: tripId },
                        data: { status: 'SETTLED' },
                        include: {
                            destinationBranch: { select: { id: true, name: true, code: true } },
                            branch: { select: { id: true, name: true, code: true } },
                            payments: { orderBy: { paidAt: 'asc' } }
                        }
                    })
                }
            }

            return refreshed
        })

        await recordAuditLog({
            action: 'TRUCK_DRIVER_PAYMENT',
            severity: 'INFO',
            entityType: 'TRUCK_TRIP',
            entityId: tripId,
            summary: `صرف (${catMeta.shortLabel}) بمبلغ ${amountSDG.toLocaleString()} ج.س لسائق العربة #${trip.tripNumber} (${trip.plateNumber} — ${recipientName}) بواسطة (${auth?.displayName || 'الموظف'})`,
            details: { category, amount, currency, amountSDG, paymentMethod, recordAsExpense },
            auth,
            branchId: activeBranchId
        })

        return NextResponse.json(
            {
                ...updatedTrip,
                financials: computeTripFinancials(updatedTrip || {})
            },
            { status: 201 }
        )
    } catch (error: any) {
        console.error('Error recording truck driver payment:', error)
        return NextResponse.json({ error: 'فشل تسجيل الدفعة للسائق', details: error.message }, { status: 500 })
    }
}

/**
 * DELETE /api/logistics/[id]/payments?paymentId=123
 * Removes a driver payment and its linked Expense row atomically.
 */
export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const tripId = parseInt(params.id, 10)
        const { searchParams } = new URL(request.url)
        const paymentId = parseInt(searchParams.get('paymentId') || '', 10)

        if (isNaN(tripId) || isNaN(paymentId)) {
            return NextResponse.json({ error: 'معرف الدفعة أو الرحلة غير صالح' }, { status: 400 })
        }

        const existingPayment = await prisma.truckPayment.findFirst({
            where: { id: paymentId, tripId, branchId: { in: auth!.tenantBranchIds } }
        })
        if (!existingPayment) {
            return NextResponse.json({ error: 'الدفعة غير موجودة' }, { status: 404 })
        }

        const refreshed = await prisma.$transaction(async tx => {
            if (existingPayment.expenseId) {
                await tx.expense.deleteMany({ where: { id: existingPayment.expenseId } })
            }
            await tx.truckPayment.delete({ where: { id: paymentId } })

            const tripAfter = await tx.truckTrip.findUnique({
                where: { id: tripId },
                include: {
                    destinationBranch: { select: { id: true, name: true, code: true } },
                    branch: { select: { id: true, name: true, code: true } },
                    payments: { orderBy: { paidAt: 'asc' } }
                }
            })

            if (tripAfter && tripAfter.status === 'SETTLED') {
                const fin = computeTripFinancials(tripAfter)
                if (fin.agreedFreightSDG > 0 && fin.remainingFreightSDG > 0) {
                    return tx.truckTrip.update({
                        where: { id: tripId },
                        data: { status: tripAfter.unloadedAt ? 'UNLOADED' : tripAfter.arrivedAt ? 'ARRIVED' : 'IN_TRANSIT' },
                        include: {
                            destinationBranch: { select: { id: true, name: true, code: true } },
                            branch: { select: { id: true, name: true, code: true } },
                            payments: { orderBy: { paidAt: 'asc' } }
                        }
                    })
                }
            }
            return tripAfter
        })

        await recordAuditLog({
            action: 'DELETE_TRUCK_PAYMENT',
            severity: 'WARNING',
            entityType: 'TRUCK_TRIP',
            entityId: tripId,
            summary: `حذف دفعة سائق (#${paymentId}) بمبلغ ${existingPayment.amount.toLocaleString()} ج.س من رحلة العربة #${refreshed?.tripNumber || tripId}`,
            auth,
            branchId: existingPayment.branchId
        })

        return NextResponse.json({
            ...refreshed,
            financials: computeTripFinancials(refreshed || {})
        })
    } catch (error: any) {
        console.error('Error deleting truck payment:', error)
        return NextResponse.json({ error: 'فشل حذف الدفعة', details: error.message }, { status: 500 })
    }
}
