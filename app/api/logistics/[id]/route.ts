export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials, normalizeTripStatus } from '@/lib/logistics'
import { reverseJournalEntry } from '@/lib/accounting'

function parseDateTimeInput(val?: string | null): Date | null {
    if (!val || !String(val).trim()) return null
    const str = String(val).trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return new Date(`${str}T08:00:00.000+02:00`)
    }
    const d = new Date(str)
    return isNaN(d.getTime()) ? null : d
}

export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const trip = await prisma.truckTrip.findUnique({
            where: { id },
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

        if (!trip || !auth.tenantBranchIds.includes(trip.branchId)) {
            return NextResponse.json({ error: 'رحلة العربة غير موجودة' }, { status: 404 })
        }

        return NextResponse.json({
            ...trip,
            financials: computeTripFinancials(trip)
        })
    } catch (error) {
        console.error('Error fetching truck trip:', error)
        return NextResponse.json({ error: 'فشل جلب تفاصيل العربة' }, { status: 500 })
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
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.truckTrip.findUnique({
            where: { id },
            include: { payments: true }
        })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'رحلة العربة غير موجودة' }, { status: 404 })
        }

        const json = await request.json()
        const updateData: any = {}

        // Quick 1-click lifecycle actions
        if (json.action === 'MARK_DEPARTED') {
            updateData.departedAt = parseDateTimeInput(json.timestamp) || new Date()
            updateData.status = 'IN_TRANSIT'
        } else if (json.action === 'MARK_ARRIVED') {
            updateData.arrivedAt = parseDateTimeInput(json.timestamp) || new Date()
            updateData.status = existing.unloadedAt ? existing.status : 'ARRIVED'
        } else if (json.action === 'MARK_UNLOADED') {
            const now = parseDateTimeInput(json.timestamp) || new Date()
            updateData.unloadedAt = now
            if (!existing.arrivedAt) updateData.arrivedAt = now
            const fin = computeTripFinancials(existing)
            updateData.status = fin.agreedFreightSDG > 0 && fin.remainingFreightSDG === 0 ? 'SETTLED' : 'UNLOADED'
        } else if (json.action === 'MARK_SETTLED') {
            const now = new Date()
            if (!existing.arrivedAt) updateData.arrivedAt = now
            if (!existing.unloadedAt) updateData.unloadedAt = now
            updateData.status = 'SETTLED'
        } else {
            // Full field update
            if (json.plateNumber !== undefined) updateData.plateNumber = String(json.plateNumber).trim()
            if (json.truckType !== undefined) updateData.truckType = json.truckType ? String(json.truckType).trim() : null
            if (json.driverName !== undefined) updateData.driverName = String(json.driverName).trim()
            if (json.driverPhone !== undefined) updateData.driverPhone = json.driverPhone ? String(json.driverPhone).trim() : null
            if (json.origin !== undefined) updateData.origin = String(json.origin).trim() || 'المستودع الرئيسي'
            if (json.destinationBranchId !== undefined) {
                const parsedDestB = json.destinationBranchId ? parseInt(String(json.destinationBranchId), 10) || null : null
                const destBId = parsedDestB && auth!.tenantBranchIds.includes(parsedDestB) ? parsedDestB : null
                updateData.destinationBranchId = destBId
                if (destBId && !json.destinationName) {
                    const b = await prisma.branch.findUnique({ where: { id: destBId }, select: { name: true } })
                    if (b) updateData.destinationName = b.name
                }
            }
            if (json.destinationName !== undefined) {
                updateData.destinationName = json.destinationName ? String(json.destinationName).trim() : null
            }
            if (json.purchaseId !== undefined) {
                const parsedPId = json.purchaseId ? parseInt(String(json.purchaseId), 10) || null : null
                if (parsedPId) {
                    const pRec = await prisma.purchase.findUnique({
                        where: { id: parsedPId },
                        include: {
                            items: { select: { quantity: true } },
                            truckTrips: {
                                where: { id: { not: id } },
                                select: { id: true, tripNumber: true, plateNumber: true }
                            },
                            goodsReceipts: {
                                select: {
                                    id: true,
                                    receiptNumber: true,
                                    items: { select: { receivedQuantity: true, scrapQuantity: true } }
                                }
                            }
                        }
                    })
                    if (!pRec || !auth!.tenantBranchIds.includes(pRec.branchId)) {
                        return NextResponse.json({ error: 'فاتورة المشتريات غير موجودة' }, { status: 404 })
                    }
                    if (parsedPId !== existing.purchaseId) {
                        const orderedTotal = pRec.items.reduce((s, it) => s + (it.quantity || 0), 0)
                        const accountedTotal = pRec.goodsReceipts.reduce(
                            (s, gr) => s + gr.items.reduce((si, gi) => si + (gi.receivedQuantity || 0) + (gi.scrapQuantity || 0), 0),
                            0
                        )
                        if (pRec.receiptStatus === 'RECEIVED' || (orderedTotal > 0 && accountedTotal >= orderedTotal)) {
                            const receiptNums = pRec.goodsReceipts.map(g => `#${g.receiptNumber}`).join('، ')
                            return NextResponse.json(
                                {
                                    error: `لا يمكن ربط فاتورة المشتريات #${pRec.invoiceNumber || pRec.id} لأنها مستلمة بالكامل بالمخزن مسبقاً (${receiptNums || 'مستلمة'})!`,
                                    code: 'PURCHASE_ALREADY_RECEIVED'
                                },
                                { status: 409 }
                            )
                        }
                        if (pRec.truckTrips.length > 0 && !json.allowSplitShipment) {
                            const existingList = pRec.truckTrips.map(t => `رحلة #${t.tripNumber} (${t.plateNumber})`).join('، ')
                            return NextResponse.json(
                                {
                                    error: `فاتورة المشتريات #${pRec.invoiceNumber || pRec.id} مربوطة مسبقاً بعربة أخرى (${existingList}). لمنع التكرار تم حظر الربط — فعّل خيار «تقسيم الشحنة على أكثر من عربة» فقط إذا كانت الحمولة مقسمة فعلياً.`,
                                    code: 'PURCHASE_ALREADY_DISPATCHED'
                                },
                                { status: 409 }
                            )
                        }
                    }
                    updateData.purchaseId = pRec.id
                } else {
                    updateData.purchaseId = null
                }
            }
            if (json.cargoDetails !== undefined) updateData.cargoDetails = json.cargoDetails ? String(json.cargoDetails).trim() : null
            if (json.weightTons !== undefined) updateData.weightTons = Math.max(0, parseFloat(json.weightTons || '0') || 0)
            if (json.agreedFreightCost !== undefined) {
                updateData.agreedFreightCost = Math.max(0, Math.round(parseFloat(json.agreedFreightCost || '0') || 0))
            }
            if (json.departedAt !== undefined) {
                const d = parseDateTimeInput(json.departedAt)
                if (d) updateData.departedAt = d
            }
            if (json.arrivedAt !== undefined) {
                updateData.arrivedAt = parseDateTimeInput(json.arrivedAt)
            }
            if (json.unloadedAt !== undefined) {
                updateData.unloadedAt = parseDateTimeInput(json.unloadedAt)
            }
            if (json.status !== undefined) {
                updateData.status = normalizeTripStatus(json.status)
            }
            if (json.notes !== undefined) updateData.notes = json.notes ? String(json.notes).trim() : null
        }

        const updated = await prisma.truckTrip.update({
            where: { id },
            data: updateData,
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

        await recordAuditLog({
            action: 'UPDATE_TRUCK_TRIP',
            severity: 'INFO',
            entityType: 'TRUCK_TRIP',
            entityId: id,
            summary: `تحديث رحلة عربة #${updated.tripNumber} (${updated.plateNumber}) — الحالة: ${updated.status} بواسطة (${auth?.displayName || 'الموظف'})`,
            details: { action: json.action || 'EDIT', status: updated.status },
            auth,
            branchId: updated.branchId
        })

        return NextResponse.json({
            ...updated,
            financials: computeTripFinancials(updated)
        })
    } catch (error: any) {
        console.error('Error updating truck trip:', error)
        return NextResponse.json({ error: 'فشل تحديث بيانات العربة', details: error.message }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.truckTrip.findUnique({
            where: { id },
            include: { payments: true }
        })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'رحلة العربة غير موجودة' }, { status: 404 })
        }

        const linkedExpenseIds = existing.payments
            .map(p => p.expenseId)
            .filter((eid): eid is number => typeof eid === 'number' && eid > 0)

        if (linkedExpenseIds.length > 0) {
            const origEntries = await prisma.journalEntry.findMany({
                where: {
                    tenantId: auth!.tenantId,
                    sourceType: 'EXPENSE',
                    sourceId: { in: linkedExpenseIds },
                    status: 'POSTED'
                },
                select: { id: true }
            })
            for (const entry of origEntries) {
                await reverseJournalEntry(
                    auth!.tenantId,
                    entry.id,
                    auth,
                    `عكس قيد مصروف عربة محذوفة (#${existing.tripNumber})`
                )
            }
        }

        await prisma.$transaction(async tx => {
            if (linkedExpenseIds.length > 0) {
                await tx.expense.deleteMany({
                    where: { id: { in: linkedExpenseIds } }
                })
            }
            await tx.truckTrip.delete({ where: { id } })
        })

        await recordAuditLog({
            action: 'DELETE_TRUCK_TRIP',
            severity: 'WARNING',
            entityType: 'TRUCK_TRIP',
            entityId: id,
            summary: `حذف رحلة عربة #${existing.tripNumber} (${existing.plateNumber} — ${existing.driverName}) مع حذف ${linkedExpenseIds.length} مصروف مرتبط`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('Error deleting truck trip:', error)
        return NextResponse.json({ error: 'فشل حذف رحلة العربة', details: error.message }, { status: 500 })
    }
}
