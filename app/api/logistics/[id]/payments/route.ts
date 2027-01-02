export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials, getCategoryMeta } from '@/lib/logistics'
import { postExpenseJournal, reverseJournalEntry } from '@/lib/accounting'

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
        const rawItems: any[] =
            Array.isArray(json.payments) && json.payments.length > 0
                ? json.payments
                : [json]

        const parsedItems = rawItems
            .map(item => {
                const amount = parseFloat(item.amount)
                if (isNaN(amount) || amount <= 0) return null
                const category = String(item.category || 'FREIGHT')
                const catMeta = getCategoryMeta(category)
                const currency = item.currency === 'USD' ? 'USD' : item.currency === 'AED' ? 'AED' : 'SDG'
                const currencyRate = currency === 'SDG' ? 1 : parseFloat(item.currencyRate || '1') || 1
                const amountSDG = Math.round(amount * currencyRate)
                const paymentMethod = item.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
                const cleanAccount = paymentMethod === 'BANK' && item.accountName ? String(item.accountName).trim() : null
                const cleanTransferBank = paymentMethod === 'BANK' && item.transferBank ? String(item.transferBank).trim() : null
                const displayBank =
                    paymentMethod === 'BANK'
                        ? cleanAccount && cleanTransferBank && cleanAccount !== cleanTransferBank
                            ? `${cleanAccount} — عبر ${cleanTransferBank}`
                            : cleanAccount || cleanTransferBank || (item.bankName?.trim() || null)
                        : null
                const expenseBank = paymentMethod === 'BANK' ? cleanAccount || displayBank : null
                const bankRef = paymentMethod === 'BANK' ? (item.bankRef?.trim() || null) : null
                const recipientName = item.recipientName?.trim() || json.recipientName?.trim() || trip.driverName
                const notes = item.notes?.trim() || null
                const paidAt = parseDateTimeInput(item.paidAt || json.paidAt)
                const recordAsExpense =
                    item.recordAsExpense !== undefined
                        ? item.recordAsExpense !== false
                        : json.recordAsExpense !== false

                return {
                    category,
                    catMeta,
                    amount,
                    currency,
                    currencyRate,
                    amountSDG,
                    paymentMethod,
                    displayBank,
                    expenseBank,
                    bankRef,
                    recipientName,
                    notes,
                    paidAt,
                    recordAsExpense
                }
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)

        if (parsedItems.length === 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ صحيح أكبر من صفر لبند واحد على الأقل' }, { status: 400 })
        }

        const tripInclude = {
            destinationBranch: { select: { id: true, name: true, code: true } },
            branch: { select: { id: true, name: true, code: true } },
            purchase: {
                select: {
                    id: true,
                    invoiceNumber: true,
                    supplier: true,
                    supplierId: true,
                    total: true,
                    currency: true,
                    receiptStatus: true,
                    createdAt: true
                }
            },
            payments: { orderBy: { paidAt: 'asc' as const } }
        }

        const { updatedTrip, createdExpenseIds } = await prisma.$transaction(async tx => {
            const expenseIds: number[] = []

            for (const item of parsedItems) {
                let expenseId: number | null = null
                if (item.recordAsExpense) {
                    const expenseCategory = item.category === 'ALLOWANCE' ? 'النثريات' : 'عتالة وترحيل'
                    const exp = await tx.expense.create({
                        data: {
                            description: `عربة #${trip.tripNumber} (${trip.plateNumber}) — ${item.recipientName}: ${item.catMeta.shortLabel}${item.displayBank ? ` [${item.displayBank}]` : ''}${item.bankRef ? ` [إشعار #${item.bankRef}]` : ''}${item.notes ? ` (${item.notes})` : ''}`,
                            amount: item.amountSDG,
                            amountUSD: item.currency === 'USD' ? item.amount : null,
                            exchangeRateUsed: item.currency !== 'SDG' ? item.currencyRate : null,
                            paymentMethod: item.paymentMethod,
                            bankName: item.expenseBank,
                            category: expenseCategory,
                            date: item.paidAt,
                            createdById: auth?.userId ?? null,
                            branchId: activeBranchId
                        }
                    })
                    expenseId = exp.id
                    expenseIds.push(exp.id)
                }

                await tx.truckPayment.create({
                    data: {
                        tripId,
                        category: item.category,
                        amount: Math.round(item.amount * 100) / 100,
                        currency: item.currency,
                        currencyRate: item.currencyRate,
                        paymentMethod: item.paymentMethod,
                        bankName: item.displayBank,
                        bankRef: item.bankRef,
                        recipientName: item.recipientName,
                        notes: item.notes,
                        paidAt: item.paidAt,
                        recordAsExpense: item.recordAsExpense,
                        expenseId,
                        paidByUserId: auth?.userId ?? null,
                        paidByUserName: auth?.displayName ?? null,
                        branchId: activeBranchId
                    }
                })
            }

            const refreshed = await tx.truckTrip.findUnique({
                where: { id: tripId },
                include: tripInclude
            })

            if (refreshed && refreshed.status === 'UNLOADED') {
                const fin = computeTripFinancials(refreshed)
                if (fin.agreedFreightSDG > 0 && fin.remainingFreightSDG === 0) {
                    const settled = await tx.truckTrip.update({
                        where: { id: tripId },
                        data: { status: 'SETTLED' },
                        include: tripInclude
                    })
                    return { updatedTrip: settled, createdExpenseIds: expenseIds }
                }
            }

            return { updatedTrip: refreshed, createdExpenseIds: expenseIds }
        })

        for (const expId of createdExpenseIds) {
            await postExpenseJournal(expId)
        }

        const totalBatchSDG = parsedItems.reduce((s, i) => s + i.amountSDG, 0)
        const labelsStr = parsedItems.map(i => `${i.catMeta.shortLabel} (${i.amountSDG.toLocaleString()})`).join(' + ')

        await recordAuditLog({
            action: 'TRUCK_DRIVER_PAYMENT',
            severity: 'INFO',
            entityType: 'TRUCK_TRIP',
            entityId: tripId,
            summary: `صرف ${parsedItems.length > 1 ? `${parsedItems.length} بنود (${labelsStr})` : `(${parsedItems[0].catMeta.shortLabel})`} بإجمالي ${totalBatchSDG.toLocaleString()} ج.س لسائق العربة #${trip.tripNumber} (${trip.plateNumber}) بواسطة (${auth?.displayName || 'الموظف'})`,
            details: {
                count: parsedItems.length,
                totalBatchSDG,
                items: parsedItems.map(i => ({
                    category: i.category,
                    amountSDG: i.amountSDG,
                    paymentMethod: i.paymentMethod,
                    bankName: i.displayBank,
                    recordAsExpense: i.recordAsExpense
                }))
            },
            auth,
            branchId: activeBranchId
        })

        return NextResponse.json(
            {
                ...updatedTrip,
                addedCount: parsedItems.length,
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

        if (existingPayment.expenseId) {
            const origEntry = await prisma.journalEntry.findFirst({
                where: {
                    tenantId: auth!.tenantId,
                    sourceType: 'EXPENSE',
                    sourceId: existingPayment.expenseId,
                    status: 'POSTED'
                },
                select: { id: true }
            })
            if (origEntry) {
                await reverseJournalEntry(
                    auth!.tenantId,
                    origEntry.id,
                    auth,
                    `عكس قيد مصروف عربة محذوف (#${paymentId})`
                )
            }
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
                    purchase: {
                        select: {
                            id: true,
                            invoiceNumber: true,
                            supplier: true,
                            supplierId: true,
                            total: true,
                            currency: true,
                            receiptStatus: true,
                            createdAt: true
                        }
                    },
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
                            purchase: {
                                select: {
                                    id: true,
                                    invoiceNumber: true,
                                    supplier: true,
                                    supplierId: true,
                                    total: true,
                                    currency: true,
                                    receiptStatus: true,
                                    createdAt: true
                                }
                            },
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
