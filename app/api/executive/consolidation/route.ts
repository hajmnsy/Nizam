export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

interface EntityMetrics {
    id: number
    name: string
    code: string
    currency: string
    currencySymbol: string
    usdRate: number
    // P&L
    revenue: number
    cogs: number
    grossProfit: number
    grossMarginPct: number
    operatingExpenses: number
    maintenanceExpense: number
    depreciationExpense: number
    netProfit: number
    netMarginPct: number
    // Balance Sheet
    cashAndBanks: number
    accountsReceivable: number
    inventory: number
    fixedAssetsNet: number
    totalAssets: number
    totalLiabilities: number
    totalEquity: number
    // Controls
    totalDebit: number
    totalCredit: number
    isBalanced: boolean
    contractsValue: number
    // USD translated
    revenueUSD: number
    netProfitUSD: number
    totalAssetsUSD: number
    cashAndBanksUSD: number
}

function finalizeEntity(base: {
    id: number
    name: string
    code: string
    currency: string
    currencySymbol: string
    usdRate: number
    lines: Array<{ debit: number; credit: number; account: { code: string; type: string } }>
    contractsValue: number
}): EntityMetrics {
    let totalDebit = 0
    let totalCredit = 0
    let revenue = 0
    let cogs = 0
    let totalExpenses = 0
    let maintenanceExpense = 0
    let depreciationExpense = 0
    let cashAndBanks = 0
    let accountsReceivable = 0
    let inventory = 0
    let fixedAssetsNet = 0
    let totalAssets = 0
    let totalLiabilities = 0
    let baseEquity = 0

    for (const l of base.lines) {
        totalDebit += l.debit
        totalCredit += l.credit
        const netD = l.debit - l.credit
        const netC = l.credit - l.debit
        const { code, type } = l.account

        if (type === 'ASSET') totalAssets += netD
        else if (type === 'LIABILITY') totalLiabilities += netC
        else if (type === 'EQUITY') baseEquity += netC
        else if (type === 'REVENUE') revenue += netC
        else if (type === 'EXPENSE') {
            totalExpenses += netD
            if (code === '5100') cogs += netD
            if (code === '5245') maintenanceExpense += netD
            if (code === '5260') depreciationExpense += netD
        }

        if (code === '1110' || code.startsWith('112')) cashAndBanks += netD
        if (code === '1140') accountsReceivable += netD
        if (code === '1150') inventory += netD
        if (code === '1210' || code === '1290') fixedAssetsNet += netD
    }

    const grossProfit = revenue - cogs
    const operatingExpenses = totalExpenses - cogs
    const netProfit = revenue - totalExpenses
    const totalEquity = baseEquity + netProfit
    const grossMarginPct = revenue > 0 ? Math.round((grossProfit / revenue) * 1000) / 10 : 0
    const netMarginPct = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0
    const rate = base.usdRate > 0 ? base.usdRate : 1
    const toUsd = (v: number) => (base.currency === 'USD' ? Math.round(v) : Math.round(v / rate))

    return {
        id: base.id,
        name: base.name,
        code: base.code,
        currency: base.currency,
        currencySymbol: base.currencySymbol,
        usdRate: rate,
        revenue: Math.round(revenue),
        cogs: Math.round(cogs),
        grossProfit: Math.round(grossProfit),
        grossMarginPct,
        operatingExpenses: Math.round(operatingExpenses),
        maintenanceExpense: Math.round(maintenanceExpense),
        depreciationExpense: Math.round(depreciationExpense),
        netProfit: Math.round(netProfit),
        netMarginPct,
        cashAndBanks: Math.round(cashAndBanks),
        accountsReceivable: Math.round(accountsReceivable),
        inventory: Math.round(inventory),
        fixedAssetsNet: Math.round(fixedAssetsNet),
        totalAssets: Math.round(totalAssets),
        totalLiabilities: Math.round(totalLiabilities),
        totalEquity: Math.round(totalEquity),
        totalDebit: Math.round(totalDebit),
        totalCredit: Math.round(totalCredit),
        isBalanced: Math.abs(totalDebit - totalCredit) <= 1.5,
        contractsValue: Math.round(base.contractsValue),
        revenueUSD: toUsd(revenue),
        netProfitUSD: toUsd(netProfit),
        totalAssetsUSD: toUsd(totalAssets),
        cashAndBanksUSD: toUsd(cashAndBanks)
    }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض التوحيد المالي' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const requestedScope = String(searchParams.get('scope') || 'BRANCHES').toUpperCase()
        const scope: 'BRANCHES' | 'HOLDING' = requestedScope === 'HOLDING' && auth.isSuperAdmin ? 'HOLDING' : 'BRANCHES'

        let entities: EntityMetrics[] = []
        let reportingCurrency = auth.tenant.baseCurrency || 'SDG'
        let reportingSymbol = auth.tenant.baseCurrencySymbol || 'ج.س'
        let groupUsdRate = 1

        if (scope === 'HOLDING') {
            const [tenants, allGlLines, allSettings, allContracts] = await Promise.all([
                prisma.tenant.findMany({
                    where: { isActive: true },
                    include: { branches: { select: { id: true } } },
                    orderBy: { id: 'asc' }
                }),
                prisma.journalLine.findMany({
                    where: { entry: { status: 'POSTED' } },
                    select: { tenantId: true, debit: true, credit: true, account: { select: { code: true, type: true } } }
                }),
                prisma.setting.findMany({ where: { exchangeRate: { gt: 0 } }, select: { branchId: true, exchangeRate: true } }),
                prisma.projectContract.groupBy({
                    by: ['tenantId'],
                    where: { status: { not: 'CANCELLED' } },
                    _sum: { contractValue: true }
                })
            ])

            const rateByBranch = new Map<number, number>()
            for (const s of allSettings) rateByBranch.set(s.branchId, s.exchangeRate)
            const contractsByTenant = new Map<number, number>()
            for (const c of allContracts) contractsByTenant.set(c.tenantId, c._sum.contractValue || 0)

            entities = tenants.map(t => {
                const tRate = t.branches.map(b => rateByBranch.get(b.id) || 0).find(r => r > 0) || (t.baseCurrency === 'SDG' ? 2650 : 1)
                const lines = allGlLines.filter(l => l.tenantId === t.id)
                return finalizeEntity({
                    id: t.id,
                    name: t.name,
                    code: t.slug.toUpperCase().slice(0, 10),
                    currency: t.baseCurrency,
                    currencySymbol: t.baseCurrencySymbol,
                    usdRate: tRate,
                    lines,
                    contractsValue: contractsByTenant.get(t.id) || 0
                })
            })
            reportingCurrency = 'USD'
            reportingSymbol = '$'
            groupUsdRate = 1
        } else {
            const [branches, setting, glLines, contractsByBranch] = await Promise.all([
                prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
                prisma.setting.findFirst({ where: { branchId: { in: auth.tenantBranchIds }, exchangeRate: { gt: 0 } }, select: { exchangeRate: true } }),
                prisma.journalLine.findMany({
                    where: { tenantId: auth.tenantId, entry: { tenantId: auth.tenantId, status: 'POSTED' } },
                    select: { branchId: true, debit: true, credit: true, account: { select: { code: true, type: true } } }
                }),
                prisma.projectContract.groupBy({
                    by: ['branchId'],
                    where: { tenantId: auth.tenantId, status: { not: 'CANCELLED' } },
                    _sum: { contractValue: true }
                })
            ])

            groupUsdRate = setting?.exchangeRate && setting.exchangeRate > 0 ? setting.exchangeRate : 2650
            const contractMap = new Map<number, number>()
            for (const c of contractsByBranch) contractMap.set(c.branchId, c._sum.contractValue || 0)

            entities = branches.map(b => {
                const lines = glLines.filter(l => l.branchId === b.id)
                return finalizeEntity({
                    id: b.id,
                    name: b.name,
                    code: b.code,
                    currency: reportingCurrency,
                    currencySymbol: reportingSymbol,
                    usdRate: groupUsdRate,
                    lines,
                    contractsValue: contractMap.get(b.id) || 0
                })
            })
        }

        const sumField = (fn: (e: EntityMetrics) => number) => Math.round(entities.reduce((s, e) => s + fn(e), 0))
        const totalRevenue = sumField(e => e.revenue)
        const totalCogs = sumField(e => e.cogs)
        const totalGrossProfit = sumField(e => e.grossProfit)
        const totalOpEx = sumField(e => e.operatingExpenses)
        const totalMaint = sumField(e => e.maintenanceExpense)
        const totalDepr = sumField(e => e.depreciationExpense)
        const totalNetProfit = sumField(e => e.netProfit)
        const totalCashAndBanks = sumField(e => e.cashAndBanks)
        const totalAR = sumField(e => e.accountsReceivable)
        const totalInventory = sumField(e => e.inventory)
        const totalFixedAssetsNet = sumField(e => e.fixedAssetsNet)
        const totalAssets = sumField(e => e.totalAssets)
        const totalLiabilities = sumField(e => e.totalLiabilities)
        const totalEquity = sumField(e => e.totalEquity)
        const totalDebit = sumField(e => e.totalDebit)
        const totalCredit = sumField(e => e.totalCredit)
        const totalContractsValue = sumField(e => e.contractsValue)

        return NextResponse.json({
            generatedAt: new Date().toISOString(),
            scope,
            canViewHolding: auth.isSuperAdmin,
            groupName: scope === 'HOLDING' ? 'المجموعة القابضة الموحدة — جميع المنشآت' : auth.tenant.name,
            reportingCurrency,
            reportingSymbol,
            usdRate: groupUsdRate,
            entities,
            consolidated: {
                revenue: totalRevenue,
                cogs: totalCogs,
                grossProfit: totalGrossProfit,
                grossMarginPct: totalRevenue > 0 ? Math.round((totalGrossProfit / totalRevenue) * 1000) / 10 : 0,
                operatingExpenses: totalOpEx,
                maintenanceExpense: totalMaint,
                depreciationExpense: totalDepr,
                netProfit: totalNetProfit,
                netMarginPct: totalRevenue > 0 ? Math.round((totalNetProfit / totalRevenue) * 1000) / 10 : 0,
                cashAndBanks: totalCashAndBanks,
                accountsReceivable: totalAR,
                inventory: totalInventory,
                fixedAssetsNet: totalFixedAssetsNet,
                totalAssets,
                totalLiabilities,
                totalEquity,
                totalDebit,
                totalCredit,
                isBalanced: Math.abs(totalDebit - totalCredit) <= 1.5,
                contractsValue: totalContractsValue,
                revenueUSD: sumField(e => e.revenueUSD),
                netProfitUSD: sumField(e => e.netProfitUSD),
                totalAssetsUSD: sumField(e => e.totalAssetsUSD),
                cashAndBanksUSD: sumField(e => e.cashAndBanksUSD)
            }
        })
    } catch (error) {
        console.error('GET /api/executive/consolidation error:', error)
        return NextResponse.json({ error: 'تعذر إعداد القوائم المالية الموحدة' }, { status: 500 })
    }
}
