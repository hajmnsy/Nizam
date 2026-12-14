export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { getDepositAmountSDG } from '@/lib/customerBalance'
import { getUnitWeightKg } from '@/lib/tonnage'

function getTodaySudanDateStr(): string {
    return new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const requestedDate = searchParams.get('date') || getTodaySudanDateStr()
        const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : getTodaySudanDateStr()

        const dayStart = new Date(`${dateStr}T00:00:00.000+02:00`)
        const dayEnd = new Date(`${dateStr}T23:59:59.999+02:00`)
        const threeDaysAhead = new Date(dayEnd.getTime() + 3 * 24 * 60 * 60 * 1000)

        const scopeAllBranches =
            auth.role === 'ADMIN' || hasPermission(auth, 'canViewAuditAndExecutive')
        const branchScope = scopeAllBranches ? {} : { branchId: auth.activeBranchId }

        const [
            branches,
            setting,
            fallbackSetting,
            daySales,
            dayDeposits,
            dayExpenses,
            dayTransfers,
            activeTrucks,
            upcomingCheques,
            duplicateAttemptsToday,
            allProducts,
            dayDispatches,
            scrapMovements
        ] = await Promise.all([
            prisma.branch.findMany({
                where: scopeAllBranches ? {} : { id: auth.activeBranchId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.setting.findFirst({ where: { branchId: auth.activeBranchId } }),
            prisma.setting.findFirst({ where: { exchangeRate: { gt: 0 } } }),
            prisma.sale.findMany({
                where: {
                    ...branchScope,
                    status: { not: 'QUOTATION' },
                    createdAt: { gte: dayStart, lte: dayEnd }
                },
                include: {
                    items: {
                        include: {
                            product: {
                                select: {
                                    weightPerUnit: true,
                                    thickness: true,
                                    width: true,
                                    length: true,
                                    name: true
                                }
                            }
                        }
                    }
                }
            }),
            prisma.customerDeposit.findMany({
                where: {
                    ...branchScope,
                    date: { gte: dayStart, lte: dayEnd }
                },
                select: { branchId: true, amount: true, currency: true, currencyRate: true, paymentMethod: true }
            }),
            prisma.expense.findMany({
                where: {
                    ...branchScope,
                    category: { not: 'سعر الصرف' },
                    date: { gte: dayStart, lte: dayEnd }
                },
                select: { branchId: true, category: true, amount: true, paymentMethod: true }
            }),
            prisma.treasuryTransfer.findMany({
                where: {
                    ...branchScope,
                    transferDate: { gte: dayStart, lte: dayEnd }
                },
                include: {
                    fromAccount: { select: { name: true, type: true, branchId: true } },
                    toAccount: { select: { name: true, type: true, branchId: true } }
                }
            }),
            prisma.truckTrip.findMany({
                where: {
                    ...branchScope,
                    status: { in: ['IN_TRANSIT', 'ARRIVED'] }
                },
                include: {
                    destinationBranch: { select: { name: true } }
                },
                orderBy: { departedAt: 'desc' },
                take: 15
            }),
            prisma.cheque.findMany({
                where: {
                    ...branchScope,
                    status: 'PENDING',
                    dueDate: { lte: threeDaysAhead }
                },
                orderBy: { dueDate: 'asc' },
                take: 15
            }),
            prisma.duplicateReceiptAttempt.count({
                where: {
                    ...branchScope,
                    createdAt: { gte: dayStart, lte: dayEnd }
                }
            }),
            prisma.product.findMany({
                where: branchScope,
                select: { id: true, name: true, quantity: true, minStock: true, branchId: true }
            }),
            prisma.deliveryDispatch.findMany({
                where: {
                    ...branchScope,
                    dispatchedAt: { gte: dayStart, lte: dayEnd }
                },
                include: { items: { select: { quantity: true } } }
            }),
            prisma.scrapMovement.findMany({
                where: branchScope,
                select: { type: true, quantity: true, totalAmount: true, date: true }
            })
        ])

        const companyName = setting?.companyName || fallbackSetting?.companyName || 'المصنع السوداني الماليزي'
        const usdRate = setting?.exchangeRate || fallbackSetting?.exchangeRate || 0
        const aedRate = setting?.aedExchangeRate || fallbackSetting?.aedExchangeRate || 0

        // Per-branch daily aggregation
        const branchStats = branches.map(br => {
            const bSales = daySales.filter(s => s.branchId === br.id)
            const bDeposits = dayDeposits.filter(d => d.branchId === br.id)
            const bExpenses = dayExpenses.filter(e => e.branchId === br.id)

            let salesTotal = 0
            let cashSales = 0
            let bankSales = 0
            let supplierDirect = 0
            let chequeSales = 0
            let creditRemaining = 0
            let totalKg = 0

            for (const s of bSales) {
                salesTotal += Number(s.total || 0)
                cashSales += Number(s.cashAmount || 0)
                const supDir = Number(s.supplierTransferAmount || 0)
                supplierDirect += supDir
                bankSales += Math.max(0, Number(s.bankAmount || 0) - supDir)
                chequeSales += Number(s.chequeAmount || 0)
                creditRemaining += Number(s.remainingAmount || 0)
                for (const it of s.items || []) {
                    const unitKg = getUnitWeightKg(it.product)
                    if (unitKg > 0) totalKg += unitKg * (it.quantity || 0)
                }
            }

            const cashDeposits = bDeposits
                .filter(d => d.paymentMethod === 'CASH')
                .reduce((sum, d) => sum + getDepositAmountSDG(d), 0)
            const bankDeposits = bDeposits
                .filter(d => d.paymentMethod !== 'CASH')
                .reduce((sum, d) => sum + getDepositAmountSDG(d), 0)

            const totalExpenses = bExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
            const cashExpenses = bExpenses
                .filter(e => e.paymentMethod === 'CASH')
                .reduce((sum, e) => sum + Number(e.amount || 0), 0)

            // Adjust drawer cash by Cash<->Bank internal transfers affecting this branch's cash box
            let cashTransferNet = 0
            for (const tr of dayTransfers) {
                if (tr.toAccount?.type === 'CASH' && tr.toAccount.branchId === br.id) {
                    cashTransferNet += Number(tr.amount || 0)
                }
                if (tr.fromAccount?.type === 'CASH' && tr.fromAccount.branchId === br.id) {
                    cashTransferNet -= Number(tr.amount || 0)
                }
            }

            const expectedCashDrawer = Math.round(cashSales + cashDeposits - cashExpenses + cashTransferNet)

            return {
                branchId: br.id,
                branchName: br.name,
                salesCount: bSales.length,
                salesTotal: Math.round(salesTotal),
                cashSales: Math.round(cashSales),
                bankSales: Math.round(bankSales),
                supplierDirect: Math.round(supplierDirect),
                chequeSales: Math.round(chequeSales),
                creditRemaining: Math.round(creditRemaining),
                cashDeposits: Math.round(cashDeposits),
                bankDeposits: Math.round(bankDeposits),
                totalExpenses: Math.round(totalExpenses),
                expectedCashDrawer,
                tonnageTons: Number((totalKg / 1000).toFixed(2))
            }
        })

        // Grand totals
        const totals = branchStats.reduce(
            (acc, b) => ({
                salesCount: acc.salesCount + b.salesCount,
                salesTotal: acc.salesTotal + b.salesTotal,
                cashSales: acc.cashSales + b.cashSales,
                bankSales: acc.bankSales + b.bankSales,
                supplierDirect: acc.supplierDirect + b.supplierDirect,
                chequeSales: acc.chequeSales + b.chequeSales,
                creditRemaining: acc.creditRemaining + b.creditRemaining,
                cashDeposits: acc.cashDeposits + b.cashDeposits,
                bankDeposits: acc.bankDeposits + b.bankDeposits,
                totalExpenses: acc.totalExpenses + b.totalExpenses,
                expectedCashDrawer: acc.expectedCashDrawer + b.expectedCashDrawer,
                tonnageTons: Number((acc.tonnageTons + b.tonnageTons).toFixed(2))
            }),
            {
                salesCount: 0,
                salesTotal: 0,
                cashSales: 0,
                bankSales: 0,
                supplierDirect: 0,
                chequeSales: 0,
                creditRemaining: 0,
                cashDeposits: 0,
                bankDeposits: 0,
                totalExpenses: 0,
                expectedCashDrawer: 0,
                tonnageTons: 0
            }
        )

        // Expenses breakdown by category
        const expenseCatMap = new Map<string, number>()
        for (const e of dayExpenses) {
            const cat = e.category || 'منصرفات أخرى'
            expenseCatMap.set(cat, (expenseCatMap.get(cat) || 0) + Number(e.amount || 0))
        }
        const expensesByCategory = Array.from(expenseCatMap.entries())
            .map(([category, amount]) => ({ category, amount: Math.round(amount) }))
            .sort((a, b) => b.amount - a.amount)

        // Operational alerts
        const lowStockCount = allProducts.filter(p => p.quantity <= Math.max(5, p.minStock || 0)).length
        const dispatchesTodayCount = dayDispatches.length
        const dispatchedPiecesToday = dayDispatches.reduce(
            (sum, d) => sum + d.items.reduce((s, it) => s + (it.quantity || 0), 0),
            0
        )

        let scrapAvailableQty = 0
        let todayScrapRevenueSDG = 0
        for (const m of scrapMovements) {
            if (m.type === 'RECEIPT_IN' || m.type === 'ADJUSTMENT') scrapAvailableQty += m.quantity
            else scrapAvailableQty -= m.quantity
            if (m.date >= dayStart && m.date <= dayEnd && (m.type === 'SALE' || m.type === 'SUPPLIER_CLAIM')) {
                todayScrapRevenueSDG += Number(m.totalAmount || 0)
            }
        }
        scrapAvailableQty = Math.max(0, scrapAvailableQty)

        const transfersTotalSDG = Math.round(
            dayTransfers.reduce((sum, tr) => sum + Number(tr.amount || 0), 0)
        )

        // Compose Executive WhatsApp Digest (crisp, zero clutter, clean Arabic + LTR numbers)
        const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
        const lines: string[] = [
            `*التقرير التنفيذي اليومي — ${companyName}*`,
            `التاريخ: ${dateStr}${usdRate > 0 ? ` | الدولار: ${fmt(usdRate)} ج.س` : ''}${aedRate > 0 ? ` | الدرهم: ${fmt(aedRate)} ج.س` : ''}`,
            `────────────────────`,
            `*1. ملخص المبيعات والتحصيل (${totals.salesCount} فاتورة | ${totals.tonnageTons} طن)*`,
            `• إجمالي المبيعات: ${fmt(totals.salesTotal)} ج.س`,
            `• كاش محصّل: ${fmt(totals.cashSales + totals.cashDeposits)} ج.س`,
            `• تحويلات بنكية لحساباتنا: ${fmt(totals.bankSales + totals.bankDeposits)} ج.س`
        ]

        if (totals.supplierDirect > 0) {
            lines.push(`• تحويلات مباشرة للموردين: ${fmt(totals.supplierDirect)} ج.س`)
        }
        if (totals.chequeSales > 0) {
            lines.push(`• مبيعات بشيكات: ${fmt(totals.chequeSales)} ج.س`)
        }
        if (totals.creditRemaining > 0) {
            lines.push(`• متبقي آجل جديد اليوم: ${fmt(totals.creditRemaining)} ج.س`)
        }

        lines.push(``)
        lines.push(`*2. المنصرفات والسيولة النقدية*`)
        lines.push(`• إجمالي منصرفات اليوم: ${fmt(totals.totalExpenses)} ج.س`)
        for (const cat of expensesByCategory.slice(0, 4)) {
            lines.push(`  - ${cat.category}: ${fmt(cat.amount)} ج.س`)
        }
        if (dayTransfers.length > 0) {
            lines.push(`• تحويلات داخلية (خزنة ↔ بنك): ${dayTransfers.length} عملية بإجمالي ${fmt(transfersTotalSDG)} ج.س`)
        }
        lines.push(`• صافي الكاش المتوقع بالخزائن اليوم: ${fmt(totals.expectedCashDrawer)} ج.س`)

        if (branchStats.length > 1) {
            lines.push(``)
            lines.push(`*3. تفصيل الفروع*`)
            for (const b of branchStats) {
                lines.push(
                    `• ${b.branchName}: مبيعات ${fmt(b.salesTotal)} (${b.salesCount} فاتورة) | منصرفات ${fmt(b.totalExpenses)} | كاش متوقع ${fmt(b.expectedCashDrawer)}`
                )
            }
        }

        lines.push(``)
        lines.push(`*4. التشغيل والرقابة والتنبيهات*`)
        lines.push(`• أذونات خروج البوابة اليوم: ${dispatchesTodayCount} إذن (${fmt(dispatchedPiecesToday)} قطعة)`)
        lines.push(
            `• العربات النشطة بالطريق/التفريغ: ${activeTrucks.length}${
                activeTrucks.length > 0
                    ? ` (${activeTrucks
                          .slice(0, 3)
                          .map(t => t.plateNumber)
                          .join('، ')})`
                    : ''
            }`
        )
        lines.push(`• شيكات مستحقة خلال 3 أيام: ${upcomingCheques.length}`)
        if (duplicateAttemptsToday > 0) {
            lines.push(`• [تنبيه أمني] محاولات تكرار إشعار بنكي اليوم: ${duplicateAttemptsToday}`)
        }
        if (lowStockCount > 0) {
            lines.push(`• أصناف تحت الحد الأدنى بالمخزون: ${lowStockCount} صنف`)
        }
        if (scrapAvailableQty > 0 || todayScrapRevenueSDG > 0) {
            lines.push(
                `• مخزون الإسكراب المتاح: ${fmt(scrapAvailableQty)} قطعة${
                    todayScrapRevenueSDG > 0 ? ` | عوائد إسكراب اليوم: ${fmt(todayScrapRevenueSDG)} ج.س` : ''
                }`
            )
        }

        const whatsappText = lines.join('\n')

        return NextResponse.json({
            date: dateStr,
            companyName,
            rates: { usdRate, aedRate },
            totals,
            branches: branchStats,
            expensesByCategory,
            alerts: {
                activeTrucksCount: activeTrucks.length,
                activeTrucks: activeTrucks.map(t => ({
                    id: t.id,
                    tripNumber: t.tripNumber,
                    plateNumber: t.plateNumber,
                    driverName: t.driverName,
                    status: t.status,
                    destination: t.destinationBranch?.name || t.destinationName || 'المخزن'
                })),
                upcomingChequesCount: upcomingCheques.length,
                upcomingCheques: upcomingCheques.map(c => ({
                    id: c.id,
                    chequeNumber: c.chequeNumber,
                    partyName: c.partyName,
                    amount: c.amount,
                    dueDate: c.dueDate,
                    direction: c.direction
                })),
                duplicateAttemptsToday,
                lowStockCount,
                dispatchesTodayCount,
                dispatchedPiecesToday,
                scrapAvailableQty,
                todayScrapRevenueSDG: Math.round(todayScrapRevenueSDG),
                transfersCount: dayTransfers.length,
                transfersTotalSDG
            },
            whatsappText
        })
    } catch (error) {
        console.error('Daily executive digest GET error:', error)
        return NextResponse.json({ error: 'فشل إعداد الملخص التنفيذي اليومي' }, { status: 500 })
    }
}
