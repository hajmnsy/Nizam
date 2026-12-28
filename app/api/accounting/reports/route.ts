export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const periodKey = searchParams.get('periodKey')
        const accountIdParam = searchParams.get('accountId')
        const accountCodeParam = searchParams.get('accountCode')

        const parsedBranch =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const lineWhere: any = {
            tenantId: auth.tenantId,
            entry: {
                tenantId: auth.tenantId,
                status: 'POSTED',
                ...(periodKey && periodKey !== 'ALL' ? { periodKey } : {})
            },
            ...(parsedBranch ? { branchId: parsedBranch } : {})
        }

        // Single GL Account Drill-down (SAP FBL3N — accepts accountId or accountCode)
        if (accountIdParam || accountCodeParam) {
            const acc = accountIdParam
                ? await prisma.glAccount.findFirst({ where: { id: parseInt(accountIdParam, 10), tenantId: auth.tenantId } })
                : await prisma.glAccount.findUnique({ where: { tenantId_code: { tenantId: auth.tenantId, code: String(accountCodeParam) } } })
            if (!acc) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 })

            const rawLines = await prisma.journalLine.findMany({
                where: { ...lineWhere, accountId: acc.id },
                include: {
                    entry: { select: { entryNumber: true, entryDate: true, sourceType: true, sourceRef: true, description: true } },
                    branch: { select: { name: true } }
                },
                orderBy: [{ entry: { entryDate: 'asc' } }, { id: 'asc' }]
            })

            let running = 0
            let totalDebit = 0
            let totalCredit = 0
            const ledger = rawLines.map(l => {
                totalDebit += l.debit
                totalCredit += l.credit
                running += acc.normalSide === 'DEBIT' ? l.debit - l.credit : l.credit - l.debit
                return {
                    id: l.id,
                    entryNumber: l.entry.entryNumber,
                    entryDate: l.entry.entryDate,
                    sourceType: l.entry.sourceType,
                    sourceRef: l.entry.sourceRef,
                    description: l.memo || l.entry.description,
                    memo: l.memo || l.entry.description,
                    branchName: l.branch?.name || '',
                    debit: Math.round(l.debit),
                    credit: Math.round(l.credit),
                    runningBalance: Math.round(running)
                }
            })

            return NextResponse.json({
                account: acc,
                ledger,
                totalDebit: Math.round(totalDebit),
                totalCredit: Math.round(totalCredit),
                closingBalance: Math.round(running)
            })
        }

        const [accounts, lines, branches, totalEntriesCount] = await Promise.all([
            prisma.glAccount.findMany({ where: { tenantId: auth.tenantId }, orderBy: { code: 'asc' } }),
            prisma.journalLine.findMany({
                where: lineWhere,
                select: { accountId: true, branchId: true, debit: true, credit: true }
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' }, select: { id: true, name: true, code: true } }),
            prisma.journalEntry.count({
                where: {
                    tenantId: auth.tenantId,
                    status: 'POSTED',
                    ...(periodKey && periodKey !== 'ALL' ? { periodKey } : {}),
                    ...(parsedBranch ? { branchId: parsedBranch } : {})
                }
            })
        ])

        const totalsByAcc = new Map<number, { debit: number; credit: number; count: number }>()
        for (const l of lines) {
            const c = totalsByAcc.get(l.accountId) || { debit: 0, credit: 0, count: 0 }
            c.debit += l.debit
            c.credit += l.credit
            c.count += 1
            totalsByAcc.set(l.accountId, c)
        }

        const allRows = accounts.map(acc => {
            const t = totalsByAcc.get(acc.id) || { debit: 0, credit: 0, count: 0 }
            const diff = t.debit - t.credit
            const closingDebit = diff > 0 ? Math.round(diff) : 0
            const closingCredit = diff < 0 ? Math.round(-diff) : 0
            const netBalance = acc.normalSide === 'DEBIT' ? Math.round(t.debit - t.credit) : Math.round(t.credit - t.debit)
            return {
                id: acc.id,
                code: acc.code,
                name: acc.name,
                nameEn: acc.nameEn,
                type: acc.type,
                subType: acc.subType,
                normalSide: acc.normalSide,
                totalDebit: Math.round(t.debit),
                totalCredit: Math.round(t.credit),
                closingDebit,
                closingCredit,
                netBalance,
                lineCount: t.count
            }
        })

        const trialBalance = allRows.filter(r => r.lineCount > 0 || r.totalDebit > 0 || r.totalCredit > 0)
        const tbTotalDebit = trialBalance.reduce((s, r) => s + r.totalDebit, 0)
        const tbTotalCredit = trialBalance.reduce((s, r) => s + r.totalCredit, 0)
        const tbClosingDebit = trialBalance.reduce((s, r) => s + r.closingDebit, 0)
        const tbClosingCredit = trialBalance.reduce((s, r) => s + r.closingCredit, 0)

        const byCode = new Map(allRows.map(r => [r.code, r]))
        const grossSalesRevenue = Math.max(0, (byCode.get('4100')?.totalCredit || 0) - (byCode.get('4100')?.totalDebit || 0))
        const salesReturns = Math.max(0, (byCode.get('4110')?.totalDebit || 0) - (byCode.get('4110')?.totalCredit || 0))
        const otherRevenue = allRows
            .filter(r => r.type === 'REVENUE' && r.code !== '4100' && r.code !== '4110')
            .reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0)
        const netRevenue = Math.round(grossSalesRevenue - salesReturns + otherRevenue)
        const totalCOGS = Math.round((byCode.get('5100')?.totalDebit || 0) - (byCode.get('5100')?.totalCredit || 0))
        const grossProfit = Math.round(netRevenue - totalCOGS)
        const grossMarginPct = netRevenue > 0 ? Number(((grossProfit / netRevenue) * 100).toFixed(1)) : 0
        const opexRows = trialBalance.filter(r => r.type === 'EXPENSE' && r.code !== '5100')
        const totalOpex = Math.round(opexRows.reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0))
        const netIncome = Math.round(grossProfit - totalOpex)
        const netMarginPct = netRevenue > 0 ? Number(((netIncome / netRevenue) * 100).toFixed(1)) : 0

        const assetRows = trialBalance.filter(r => r.type === 'ASSET')
        const liabilityRows = trialBalance.filter(r => r.type === 'LIABILITY')
        const equityRows = trialBalance.filter(r => r.type === 'EQUITY')
        const totalAssets = Math.round(assetRows.reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0))
        const totalLiabilities = Math.round(liabilityRows.reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0))
        const baseEquity = Math.round(equityRows.reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0))
        const totalEquity = Math.round(baseEquity + netIncome)
        const totalLiabilitiesAndEquity = Math.round(totalLiabilities + totalEquity)

        // IFRS IAS 7 Indirect Cash Flow Statement (Reconciles 100% with GL Cash & Banks 1110 + 112x)
        const closingCashAndBanks = Math.round(
            assetRows
                .filter(r => r.code === '1110' || r.code.startsWith('112'))
                .reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0)
        )
        const fixedAssetsGross = Math.round((byCode.get('1210')?.totalDebit || 0) - (byCode.get('1210')?.totalCredit || 0))
        const accumDepAddBack = Math.round((byCode.get('1290')?.totalCredit || 0) - (byCode.get('1290')?.totalDebit || 0))
        const receivablesChange = Math.round(
            assetRows
                .filter(r => r.code === '1130' || r.code === '1140')
                .reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0)
        )
        const inventoryChange = Math.round((byCode.get('1150')?.totalDebit || 0) - (byCode.get('1150')?.totalCredit || 0))
        const otherOperatingAssetsChange = Math.round(
            assetRows
                .filter(r => !['1110', '1130', '1140', '1150', '1210', '1290'].includes(r.code) && !r.code.startsWith('112'))
                .reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0)
        )
        const operatingLiabilitiesChange = totalLiabilities

        const netOperatingCash = Math.round(
            netIncome + accumDepAddBack - receivablesChange - inventoryChange - otherOperatingAssetsChange + operatingLiabilitiesChange
        )
        const netInvestingCash = -fixedAssetsGross
        const netFinancingCash = baseEquity
        const netChangeInCash = Math.round(netOperatingCash + netInvestingCash + netFinancingCash)
        const cashFlowVariance = Math.round(netChangeInCash - closingCashAndBanks)

        // 6 Executive CFO Financial Ratios
        const currentAssets = Math.round(
            assetRows.filter(r => r.code.startsWith('11')).reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0)
        )
        const currentLiabilities = Math.round(
            liabilityRows.filter(r => r.code.startsWith('21')).reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0)
        )
        const arBalance = Math.max(0, Math.round((byCode.get('1140')?.totalDebit || 0) - (byCode.get('1140')?.totalCredit || 0)))

        const financialRatios = {
            currentRatio: currentLiabilities > 0 ? Number((currentAssets / currentLiabilities).toFixed(2)) : currentAssets > 0 ? 99 : 0,
            roaPct: totalAssets > 0 ? Number(((netIncome / totalAssets) * 100).toFixed(1)) : 0,
            roePct: totalEquity > 0 ? Number(((netIncome / totalEquity) * 100).toFixed(1)) : 0,
            grossMarginPct,
            netMarginPct,
            debtToEquityPct: totalEquity > 0 ? Number(((totalLiabilities / totalEquity) * 100).toFixed(1)) : 0,
            dsoDays: netRevenue > 0 ? Math.round((arBalance / netRevenue) * 30) : 0,
            workingCapital: Math.round(currentAssets - currentLiabilities)
        }

        const accById = new Map(accounts.map(a => [a.id, a]))
        const costCenters = branches.map(b => {
            let rev = 0, cogs = 0, payroll = 0, logistics = 0, otherOpex = 0
            for (const l of lines) {
                if (l.branchId !== b.id) continue
                const acc = accById.get(l.accountId)
                if (!acc) continue
                if (acc.type === 'REVENUE') rev += l.credit - l.debit
                else if (acc.code === '5100') cogs += l.debit - l.credit
                else if (acc.code === '5210') payroll += l.debit - l.credit
                else if (acc.code === '5220') logistics += l.debit - l.credit
                else if (acc.type === 'EXPENSE') otherOpex += l.debit - l.credit
            }
            const netRev = Math.round(rev)
            const gp = Math.round(rev - cogs)
            const np = Math.round(gp - payroll - logistics - otherOpex)
            const marginPct = netRev > 0 ? Number(((np / netRev) * 100).toFixed(1)) : 0
            return {
                branchId: b.id,
                branchName: b.name,
                netRevenue: netRev,
                cogs: Math.round(cogs),
                grossProfit: gp,
                payroll: Math.round(payroll),
                logistics: Math.round(logistics),
                otherOpex: Math.round(otherOpex),
                netProfit: np,
                marginPct
            }
        })

        return NextResponse.json({
            totalEntriesCount,
            trialBalance,
            tbTotals: {
                totalDebit: tbTotalDebit,
                totalCredit: tbTotalCredit,
                closingDebit: tbClosingDebit,
                closingCredit: tbClosingCredit,
                isBalanced: Math.abs(tbTotalDebit - tbTotalCredit) <= 2
            },
            incomeStatement: {
                grossSalesRevenue: Math.round(grossSalesRevenue),
                salesReturns: Math.round(salesReturns),
                otherRevenue: Math.round(otherRevenue),
                netRevenue,
                totalCOGS,
                grossProfit,
                grossMarginPct,
                opexRows,
                totalOpex,
                netIncome,
                netMarginPct
            },
            balanceSheet: {
                assetRows,
                liabilityRows,
                equityRows,
                totalAssets,
                totalLiabilities,
                currentPeriodEarnings: netIncome,
                totalLiabilitiesAndEquity,
                isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 5
            },
            cashFlowStatement: {
                operating: {
                    netIncome,
                    depreciationAddBack: accumDepAddBack,
                    receivablesEffect: -receivablesChange,
                    inventoryEffect: -inventoryChange,
                    otherOperatingAssetsEffect: -otherOperatingAssetsChange,
                    liabilitiesEffect: operatingLiabilitiesChange,
                    netOperatingCash
                },
                investing: {
                    fixedAssetsAcquisitions: -fixedAssetsGross,
                    netInvestingCash
                },
                financing: {
                    capitalAndEquityInflows: baseEquity,
                    netFinancingCash
                },
                netChangeInCash,
                closingCashAndBanks,
                variance: cashFlowVariance,
                isReconciled: Math.abs(cashFlowVariance) <= 5
            },
            financialRatios,
            costCenters,
            branches
        })
    } catch (error) {
        console.error('Error building accounting reports:', error)
        return NextResponse.json({ error: 'تعذر إنشاء التقارير المحاسبية' }, { status: 500 })
    }
}
