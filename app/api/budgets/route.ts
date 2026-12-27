export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts, formatArabicPeriodLabel, toPeriodKey } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)

        const { searchParams } = new URL(request.url)
        const periodParam = searchParams.get('periodKey')
        const periodKey = /^\d{4}-\d{2}$/.test(String(periodParam || ''))
            ? String(periodParam)
            : toPeriodKey(new Date())

        const branchParam = searchParams.get('branchId')
        const parsedBranch =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const [budgets, accounts, branches, glLines] = await Promise.all([
            prisma.budgetItem.findMany({
                where: {
                    tenantId: auth.tenantId,
                    periodKey,
                    ...(parsedBranch ? { branchId: parsedBranch } : {})
                },
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ budgetType: 'desc' }, { accountCode: 'asc' }]
            }),
            prisma.glAccount.findMany({
                where: {
                    tenantId: auth.tenantId,
                    type: { in: ['REVENUE', 'EXPENSE'] },
                    isActive: true
                },
                orderBy: { code: 'asc' }
            }),
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.journalLine.findMany({
                where: {
                    tenantId: auth.tenantId,
                    entry: {
                        tenantId: auth.tenantId,
                        status: 'POSTED',
                        periodKey
                    }
                },
                select: {
                    branchId: true,
                    debit: true,
                    credit: true,
                    account: { select: { code: true, type: true } }
                }
            })
        ])

        // Aggregate actuals by (accountCode, branchId) and (accountCode, ALL)
        const actualAll = new Map<string, { debit: number; credit: number }>()
        const actualByBranch = new Map<string, { debit: number; credit: number }>()

        for (const l of glLines) {
            const code = l.account.code
            const aggAll = actualAll.get(code) || { debit: 0, credit: 0 }
            aggAll.debit += l.debit
            aggAll.credit += l.credit
            actualAll.set(code, aggAll)

            const bKey = `${code}:${l.branchId}`
            const aggBr = actualByBranch.get(bKey) || { debit: 0, credit: 0 }
            aggBr.debit += l.debit
            aggBr.credit += l.credit
            actualByBranch.set(bKey, aggBr)
        }

        const enriched = budgets.map(b => {
            const agg =
                b.branchId != null
                    ? actualByBranch.get(`${b.accountCode}:${b.branchId}`) || { debit: 0, credit: 0 }
                    : actualAll.get(b.accountCode) || { debit: 0, credit: 0 }

            const actualAmount =
                b.budgetType === 'REVENUE'
                    ? Math.round(agg.credit - agg.debit)
                    : Math.round(agg.debit - agg.credit)

            const plannedAmount = Math.round(b.plannedAmount || 0)
            const utilizationPct =
                plannedAmount > 0 ? Number(((actualAmount / plannedAmount) * 100).toFixed(1)) : 0

            const varianceAmount =
                b.budgetType === 'REVENUE'
                    ? actualAmount - plannedAmount
                    : plannedAmount - actualAmount

            let healthStatus: 'ON_TRACK' | 'WARNING' | 'EXCEEDED' | 'EXCEEDED_TARGET' | 'BELOW_TARGET' = 'ON_TRACK'
            if (b.budgetType === 'EXPENSE') {
                if (utilizationPct > 100) healthStatus = 'EXCEEDED'
                else if (utilizationPct >= (b.alertPct || 85)) healthStatus = 'WARNING'
                else healthStatus = 'ON_TRACK'
            } else {
                if (utilizationPct >= 100) healthStatus = 'EXCEEDED_TARGET'
                else if (utilizationPct >= 75) healthStatus = 'ON_TRACK'
                else healthStatus = 'BELOW_TARGET'
            }

            return {
                ...b,
                actualAmount,
                varianceAmount,
                utilizationPct,
                healthStatus
            }
        })

        const revItems = enriched.filter(i => i.budgetType === 'REVENUE')
        const expItems = enriched.filter(i => i.budgetType === 'EXPENSE')

        const plannedRevenue = revItems.reduce((s, i) => s + i.plannedAmount, 0)
        const actualRevenue = revItems.reduce((s, i) => s + i.actualAmount, 0)
        const plannedExpense = expItems.reduce((s, i) => s + i.plannedAmount, 0)
        const actualExpense = expItems.reduce((s, i) => s + i.actualAmount, 0)

        const summary = {
            totalItems: enriched.length,
            plannedRevenue,
            actualRevenue,
            revenueAchievementPct: plannedRevenue > 0 ? Number(((actualRevenue / plannedRevenue) * 100).toFixed(1)) : 0,
            plannedExpense,
            actualExpense,
            expenseUtilizationPct: plannedExpense > 0 ? Number(((actualExpense / plannedExpense) * 100).toFixed(1)) : 0,
            plannedNetResult: plannedRevenue - plannedExpense,
            actualNetResult: actualRevenue - actualExpense,
            exceededExpenseCount: expItems.filter(i => i.healthStatus === 'EXCEEDED').length,
            warningExpenseCount: expItems.filter(i => i.healthStatus === 'WARNING').length
        }

        return NextResponse.json({
            periodKey,
            periodLabel: formatArabicPeriodLabel(periodKey),
            items: enriched,
            accounts,
            branches,
            summary
        })
    } catch (error) {
        console.error('GET /api/budgets error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات الموازنات التقديرية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const periodKey = /^\d{4}-\d{2}$/.test(String(body.periodKey || ''))
            ? String(body.periodKey)
            : toPeriodKey(new Date())

        // Smart 1-click copy from previous month
        if (body.action === 'COPY_PREVIOUS') {
            const [y, m] = periodKey.split('-').map(Number)
            const prevDate = new Date(Date.UTC(y, m - 2, 1))
            const prevKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`
            const prevItems = await prisma.budgetItem.findMany({
                where: { tenantId: auth.tenantId, periodKey: prevKey }
            })
            if (prevItems.length === 0) {
                return NextResponse.json({ error: `لا توجد بنود موازنة مسجلة في الفترة السابقة (${prevKey})` }, { status: 404 })
            }
            let copied = 0
            for (const item of prevItems) {
                await prisma.budgetItem.upsert({
                    where: {
                        tenantId_periodKey_accountCode_scopeKey: {
                            tenantId: auth.tenantId,
                            periodKey,
                            accountCode: item.accountCode,
                            scopeKey: item.scopeKey
                        }
                    },
                    create: {
                        tenantId: auth.tenantId,
                        branchId: item.branchId,
                        scopeKey: item.scopeKey,
                        periodKey,
                        accountCode: item.accountCode,
                        accountName: item.accountName,
                        budgetType: item.budgetType,
                        plannedAmount: item.plannedAmount,
                        alertPct: item.alertPct,
                        notes: item.notes,
                        createdById: auth.userId,
                        createdByName: auth.displayName
                    },
                    update: { plannedAmount: item.plannedAmount }
                })
                copied++
            }
            return NextResponse.json({ success: true, copiedCount: copied, sourcePeriodKey: prevKey })
        }

        const accountCode = String(body.accountCode || '').trim()
        const plannedAmount = parseFloat(String(body.plannedAmount || '0')) || 0
        const alertPct = Math.max(50, Math.min(100, parseFloat(String(body.alertPct || '85')) || 85))
        const rawBranch = body.branchId && body.branchId !== 'ALL' ? parseInt(String(body.branchId), 10) : null
        const branchId = rawBranch && !isNaN(rawBranch) && isBranchInTenant(auth, rawBranch) ? rawBranch : null
        const scopeKey = branchId ? `BR_${branchId}` : 'ALL'

        if (!accountCode) return NextResponse.json({ error: 'يرجى اختيار الحساب المحاسبي' }, { status: 400 })
        if (plannedAmount <= 0) return NextResponse.json({ error: 'المبلغ المخطط يجب أن يكون أكبر من الصفر' }, { status: 400 })

        const accountMap = await ensureChartOfAccounts(auth.tenantId)
        const acc = accountMap.get(accountCode)
        if (!acc || (acc.type !== 'REVENUE' && acc.type !== 'EXPENSE')) {
            return NextResponse.json({ error: 'يجب اختيار حساب إيرادات أو مصروفات من شجرة الحسابات' }, { status: 400 })
        }

        const saved = await prisma.budgetItem.upsert({
            where: {
                tenantId_periodKey_accountCode_scopeKey: {
                    tenantId: auth.tenantId,
                    periodKey,
                    accountCode: acc.code,
                    scopeKey
                }
            },
            create: {
                tenantId: auth.tenantId,
                branchId,
                scopeKey,
                periodKey,
                accountCode: acc.code,
                accountName: acc.name,
                budgetType: acc.type,
                plannedAmount,
                alertPct,
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.displayName
            },
            update: {
                plannedAmount,
                alertPct,
                accountName: acc.name,
                notes: body.notes !== undefined ? String(body.notes).trim() || null : undefined
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        return NextResponse.json(saved, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/budgets error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حفظ بند الموازنة' }, { status: 500 })
    }
}
