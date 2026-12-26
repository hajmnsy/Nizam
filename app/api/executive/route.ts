export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { computeLiveCreditValuation } from '@/lib/creditPricing'
import { getUnitWeightKg } from '@/lib/tonnage'
import { computeProductLandedCost } from '@/lib/costing'
import { computeTripFinancials } from '@/lib/logistics'

function getDateRange(range: string, startParam?: string | null, endParam?: string | null) {
    const nowSudan = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const todayStr = nowSudan.toISOString().slice(0, 10)

    if (startParam || endParam) {
        return {
            gte: startParam ? new Date(`${startParam}T00:00:00.000+02:00`) : undefined,
            lte: endParam ? new Date(`${endParam}T23:59:59.999+02:00`) : undefined
        }
    }
    if (range === 'today') {
        return {
            gte: new Date(`${todayStr}T00:00:00.000+02:00`),
            lte: new Date(`${todayStr}T23:59:59.999+02:00`)
        }
    }
    if (range === 'week') {
        const d = new Date(nowSudan)
        d.setDate(d.getDate() - 7)
        return { gte: new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000+02:00`) }
    }
    if (range === 'month') {
        const monthStart = `${todayStr.slice(0, 7)}-01`
        return { gte: new Date(`${monthStart}T00:00:00.000+02:00`) }
    }
    return null
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض اللوحة التنفيذية الموحدة' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const range = searchParams.get('range') || 'month'
        const dateFilter = getDateRange(range, searchParams.get('startDate'), searchParams.get('endDate'))
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

        const [
            branches,
            setting,
            sales,
            last30dSaleItems,
            expenses,
            products,
            openCreditSales,
            pendingCheques,
            inTransitTransfers,
            pendingStocktakes,
            pendingApprovalsCount,
            activeEmployees,
            activeLoans,
            activeTrucks,
            glLiquidityLines
        ] = await Promise.all([
            prisma.branch.findMany({ orderBy: { id: 'asc' } }),
            prisma.setting.findFirst({
                where: { exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.sale.findMany({
                where: {
                    status: { in: ['PAID', 'CREDIT'] },
                    ...(dateFilter ? { createdAt: dateFilter } : {})
                },
                include: {
                    items: {
                        include: {
                            product: {
                                select: {
                                    id: true,
                                    sku: true,
                                    name: true,
                                    weightPerUnit: true,
                                    length: true,
                                    width: true,
                                    thickness: true,
                                    purchasePriceUSD: true,
                                    transportCostUSD: true
                                }
                            }
                        }
                    }
                }
            }),
            prisma.saleItem.findMany({
                where: {
                    sale: {
                        status: { in: ['PAID', 'CREDIT'] },
                        createdAt: { gte: thirtyDaysAgo }
                    }
                },
                select: {
                    productId: true,
                    quantity: true,
                    product: { select: { name: true, sku: true, branchId: true } }
                }
            }),
            prisma.expense.findMany({
                where: {
                    category: { notIn: ['سعر الصرف', 'مشتريات', 'مرتجع مبيعات', 'سداد موردين'] },
                    ...(dateFilter ? { date: dateFilter } : {})
                },
                select: { branchId: true, amount: true }
            }),
            prisma.product.findMany({
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ branchId: 'asc' }, { name: 'asc' }]
            }),
            prisma.sale.findMany({
                where: { status: 'CREDIT', remainingAmount: { gt: 0 } }
            }),
            prisma.cheque.findMany({
                where: { status: 'PENDING' },
                select: { branchId: true, direction: true, amount: true, currency: true, currencyRate: true }
            }),
            prisma.stockTransfer.count({ where: { status: 'IN_TRANSIT' } }),
            prisma.stocktakeSession.count({ where: { status: 'PENDING_APPROVAL' } }),
            prisma.approvalRequest.count({ where: { status: 'PENDING' } }).catch(() => 0),
            prisma.employee.findMany({
                where: { isActive: true },
                select: {
                    monthlySalaryUSD: true,
                    housingAllowanceUSD: true,
                    transportAllowanceUSD: true,
                    otherAllowanceUSD: true,
                    monthlySalary: true
                }
            }),
            prisma.employeeLoan.findMany({
                where: { status: 'ACTIVE', remainingAmount: { gt: 0 } },
                select: { monthlyInstallment: true, remainingAmount: true, currency: true, exchangeRate: true }
            }),
            prisma.truckTrip.findMany({
                where: { status: { in: ['IN_TRANSIT', 'ARRIVED'] } },
                include: { payments: true }
            }),
            prisma.journalLine.findMany({
                where: {
                    entry: { status: 'POSTED' },
                    account: { code: { in: ['1110', '1121', '1122', '1123', '1124', '1125', '1129', '2110', '2120', '1160'] } }
                },
                select: {
                    debit: true,
                    credit: true,
                    account: { select: { code: true, name: true, normalSide: true } }
                }
            })
        ])

        const usdRate = setting?.exchangeRate || 0
        const aedRate = setting?.aedExchangeRate || 0

        // Product & Customer Profitability Aggregators (ABC Analysis)
        const productPerfMap = new Map<
            string,
            {
                name: string
                sku: string | null
                unitsSold: number
                tonsSold: number
                revenueSDG: number
                costSDG: number
                profitSDG: number
            }
        >()
        const customerPerfMap = new Map<
            string,
            {
                name: string
                customerId: number | null
                invoicesCount: number
                revenueSDG: number
                paidSDG: number
                creditOpenSDG: number
                profitSDG: number
                tonsSold: number
            }
        >()

        const branchReports = branches.map(b => {
            const bSales = sales.filter(s => s.branchId === b.id)
            const bExpenses = expenses.filter(e => e.branchId === b.id)
            const bProducts = products.filter(p => p.branchId === b.id)
            const bCredits = openCreditSales.filter(s => s.branchId === b.id)
            const bCheques = pendingCheques.filter(c => c.branchId === b.id)

            let totalSalesSDG = 0
            let totalCogsSDG = 0
            let cashCollectedSDG = 0
            let bankCollectedSDG = 0
            let supplierDirectSDG = 0
            let tonnageSoldKg = 0
            let grossProfitRealizedSDG = 0
            let unrealizedMarginSDG = 0

            for (const s of bSales) {
                const saleTotal = Number(s.total || 0)
                totalSalesSDG += saleTotal
                supplierDirectSDG += Number(s.supplierTransferAmount || 0)

                if (s.paymentMethod === 'MULTIPLE') {
                    cashCollectedSDG += Number(s.cashAmount || 0)
                    bankCollectedSDG += Math.max(0, Number(s.bankAmount || 0) - Number(s.supplierTransferAmount || 0))
                } else if (s.paymentMethod === 'CASH') {
                    cashCollectedSDG += Number(s.cashAmount || s.paidAmount || 0)
                } else if (s.paymentMethod === 'BANK') {
                    bankCollectedSDG += Math.max(
                        0,
                        Number(s.bankAmount || s.paidAmount || 0) - Number(s.supplierTransferAmount || 0)
                    )
                }

                // Exact Landed COGS & Tonnage (matches SAP FI GL 5100 to the pound!)
                let saleCostSDG = 0
                let saleKg = 0
                const discountFactor =
                    s.discount > 0 && saleTotal + s.discount > 0 ? saleTotal / (saleTotal + s.discount) : 1

                for (const it of s.items) {
                    const unitKg = getUnitWeightKg(it.product)
                    const itemKg = unitKg > 0 ? unitKg * it.quantity : 0
                    saleKg += itemKg
                    tonnageSoldKg += itemKg

                    const rateAtSale = Number(it.exchangeRateAtSale || s.saleExchangeRate || usdRate || 0)
                    const landed = computeProductLandedCost(
                        {
                            purchasePriceUSD: it.unitCostUSD || it.product?.purchasePriceUSD || 0,
                            transportCostUSD: it.transportCostUSD ?? it.product?.transportCostUSD ?? 0,
                            weightPerUnit: it.product?.weightPerUnit ?? null,
                            thickness: it.product?.thickness ?? null,
                            width: it.product?.width ?? null,
                            length: it.product?.length ?? null
                        },
                        rateAtSale
                    )
                    const itemCostSDG = landed.hasValidCost ? landed.landedUnitCostSDG * it.quantity : 0
                    const itemRevSDG = Math.round(it.price * it.quantity * discountFactor)
                    const itemProfitSDG = itemCostSDG > 0 ? itemRevSDG - itemCostSDG : 0
                    saleCostSDG += itemCostSDG

                    const pName = it.product?.name || `صنف #${it.productId}`
                    const pKey = it.product?.sku || pName
                    const curP = productPerfMap.get(pKey) || {
                        name: pName,
                        sku: it.product?.sku || null,
                        unitsSold: 0,
                        tonsSold: 0,
                        revenueSDG: 0,
                        costSDG: 0,
                        profitSDG: 0
                    }
                    curP.unitsSold += it.quantity
                    curP.tonsSold += itemKg / 1000
                    curP.revenueSDG += itemRevSDG
                    curP.costSDG += itemCostSDG
                    curP.profitSDG += itemProfitSDG
                    productPerfMap.set(pKey, curP)
                }

                totalCogsSDG += saleCostSDG
                const saleGrossProfit = saleCostSDG > 0 ? saleTotal - saleCostSDG : 0
                const paidFraction =
                    saleTotal > 0 ? Math.min(1, Math.max(0, Number(s.paidAmount || 0) / saleTotal)) : 0
                grossProfitRealizedSDG += saleGrossProfit * paidFraction
                unrealizedMarginSDG += saleGrossProfit * (1 - paidFraction)

                const cName = (s.customer || 'عميل نقدي').trim()
                const cKey = s.customerId ? `id:${s.customerId}` : `name:${cName}`
                const curC = customerPerfMap.get(cKey) || {
                    name: cName,
                    customerId: s.customerId || null,
                    invoicesCount: 0,
                    revenueSDG: 0,
                    paidSDG: 0,
                    creditOpenSDG: 0,
                    profitSDG: 0,
                    tonsSold: 0
                }
                curC.invoicesCount += 1
                curC.revenueSDG += saleTotal
                curC.paidSDG += Number(s.paidAmount || 0)
                curC.creditOpenSDG += s.status === 'CREDIT' ? Math.max(0, Number(s.remainingAmount || 0)) : 0
                curC.profitSDG += saleGrossProfit
                curC.tonsSold += saleKg / 1000
                customerPerfMap.set(cKey, curC)
            }

            const totalExpensesSDG = bExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
            const grossProfitTotalSDG = Math.round(totalSalesSDG - totalCogsSDG)
            const netRealizedProfitSDG = Math.round(grossProfitRealizedSDG - totalExpensesSDG)

            let openCreditLiveSDG = 0
            let fxRevaluationGainSDG = 0
            for (const cs of bCredits) {
                const live = computeLiveCreditValuation(cs, { usdRate, aedRate })
                openCreditLiveSDG += live.liveRemainingSDG
                fxRevaluationGainSDG += live.revaluationDiffSDG
            }

            const unrealizedProfitSDG = Math.round(unrealizedMarginSDG + fxRevaluationGainSDG)
            const tonnageSoldTons = Number((tonnageSoldKg / 1000).toFixed(3))
            const profitPerTonSDG = tonnageSoldTons > 0 ? Math.round(grossProfitTotalSDG / tonnageSoldTons) : 0
            const grossMarginPct =
                totalSalesSDG > 0 && totalCogsSDG > 0
                    ? Number(((grossProfitTotalSDG / totalSalesSDG) * 100).toFixed(1))
                    : 0

            let inventoryUnits = 0
            let inventoryKg = 0
            let inventoryRetailValueSDG = 0
            let inventoryCostUSD = 0
            let lowStockCount = 0

            for (const p of bProducts) {
                const q = Math.max(0, p.quantity || 0)
                inventoryUnits += q
                inventoryRetailValueSDG += q * Number(p.price || 0)
                inventoryCostUSD += q * Number(p.purchasePriceUSD || 0)
                const unitKg = getUnitWeightKg(p)
                if (unitKg > 0) inventoryKg += unitKg * q
                const threshold = p.minStock > 0 ? p.minStock : 5
                if (p.quantity <= threshold) lowStockCount += 1
            }

            const pendingIncomingChequesSDG = bCheques
                .filter(c => c.direction === 'INCOMING')
                .reduce(
                    (sum, c) =>
                        sum +
                        (c.currency !== 'SDG' ? Math.round(c.amount * (c.currencyRate || 1)) : Math.round(c.amount)),
                    0
                )

            return {
                branchId: b.id,
                branchName: b.name,
                branchCode: b.code,
                salesCount: bSales.length,
                totalSalesSDG: Math.round(totalSalesSDG),
                totalCogsSDG: Math.round(totalCogsSDG),
                grossProfitTotalSDG,
                grossMarginPct,
                profitPerTonSDG,
                cashCollectedSDG: Math.round(cashCollectedSDG),
                bankCollectedSDG: Math.round(bankCollectedSDG),
                supplierDirectSDG: Math.round(supplierDirectSDG),
                totalExpensesSDG: Math.round(totalExpensesSDG),
                netRealizedProfitSDG,
                unrealizedProfitSDG,
                fxRevaluationGainSDG: Math.round(fxRevaluationGainSDG),
                openCreditLiveSDG: Math.round(openCreditLiveSDG),
                tonnageSoldTons,
                inventoryUnits,
                inventoryTons: Number((inventoryKg / 1000).toFixed(3)),
                inventoryRetailValueSDG: Math.round(inventoryRetailValueSDG),
                inventoryCostUSD: Math.round(inventoryCostUSD),
                lowStockCount,
                pendingChequesCount: bCheques.length,
                pendingIncomingChequesSDG
            }
        })

        // =========================================================================
        // SAP MRP: 30-Day Velocity, Reorder Point, Dead Stock & Cross-Branch Rebalance
        // =========================================================================
        const sold30dByProdId = new Map<number, number>()
        for (const si of last30dSaleItems) {
            sold30dByProdId.set(si.productId, (sold30dByProdId.get(si.productId) || 0) + (si.quantity || 0))
        }

        // Map SKU/name -> stock across all branches for instant cross-branch rebalance suggestions!
        const stockAcrossBranches = new Map<string, Array<{ branchId: number; branchName: string; quantity: number }>>()
        for (const p of products) {
            const key = (p.sku || p.name).trim().toLowerCase()
            const arr = stockAcrossBranches.get(key) || []
            arr.push({ branchId: p.branchId, branchName: p.branch?.name || `فرع #${p.branchId}`, quantity: p.quantity || 0 })
            stockAcrossBranches.set(key, arr)
        }

        const mrpItems = products.map(p => {
            const qty = Math.max(0, p.quantity || 0)
            const minThreshold = p.minStock > 0 ? p.minStock : 10
            const sold30d = sold30dByProdId.get(p.id) || 0
            const dailyVelocity = Number((sold30d / 30).toFixed(2))
            const daysOfCover = dailyVelocity > 0 ? Math.round(qty / dailyVelocity) : null

            let status: 'CRITICAL' | 'LOW' | 'DEAD_STOCK' | 'HEALTHY' = 'HEALTHY'
            if (qty <= 0 || qty <= minThreshold || (daysOfCover !== null && daysOfCover <= 7)) {
                status = 'CRITICAL'
            } else if (daysOfCover !== null && daysOfCover <= 15) {
                status = 'LOW'
            } else if (qty > 0 && sold30d === 0) {
                status = 'DEAD_STOCK'
            }

            const targetStock30d = Math.max(minThreshold * 2, Math.ceil(dailyVelocity * 30))
            const suggestedReorderQty =
                status === 'CRITICAL' || status === 'LOW' ? Math.max(0, targetStock30d - qty) : 0
            const estimatedReorderUSD = Math.round(suggestedReorderQty * (p.purchasePriceUSD || 0))

            const key = (p.sku || p.name).trim().toLowerCase()
            const peers = (stockAcrossBranches.get(key) || [])
                .filter(s => s.branchId !== p.branchId && s.quantity >= Math.max(10, minThreshold))
                .sort((a, b) => b.quantity - a.quantity)
            const rebalanceFrom =
                (status === 'CRITICAL' || status === 'LOW') && peers.length > 0 ? peers[0] : null

            const unitKg = getUnitWeightKg(p)
            const stockTons = unitKg > 0 ? Number(((unitKg * qty) / 1000).toFixed(3)) : 0

            return {
                id: p.id,
                sku: p.sku,
                name: p.name,
                branchId: p.branchId,
                branchName: p.branch?.name || '',
                quantity: qty,
                minStock: minThreshold,
                sold30d,
                dailyVelocity,
                daysOfCover,
                status,
                suggestedReorderQty,
                estimatedReorderUSD,
                stockValueSDG: Math.round(qty * Number(p.price || 0)),
                stockTons,
                rebalanceFrom
            }
        })

        const mrpRank = { CRITICAL: 0, LOW: 1, DEAD_STOCK: 2, HEALTHY: 3 }
        mrpItems.sort((a, b) => mrpRank[a.status] - mrpRank[b.status] || a.quantity - b.quantity)

        const mrpSummary = {
            criticalCount: mrpItems.filter(i => i.status === 'CRITICAL').length,
            lowCount: mrpItems.filter(i => i.status === 'LOW').length,
            deadStockCount: mrpItems.filter(i => i.status === 'DEAD_STOCK').length,
            deadStockValueSDG: mrpItems
                .filter(i => i.status === 'DEAD_STOCK')
                .reduce((s, i) => s + i.stockValueSDG, 0),
            rebalanceOpportunitiesCount: mrpItems.filter(i => Boolean(i.rebalanceFrom)).length,
            totalSuggestedReorderUSD: mrpItems.reduce((s, i) => s + i.estimatedReorderUSD, 0)
        }

        // =========================================================================
        // SAP FI CASH FLOW & LIQUIDITY FORECAST (30-Day Outlook from Live GL!)
        // =========================================================================
        const glBalances = new Map<string, { code: string; name: string; balance: number }>()
        for (const ln of glLiquidityLines) {
            const code = ln.account.code
            const cur = glBalances.get(code) || { code, name: ln.account.name, balance: 0 }
            const delta = ln.account.normalSide === 'DEBIT' ? ln.debit - ln.credit : ln.credit - ln.debit
            cur.balance += delta
            glBalances.set(code, cur)
        }

        const cashOnHandSDG = Math.round(glBalances.get('1110')?.balance || 0)
        const bankBreakdown = ['1121', '1122', '1123', '1124', '1125', '1129']
            .map(code => glBalances.get(code))
            .filter((x): x is { code: string; name: string; balance: number } => x != null && Math.abs(x.balance) >= 1)
            .map(b => ({ code: b.code, name: b.name, balanceSDG: Math.round(b.balance) }))
        const totalBanksSDG = bankBreakdown.reduce((s, b) => s + b.balanceSDG, 0)
        const totalLiquidCashSDG = cashOnHandSDG + totalBanksSDG
        const supplierAdvancesSDG = Math.round(glBalances.get('1160')?.balance || 0)
        const accountsPayableSDG = Math.round(Math.max(0, glBalances.get('2110')?.balance || 0))
        const customerAdvancesSDG = Math.round(Math.max(0, glBalances.get('2120')?.balance || 0))

        const monthlyPayrollCommitmentSDG = activeEmployees.reduce((sum, emp) => {
            const grossUSD =
                (emp.monthlySalaryUSD || 0) +
                (emp.housingAllowanceUSD || 0) +
                (emp.transportAllowanceUSD || 0) +
                (emp.otherAllowanceUSD || 0)
            return sum + (grossUSD > 0 && usdRate > 0 ? Math.round(grossUSD * usdRate) : Math.round(emp.monthlySalary || 0))
        }, 0)

        const expectedLoanRecovery30dSDG = activeLoans.reduce((sum, ln) => {
            const inst = Math.min(ln.remainingAmount, ln.monthlyInstallment || ln.remainingAmount)
            const r = ln.currency === 'USD' ? (usdRate > 0 ? usdRate : ln.exchangeRate || 1) : 1
            return sum + Math.round(inst * r)
        }, 0)

        const unpaidFreightCommitmentSDG = activeTrucks.reduce((sum, t) => {
            const fin = computeTripFinancials(t)
            return sum + Math.max(0, Math.round(fin.remainingFreightSDG || 0))
        }, 0)

        const outgoingChequesSDG = pendingCheques
            .filter(c => c.direction === 'OUTGOING')
            .reduce(
                (sum, c) =>
                    sum + (c.currency !== 'SDG' ? Math.round(c.amount * (c.currencyRate || 1)) : Math.round(c.amount)),
                0
            )

        const totalOpenArSDG = branchReports.reduce((s, b) => s + b.openCreditLiveSDG, 0)
        const totalIncomingChequesSDG = branchReports.reduce((s, b) => s + b.pendingIncomingChequesSDG, 0)
        const projectedInflows30dSDG = totalOpenArSDG + totalIncomingChequesSDG + expectedLoanRecovery30dSDG
        const projectedOutflows30dSDG =
            monthlyPayrollCommitmentSDG + accountsPayableSDG + unpaidFreightCommitmentSDG + outgoingChequesSDG
        const projectedNetCash30dSDG = totalLiquidCashSDG + projectedInflows30dSDG - projectedOutflows30dSDG

        const cashFlow = {
            cashOnHandSDG,
            totalBanksSDG,
            totalLiquidCashSDG,
            bankBreakdown,
            supplierAdvancesSDG,
            customerAdvancesSDG,
            inflows: {
                openReceivablesSDG: totalOpenArSDG,
                incomingChequesSDG: totalIncomingChequesSDG,
                loanInstallmentsSDG: expectedLoanRecovery30dSDG,
                totalSDG: projectedInflows30dSDG
            },
            outflows: {
                monthlyPayrollSDG: monthlyPayrollCommitmentSDG,
                accountsPayableSDG,
                unpaidTruckFreightSDG: unpaidFreightCommitmentSDG,
                outgoingChequesSDG,
                totalSDG: projectedOutflows30dSDG
            },
            projectedNetCash30dSDG
        }

        const topProducts = Array.from(productPerfMap.values())
            .map(p => ({
                ...p,
                tonsSold: Number(p.tonsSold.toFixed(3)),
                profitSDG: Math.round(p.profitSDG),
                marginPct: p.revenueSDG > 0 && p.costSDG > 0 ? Number(((p.profitSDG / p.revenueSDG) * 100).toFixed(1)) : 0
            }))
            .sort((a, b) => b.revenueSDG - a.revenueSDG)
            .slice(0, 20)

        const topCustomers = Array.from(customerPerfMap.values())
            .map(c => ({
                ...c,
                tonsSold: Number(c.tonsSold.toFixed(3)),
                profitSDG: Math.round(c.profitSDG)
            }))
            .sort((a, b) => b.revenueSDG - a.revenueSDG)
            .slice(0, 20)

        const grandTotals = {
            salesCount: branchReports.reduce((s, b) => s + b.salesCount, 0),
            totalSalesSDG: branchReports.reduce((s, b) => s + b.totalSalesSDG, 0),
            totalCogsSDG: branchReports.reduce((s, b) => s + b.totalCogsSDG, 0),
            grossProfitTotalSDG: branchReports.reduce((s, b) => s + b.grossProfitTotalSDG, 0),
            cashCollectedSDG: branchReports.reduce((s, b) => s + b.cashCollectedSDG, 0),
            bankCollectedSDG: branchReports.reduce((s, b) => s + b.bankCollectedSDG, 0),
            supplierDirectSDG: branchReports.reduce((s, b) => s + b.supplierDirectSDG, 0),
            totalExpensesSDG: branchReports.reduce((s, b) => s + b.totalExpensesSDG, 0),
            netRealizedProfitSDG: branchReports.reduce((s, b) => s + b.netRealizedProfitSDG, 0),
            unrealizedProfitSDG: branchReports.reduce((s, b) => s + b.unrealizedProfitSDG, 0),
            openCreditLiveSDG: totalOpenArSDG,
            tonnageSoldTons: Number(branchReports.reduce((s, b) => s + b.tonnageSoldTons, 0).toFixed(3)),
            inventoryUnits: branchReports.reduce((s, b) => s + b.inventoryUnits, 0),
            inventoryTons: Number(branchReports.reduce((s, b) => s + b.inventoryTons, 0).toFixed(3)),
            inventoryRetailValueSDG: branchReports.reduce((s, b) => s + b.inventoryRetailValueSDG, 0),
            inventoryCostUSD: branchReports.reduce((s, b) => s + b.inventoryCostUSD, 0),
            lowStockCount: branchReports.reduce((s, b) => s + b.lowStockCount, 0),
            pendingChequesCount: branchReports.reduce((s, b) => s + b.pendingChequesCount, 0),
            pendingIncomingChequesSDG: totalIncomingChequesSDG,
            inTransitTransfers,
            pendingStocktakes,
            pendingApprovalsCount
        }

        return NextResponse.json({
            range,
            exchangeRates: { usd: usdRate, aed: aedRate },
            branches: branchReports,
            grandTotals,
            cashFlow,
            mrp: {
                summary: mrpSummary,
                items: mrpItems
            },
            abc: {
                topProducts,
                topCustomers
            }
        })
    } catch (error) {
        console.error('Error building executive dashboard:', error)
        return NextResponse.json({ error: 'فشل تحميل اللوحة الموحدة للفروع' }, { status: 500 })
    }
}
