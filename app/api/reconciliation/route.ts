export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { ensureChartOfAccounts } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const tenantId = auth.tenantId
        await ensureChartOfAccounts(tenantId)

        const { searchParams } = new URL(request.url)
        const accountCode = searchParams.get('accountCode') || '1121'

        const bankAccountsRaw = await prisma.glAccount.findMany({
            where: { tenantId, subType: 'BANK', isActive: true },
            orderBy: { code: 'asc' },
            select: { id: true, code: true, name: true }
        })

        const selectedAccount = bankAccountsRaw.find(a => a.code === accountCode) || bankAccountsRaw[0]
        if (!selectedAccount) {
            return NextResponse.json({ error: 'لا توجد حسابات بنكية في شجرة الحسابات' }, { status: 404 })
        }

        const [allBankGlAgg, glLinesRaw, statementLines] = await Promise.all([
            prisma.journalLine.groupBy({
                by: ['accountId'],
                where: {
                    tenantId,
                    accountId: { in: bankAccountsRaw.map(a => a.id) },
                    entry: { tenantId, status: 'POSTED' }
                },
                _sum: { debit: true, credit: true }
            }),
            prisma.journalLine.findMany({
                where: {
                    tenantId,
                    accountId: selectedAccount.id,
                    entry: { tenantId, status: 'POSTED' }
                },
                include: {
                    entry: { select: { id: true, entryNumber: true, entryDate: true, sourceType: true, sourceRef: true, description: true } },
                    branch: { select: { name: true } }
                },
                orderBy: [{ entry: { entryDate: 'desc' } }, { id: 'desc' }],
                take: 150
            }),
            prisma.bankStatementLine.findMany({
                where: { tenantId, accountCode: selectedAccount.code },
                orderBy: [{ statementDate: 'desc' }, { id: 'desc' }],
                take: 200
            })
        ])

        const balanceByAccId = new Map<number, number>()
        for (const row of allBankGlAgg) {
            balanceByAccId.set(row.accountId, Math.round((row._sum.debit || 0) - (row._sum.credit || 0)))
        }

        const bankAccounts = bankAccountsRaw.map(a => ({
            ...a,
            glBalance: balanceByAccId.get(a.id) || 0
        }))

        const matchedGlIds = new Set(
            statementLines.map(s => s.matchedJournalLineId).filter((x): x is number => x != null)
        )
        const adjustmentEntryIds = new Set(
            statementLines.map(s => s.adjustmentEntryId).filter((x): x is number => x != null)
        )

        const glLines = glLinesRaw.map(l => ({
            id: l.id,
            entryId: l.entry.id,
            entryNumber: l.entry.entryNumber,
            entryDate: l.entry.entryDate,
            sourceType: l.entry.sourceType,
            sourceRef: l.entry.sourceRef,
            description: l.memo || l.entry.description,
            branchName: l.branch?.name || '-',
            debit: l.debit,
            credit: l.credit,
            reconciled: matchedGlIds.has(l.id) || adjustmentEntryIds.has(l.entry.id)
        }))

        const glBalance = balanceByAccId.get(selectedAccount.id) || 0
        const statementNetMovement = Math.round(statementLines.reduce((s, x) => s + (x.debit - x.credit), 0))
        const unmatchedStatement = statementLines.filter(s => s.status === 'UNMATCHED')
        const unmatchedStatementNet = Math.round(unmatchedStatement.reduce((s, x) => s + (x.debit - x.credit), 0))

        return NextResponse.json({
            accountCode: selectedAccount.code,
            accountName: selectedAccount.name,
            bankAccounts,
            statementLines,
            glLines,
            summary: {
                glBalance,
                statementNetMovement,
                unmatchedStatementNet,
                totalStatementLines: statementLines.length,
                matchedCount: statementLines.filter(s => s.status === 'MATCHED').length,
                adjustedCount: statementLines.filter(s => s.status === 'ADJUSTED').length,
                unmatchedStatementCount: unmatchedStatement.length,
                unmatchedGlCount: glLines.filter(l => !l.reconciled).length
            }
        })
    } catch (error) {
        console.error('GET /api/reconciliation error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات التسوية البنكية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const action = String(body.action || 'ADD_LINES').toUpperCase()
        const accountCode = String(body.accountCode || '1121').trim()

        if (action === 'AUTO_MATCH') {
            const account = await prisma.glAccount.findUnique({
                where: { tenantId_code: { tenantId: auth.tenantId, code: accountCode } }
            })
            if (!account) return NextResponse.json({ error: 'الحساب البنكي غير موجود' }, { status: 404 })

            const [allStmt, glLines] = await Promise.all([
                prisma.bankStatementLine.findMany({
                    where: { tenantId: auth.tenantId, accountCode },
                    orderBy: { statementDate: 'asc' }
                }),
                prisma.journalLine.findMany({
                    where: {
                        tenantId: auth.tenantId,
                        accountId: account.id,
                        entry: { tenantId: auth.tenantId, status: 'POSTED' }
                    },
                    include: { entry: { select: { id: true, entryNumber: true, entryDate: true, sourceRef: true, description: true } } },
                    orderBy: { id: 'asc' }
                })
            ])

            const usedGlIds = new Set(
                allStmt.map(s => s.matchedJournalLineId).filter((x): x is number => x != null)
            )
            const unmatchedStmt = allStmt.filter(s => s.status === 'UNMATCHED')

            let matchedNow = 0
            for (const stmt of unmatchedStmt) {
                const candidate = glLines.find(gl => {
                    if (usedGlIds.has(gl.id)) return false
                    const sameDebit = stmt.debit > 0 && Math.abs(gl.debit - stmt.debit) <= 1
                    const sameCredit = stmt.credit > 0 && Math.abs(gl.credit - stmt.credit) <= 1
                    if (!sameDebit && !sameCredit) return false
                    return true
                })

                if (candidate) {
                    usedGlIds.add(candidate.id)
                    await prisma.bankStatementLine.update({
                        where: { id: stmt.id },
                        data: {
                            status: 'MATCHED',
                            matchedJournalLineId: candidate.id,
                            matchedEntryNumber: candidate.entry.entryNumber,
                            reconciledAt: new Date(),
                            reconciledByName: auth.fullName || auth.username
                        }
                    })
                    matchedNow++
                }
            }

            if (matchedNow > 0) {
                await recordAuditLog({
                    action: 'BANK_AUTO_RECONCILED',
                    severity: 'INFO',
                    entityType: 'BANK_RECONCILIATION',
                    entityId: accountCode,
                    summary: `مطابقة تلقائية لـ ${matchedNow} سطر من كشف البنك (${accountCode}) مع قيود دفتر الأستاذ`,
                    after: { accountCode, matchedNow },
                    auth
                })
            }

            return NextResponse.json({ success: true, matchedNow })
        }

        // ADD_LINES (supports single object or array)
        const rawLines: any[] = Array.isArray(body.lines) ? body.lines : [body]
        const validRows = rawLines
            .map(l => ({
                tenantId: auth.tenantId,
                branchId: auth.activeBranchId,
                accountCode,
                statementDate: l.statementDate ? new Date(l.statementDate) : new Date(),
                reference: l.reference ? String(l.reference).trim() : null,
                description: String(l.description || '').trim(),
                debit: Math.max(0, Number(l.debit || 0)),
                credit: Math.max(0, Number(l.credit || 0)),
                status: 'UNMATCHED'
            }))
            .filter(l => l.description && (l.debit > 0 || l.credit > 0))

        if (validRows.length === 0) {
            return NextResponse.json({ error: 'يرجى إدخال بيان ومبلغ (إيداع أو سحب) صالح' }, { status: 400 })
        }

        const result = await prisma.bankStatementLine.createMany({ data: validRows })
        return NextResponse.json({ success: true, insertedCount: result.count }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/reconciliation error:', error)
        return NextResponse.json({ error: error?.message || 'فشل معالجة كشف البنك' }, { status: 500 })
    }
}
