export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, assertTenantWritable, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createBalancedJournalEntry, reverseJournalEntry, ensureChartOfAccounts } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)
        const { searchParams } = new URL(request.url)
        const periodKey = searchParams.get('periodKey')
        const branchIdParam = searchParams.get('branchId')
        const sourceType = searchParams.get('sourceType')
        const search = (searchParams.get('search') || searchParams.get('q') || '').trim()

        const where: any = { tenantId: auth.tenantId }
        if (periodKey && periodKey !== 'ALL') where.periodKey = periodKey
        if (branchIdParam && branchIdParam !== 'ALL') {
            const b = parseInt(branchIdParam, 10)
            if (!isNaN(b) && isBranchInTenant(auth, b)) where.branchId = b
        }
        if (sourceType && sourceType !== 'ALL') where.sourceType = sourceType
        if (search) {
            where.OR = [
                { description: { contains: search, mode: 'insensitive' } },
                { sourceRef: { contains: search, mode: 'insensitive' } }
            ]
        }

        const entries = await prisma.journalEntry.findMany({
            where,
            include: {
                branch: { select: { id: true, name: true } },
                lines: {
                    include: { account: { select: { code: true, name: true, type: true } } },
                    orderBy: { id: 'asc' }
                }
            },
            orderBy: [{ entryDate: 'desc' }, { entryNumber: 'desc' }],
            take: 150
        })

        const active = entries.filter(e => e.status === 'POSTED')
        return NextResponse.json({
            entries,
            totalCount: entries.length,
            totalDebit: Math.round(active.reduce((s, e) => s + e.totalDebit, 0)),
            totalCredit: Math.round(active.reduce((s, e) => s + e.totalCredit, 0))
        })
    } catch (error) {
        console.error('Error loading journals:', error)
        return NextResponse.json({ error: 'تعذر تحميل دفتر اليومية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeGuard = assertTenantWritable(auth)
        if (writeGuard) return writeGuard
        if (!auth!.isAdmin) return NextResponse.json({ error: 'للمدير العام فقط' }, { status: 403 })

        const json = await request.json()
        if (json.action === 'REVERSE' && json.entryId) {
            const rev = await reverseJournalEntry(auth!.tenantId, parseInt(String(json.entryId), 10), auth, json.reason)
            return NextResponse.json({ success: true, reversal: rev, entry: rev })
        }

        const targetBranchId =
            json.branchId && isBranchInTenant(auth!, parseInt(String(json.branchId), 10))
                ? parseInt(String(json.branchId), 10)
                : auth!.activeBranchId

        const entry = await createBalancedJournalEntry({
            tenantId: auth!.tenantId,
            entryDate: json.entryDate ? new Date(`${json.entryDate}T12:00:00+02:00`) : new Date(),
            sourceType: json.sourceType === 'OPENING_BALANCE' ? 'OPENING_BALANCE' : 'MANUAL',
            sourceRef: json.sourceRef || null,
            description: String(json.description || 'قيد يومية يدوي').trim(),
            branchId: targetBranchId,
            createdById: auth!.userId,
            createdByName: auth!.displayName,
            lines: Array.isArray(json.lines) ? json.lines : []
        })

        return NextResponse.json({ success: true, entry }, { status: 201 })
    } catch (error: any) {
        return NextResponse.json({ error: error?.message || 'تعذر تسجيل القيد' }, { status: 400 })
    }
}

export async function PATCH(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeGuard = assertTenantWritable(auth)
        if (writeGuard) return writeGuard
        if (!auth!.isAdmin) return NextResponse.json({ error: 'عكس القيود للمدير العام فقط' }, { status: 403 })

        const json = await request.json()
        const entryId = parseInt(String(json.entryId), 10)
        if (isNaN(entryId)) return NextResponse.json({ error: 'رقم القيد غير صالح' }, { status: 400 })

        const reversal = await reverseJournalEntry(auth!.tenantId, entryId, auth, json.reason)
        return NextResponse.json({ success: true, reversal })
    } catch (error: any) {
        return NextResponse.json({ error: error?.message || 'تعذر عكس القيد' }, { status: 400 })
    }
}
