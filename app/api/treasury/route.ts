export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
import { computeAccountBalances } from './accounts/route'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }

        const branchId = auth.activeBranchId
        const todayStr = new Date(new Date().getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
        const todayStart = new Date(`${todayStr}T00:00:00.000+02:00`)
        const todayEnd = new Date(`${todayStr}T23:59:59.999+02:00`)

        const [
            setting,
            todaySales,
            todayExpenses,
            todayDeposits,
            allBankReceipts,
            shiftCloses,
            auditLogs
        ] = await Promise.all([
            prisma.setting.findFirst({ where: { branchId } }),
            prisma.sale.findMany({
                where: {
                    branchId,
                    status: { not: 'QUOTATION' },
                    createdAt: { gte: todayStart, lte: todayEnd }
                }
            }),
            prisma.expense.findMany({
                where: {
                    branchId,
                    category: { not: 'سعر الصرف' },
                    date: { gte: todayStart, lte: todayEnd }
                }
            }),
            prisma.customerDeposit.findMany({
                where: {
                    branchId,
                    date: { gte: todayStart, lte: todayEnd }
                }
            }),
            prisma.bankReceiptRegistry.findMany({
                where: { branchId },
                select: {
                    bankKey: true,
                    bankName: true,
                    amount: true,
                    currency: true,
                    exchangeRate: true,
                    destinationType: true,
                    supplierId: true,
                    supplierName: true,
                    createdAt: true
                }
            }),
            prisma.shiftClose.findMany({
                where: { branchId },
                orderBy: { createdAt: 'desc' },
                take: 20
            }),
            prisma.auditLog.findMany({
                where: { branchId },
                orderBy: { createdAt: 'desc' },
                take: 60
            })
        ])

        const todayCashSales = todaySales.reduce((sum, s) => sum + (s.cashAmount || 0), 0)
        // Exclude direct-to-supplier transfers from OUR company bank collections so treasury balances stay 100% accurate!
        const todaySupplierDirectTransfers = todaySales.reduce((sum, s) => sum + (s.supplierTransferAmount || 0), 0)
        const todayBankSales = todaySales.reduce(
            (sum, s) => sum + Math.max(0, (s.bankAmount || 0) - (s.supplierTransferAmount || 0)),
            0
        )
        const todayChequeSales = todaySales.reduce((sum, s) => sum + (s.chequeAmount || 0), 0)
        const todayCashDeposits = todayDeposits
            .filter(d => d.paymentMethod === 'CASH')
            .reduce((sum, d) => sum + getDepositAmountSDG(d), 0)
        const todayTotalExpenses = todayExpenses.reduce((sum, e) => sum + (e.amount || 0), 0)
        const accountsData = await computeAccountBalances(branchId, auth.role === 'ADMIN')
        const branchCashAccount = accountsData.accounts.find(a => a.type === 'CASH' && a.branchId === branchId)
        const todayCashTransfersNet = branchCashAccount?.todayTransfersNet || 0
        const expectedDrawerCash = Math.round(todayCashSales + todayCashDeposits - todayTotalExpenses + todayCashTransfersNet)

        const bankAccountsMap = new Map<string, { bankKey: string; bankName: string; balance: number; todayAmount: number; count: number }>()
        const supplierDirectMap = new Map<string, { supplierId: number | null; supplierName: string; totalAmount: number; todayAmount: number; count: number }>()

        for (const r of allBankReceipts) {
            const amtSDG = getReceiptAmountSDG(r)
            const isToday = r.createdAt >= todayStart && r.createdAt <= todayEnd
            if (r.destinationType === 'SUPPLIER') {
                const key = r.supplierId ? `sup-${r.supplierId}` : (r.supplierName || 'مورد')
                const existing = supplierDirectMap.get(key)
                if (existing) {
                    existing.totalAmount += amtSDG
                    if (isToday) existing.todayAmount += amtSDG
                    existing.count += 1
                } else {
                    supplierDirectMap.set(key, {
                        supplierId: r.supplierId ?? null,
                        supplierName: r.supplierName || 'مورد',
                        totalAmount: amtSDG,
                        todayAmount: isToday ? amtSDG : 0,
                        count: 1
                    })
                }
                continue
            }

            const existing = bankAccountsMap.get(r.bankKey)
            if (existing) {
                existing.balance += amtSDG
                if (isToday) existing.todayAmount += amtSDG
                existing.count += 1
            } else {
                bankAccountsMap.set(r.bankKey, {
                    bankKey: r.bankKey,
                    bankName: r.bankName,
                    balance: amtSDG,
                    todayAmount: isToday ? amtSDG : 0,
                    count: 1
                })
            }
        }

        return NextResponse.json({
            exchangeRate: setting?.exchangeRate || 0,
            today: {
                date: todayStr,
                salesCount: todaySales.length,
                cashIn: Math.round(todayCashSales + todayCashDeposits),
                bankIn: Math.round(todayBankSales),
                supplierDirectTransfers: Math.round(todaySupplierDirectTransfers),
                chequeIn: Math.round(todayChequeSales),
                expensesOut: Math.round(todayTotalExpenses),
                todayCashTransfersNet,
                expectedDrawerCash
            },
            financialAccounts: accountsData.accounts,
            treasuryTransfers: accountsData.transfers,
            liquidityTotals: accountsData.totals,
            bankAccounts: Array.from(bankAccountsMap.values()).sort((a, b) => b.balance - a.balance),
            supplierDirectTransfers: Array.from(supplierDirectMap.values()).sort((a, b) => b.totalAmount - a.totalAmount),
            shiftCloses,
            auditLogs
        })
    } catch (error) {
        console.error('Treasury GET error:', error)
        return NextResponse.json({ error: 'فشل تحميل بيانات الخزنة والرقابة' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }

        const branchId = auth.activeBranchId
        const body = await request.json()
        const actualCash = parseFloat(body.actualCash ?? '0')
        const expectedCash = parseFloat(body.expectedCash ?? '0')
        const totalBank = parseFloat(body.totalBank ?? '0')
        const totalCheque = parseFloat(body.totalCheque ?? '0')
        const totalExpenses = parseFloat(body.totalExpenses ?? '0')
        const salesCount = parseInt(body.salesCount ?? '0', 10) || 0
        const notes = body.notes?.trim() || null

        if (isNaN(actualCash) || actualCash < 0) {
            return NextResponse.json({ error: 'يرجى إدخال المبلغ النقدي الفعلي بشكل صحيح' }, { status: 400 })
        }

        const varianceCash = Math.round(actualCash - expectedCash)

        const closed = await prisma.shiftClose.create({
            data: {
                branchId,
                closedById: auth.userId,
                closedByName: auth.username,
                expectedCash: Math.round(expectedCash),
                actualCash: Math.round(actualCash),
                varianceCash,
                totalBank: Math.round(totalBank),
                totalCheque: Math.round(totalCheque),
                totalExpenses: Math.round(totalExpenses),
                salesCount,
                notes
            }
        })

        await recordAuditLog({
            action: 'SHIFT_CLOSE',
            severity: varianceCash === 0 ? 'INFO' : 'WARNING',
            entityType: 'SHIFT_CLOSE',
            entityId: closed.id,
            summary: `تقفيل يومية الخزنة بواسطة ${auth.username} (المتوقع: ${Math.round(expectedCash).toLocaleString()} ج.س | الفعلي: ${Math.round(actualCash).toLocaleString()} ج.س | الفرق: ${varianceCash.toLocaleString()} ج.س)`,
            details: { expectedCash, actualCash, varianceCash, totalBank, notes },
            auth,
            branchId
        })

        return NextResponse.json(closed, { status: 201 })
    } catch (error) {
        console.error('ShiftClose POST error:', error)
        return NextResponse.json({ error: 'فشل حفظ تقفيل اليومية' }, { status: 500 })
    }
}
