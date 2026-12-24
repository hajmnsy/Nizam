export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'

function round2(n: number) {
    return Math.round((Number(n) || 0) * 100) / 100
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (
            !auth ||
            (auth.role !== 'ADMIN' &&
                !hasPermission(auth, 'canViewAuditAndExecutive') &&
                !hasPermission(auth, 'canViewCostsAndProfit'))
        ) {
            return NextResponse.json({ error: 'غير مصرح بالوصول للقوائم المالية' }, { status: 403 })
        }

        await ensureChartOfAccounts()

        const { searchParams } = new URL(request.url)
        const branchIdParam = searchParams.get('branchId')
        const startDateParam = searchParams.get('startDate')
        const endDateParam = searchParams.get('endDate')
        const periodKey = searchParams.get('periodKey')
        const accountIdParam = searchParams.get('accountId')

        const entryWhere: any = {}
        if (branchIdParam && branchIdParam !== 'ALL') {
            const bId = parseInt(branchIdParam, 10)
            if (!isNaN(bId)) entryWhere.branchId = bId
        }
        if (periodKey && periodKey !== 'ALL') {
            entryWhere.periodKey = periodKey
        } else if (startDateParam || endDateParam) {
            entryWhere.entryDate = {}
            if (startDateParam) entryWhere.entryDate.gte = new Date(`${startDateParam}T00:00:00.000+02:00`)
            if (endDateParam) entryWhere.entryDate.lte = new Date(`${endDateParam}T23:59:59.999+02:00`)
        }

        // Single GL Account Drill-down Ledger (SAP FBL3N)
        if (accountIdParam) {
            const accId = parseInt(accountIdParam, 10)
            if (isNaN(accId)) {
                return NextResponse.json({ error: 'معرّف الحساب غير صالح' }, { status: 400 })
            }
            const [account, lines] = await Promise.all([
                prisma.glAccount.findUnique({ where: { id: accId } }),
                prisma.journalLine.findMany({
                    where: { accountId: accId, entry: entryWhere },
                    include: {
                        entry: {
                            select: {
                                id: true,
                                entryNumber: true,
                                entryDate: true,
                                periodKey: true,
                                sourceType: true,
                                sourceRef: true,
                                description: true,
                                status: true
                            }
                        },
                        branch: { select: { id: true, name: true } }
                    },
                    orderBy: [{ entry: { entryDate: 'asc' } }, { id: 'asc' }]
                })
            ])
            if (!account) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 })

            let running = 0
            const ledger = lines.map(l => {
                running =
                    account.normalSide === 'DEBIT'
                        ? round2(running + l.debit - l.credit)
                        : round2(running + l.credit - l.debit)
                return {
                    id: l.id,
                    entryId: l.entry.id,
                    entryNumber: l.entry.entryNumber,
                    entryDate: l.entry.entryDate,
                    periodKey: l.entry.periodKey,
                    sourceType: l.entry.sourceType,
                    sourceRef: l.entry.sourceRef,
                    description: l.memo || l.entry.description,
                    branchName: l.branch?.name || '-',
                    partyName: l.partyName || null,
                    debit: l.debit,
                    credit: l.credit,
                    runningBalance: running
                }
            })

            return NextResponse.json({
                account,
                ledger,
                closingBalance: running,
                totalDebit: round2(lines.reduce((s, l) => s + l.debit, 0)),
                totalCredit: round2(lines.reduce((s, l) => s + l.credit, 0))
            })
        }

        const [accounts, branches, linesByAccount, linesByBranchAndAccount, totalEntriesCount] = await Promise.all([
            prisma.glAccount.findMany({ orderBy: { code: 'asc' } }),
            prisma.branch.findMany({ orderBy: { id: 'asc' }, select: { id: true, name: true, code: true } }),
            prisma.journalLine.groupBy({
                by: ['accountId'],
                where: { entry: entryWhere },
                _sum: { debit: true, credit: true },
                _count: { id: true }
            }),
            prisma.journalLine.groupBy({
                by: ['branchId', 'accountId'],
                where: { entry: entryWhere },
                _sum: { debit: true, credit: true }
            }),
            prisma.journalEntry.count({ where: entryWhere })
        ])

        const accById = new Map(accounts.map(a => [a.id, a]))
        const aggMap = new Map(
            linesByAccount.map(r => [
                r.accountId,
                {
                    debit: round2(r._sum.debit || 0),
                    credit: round2(r._sum.credit || 0),
                    lineCount: r._count.id
                }
            ])
        )

        // 1. Trial Balance (ميزان المراجعة)
        const trialBalance = accounts
            .map(acc => {
                const agg = aggMap.get(acc.id) || { debit: 0, credit: 0, lineCount: 0 }
                const netDebit = agg.debit > agg.credit ? round2(agg.debit - agg.credit) : 0
                const netCredit = agg.credit > agg.debit ? round2(agg.credit - agg.debit) : 0
                const signedBalance =
                    acc.normalSide === 'DEBIT'
                        ? round2(agg.debit - agg.credit)
                        : round2(agg.credit - agg.debit)

                return {
                    id: acc.id,
                    code: acc.code,
                    name: acc.name,
                    nameEn: acc.nameEn,
                    type: acc.type,
                    subType: acc.subType,
                    normalSide: acc.normalSide,
                    totalDebit: agg.debit,
                    totalCredit: agg.credit,
                    closingDebit: netDebit,
                    closingCredit: netCredit,
                    balance: signedBalance,
                    lineCount: agg.lineCount
                }
            })
            .filter(row => row.totalDebit > 0 || row.totalCredit > 0)

        const tbTotals = {
            totalDebit: round2(trialBalance.reduce((s, r) => s + r.totalDebit, 0)),
            totalCredit: round2(trialBalance.reduce((s, r) => s + r.totalCredit, 0)),
            closingDebit: round2(trialBalance.reduce((s, r) => s + r.closingDebit, 0)),
            closingCredit: round2(trialBalance.reduce((s, r) => s + r.closingCredit, 0)),
            isBalanced: true
        }
        tbTotals.isBalanced =
            Math.abs(tbTotals.totalDebit - tbTotals.totalCredit) <= 1 &&
            Math.abs(tbTotals.closingDebit - tbTotals.closingCredit) <= 1

        // 2. Income Statement (قائمة الدخل - P&L)
        const revenueRows = trialBalance.filter(r => r.type === 'REVENUE')
        const cogsRows = trialBalance.filter(r => r.type === 'EXPENSE' && r.subType === 'COGS')
        const opexRows = trialBalance.filter(r => r.type === 'EXPENSE' && r.subType !== 'COGS')

        const grossSalesRevenue = round2(
            revenueRows
                .filter(r => r.subType === 'SALES_REVENUE')
                .reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0)
        )
        const salesReturns = round2(
            revenueRows
                .filter(r => r.subType === 'SALES_RETURN')
                .reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0)
        )
        const otherRevenue = round2(
            revenueRows
                .filter(r => r.subType !== 'SALES_REVENUE' && r.subType !== 'SALES_RETURN')
                .reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0)
        )
        const netRevenue = round2(grossSalesRevenue - salesReturns + otherRevenue)
        const totalCOGS = round2(cogsRows.reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0))
        const grossProfit = round2(netRevenue - totalCOGS)
        const totalOpex = round2(opexRows.reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0))
        const netIncome = round2(grossProfit - totalOpex)

        // 3. Balance Sheet (الميزانية العمومية)
        const assetRows = trialBalance.filter(r => r.type === 'ASSET')
        const liabilityRows = trialBalance.filter(r => r.type === 'LIABILITY')
        const equityRows = trialBalance.filter(r => r.type === 'EQUITY')

        const totalAssets = round2(assetRows.reduce((s, r) => s + (r.totalDebit - r.totalCredit), 0))
        const totalLiabilities = round2(liabilityRows.reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0))
        const recordedEquity = round2(equityRows.reduce((s, r) => s + (r.totalCredit - r.totalDebit), 0))
        const totalEquityWithCurrentEarnings = round2(recordedEquity + netIncome)
        const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquityWithCurrentEarnings)
        const balanceSheetBalanced = Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 1

        // 4. Branch Cost Centers / Profit Centers (SAP CO)
        const costCenterMap = new Map<
            number,
            {
                branchId: number
                branchName: string
                revenue: number
                returns: number
                otherRevenue: number
                cogs: number
                payroll: number
                logistics: number
                otherOpex: number
                netProfit: number
                cashBalance: number
                bankBalance: number
            }
        >()
        for (const b of branches) {
            costCenterMap.set(b.id, {
                branchId: b.id,
                branchName: b.name,
                revenue: 0,
                returns: 0,
                otherRevenue: 0,
                cogs: 0,
                payroll: 0,
                logistics: 0,
                otherOpex: 0,
                netProfit: 0,
                cashBalance: 0,
                bankBalance: 0
            })
        }

        for (const row of linesByBranchAndAccount) {
            const acc = accById.get(row.accountId)
            const cc = costCenterMap.get(row.branchId)
            if (!acc || !cc) continue
            const dr = round2(row._sum.debit || 0)
            const cr = round2(row._sum.credit || 0)
            if (acc.subType === 'SALES_REVENUE') cc.revenue = round2(cc.revenue + (cr - dr))
            else if (acc.subType === 'SALES_RETURN') cc.returns = round2(cc.returns + (dr - cr))
            else if (acc.type === 'REVENUE') cc.otherRevenue = round2(cc.otherRevenue + (cr - dr))
            else if (acc.subType === 'COGS') cc.cogs = round2(cc.cogs + (dr - cr))
            else if (acc.subType === 'PAYROLL') cc.payroll = round2(cc.payroll + (dr - cr))
            else if (acc.subType === 'LOGISTICS') cc.logistics = round2(cc.logistics + (dr - cr))
            else if (acc.type === 'EXPENSE') cc.otherOpex = round2(cc.otherOpex + (dr - cr))
            else if (acc.subType === 'CASH') cc.cashBalance = round2(cc.cashBalance + (dr - cr))
            else if (acc.subType === 'BANK') cc.bankBalance = round2(cc.bankBalance + (dr - cr))
        }

        const costCenters = Array.from(costCenterMap.values()).map(cc => {
            const netRev = round2(cc.revenue - cc.returns + cc.otherRevenue)
            const totalExp = round2(cc.cogs + cc.payroll + cc.logistics + cc.otherOpex)
            const netProfit = round2(netRev - totalExp)
            return {
                ...cc,
                netRevenue: netRev,
                totalExpenses: round2(cc.payroll + cc.logistics + cc.otherOpex),
                grossProfit: round2(netRev - cc.cogs),
                netProfit,
                marginPct: netRev > 0 ? round2((netProfit / netRev) * 100) : 0
            }
        })

        return NextResponse.json({
            totalEntriesCount,
            branches,
            trialBalance,
            tbTotals,
            incomeStatement: {
                grossSalesRevenue,
                salesReturns,
                otherRevenue,
                netRevenue,
                totalCOGS,
                grossProfit,
                grossMarginPct: netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0,
                totalOpex,
                netIncome,
                netMarginPct: netRevenue > 0 ? round2((netIncome / netRevenue) * 100) : 0,
                revenueRows,
                cogsRows,
                opexRows
            },
            balanceSheet: {
                assetRows,
                liabilityRows,
                equityRows,
                totalAssets,
                totalLiabilities,
                recordedEquity,
                currentPeriodEarnings: netIncome,
                totalEquity: totalEquityWithCurrentEarnings,
                totalLiabilitiesAndEquity,
                isBalanced: balanceSheetBalanced
            },
            costCenters
        })
    } catch (error: any) {
        console.error('Accounting reports GET error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إعداد القوائم المالية' }, { status: 500 })
    }
}
