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
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const periodKey = searchParams.get('periodKey')
        const accountCode = searchParams.get('accountCode')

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

        // Single GL Account Drill-down (SAP FBL3N)
        if (accountCode) {
            const acc = await prisma.glAccount.findUnique({
                where: { tenantId_code: { tenantId: auth.tenantId, code: accountCode } }
            })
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
            const ledger = rawLines.map(l => {
                running += acc.normalSide === 'DEBIT' ? l.debit - l.credit : l.credit - l.debit
                return {
                    id: l.id,
                    entryNumber: l.entry.entryNumber,
                    entryDate: l.entry.entryDate,
                    sourceType: l.entry.sourceType,
                    sourceRef: l.entry.sourceRef,
                    memo: l.memo || l.entry.description,
                    branchName: l.branch?.name || '',
                    debit: l.debit,
                    credit: l.credit,
                    runningBalance: Math.round(running)
                }
            })

            return NextResponse.json({ account: acc, ledger, closingBalance: Math.round(running) })
        }

        const [accounts, lines, branches] = await Promise.all([
            prisma.glAccount.findMany({ where: { tenantId: auth.tenantId }, orderBy: { code: 'asc' } }),
            prisma.journalLine.findMany({
                where: lineWhere,
                select: { accountId: true, branchId: true, debit: true, credit: true }
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' }, select: { id: true, name: true, code: true } })
        ])

        const totalsByAcc = new Map<number, { debit: number; credit: number; count: number }>()
        for (const l of lines) {
            const c = totalsByAcc.get(l.accountId) || { debit: 0, credit: 0, count: 0 }
            c.debit += l.debit
            c.credit += l.credit
            c.count += 1
            totalsByAcc.set(l.accountId, c)
        }

        const trialBalance = accounts.map(acc => {
            const t = totalsByAcc.get(acc.id) || { debit: 0, credit: 0, count: 0 }
            const net = acc.normalSide === 'DEBIT' ? t.debit - t.credit : t.credit - t.debit
            return {
                id: acc.id,
                code: acc.code,
                name: acc.name,
                type: acc.type,
                normalSide: acc.normalSide,
                totalDebit: Math.round(t.debit),
                totalCredit: Math.round(t.credit),
                netBalance: Math.round(net),
                linesCount: t.count
            }
        })

        const sumDebit = trialBalance.reduce((s, a) => s + a.totalDebit, 0)
        const sumCredit = trialBalance.reduce((s, a) => s + a.totalCredit, 0)

        const revenues = trialBalance.filter(a => a.type === 'REVENUE')
        const expenses = trialBalance.filter(a => a.type === 'EXPENSE')
        const totalRevenue = revenues.reduce((s, a) => s + (a.normalSide === 'CREDIT' ? a.netBalance : -a.netBalance), 0)
        const cogs = expenses.filter(a => a.code === '5100').reduce((s, a) => s + a.netBalance, 0)
        const operatingExpenses = expenses.filter(a => a.code !== '5100').reduce((s, a) => s + a.netBalance, 0)
        const grossProfit = totalRevenue - cogs
        const netIncome = grossProfit - operatingExpenses

        const assets = trialBalance.filter(a => a.type === 'ASSET')
        const liabilities = trialBalance.filter(a => a.type === 'LIABILITY')
        const equity = trialBalance.filter(a => a.type === 'EQUITY')
        const totalAssets = assets.reduce((s, a) => s + a.netBalance, 0)
        const totalLiabilities = liabilities.reduce((s, a) => s + a.netBalance, 0)
        const totalEquity = equity.reduce((s, a) => s + a.netBalance, 0) + netIncome

        // Cost Centers (Branches)
        const accById = new Map(accounts.map(a => [a.id, a]))
        const costCenters = branches.map(b => {
            let rev = 0
            let bCogs = 0
            let opex = 0
            for (const l of lines) {
                if (l.branchId !== b.id) continue
                const acc = accById.get(l.accountId)
                if (!acc) continue
                if (acc.type === 'REVENUE') rev += l.credit - l.debit
                else if (acc.code === '5100') bCogs += l.debit - l.credit
                else if (acc.type === 'EXPENSE') opex += l.debit - l.credit
            }
            return {
                branchId: b.id,
                branchName: b.name,
                revenue: Math.round(rev),
                cogs: Math.round(bCogs),
                grossProfit: Math.round(rev - bCogs),
                operatingExpenses: Math.round(opex),
                netProfit: Math.round(rev - bCogs - opex)
            }
        })

        return NextResponse.json({
            trialBalance,
            totals: { sumDebit, sumCredit, balanced: Math.abs(sumDebit - sumCredit) <= 2 },
            incomeStatement: { revenues, expenses, totalRevenue, cogs, grossProfit, operatingExpenses, netIncome },
            balanceSheet: { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity, netIncome },
            costCenters,
            branches
        })
    } catch (error) {
        console.error('Error building accounting reports:', error)
        return NextResponse.json({ error: 'تعذر إنشاء التقارير المحاسبية' }, { status: 500 })
    }
}
