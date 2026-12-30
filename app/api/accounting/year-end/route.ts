export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import {
    createBalancedJournalEntry,
    ensureChartOfAccounts,
    type JournalLineInput
} from '@/lib/accounting'

async function computeYearEndPreview(tenantId: number, year: number) {
    await ensureChartOfAccounts(tenantId)
    const yearPrefix = `${year}-`
    const closeRef = `FY-CLOSE-${year}`

    const [existingClose, accounts, yearLines, periods, allEntriesYears] = await Promise.all([
        prisma.journalEntry.findFirst({
            where: {
                tenantId,
                sourceType: 'YEAR_END_CLOSE',
                sourceRef: closeRef,
                status: 'POSTED'
            },
            include: {
                lines: { include: { account: { select: { code: true, name: true, type: true } } } }
            },
            orderBy: { id: 'desc' }
        }),
        prisma.glAccount.findMany({
            where: { tenantId, type: { in: ['REVENUE', 'EXPENSE', 'EQUITY'] } },
            orderBy: { code: 'asc' }
        }),
        prisma.journalLine.findMany({
            where: {
                tenantId,
                entry: {
                    tenantId,
                    status: 'POSTED',
                    periodKey: { startsWith: yearPrefix },
                    sourceType: { not: 'YEAR_END_CLOSE' }
                },
                account: { type: { in: ['REVENUE', 'EXPENSE'] } }
            },
            select: { accountId: true, debit: true, credit: true }
        }),
        prisma.fiscalPeriod.findMany({
            where: { tenantId, periodKey: { startsWith: yearPrefix } },
            orderBy: { periodKey: 'asc' }
        }),
        prisma.journalEntry.findMany({
            where: { tenantId, status: 'POSTED' },
            select: { periodKey: true },
            distinct: ['periodKey']
        })
    ])

    const yearsSet = new Set<number>([new Date().getFullYear(), year])
    for (const e of allEntriesYears) {
        const y = parseInt(String(e.periodKey || '').slice(0, 4), 10)
        if (!isNaN(y) && y >= 2020 && y <= 2050) yearsSet.add(y)
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a)

    const totalsByAcc = new Map<number, { debit: number; credit: number }>()
    for (const l of yearLines) {
        const c = totalsByAcc.get(l.accountId) || { debit: 0, credit: 0 }
        c.debit += l.debit
        c.credit += l.credit
        totalsByAcc.set(l.accountId, c)
    }

    let totalRevenue = 0
    let totalExpenses = 0
    const closingPreviewLines: Array<{
        accountCode: string
        accountName: string
        accountType: string
        closingDebit: number
        closingCredit: number
        memo: string
    }> = []

    for (const acc of accounts) {
        if (acc.type !== 'REVENUE' && acc.type !== 'EXPENSE') continue
        const t = totalsByAcc.get(acc.id)
        if (!t) continue
        const netCreditMinusDebit = Math.round((t.credit - t.debit) * 100) / 100
        if (Math.abs(netCreditMinusDebit) < 0.01) continue

        if (acc.type === 'REVENUE') {
            totalRevenue += netCreditMinusDebit
        } else {
            totalExpenses += -netCreditMinusDebit
        }

        // To zero out an account: if it has a net credit balance (> 0), debit it; if net debit (< 0), credit it.
        if (netCreditMinusDebit > 0) {
            closingPreviewLines.push({
                accountCode: acc.code,
                accountName: acc.name,
                accountType: acc.type,
                closingDebit: Math.round(netCreditMinusDebit),
                closingCredit: 0,
                memo: `إقفال رصيد ${acc.name} عن السنة المالية ${year}`
            })
        } else {
            closingPreviewLines.push({
                accountCode: acc.code,
                accountName: acc.name,
                accountType: acc.type,
                closingDebit: 0,
                closingCredit: Math.round(-netCreditMinusDebit),
                memo: `إقفال رصيد ${acc.name} عن السنة المالية ${year}`
            })
        }
    }

    const sumDebit = closingPreviewLines.reduce((s, l) => s + l.closingDebit, 0)
    const sumCredit = closingPreviewLines.reduce((s, l) => s + l.closingCredit, 0)
    const netIncome = Math.round(sumDebit - sumCredit)

    if (Math.abs(netIncome) >= 1) {
        const retainedAcc = accounts.find(a => a.code === '3200')
        closingPreviewLines.push({
            accountCode: '3200',
            accountName: retainedAcc?.name || 'الأرباح المحتجزة',
            accountType: 'EQUITY',
            closingDebit: netIncome < 0 ? Math.abs(netIncome) : 0,
            closingCredit: netIncome > 0 ? netIncome : 0,
            memo:
                netIncome > 0
                    ? `ترحيل صافي ربح السنة المالية ${year} إلى الأرباح المحتجزة (FAGLGVTR)`
                    : `ترحيل صافي خسارة السنة المالية ${year} إلى الأرباح المحتجزة (FAGLGVTR)`
        })
    }

    return {
        year,
        availableYears,
        isClosed: Boolean(existingClose),
        closingEntry: existingClose
            ? {
                  id: existingClose.id,
                  entryNumber: existingClose.entryNumber,
                  entryDate: existingClose.entryDate,
                  totalDebit: existingClose.totalDebit,
                  totalCredit: existingClose.totalCredit,
                  createdByName: existingClose.createdByName,
                  description: existingClose.description
              }
            : null,
        summary: {
            totalRevenue: Math.round(totalRevenue),
            totalExpenses: Math.round(totalExpenses),
            netIncome,
            accountsToCloseCount: closingPreviewLines.filter(l => l.accountCode !== '3200').length,
            openPeriodsInYear: periods.filter(p => p.status !== 'CLOSED').length,
            closedPeriodsInYear: periods.filter(p => p.status === 'CLOSED').length
        },
        closingLines: closingPreviewLines
    }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const yearParam = parseInt(searchParams.get('year') || String(new Date().getFullYear()), 10)
        const year = !isNaN(yearParam) && yearParam >= 2020 && yearParam <= 2050 ? yearParam : new Date().getFullYear()

        const preview = await computeYearEndPreview(auth.tenantId, year)
        return NextResponse.json(preview)
    } catch (error) {
        console.error('GET /api/accounting/year-end error:', error)
        return NextResponse.json({ error: 'تعذر تجهيز معاينة إقفال السنة المالية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked
        if (!auth!.isAdmin) {
            return NextResponse.json({ error: 'إقفال السنة المالية وترحيل الأرباح صلاحية للمدير العام فقط' }, { status: 403 })
        }

        const body = await request.json()
        const year = parseInt(String(body.year || new Date().getFullYear()), 10)
        const lockAllPeriods = body.lockAllPeriods !== false

        if (isNaN(year) || year < 2020 || year > 2050) {
            return NextResponse.json({ error: 'السنة المالية غير صالحة' }, { status: 400 })
        }

        const preview = await computeYearEndPreview(auth!.tenantId, year)
        if (preview.isClosed) {
            return NextResponse.json(
                { error: `تم إقفال السنة المالية ${year} مسبقاً بالقيد #JV-${String(preview.closingEntry?.entryNumber || 0).padStart(5, '0')}` },
                { status: 409 }
            )
        }
        if (preview.closingLines.length < 2) {
            return NextResponse.json(
                { error: `لا توجد أرصدة إيرادات أو مصروفات مفتوحة للسنة المالية ${year} لإقفالها.` },
                { status: 400 }
            )
        }

        const journalLines: JournalLineInput[] = preview.closingLines.map(l => ({
            accountCode: l.accountCode,
            debit: l.closingDebit,
            credit: l.closingCredit,
            memo: l.memo,
            branchId: auth!.activeBranchId
        }))

        const closeRef = `FY-CLOSE-${year}`
        const entry = await createBalancedJournalEntry({
            tenantId: auth!.tenantId,
            entryDate: new Date(Date.UTC(year, 11, 31, 12, 0, 0)),
            sourceType: 'YEAR_END_CLOSE',
            sourceRef: closeRef,
            description: `قيد الإقفال السنوي وترحيل صافي نتيجة السنة المالية ${year} إلى الأرباح المحتجزة (SAP FAGLGVTR)`,
            branchId: auth!.activeBranchId,
            createdById: auth!.userId,
            createdByName: auth!.displayName,
            lines: journalLines,
            skipPeriodCheck: true
        })

        let lockedPeriodsCount = 0
        if (lockAllPeriods) {
            const res = await prisma.fiscalPeriod.updateMany({
                where: { tenantId: auth!.tenantId, periodKey: { startsWith: `${year}-` }, status: { not: 'CLOSED' } },
                data: {
                    status: 'CLOSED',
                    closedAt: new Date(),
                    closedById: auth!.userId,
                    closedByName: auth!.displayName
                }
            })
            lockedPeriodsCount = res.count
        }

        await prisma.auditLog.create({
            data: {
                action: 'FISCAL_YEAR_CLOSED',
                severity: 'WARNING',
                entityType: 'JournalEntry',
                entityId: String(entry?.id || year),
                summary: `إقفال السنة المالية ${year} بقيد #JV-${String(entry?.entryNumber || 0).padStart(5, '0')} وترحيل صافي ربح (${preview.summary.netIncome.toLocaleString()}) إلى الأرباح المحتجزة (3200)${lockedPeriodsCount > 0 ? ` وقفل ${lockedPeriodsCount} فترة` : ''}`,
                userId: auth!.userId,
                username: auth!.username,
                userRole: auth!.role,
                branchId: auth!.activeBranchId
            }
        })

        return NextResponse.json({
            success: true,
            entry,
            netIncome: preview.summary.netIncome,
            lockedPeriodsCount
        }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/accounting/year-end error:', error)
        return NextResponse.json({ error: error?.message || 'فشل ترحيل قيد الإقفال السنوي' }, { status: 500 })
    }
}

// Safe SAP Reversal of Year-End Closing Entry
export async function DELETE(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked
        if (!auth!.isAdmin) {
            return NextResponse.json({ error: 'عكس الإقفال السنوي للمدير العام فقط' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()), 10)
        const closeRef = `FY-CLOSE-${year}`

        const existingClose = await prisma.journalEntry.findFirst({
            where: { tenantId: auth!.tenantId, sourceType: 'YEAR_END_CLOSE', sourceRef: closeRef, status: 'POSTED' },
            orderBy: { id: 'desc' }
        })
        if (!existingClose) {
            return NextResponse.json({ error: `لا يوجد قيد إقفال سنوي مرحّل للسنة ${year}` }, { status: 404 })
        }

        // Mark the Year-End Closing entry as REVERSED (preserving immutable audit history)
        // and reopen the fiscal year's periods cleanly so Trial Balance & P&L restore exact pre-close totals.
        await prisma.$transaction(async tx => {
            await tx.journalEntry.update({
                where: { id: existingClose.id },
                data: {
                    status: 'REVERSED',
                    description: `${existingClose.description} [تم عكس الإقفال وإعادة فتح السنة ${year}]`
                }
            })

            await tx.fiscalPeriod.updateMany({
                where: { tenantId: auth!.tenantId, periodKey: { startsWith: `${year}-` }, status: 'CLOSED' },
                data: { status: 'OPEN', reopenedAt: new Date(), reopenedByName: auth!.displayName }
            })

            await tx.auditLog.create({
                data: {
                    action: 'FISCAL_YEAR_CLOSE_REVERSED',
                    severity: 'WARNING',
                    entityType: 'JournalEntry',
                    entityId: String(existingClose.id),
                    summary: `عكس قيد الإقفال السنوي للسنة ${year} (#JV-${String(existingClose.entryNumber).padStart(5, '0')}) وإعادة فتح الفترات المحاسبية للمراجعة`,
                    userId: auth!.userId,
                    username: auth!.username,
                    userRole: auth!.role,
                    branchId: auth!.activeBranchId
                }
            })
        })

        return NextResponse.json({ success: true, reversedEntryNumber: existingClose.entryNumber })
    } catch (error: any) {
        console.error('DELETE /api/accounting/year-end error:', error)
        return NextResponse.json({ error: error?.message || 'فشل عكس قيد الإقفال السنوي' }, { status: 500 })
    }
}
