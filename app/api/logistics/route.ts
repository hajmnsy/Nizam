export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { computeTripFinancials, getCategoryMeta, normalizeTripStatus } from '@/lib/logistics'
import { postExpenseJournal } from '@/lib/accounting'

function parseDateTimeInput(val?: string | null): Date | null {
    if (!val || !String(val).trim()) return null
    const str = String(val).trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        return new Date(`${str}T08:00:00.000+02:00`)
    }
    const d = new Date(str)
    return isNaN(d.getTime()) ? null : d
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const { searchParams } = new URL(request.url)

        const statusParam = searchParams.get('status') || 'ALL'
        const branchParam = searchParams.get('branchId') || 'ALL'
        const startDateParam = searchParams.get('startDate')
        const endDateParam = searchParams.get('endDate')
        const q = (searchParams.get('q') || '').trim()

        const whereClause: any = { branchId: { in: auth.tenantBranchIds } }

        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) {
                whereClause.OR = [{ destinationBranchId: bId }, { branchId: bId }]
            }
        }

        if (statusParam && statusParam !== 'ALL') {
            whereClause.status = statusParam
        }

        if (startDateParam && endDateParam) {
            whereClause.departedAt = {
                gte: new Date(`${startDateParam}T00:00:00.000+02:00`),
                lte: new Date(`${endDateParam}T23:59:59.999+02:00`)
            }
        } else if (startDateParam) {
            whereClause.departedAt = { gte: new Date(`${startDateParam}T00:00:00.000+02:00`) }
        } else if (endDateParam) {
            whereClause.departedAt = { lte: new Date(`${endDateParam}T23:59:59.999+02:00`) }
        }

        if (q) {
            const numQ = parseInt(q.replace(/[^\d]/g, ''), 10)
            const searchOr: any[] = [
                { plateNumber: { contains: q, mode: 'insensitive' } },
                { driverName: { contains: q, mode: 'insensitive' } },
                { driverPhone: { contains: q, mode: 'insensitive' } },
                { cargoDetails: { contains: q, mode: 'insensitive' } },
                { destinationName: { contains: q, mode: 'insensitive' } },
                { origin: { contains: q, mode: 'insensitive' } },
                { truckType: { contains: q, mode: 'insensitive' } },
                { purchase: { invoiceNumber: { contains: q, mode: 'insensitive' } } },
                { purchase: { supplier: { contains: q, mode: 'insensitive' } } }
            ]
            if (!isNaN(numQ) && numQ > 0) {
                searchOr.push({ tripNumber: numQ })
            }
            if (whereClause.OR) {
                whereClause.AND = [{ OR: whereClause.OR }, { OR: searchOr }]
                delete whereClause.OR
            } else {
                whereClause.OR = searchOr
            }
        }

        const trips = await prisma.truckTrip.findMany({
            where: whereClause,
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
                        createdAt: true,
                        supplierRel: { select: { id: true, name: true, company: true, address: true } }
                    }
                },
                payments: { orderBy: { paidAt: 'asc' } },
                goodsReceipts: {
                    select: {
                        id: true,
                        receiptNumber: true,
                        calculatedWeightTons: true,
                        weighbridgeTons: true,
                        landedCostPerTonSDG: true,
                        receivedAt: true,
                        warehouseBranch: { select: { id: true, name: true } }
                    },
                    orderBy: { receivedAt: 'desc' }
                }
            },
            orderBy: [{ departedAt: 'desc' }, { id: 'desc' }],
            take: 300
        })

        const enriched = trips.map(t => {
            const financials = computeTripFinancials(t)
            const effTons =
                t.goodsReceipts?.[0]?.weighbridgeTons > 0
                    ? t.goodsReceipts[0].weighbridgeTons
                    : t.weightTons > 0
                    ? t.weightTons
                    : t.goodsReceipts?.[0]?.calculatedWeightTons || 0
            const costPerTonSDG =
                effTons > 0 && financials.totalTripCostSDG > 0
                    ? Math.round(financials.totalTripCostSDG / effTons)
                    : 0
            return {
                ...t,
                financials,
                costPerTonSDG
            }
        })

        const summary = {
            totalTrips: enriched.length,
            loadingCount: enriched.filter(t => t.status === 'LOADING').length,
            inTransitCount: enriched.filter(t => t.status === 'IN_TRANSIT').length,
            arrivedCount: enriched.filter(t => t.status === 'ARRIVED').length,
            unloadedCount: enriched.filter(t => t.status === 'UNLOADED').length,
            settledCount: enriched.filter(t => t.status === 'SETTLED').length,
            totalAgreedFreightSDG: enriched.reduce((s, t) => s + t.financials.agreedFreightSDG, 0),
            totalPaidFreightSDG: enriched.reduce((s, t) => s + t.financials.deductedFromFreightSDG, 0),
            totalDeductedFromFreightSDG: enriched.reduce((s, t) => s + t.financials.deductedFromFreightSDG, 0),
            totalRemainingFreightSDG: enriched.reduce((s, t) => s + t.financials.remainingFreightSDG, 0),
            totalWeighbridgeSDG: enriched.reduce((s, t) => s + t.financials.weighbridgeSDG, 0),
            totalFuelSDG: enriched.reduce((s, t) => s + t.financials.fuelSDG, 0),
            totalAllowanceSDG: enriched.reduce((s, t) => s + t.financials.allowanceSDG, 0),
            totalExtrasSDG: enriched.reduce((s, t) => s + t.financials.extrasTotalSDG, 0),
            totalPaidToDriversSDG: enriched.reduce((s, t) => s + t.financials.totalPaidToDriverSDG, 0),
            totalTripCostSDG: enriched.reduce((s, t) => s + t.financials.totalTripCostSDG, 0),
            activeBranchId: auth.activeBranchId
        }

        return NextResponse.json({ trips: enriched, summary })
    } catch (error) {
        console.error('Error fetching truck trips:', error)
        return NextResponse.json({ error: 'فشل تحميل سجل العربات والرحلات اللوجستية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const json = await request.json()

        const plateNumber = String(json.plateNumber || '').trim()
        const driverName = String(json.driverName || '').trim()

        if (!plateNumber || !driverName) {
            return NextResponse.json(
                { error: 'رقم لوحة العربة واسم السائق مطلوبان' },
                { status: 400 }
            )
        }

        const parsedPurchaseId = json.purchaseId ? parseInt(String(json.purchaseId), 10) || null : null
        const allowSplitShipment = Boolean(json.allowSplitShipment)
        let purchaseId: number | null = null
        if (parsedPurchaseId) {
            const linkedPurchase = await prisma.purchase.findUnique({
                where: { id: parsedPurchaseId },
                include: {
                    items: { select: { quantity: true } },
                    truckTrips: { select: { id: true, tripNumber: true, plateNumber: true } },
                    goodsReceipts: { include: { items: { select: { receivedQuantity: true, scrapQuantity: true } } } }
                }
            })
            if (!linkedPurchase || !auth!.tenantBranchIds.includes(linkedPurchase.branchId)) {
                return NextResponse.json({ error: 'فاتورة المشتريات المحددة غير موجودة' }, { status: 404 })
            }

            const orderedTotal = linkedPurchase.items.reduce((s, it) => s + (it.quantity || 0), 0)
            const accountedTotal = linkedPurchase.goodsReceipts.reduce(
                (s, gr) => s + gr.items.reduce((gs, gi) => gs + (gi.receivedQuantity || 0) + (gi.scrapQuantity || 0), 0),
                0
            )
            if (linkedPurchase.receiptStatus === 'RECEIVED' || (orderedTotal > 0 && accountedTotal >= orderedTotal)) {
                return NextResponse.json(
                    {
                        error: `فاتورة المشتريات #${linkedPurchase.invoiceNumber || linkedPurchase.id} تم استلامها بالكامل مسبقاً في المخزن ولا يمكن ربطها برحلة عربة جديدة!`,
                        code: 'PURCHASE_ALREADY_RECEIVED'
                    },
                    { status: 409 }
                )
            }

            if (linkedPurchase.truckTrips.length > 0 && !allowSplitShipment) {
                const prevTrip = linkedPurchase.truckTrips[0]
                return NextResponse.json(
                    {
                        error: `فاتورة المشتريات #${linkedPurchase.invoiceNumber || linkedPurchase.id} مربوطة مسبقاً برحلة العربة #${prevTrip.tripNumber} (${prevTrip.plateNumber})! لمنع تكرار الشحن تم إيقاف التسجيل — إذا كانت الفاتورة مجزّأة على أكثر من عربة فعّل خيار «السماح بتقسيم الفاتورة على أكثر من عربة».`,
                        code: 'PURCHASE_ALREADY_DISPATCHED'
                    },
                    { status: 409 }
                )
            }

            purchaseId = linkedPurchase.id
        }

        const parsedDestBranchId = json.destinationBranchId ? parseInt(String(json.destinationBranchId), 10) || null : null
        const destinationBranchId =
            parsedDestBranchId && auth!.tenantBranchIds.includes(parsedDestBranchId) ? parsedDestBranchId : null
        let destinationName = json.destinationName ? String(json.destinationName).trim() : null
        if (destinationBranchId && !destinationName) {
            const b = await prisma.branch.findUnique({ where: { id: destinationBranchId }, select: { name: true } })
            if (b) destinationName = b.name
        }

        const departedAt = parseDateTimeInput(json.departedAt) || new Date()
        const arrivedAt = parseDateTimeInput(json.arrivedAt)
        const unloadedAt = parseDateTimeInput(json.unloadedAt)

        const agreedFreightCost = Math.max(0, Math.round(parseFloat(json.agreedFreightCost || '0') || 0))
        const weightTons = Math.max(0, parseFloat(json.weightTons || '0') || 0)

        let status = normalizeTripStatus(json.status)
        if (!json.status) {
            if (unloadedAt) status = 'UNLOADED'
            else if (arrivedAt) status = 'ARRIVED'
            else status = 'IN_TRANSIT'
        }

        // Optional initial payment(s) handed to driver upon departure
        const initialPaymentsRaw: any[] = Array.isArray(json.initialPayments)
            ? json.initialPayments
            : parseFloat(json.initialPaymentAmount || '0') > 0
            ? [
                  {
                      category: json.initialPaymentCategory || 'FREIGHT',
                      amount: parseFloat(json.initialPaymentAmount),
                      paymentMethod: json.initialPaymentMethod || 'CASH',
                      bankName: json.initialPaymentBankName || null,
                      bankRef: json.initialPaymentBankRef || null,
                      paidAt: json.initialPaymentPaidAt || null,
                      notes: json.initialPaymentNotes || 'دفعة عند التحرك من المصنع',
                      recordAsExpense: json.recordAsExpense !== false
                  }
              ]
            : []

        const { tripResult: created, createdExpenseIds } = await prisma.$transaction(async tx => {
            const agg = await tx.truckTrip.aggregate({
                where: { branchId: { in: auth!.tenantBranchIds } },
                _max: { tripNumber: true }
            })
            const tripNumber = (agg._max.tripNumber || 0) + 1
            const expenseIds: number[] = []

            const trip = await tx.truckTrip.create({
                data: {
                    tripNumber,
                    plateNumber,
                    truckType: json.truckType ? String(json.truckType).trim() : null,
                    driverName,
                    driverPhone: json.driverPhone ? String(json.driverPhone).trim() : null,
                    origin: json.origin ? String(json.origin).trim() : auth!.tenant.name,
                    destinationBranchId,
                    destinationName,
                    purchaseId,
                    cargoDetails: json.cargoDetails ? String(json.cargoDetails).trim() : null,
                    weightTons,
                    agreedFreightCost,
                    status,
                    departedAt,
                    arrivedAt,
                    unloadedAt,
                    notes: json.notes ? String(json.notes).trim() : null,
                    branchId,
                    createdById: auth?.userId ?? null,
                    createdByName: auth?.displayName ?? null
                }
            })

            for (const p of initialPaymentsRaw) {
                const amt = Math.round(parseFloat(p.amount) || 0)
                if (amt <= 0) continue
                const cat = String(p.category || 'FREIGHT')
                const catMeta = getCategoryMeta(cat)
                const method = p.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
                const cleanAccount = method === 'BANK' && p.accountName ? String(p.accountName).trim() : null
                const cleanTransferBank = method === 'BANK' && p.transferBank ? String(p.transferBank).trim() : null
                const displayBank =
                    method === 'BANK'
                        ? cleanAccount && cleanTransferBank && cleanAccount !== cleanTransferBank
                            ? `${cleanAccount} — عبر ${cleanTransferBank}`
                            : cleanAccount || cleanTransferBank || (p.bankName ? String(p.bankName).trim() : 'بنك الفرع 1')
                        : null
                const expenseBank = method === 'BANK' ? cleanAccount || displayBank : null
                const bankRef = method === 'BANK' && p.bankRef ? String(p.bankRef).trim() : null
                const recordAsExpense = p.recordAsExpense !== false
                const paidAt = parseDateTimeInput(p.paidAt) || new Date()

                let expenseId: number | null = null
                if (recordAsExpense) {
                    const expenseCategory = cat === 'ALLOWANCE' ? 'النثريات' : 'عتالة وترحيل'
                    const exp = await tx.expense.create({
                        data: {
                            description: `عربة #${tripNumber} (${plateNumber}) — السائق ${driverName}: ${catMeta.shortLabel}${displayBank ? ` [${displayBank}]` : ''}${bankRef ? ` [إشعار #${bankRef}]` : ''}${p.notes ? ` (${p.notes})` : ''}`,
                            amount: amt,
                            paymentMethod: method,
                            bankName: expenseBank,
                            category: expenseCategory,
                            date: paidAt,
                            createdById: auth?.userId ?? null,
                            branchId
                        }
                    })
                    expenseId = exp.id
                    expenseIds.push(exp.id)
                }

                await tx.truckPayment.create({
                    data: {
                        tripId: trip.id,
                        category: cat,
                        amount: amt,
                        currency: p.currency || 'SDG',
                        currencyRate: parseFloat(p.currencyRate || '1') || 1,
                        paymentMethod: method,
                        bankName: displayBank,
                        bankRef,
                        recipientName: p.recipientName ? String(p.recipientName).trim() : driverName,
                        notes: p.notes ? String(p.notes).trim() : null,
                        paidAt,
                        recordAsExpense,
                        expenseId,
                        paidByUserId: auth?.userId ?? null,
                        paidByUserName: auth?.displayName ?? null,
                        branchId
                    }
                })
            }

            // Notify destination branch warehouse if targeted to a branch
            if (destinationBranchId) {
                await tx.notification.create({
                    data: {
                        title: `🚛 عربة في الطريق من المصنع — رحلة #${tripNumber}`,
                        message: `تحركت العربة (${plateNumber}) بقيادة السائق (${driverName}) متجهة إلى (${destinationName || 'الفرع'})${trip.cargoDetails ? ` — الحمولة: ${trip.cargoDetails}` : ''}.`,
                        type: 'INFO',
                        branchId: destinationBranchId
                    }
                })
            }

            const tripResult = await tx.truckTrip.findUnique({
                where: { id: trip.id },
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

            return { tripResult, createdExpenseIds: expenseIds }
        })

        for (const expId of createdExpenseIds) {
            await postExpenseJournal(expId)
        }

        await recordAuditLog({
            action: 'CREATE_TRUCK_TRIP',
            severity: 'INFO',
            entityType: 'TRUCK_TRIP',
            entityId: created?.id ?? '',
            summary: `تسجيل تحرك عربة #${created?.tripNumber} (لوحة: ${plateNumber} — السائق: ${driverName}) إلى (${destinationName || 'الوجهة'}) بواسطة (${auth?.displayName || 'الموظف'})`,
            auth,
            branchId
        })

        return NextResponse.json(
            {
                ...created,
                financials: computeTripFinancials(created || {})
            },
            { status: 201 }
        )
    } catch (error: any) {
        console.error('Error creating truck trip:', error)
        return NextResponse.json({ error: 'فشل تسجيل رحلة العربة', details: error.message }, { status: 500 })
    }
}
