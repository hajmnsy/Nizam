export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'

const CASH_GL_CODES = ['1110', '1121', '1122', '1123', '1124', '1129']

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض التنبؤات المالية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const leadDays = Math.max(1, Math.min(60, parseInt(searchParams.get('leadDays') || '7', 10) || 7))
        const safetyDays = Math.max(3, Math.min(90, parseInt(searchParams.get('safetyDays') || '14', 10) || 14))

        const parsedBranch =
            branchParam &&
            branchParam !== 'ALL' &&
            !isNaN(parseInt(branchParam, 10)) &&
            isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const targetBranchIds = parsedBranch ? [parsedBranch] : auth.tenantBranchIds
        const now = new Date()
        const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

        const [
            branches,
            glCashLines,
            glApLines,
            creditSales,
            recentCashSales,
            pendingCheques,
            activeMilestones,
            activeEmployees,
            recentExpenses,
            settings,
            products,
            recentSaleItems,
            openRfqs
        ] = await Promise.all([
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.journalLine.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(parsedBranch ? { branchId: parsedBranch } : {}),
                    entry: { tenantId: auth.tenantId, status: 'POSTED' },
                    account: { code: { in: CASH_GL_CODES } }
                },
                select: { debit: true, credit: true }
            }),
            prisma.journalLine.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(parsedBranch ? { branchId: parsedBranch } : {}),
                    entry: { tenantId: auth.tenantId, status: 'POSTED' },
                    account: { code: '2110' }
                },
                select: { debit: true, credit: true }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    status: 'CREDIT',
                    remainingAmount: { gt: 0 }
                },
                select: { id: true, remainingAmount: true, createdAt: true }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    status: { not: 'QUOTATION' },
                    createdAt: { gte: ninetyDaysAgo }
                },
                select: { paidAmount: true, total: true, createdAt: true }
            }),
            prisma.cheque.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    status: 'PENDING'
                },
                select: { id: true, direction: true, amount: true, currency: true, currencyRate: true, dueDate: true }
            }),
            prisma.projectMilestone.findMany({
                where: {
                    status: { in: ['PENDING', 'DELIVERED', 'BILLED'] },
                    contract: {
                        tenantId: auth.tenantId,
                        status: 'ACTIVE',
                        ...(parsedBranch ? { branchId: parsedBranch } : {})
                    }
                },
                select: {
                    id: true,
                    amount: true,
                    actualCost: true,
                    status: true,
                    dueDate: true,
                    contract: { select: { contractValue: true, budgetedCost: true } }
                }
            }),
            prisma.employee.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    isActive: true
                },
                select: {
                    monthlySalaryUSD: true,
                    housingAllowanceUSD: true,
                    transportAllowanceUSD: true,
                    otherAllowanceUSD: true,
                    monthlySalary: true
                }
            }),
            prisma.expense.findMany({
                where: {
                    branchId: { in: targetBranchIds },
                    date: { gte: ninetyDaysAgo }
                },
                select: { amount: true, category: true, employeeId: true, supplierId: true, date: true }
            }),
            prisma.setting.findMany({
                where: { branchId: { in: targetBranchIds } },
                select: { exchangeRate: true, aedExchangeRate: true, fixedMonthlyExpenses: true }
            }),
            prisma.product.findMany({
                where: { branchId: { in: targetBranchIds } },
                include: {
                    branch: { select: { id: true, name: true } },
                    category: { select: { name: true } }
                },
                orderBy: { quantity: 'asc' }
            }),
            prisma.saleItem.findMany({
                where: {
                    sale: {
                        branchId: { in: targetBranchIds },
                        status: { not: 'QUOTATION' },
                        createdAt: { gte: ninetyDaysAgo }
                    }
                },
                select: {
                    productId: true,
                    quantity: true,
                    price: true,
                    sale: { select: { createdAt: true } }
                }
            }),
            prisma.supplierRfq.findMany({
                where: {
                    tenantId: auth.tenantId,
                    status: 'OPEN',
                    productId: { not: null }
                },
                select: { id: true, rfqNumber: true, productId: true, quantity: true }
            })
        ])

        const usdRate = settings.find(s => (s.exchangeRate || 0) > 0)?.exchangeRate || 1
        const fixedOpexFallback = settings.reduce((sum, s) => sum + (s.fixedMonthlyExpenses || 0), 0)

        // 1. Live Opening Cash & AP from Universal GL
        const openingCash = Math.round(glCashLines.reduce((s, l) => s + (l.debit - l.credit), 0))
        const totalApBalance = Math.max(0, Math.round(glApLines.reduce((s, l) => s + (l.credit - l.debit), 0)))

        // 2. Recurring Monthly Burn (Payroll + Operating Expenses)
        const monthlyPayrollBurn = Math.round(
            activeEmployees.reduce((sum, emp) => {
                const usdTotal =
                    (emp.monthlySalaryUSD || 0) +
                    (emp.housingAllowanceUSD || 0) +
                    (emp.transportAllowanceUSD || 0) +
                    (emp.otherAllowanceUSD || 0)
                return sum + (usdTotal > 0 ? usdTotal * usdRate : emp.monthlySalary || 0)
            }, 0)
        )

        const nonPayrollNonSupplierOpex90d = recentExpenses
            .filter(e => !e.employeeId && !e.supplierId && !String(e.category || '').includes('مرتب') && !String(e.category || '').includes('مشتريات'))
            .reduce((sum, e) => sum + (e.amount || 0), 0)

        const monthlyOpexBurn = Math.round(
            nonPayrollNonSupplierOpex90d > 0 ? nonPayrollNonSupplierOpex90d / 3 : fixedOpexFallback
        )
        const monthlyBurnRate = monthlyPayrollBurn + monthlyOpexBurn

        // 3. Baseline Expected Monthly Cash Sales (conservative 75% of recent 90d monthly average cash collected)
        const cashCollected90d = recentCashSales.reduce((sum, s) => sum + (s.paidAmount || 0), 0)
        const baselineMonthlyCashSales = Math.round((cashCollected90d / 3) * 0.65)

        // 4. Bucket AR Collections, Cheques, Contract Milestones & AP into 30d / 60d / 90d
        const buckets = [
            { key: '30D', label: '0 – 30 يوماً', days: 30, arCollections: 0, incomingCheques: 0, projectMilestones: 0, baselineCashSales: baselineMonthlyCashSales, payrollBurn: monthlyPayrollBurn, opexBurn: monthlyOpexBurn, apAndCheques: 0 },
            { key: '60D', label: '31 – 60 يوماً', days: 60, arCollections: 0, incomingCheques: 0, projectMilestones: 0, baselineCashSales: baselineMonthlyCashSales, payrollBurn: monthlyPayrollBurn, opexBurn: monthlyOpexBurn, apAndCheques: 0 },
            { key: '90D', label: '61 – 90 يوماً', days: 90, arCollections: 0, incomingCheques: 0, projectMilestones: 0, baselineCashSales: baselineMonthlyCashSales, payrollBurn: monthlyPayrollBurn, opexBurn: monthlyOpexBurn, apAndCheques: 0 }
        ]

        // Distribute AR across buckets by aging profile
        let totalArPending = 0
        for (const s of creditSales) {
            const amt = Math.max(0, s.remainingAmount || 0)
            totalArPending += amt
            const ageDays = Math.floor((now.getTime() - new Date(s.createdAt).getTime()) / (24 * 60 * 60 * 1000))
            if (ageDays <= 30) {
                buckets[0].arCollections += Math.round(amt * 0.65)
                buckets[1].arCollections += Math.round(amt * 0.25)
                buckets[2].arCollections += Math.round(amt * 0.1)
            } else if (ageDays <= 60) {
                buckets[0].arCollections += Math.round(amt * 0.45)
                buckets[1].arCollections += Math.round(amt * 0.35)
                buckets[2].arCollections += Math.round(amt * 0.2)
            } else {
                buckets[0].arCollections += Math.round(amt * 0.2)
                buckets[1].arCollections += Math.round(amt * 0.35)
                buckets[2].arCollections += Math.round(amt * 0.25)
            }
        }

        // Pending Cheques (exact due date bucketing)
        let incomingChequesTotal = 0
        let outgoingChequesTotal = 0
        for (const ch of pendingCheques) {
            const localAmt = Math.round((ch.amount || 0) * (ch.currency === 'SDG' ? 1 : ch.currencyRate || 1))
            const daysUntilDue = Math.floor((new Date(ch.dueDate).getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
            const idx = daysUntilDue <= 30 ? 0 : daysUntilDue <= 60 ? 1 : daysUntilDue <= 90 ? 2 : -1
            if (idx >= 0) {
                if (ch.direction === 'INCOMING') {
                    buckets[idx].incomingCheques += localAmt
                    incomingChequesTotal += localAmt
                } else {
                    buckets[idx].apAndCheques += localAmt
                    outgoingChequesTotal += localAmt
                }
            }
        }

        // Active Contract Milestones (SAP PS billing pipeline)
        let pendingMilestonesTotal = 0
        for (const m of activeMilestones) {
            const amt = Math.round(m.amount || 0)
            if (amt <= 0) continue
            let idx = 1
            if (m.status === 'BILLED') {
                idx = 0
            } else if (m.dueDate) {
                const daysUntil = Math.floor((new Date(m.dueDate).getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
                idx = daysUntil <= 30 ? 0 : daysUntil <= 60 ? 1 : daysUntil <= 90 ? 2 : -1
            } else if (m.status === 'DELIVERED') {
                idx = 0
            }
            if (idx >= 0) {
                buckets[idx].projectMilestones += amt
                pendingMilestonesTotal += amt
            }
        }

        // Spread GL Accounts Payable (2110) across 30/60/90d
        buckets[0].apAndCheques += Math.round(totalApBalance * 0.5)
        buckets[1].apAndCheques += Math.round(totalApBalance * 0.3)
        buckets[2].apAndCheques += Math.round(totalApBalance * 0.2)

        // Finalize Cashflow Waterfall Buckets
        let runningCash = openingCash
        const cashflowBuckets = buckets.map(b => {
            const totalInflows = b.arCollections + b.incomingCheques + b.projectMilestones + b.baselineCashSales
            const totalOutflows = b.payrollBurn + b.opexBurn + b.apAndCheques
            const netCashflow = totalInflows - totalOutflows
            runningCash += netCashflow
            return {
                ...b,
                totalInflows,
                totalOutflows,
                netCashflow,
                projectedClosingCash: runningCash
            }
        })

        // 5. Smart MRP Inventory Velocity & Stockout Radar
        const salesByProduct = new Map<number, { qty90: number; qty30: number }>()
        for (const si of recentSaleItems) {
            const curr = salesByProduct.get(si.productId) || { qty90: 0, qty30: 0 }
            curr.qty90 += si.quantity || 0
            if (new Date(si.sale.createdAt).getTime() >= thirtyDaysAgo.getTime()) {
                curr.qty30 += si.quantity || 0
            }
            salesByProduct.set(si.productId, curr)
        }

        const openRfqByProduct = new Map<number, { id: number; rfqNumber: number; quantity: number }>()
        for (const r of openRfqs) {
            if (r.productId && !openRfqByProduct.has(r.productId)) {
                openRfqByProduct.set(r.productId, { id: r.id, rfqNumber: r.rfqNumber, quantity: r.quantity })
            }
        }

        const mrpItems = products
            .map(p => {
                const vel = salesByProduct.get(p.id) || { qty90: 0, qty30: 0 }
                const daily90 = vel.qty90 / 90
                const daily30 = vel.qty30 / 30
                const dailyVelocity = Number(Math.max(daily30, daily90).toFixed(2))
                const daysOfCover =
                    dailyVelocity > 0
                        ? Math.round(p.quantity / dailyVelocity)
                        : p.quantity <= p.minStock
                        ? 0
                        : 999
                const reorderPoint = Math.max(p.minStock || 5, Math.ceil(dailyVelocity * (leadDays + safetyDays)))
                const targetStock = Math.max(reorderPoint * 2, Math.ceil(dailyVelocity * 45), (p.minStock || 5) * 2)
                const needsReorder = p.quantity <= reorderPoint || p.quantity <= p.minStock
                const recommendedOrderQty = needsReorder ? Math.max(5, targetStock - p.quantity) : 0

                const unitCostLocal =
                    p.purchasePriceUSD > 0
                        ? Math.round((p.purchasePriceUSD + (p.transportCostUSD || 0)) * usdRate)
                        : Math.round((p.price || 0) * 0.78)
                const estimatedOrderCost = Math.round(recommendedOrderQty * unitCostLocal)

                let urgency: 'CRITICAL' | 'WARNING' | 'HEALTHY' = 'HEALTHY'
                if (p.quantity <= 0 || p.quantity <= p.minStock || (dailyVelocity > 0 && daysOfCover <= leadDays)) {
                    urgency = 'CRITICAL'
                } else if (needsReorder || (dailyVelocity > 0 && daysOfCover <= leadDays + safetyDays)) {
                    urgency = 'WARNING'
                }

                const existingRfq = openRfqByProduct.get(p.id) || null

                return {
                    productId: p.id,
                    sku: p.sku,
                    productName: p.name,
                    categoryName: p.category?.name || 'عام',
                    branchId: p.branchId,
                    branchName: p.branch?.name || '',
                    currentQty: p.quantity,
                    minStock: p.minStock,
                    sold30d: vel.qty30,
                    sold90d: vel.qty90,
                    dailyVelocity,
                    daysOfCover,
                    reorderPoint,
                    recommendedOrderQty,
                    unitCostLocal,
                    estimatedOrderCost,
                    urgency,
                    openRfq: existingRfq
                }
            })
            .sort((a, b) => {
                const rank = { CRITICAL: 0, WARNING: 1, HEALTHY: 2 }
                if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency]
                return a.daysOfCover - b.daysOfCover
            })

        const criticalSkuCount = mrpItems.filter(i => i.urgency === 'CRITICAL').length
        const warningSkuCount = mrpItems.filter(i => i.urgency === 'WARNING').length
        const totalReorderInvestment = mrpItems
            .filter(i => i.urgency !== 'HEALTHY' && !i.openRfq)
            .reduce((s, i) => s + i.estimatedOrderCost, 0)

        const cashRunwayMonths =
            monthlyBurnRate > 0 ? Number(Math.max(0, openingCash / monthlyBurnRate).toFixed(1)) : 99

        return NextResponse.json({
            branches,
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            parameters: { leadDays, safetyDays, usdRate },
            summary: {
                openingCash,
                projectedCash30d: cashflowBuckets[0]?.projectedClosingCash ?? openingCash,
                projectedCash60d: cashflowBuckets[1]?.projectedClosingCash ?? openingCash,
                projectedCash90d: cashflowBuckets[2]?.projectedClosingCash ?? openingCash,
                monthlyPayrollBurn,
                monthlyOpexBurn,
                monthlyBurnRate,
                cashRunwayMonths,
                totalArPending: Math.round(totalArPending),
                totalApBalance,
                incomingChequesTotal,
                outgoingChequesTotal,
                pendingMilestonesTotal,
                criticalSkuCount,
                warningSkuCount,
                totalSkus: mrpItems.length,
                totalReorderInvestment
            },
            cashflowBuckets,
            mrpItems
        })
    } catch (error) {
        console.error('GET /api/forecasting error:', error)
        return NextResponse.json({ error: 'تعذر احتساب التنبؤات المالية وتخطيط المخزون' }, { status: 500 })
    }
}

// 1-Click SAP IBP -> Auto-Create Supplier RFQ for Critical/Low-Stock Product
export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const productId = parseInt(String(body.productId || ''), 10)
        const quantity = Math.max(1, parseInt(String(body.quantity || '10'), 10) || 10)

        if (isNaN(productId)) {
            return NextResponse.json({ error: 'معرف الصنف غير صالح' }, { status: 400 })
        }

        const product = await prisma.product.findFirst({
            where: { id: productId, branchId: { in: auth.tenantBranchIds } },
            include: { branch: { select: { name: true } } }
        })
        if (!product) {
            return NextResponse.json({ error: 'الصنف غير موجود في فروع شركتك' }, { status: 404 })
        }

        // Prevent duplicate open RFQs for the same product
        const existingOpen = await prisma.supplierRfq.findFirst({
            where: { tenantId: auth.tenantId, productId: product.id, status: 'OPEN' }
        })
        if (existingOpen) {
            return NextResponse.json({
                rfq: existingOpen,
                alreadyExists: true,
                message: `يوجد بالفعل طلب عرض سعر مفتوح #RFQ-${String(existingOpen.rfqNumber).padStart(4, '0')} لهذا الصنف`
            })
        }

        const maxNum = await prisma.supplierRfq.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { rfqNumber: true }
        })
        const nextNum = (maxNum._max.rfqNumber || 0) + 1
        const deadline = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        const targetBudget = Math.max(0, Math.round(parseFloat(String(body.estimatedCost || '0')) || 0))

        const rfq = await prisma.supplierRfq.create({
            data: {
                tenantId: auth.tenantId,
                branchId: product.branchId,
                rfqNumber: nextNum,
                title: `إعادة تموين ذكية (IBP): ${product.name}`,
                productId: product.id,
                productName: product.name,
                quantity,
                unitLabel: 'وحدة / طن',
                targetBudget,
                currency: 'SDG',
                deadline,
                status: 'OPEN',
                notes:
                    body.notes ||
                    `تم إنشاؤه تلقائياً من محرك التخطيط التنبؤي (SAP IBP) — الرصيد الحالي (${product.quantity}) والحد الأدنى (${product.minStock}) في ${product.branch?.name || ''}.`,
                createdById: auth.userId,
                createdByName: auth.displayName
            }
        })

        await prisma.auditLog.create({
            data: {
                action: 'IBP_AUTO_RFQ_CREATED',
                severity: 'INFO',
                entityType: 'SupplierRfq',
                entityId: String(rfq.id),
                summary: `إصدار طلب عرض سعر تلقائي #RFQ-${String(rfq.rfqNumber).padStart(4, '0')} من محرك التنبؤ (IBP) لصنف (${product.name}) بكمية ${quantity}`,
                userId: auth.userId,
                username: auth.username,
                userRole: auth.role,
                branchId: product.branchId
            }
        })

        return NextResponse.json({ rfq, alreadyExists: false }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/forecasting error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر إنشاء طلب عرض السعر التلقائي' }, { status: 500 })
    }
}
