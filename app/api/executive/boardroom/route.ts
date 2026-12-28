export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { toPeriodKey, formatArabicPeriodLabel } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض ملف مجلس الإدارة التنفيذي' }, { status: 403 })
        }

        const tenantId = auth.tenantId
        const branchIds = auth.tenantBranchIds
        const now = new Date()
        const periodKey = toPeriodKey(now)

        const [
            tenantRow,
            branches,
            glLines,
            periodGlLines,
            budgets,
            assets,
            maintOrders,
            prodOrders,
            qcRows,
            crmLeads,
            contracts,
            openRfqsCount,
            suppliersCount,
            products,
            salesByBranch,
            employeesCount,
            usersCount,
            auditCount,
            pendingApprovalsCount
        ] = await Promise.all([
            prisma.tenant.findUnique({
                where: { id: tenantId },
                select: { id: true, name: true, tagline: true, logoUrl: true, taxNumber: true, phone: true, address: true, baseCurrency: true, baseCurrencySymbol: true, plan: true }
            }),
            prisma.branch.findMany({ where: { tenantId }, orderBy: { id: 'asc' }, select: { id: true, name: true, code: true } }),
            prisma.journalLine.findMany({
                where: { tenantId, entry: { tenantId, status: 'POSTED' } },
                select: { debit: true, credit: true, branchId: true, account: { select: { code: true, type: true, subType: true, normalSide: true } } }
            }),
            prisma.journalLine.findMany({
                where: { tenantId, entry: { tenantId, status: 'POSTED', periodKey } },
                select: { debit: true, credit: true, branchId: true, account: { select: { code: true } } }
            }),
            prisma.budgetItem.findMany({ where: { tenantId, periodKey, budgetType: 'EXPENSE' } }),
            prisma.fixedAsset.findMany({ where: { tenantId, status: { not: 'DISPOSED' } } }),
            prisma.maintenanceOrder.findMany({ where: { tenantId } }),
            prisma.productionOrder.findMany({ where: { tenantId } }),
            prisma.qualityInspection.findMany({ where: { tenantId } }),
            prisma.crmLead.findMany({ where: { tenantId } }),
            prisma.projectContract.findMany({ where: { tenantId, status: { not: 'CANCELLED' } } }),
            prisma.supplierRfq.count({ where: { tenantId, status: 'OPEN' } }),
            prisma.supplier.count({ where: { branchId: { in: branchIds } } }),
            prisma.product.findMany({ where: { branchId: { in: branchIds } }, select: { id: true, branchId: true, quantity: true, minStock: true, price: true } }),
            prisma.sale.groupBy({
                by: ['branchId'],
                where: { branchId: { in: branchIds }, status: { not: 'QUOTATION' } },
                _count: { id: true },
                _sum: { total: true, paidAmount: true, remainingAmount: true }
            }),
            prisma.employee.count({ where: { branchId: { in: branchIds }, isActive: true } }),
            prisma.user.count({ where: { tenantId, role: { not: 'SUPER_ADMIN' } } }),
            prisma.auditLog.count({ where: { branchId: { in: branchIds } } }),
            prisma.approvalRequest.count({ where: { tenantId, status: 'PENDING' } })
        ])

        // 1. Financial Statements from Universal GL
        let totalDebit = 0
        let totalCredit = 0
        let totalAssets = 0
        let totalLiabilities = 0
        let totalEquity = 0
        let totalRevenue = 0
        let totalCogs = 0
        let totalExpenses = 0
        let cashAndBanks = 0
        let accountsReceivable = 0
        let accountsPayable = 0

        for (const l of glLines) {
            totalDebit += l.debit
            totalCredit += l.credit
            const netDebit = l.debit - l.credit
            const netCredit = l.credit - l.debit
            const { code, type } = l.account

            if (type === 'ASSET') totalAssets += netDebit
            else if (type === 'LIABILITY') totalLiabilities += netCredit
            else if (type === 'EQUITY') totalEquity += netCredit
            else if (type === 'REVENUE') totalRevenue += netCredit
            else if (type === 'EXPENSE') {
                totalExpenses += netDebit
                if (code === '5100') totalCogs += netDebit
            }

            if (code === '1110' || code.startsWith('112')) cashAndBanks += netDebit
            if (code === '1140') accountsReceivable += netDebit
            if (code === '2110') accountsPayable += netCredit
        }

        const grossProfit = totalRevenue - totalCogs
        const operatingExpenses = totalExpenses - totalCogs
        const netProfit = totalRevenue - totalExpenses
        const grossMarginPct = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 1000) / 10 : 0
        const netMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0
        const isBalanced = Math.abs(totalDebit - totalCredit) <= 1

        // 2. Budgets (CO-OM)
        const periodActualByCode = new Map<string, number>()
        for (const l of periodGlLines) {
            periodActualByCode.set(l.account.code, (periodActualByCode.get(l.account.code) || 0) + (l.debit - l.credit))
        }
        let budgetPlannedTotal = 0
        let budgetActualTotal = 0
        let budgetOverruns = 0
        for (const b of budgets) {
            const act = Math.max(0, Math.round(periodActualByCode.get(b.accountCode) || 0))
            budgetPlannedTotal += b.plannedAmount
            budgetActualTotal += act
            if (b.plannedAmount > 0 && act > b.plannedAmount) budgetOverruns++
        }

        // 3. Assets & PM
        const assetsGrossCost = Math.round(assets.reduce((s, a) => s + a.purchaseCost, 0))
        const assetsAccumDep = Math.round(assets.reduce((s, a) => s + a.accumulatedDepreciation, 0))
        const assetsNbv = Math.round(assets.reduce((s, a) => s + a.netBookValue, 0))
        const pmCompleted = maintOrders.filter(m => m.status === 'COMPLETED')
        const pmTotalCost = Math.round(pmCompleted.reduce((s, m) => s + m.totalCost, 0))
        const pmDowntime = Math.round(maintOrders.reduce((s, m) => s + m.downtimeHours, 0) * 10) / 10

        // 4. Manufacturing & QM
        const ppCompleted = prodOrders.filter(p => p.status === 'COMPLETED')
        const ppUnitsProduced = ppCompleted.reduce((s, p) => s + p.producedQuantity, 0)
        const finalizedQc = qcRows.filter(q => q.decision !== 'PENDING')
        const passedQc = finalizedQc.filter(q => q.decision === 'PASSED' || q.decision === 'CONDITIONAL')
        const qcPassRate = finalizedQc.length > 0 ? Math.round((passedQc.length / finalizedQc.length) * 1000) / 10 : 100

        // 5. CRM & PS Contracts
        const openDeals = crmLeads.filter(l => !['WON', 'LOST'].includes(l.stage))
        const crmOpenValue = Math.round(openDeals.reduce((s, l) => s + l.expectedValue, 0))
        const crmWeightedValue = Math.round(openDeals.reduce((s, l) => s + (l.expectedValue * (l.probability || 0)) / 100, 0))
        const psTotalValue = Math.round(contracts.reduce((s, c) => s + c.contractValue, 0))
        const psCollected = Math.round(contracts.reduce((s, c) => s + c.collectedAmount, 0))
        const psAvgProgress = contracts.length > 0
            ? Math.round((contracts.reduce((s, c) => s + c.progressPct, 0) / contracts.length) * 10) / 10
            : 0

        // 6. Branch comparison table
        const salesMap = new Map<number, (typeof salesByBranch)[number]>()
        for (const row of salesByBranch) salesMap.set(row.branchId, row)

        const branchComparison = branches.map(b => {
            const s = salesMap.get(b.id)
            const bProds = products.filter(p => p.branchId === b.id)
            const invValue = Math.round(bProds.reduce((acc, p) => acc + p.quantity * p.price, 0))
            const lowStock = bProds.filter(p => p.minStock > 0 && p.quantity <= p.minStock).length
            return {
                branchId: b.id,
                branchName: b.name,
                code: b.code,
                invoicesCount: s?._count.id || 0,
                salesTotal: Math.round(s?._sum.total || 0),
                collectedTotal: Math.round(s?._sum.paidAmount || 0),
                receivablesTotal: Math.round(s?._sum.remainingAmount || 0),
                skuCount: bProds.length,
                lowStockCount: lowStock,
                inventoryRetailValue: invValue
            }
        })

        // 7. Executive Highlights & Recommendations
        const executiveInsights: Array<{ level: 'POSITIVE' | 'WARNING' | 'CRITICAL'; title: string; detail: string }> = []
        if (isBalanced) {
            executiveInsights.push({
                level: 'POSITIVE',
                title: 'التوازن المحاسبي الكامل في دفتر الأستاذ العام',
                detail: `ميزان المراجعة متطابق بنسبة 100% بإجمالي حركة ${Math.round(totalDebit).toLocaleString('en-US')} ${tenantRow?.baseCurrencySymbol || 'ج.س'} وهامش ربح صافي ${netMarginPct}%.`
            })
        }
        if (budgetOverruns > 0) {
            executiveInsights.push({
                level: 'CRITICAL',
                title: `تجاوز سقف الموازنة في ${budgetOverruns} بند مصروفات (${periodKey})`,
                detail: 'يوصى بمراجعة بنود اللوجستيات والمنصرفات التشغيلية في وحدة الموازنات (CO-OM) قبل نهاية الفترة.'
            })
        }
        if (pendingApprovalsCount > 0) {
            executiveInsights.push({
                level: 'WARNING',
                title: `${pendingApprovalsCount} طلبات اعتماد ائتمان/تسعير بانتظار قرار الإدارة`,
                detail: 'يرجى البت في الطلبات المعلقة بمركز الاعتمادات (FD32) لتسريع دورة التحصيل.'
            })
        }
        const lowStockTotal = products.filter(p => p.minStock > 0 && p.quantity <= p.minStock).length
        if (lowStockTotal > 0) {
            executiveInsights.push({
                level: 'WARNING',
                title: `${lowStockTotal} أصناف مخزنية وصلت للحد الأدنى لإعادة الطلب (MRP)`,
                detail: 'يوصى بطرح عروض أسعار جديدة للموردين (RFQ) لتغطية الطلب دون انقطاع.'
            })
        }
        if (contracts.length > 0) {
            executiveInsights.push({
                level: 'POSITIVE',
                title: `محفظة عقود توريد ومشاريع نشطة بقيمة ${psTotalValue.toLocaleString('en-US')} ${tenantRow?.baseCurrencySymbol || 'ج.س'}`,
                detail: `متوسط الإنجاز ${psAvgProgress}% وتم تحصيل ${psCollected.toLocaleString('en-US')} (${psTotalValue > 0 ? Math.round((psCollected / psTotalValue) * 100) : 0}%) حتى تاريخه.`
            })
        }

        return NextResponse.json({
            generatedAt: now.toISOString(),
            periodKey,
            periodLabel: formatArabicPeriodLabel(periodKey),
            tenant: tenantRow,
            finance: {
                isBalanced,
                trialBalanceTotal: Math.round(totalDebit),
                totalAssets: Math.round(totalAssets),
                totalLiabilities: Math.round(totalLiabilities),
                totalEquity: Math.round(totalEquity + netProfit),
                totalRevenue: Math.round(totalRevenue),
                totalCogs: Math.round(totalCogs),
                grossProfit: Math.round(grossProfit),
                grossMarginPct,
                operatingExpenses: Math.round(operatingExpenses),
                netProfit: Math.round(netProfit),
                netMarginPct,
                cashAndBanks: Math.round(cashAndBanks),
                accountsReceivable: Math.round(accountsReceivable),
                accountsPayable: Math.round(accountsPayable)
            },
            budgets: {
                itemsCount: budgets.length,
                plannedTotal: Math.round(budgetPlannedTotal),
                actualTotal: Math.round(budgetActualTotal),
                overrunsCount: budgetOverruns
            },
            assetsAndPm: {
                assetsCount: assets.length,
                grossCost: assetsGrossCost,
                accumulatedDepreciation: assetsAccumDep,
                netBookValue: assetsNbv,
                pmTotalOrders: maintOrders.length,
                pmCompletedCount: pmCompleted.length,
                pmTotalCost,
                pmDowntimeHours: pmDowntime
            },
            manufacturingAndQm: {
                totalOrders: prodOrders.length,
                completedOrders: ppCompleted.length,
                unitsProduced: ppUnitsProduced,
                qcInspectionsCount: qcRows.length,
                qcPassRatePct: qcPassRate
            },
            commercialAndPs: {
                crmOpenDealsCount: openDeals.length,
                crmOpenPipelineValue: crmOpenValue,
                crmWeightedForecast: crmWeightedValue,
                contractsCount: contracts.length,
                activeContractsCount: contracts.filter(c => c.status === 'ACTIVE').length,
                contractsTotalValue: psTotalValue,
                contractsCollectedAmount: psCollected,
                contractsAvgProgressPct: psAvgProgress
            },
            supplyAndGovernance: {
                openRfqsCount,
                suppliersCount,
                skuCount: products.length,
                lowStockCount: lowStockTotal,
                activeEmployeesCount: employeesCount,
                rbacUsersCount: usersCount,
                auditLogsCount: auditCount,
                pendingApprovalsCount
            },
            branchComparison,
            executiveInsights
        })
    } catch (error) {
        console.error('GET /api/executive/boardroom error:', error)
        return NextResponse.json({ error: 'تعذر تجهيز ملف مجلس الإدارة التنفيذي' }, { status: 500 })
    }
}
