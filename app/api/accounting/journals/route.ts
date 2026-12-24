export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createBalancedJournalEntry, ensureChartOfAccounts, reverseJournalEntry } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (
            !auth ||
            (auth.role !== 'ADMIN' &&
                !hasPermission(auth, 'canViewAuditAndExecutive') &&
                !hasPermission(auth, 'canViewCostsAndProfit'))
        ) {
            return NextResponse.json({ error: 'غير مصرح بالوصول لدفتر اليومية العامة' }, { status: 403 })
        }

        await ensureChartOfAccounts()

        const { searchParams } = new URL(request.url)
        const branchIdParam = searchParams.get('branchId')
        const periodKey = searchParams.get('periodKey')
        const sourceType = searchParams.get('sourceType')
        const accountIdParam = searchParams.get('accountId')
        const search = (searchParams.get('search') || '').trim()
        const limit = Math.min(250, Math.max(10, parseInt(searchParams.get('limit') || '100', 10) || 100))

        const where: any = {}
        if (branchIdParam && branchIdParam !== 'ALL') {
            const bId = parseInt(branchIdParam, 10)
            if (!isNaN(bId)) where.branchId = bId
        }
        if (periodKey && periodKey !== 'ALL') {
            where.periodKey = periodKey
        }
        if (sourceType && sourceType !== 'ALL') {
            where.sourceType = sourceType
        }
        if (accountIdParam && accountIdParam !== 'ALL') {
            const accId = parseInt(accountIdParam, 10)
            if (!isNaN(accId)) {
                where.lines = { some: { accountId: accId } }
            }
        }
        if (search) {
            const num = parseInt(search.replace(/[^0-9]/g, ''), 10)
            where.OR = [
                { description: { contains: search, mode: 'insensitive' } },
                { sourceRef: { contains: search, mode: 'insensitive' } },
                ...(!isNaN(num) ? [{ entryNumber: num }] : [])
            ]
        }

        const [entries, totalCount, aggregate] = await Promise.all([
            prisma.journalEntry.findMany({
                where,
                include: {
                    branch: { select: { id: true, name: true, code: true } },
                    lines: {
                        include: {
                            account: { select: { id: true, code: true, name: true, type: true, normalSide: true } }
                        },
                        orderBy: [{ debit: 'desc' }, { id: 'asc' }]
                    }
                },
                orderBy: [{ entryDate: 'desc' }, { entryNumber: 'desc' }],
                take: limit
            }),
            prisma.journalEntry.count({ where }),
            prisma.journalEntry.aggregate({
                where,
                _sum: { totalDebit: true, totalCredit: true }
            })
        ])

        return NextResponse.json({
            entries,
            totalCount,
            totalDebit: Math.round((aggregate._sum.totalDebit || 0) * 100) / 100,
            totalCredit: Math.round((aggregate._sum.totalCredit || 0) * 100) / 100
        })
    } catch (error: any) {
        console.error('Accounting journals GET error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحميل قيود اليومية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير العام مطلوبة لإنشاء قيد محاسبي يدوي' }, { status: 403 })
        }

        const body = await request.json()
        const description = String(body.description || '').trim()
        const entryDate = body.entryDate ? new Date(`${String(body.entryDate).slice(0, 10)}T12:00:00.000+02:00`) : new Date()
        const branchId = body.branchId ? parseInt(String(body.branchId), 10) : auth.activeBranchId
        const sourceRef = body.sourceRef ? String(body.sourceRef).trim() : null
        const sourceType = body.sourceType === 'OPENING_BALANCE' ? 'OPENING_BALANCE' : 'MANUAL'
        const rawLines = Array.isArray(body.lines) ? body.lines : []

        if (!description) {
            return NextResponse.json({ error: 'يرجى إدخال بيان / وصف القيد المحاسبي' }, { status: 400 })
        }
        if (rawLines.length < 2) {
            return NextResponse.json({ error: 'القيد المزدوج يجب أن يحتوي على طرفين (مدين ودائن) على الأقل' }, { status: 400 })
        }

        const branch = await prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } })

        const created = await createBalancedJournalEntry({
            entryDate,
            sourceType,
            sourceRef: sourceRef || (sourceType === 'OPENING_BALANCE' ? 'قيد افتتاحي' : 'قيد يومية يدوي'),
            description,
            branchId,
            createdById: auth.userId,
            createdByName: auth.fullName || auth.username,
            lines: rawLines.map((l: any) => ({
                accountCode: String(l.accountCode || '').trim(),
                debit: parseFloat(String(l.debit || '0')) || 0,
                credit: parseFloat(String(l.credit || '0')) || 0,
                memo: l.memo ? String(l.memo).trim() : description,
                costCenter: l.costCenter ? String(l.costCenter).trim() : branch?.name || `فرع #${branchId}`,
                branchId
            }))
        })

        if (!created) {
            return NextResponse.json({ error: 'يرجى إدخال مبالغ صحيحة أكبر من صفر في طرفي القيد' }, { status: 400 })
        }

        await recordAuditLog({
            action: 'CREATE_MANUAL_JOURNAL',
            severity: 'INFO',
            entityType: 'JOURNAL_ENTRY',
            entityId: created.id,
            summary: `تسجيل قيد محاسبي #${created.entryNumber} (${created.description}) بمبلغ ${created.totalDebit.toLocaleString()} ج.س`,
            auth,
            branchId
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        const status = error?.message?.includes('مقفلة') ? 423 : 400
        return NextResponse.json({ error: error?.message || 'فشل تسجيل القيد المحاسبي' }, { status })
    }
}

export async function PATCH(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير العام مطلوبة لعكس القيود المحاسبية' }, { status: 403 })
        }

        const body = await request.json()
        const entryId = parseInt(String(body.entryId || ''), 10)
        const reason = body.reason ? String(body.reason).trim() : ''

        if (isNaN(entryId)) {
            return NextResponse.json({ error: 'معرّف القيد غير صالح' }, { status: 400 })
        }

        const reversal = await reverseJournalEntry({
            entryId,
            reason,
            userId: auth.userId,
            userName: auth.fullName || auth.username
        })

        await recordAuditLog({
            action: 'REVERSE_JOURNAL_ENTRY',
            severity: 'WARNING',
            entityType: 'JOURNAL_ENTRY',
            entityId: entryId,
            summary: `عكس القيد المحاسبي #${entryId} بإنشاء قيد عكسي #${reversal?.entryNumber || ''}${reason ? ` — السبب: ${reason}` : ''}`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json({ success: true, reversal })
    } catch (error: any) {
        const status = error?.message?.includes('مقفلة') ? 423 : 400
        return NextResponse.json({ error: error?.message || 'فشل عكس القيد المحاسبي' }, { status })
    }
}
