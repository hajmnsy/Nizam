export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { getDepositAmountSDG } from '@/lib/customerBalance'

function getTodaySudanDateStr(): string {
    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

async function computeShiftPreview(branchId: number, dateStr: string) {
    const start = new Date(`${dateStr}T00:00:00.000+02:00`)
    const end = new Date(`${dateStr}T23:59:59.999+02:00`)

    const [sales, payments, deposits, expenses] = await Promise.all([
        prisma.sale.findMany({
            where: {
                branchId,
                status: { in: ['PAID', 'CREDIT'] },
                createdAt: { gte: start, lte: end }
            },
            select: {
                id: true,
                total: true,
                paidAmount: true,
                paymentMethod: true,
                cashAmount: true,
                bankAmount: true,
                supplierTransferAmount: true,
                chequeAmount: true
            }
        }),
        prisma.payment.findMany({
            where: {
                sale: { branchId },
                createdAt: { gte: start, lte: end }
            },
            select: {
                amount: true,
                paymentMethod: true,
                destinationType: true
            }
        }),
        prisma.customerDeposit.findMany({
            where: {
                branchId,
                date: { gte: start, lte: end }
            },
            select: {
                amount: true,
                currency: true,
                currencyRate: true,
                paymentMethod: true,
                supplierTransferAmount: true
            }
        }),
        prisma.expense.findMany({
            where: {
                branchId,
                date: { gte: start, lte: end }
            },
            select: {
                amount: true,
                paymentMethod: true
            }
        })
    ])

    let cashIn = 0
    let bankIn = 0
    let chequeIn = 0
    let totalSalesSDG = 0

    for (const s of sales) {
        totalSalesSDG += Number(s.total || 0)
        if (s.paymentMethod === 'MULTIPLE') {
            cashIn += Number(s.cashAmount || 0)
            bankIn += Math.max(0, Number(s.bankAmount || 0) - Number(s.supplierTransferAmount || 0))
            chequeIn += Number(s.chequeAmount || 0)
        } else if (s.paymentMethod === 'CASH') {
            cashIn += Number(s.cashAmount || s.paidAmount || 0)
        } else if (s.paymentMethod === 'BANK') {
            bankIn += Math.max(0, Number(s.bankAmount || s.paidAmount || 0) - Number(s.supplierTransferAmount || 0))
        } else if (s.paymentMethod === 'CHEQUE') {
            chequeIn += Number(s.chequeAmount || s.paidAmount || 0)
        }
    }

    for (const p of payments) {
        const amt = Number(p.amount || 0)
        if (p.paymentMethod === 'CASH') cashIn += amt
        else if (p.paymentMethod === 'BANK' && p.destinationType !== 'SUPPLIER') bankIn += amt
        else if (p.paymentMethod === 'CHEQUE') chequeIn += amt
    }

    for (const d of deposits) {
        const sdg = getDepositAmountSDG(d)
        const supAmt =
            d.currency && d.currency !== 'SDG'
                ? Math.round(Number(d.supplierTransferAmount || 0) * (Number(d.currencyRate) || 1))
                : Math.round(Number(d.supplierTransferAmount || 0))
        if (d.paymentMethod === 'CASH') cashIn += sdg
        else if (d.paymentMethod === 'BANK') bankIn += Math.max(0, sdg - supAmt)
        else if (d.paymentMethod === 'CHEQUE') chequeIn += sdg
    }

    let cashExpenses = 0
    let totalExpenses = 0
    for (const e of expenses) {
        const amt = Number(e.amount || 0)
        totalExpenses += amt
        if (e.paymentMethod === 'CASH' || !e.paymentMethod) {
            cashExpenses += amt
        }
    }

    return {
        date: dateStr,
        branchId,
        salesCount: sales.length,
        totalSalesSDG: Math.round(totalSalesSDG),
        cashIn: Math.round(cashIn),
        cashExpenses: Math.round(cashExpenses),
        expectedCash: Math.round(cashIn - cashExpenses),
        totalBank: Math.round(bankIn),
        totalCheque: Math.round(chequeIn),
        totalExpenses: Math.round(totalExpenses)
    }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const dateParam = searchParams.get('date') || getTodaySudanDateStr()
        const branchParam = searchParams.get('branchId')

        let previewBranchId = auth.activeBranchId
        if (auth.isAdmin && branchParam && branchParam !== 'ALL') {
            const parsed = parseInt(branchParam, 10)
            if (!isNaN(parsed) && auth.tenantBranchIds.includes(parsed)) previewBranchId = parsed
        }

        const historyWhere: any = { branchId: { in: auth.tenantBranchIds } }
        if (!auth.isAdmin) {
            historyWhere.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsed = parseInt(branchParam, 10)
            if (!isNaN(parsed) && auth.tenantBranchIds.includes(parsed)) historyWhere.branchId = parsed
        }

        const [preview, history, branches] = await Promise.all([
            computeShiftPreview(previewBranchId, dateParam),
            prisma.shiftClose.findMany({
                where: historyWhere,
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 120
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } })
        ])

        return NextResponse.json({
            preview,
            history,
            branches,
            activeBranchId: previewBranchId
        })
    } catch (error) {
        console.error('Error loading shifts:', error)
        return NextResponse.json({ error: 'فشل تحميل بيانات تقفيل الوردية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const body = await request.json()
        const dateStr = body.date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) ? String(body.date) : getTodaySudanDateStr()
        const parsedTargetB = body.branchId ? parseInt(String(body.branchId), 10) : NaN
        const targetBranchId =
            auth.isAdmin && !isNaN(parsedTargetB) && auth.tenantBranchIds.includes(parsedTargetB)
                ? parsedTargetB
                : auth.activeBranchId

        const actualCash = parseFloat(String(body.actualCash ?? ''))
        if (!Number.isFinite(actualCash) || actualCash < 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ الكاش الفعلي المعدود في الدرج' }, { status: 400 })
        }

        const preview = await computeShiftPreview(targetBranchId, dateStr)
        const varianceCash = Math.round(actualCash - preview.expectedCash)

        const branch = await prisma.branch.findUnique({ where: { id: targetBranchId } })

        const shiftClose = await prisma.shiftClose.create({
            data: {
                branchId: targetBranchId,
                closedById: auth.userId,
                closedByName: auth.displayName,
                shiftDate: new Date(`${dateStr}T12:00:00.000+02:00`),
                expectedCash: preview.expectedCash,
                actualCash: Math.round(actualCash),
                varianceCash,
                totalBank: preview.totalBank,
                totalCheque: preview.totalCheque,
                totalExpenses: preview.totalExpenses,
                salesCount: preview.salesCount,
                notes: body.notes?.trim() || null
            },
            include: {
                branch: { select: { id: true, name: true } }
            }
        })

        if (varianceCash !== 0) {
            await prisma.notification.create({
                data: {
                    title: `⚠️ فرق خزنة عند تقفيل الوردية — ${branch?.name || ''}`,
                    message: `قفل (${auth.displayName}) وردية ${dateStr} بمتوقع كاش ${preview.expectedCash.toLocaleString()} ج.س وفعلي ${Math.round(actualCash).toLocaleString()} ج.س (${varianceCash < 0 ? `عجز ${Math.abs(varianceCash).toLocaleString()}` : `زيادة +${varianceCash.toLocaleString()}`} ج.س).`,
                    type: 'WARNING',
                    branchId: targetBranchId
                }
            })
        }

        await recordAuditLog({
            action: 'SHIFT_CLOSE',
            severity: varianceCash < 0 ? 'CRITICAL' : varianceCash > 0 ? 'WARNING' : 'INFO',
            entityType: 'SHIFT_CLOSE',
            entityId: shiftClose.id,
            summary: `تقفيل وردية (${branch?.name || ''}) بتاريخ ${dateStr} — المتوقع: ${preview.expectedCash.toLocaleString()} | الفعلي: ${Math.round(actualCash).toLocaleString()} | الفرق: ${varianceCash.toLocaleString()} ج.س`,
            details: {
                shiftDate: dateStr,
                expectedCash: preview.expectedCash,
                actualCash: Math.round(actualCash),
                varianceCash,
                totalBank: preview.totalBank,
                totalCheque: preview.totalCheque,
                totalExpenses: preview.totalExpenses,
                salesCount: preview.salesCount
            },
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json(shiftClose, { status: 201 })
    } catch (error) {
        console.error('Error closing shift:', error)
        return NextResponse.json({ error: 'فشل حفظ تقفيل الوردية' }, { status: 500 })
    }
}
