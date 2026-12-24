export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { formatArabicPeriodLabel, toPeriodKey } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (
            !auth ||
            (auth.role !== 'ADMIN' &&
                !hasPermission(auth, 'canViewAuditAndExecutive') &&
                !hasPermission(auth, 'canViewCostsAndProfit'))
        ) {
            return NextResponse.json({ error: 'غير مصرح بالوصول لإقفال الفترات المحاسبية' }, { status: 403 })
        }

        const [savedPeriods, journalStats] = await Promise.all([
            prisma.fiscalPeriod.findMany({ orderBy: { periodKey: 'desc' } }),
            prisma.journalEntry.groupBy({
                by: ['periodKey'],
                _count: { id: true },
                _sum: { totalDebit: true }
            })
        ])

        const savedMap = new Map(savedPeriods.map(p => [p.periodKey, p]))
        const statsMap = new Map(
            journalStats.map(s => [
                s.periodKey,
                {
                    entriesCount: s._count.id,
                    totalVolume: Math.round((s._sum.totalDebit || 0) * 100) / 100
                }
            ])
        )

        // Ensure current month and previous 2 months are always visible for quick closing/control
        const now = new Date()
        const periodKeys = new Set<string>()
        for (let i = 0; i < 6; i++) {
            const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15))
            periodKeys.add(toPeriodKey(d))
        }
        for (const p of savedPeriods) periodKeys.add(p.periodKey)
        for (const s of journalStats) periodKeys.add(s.periodKey)

        const sortedKeys = Array.from(periodKeys).sort((a, b) => b.localeCompare(a))

        const result = sortedKeys.map(key => {
            const saved = savedMap.get(key)
            const stat = statsMap.get(key) || { entriesCount: 0, totalVolume: 0 }
            return {
                periodKey: key,
                label: saved?.label || formatArabicPeriodLabel(key),
                status: saved?.status || 'OPEN',
                closedAt: saved?.closedAt || null,
                closedByName: saved?.closedByName || null,
                reopenedAt: saved?.reopenedAt || null,
                reopenedByName: saved?.reopenedByName || null,
                notes: saved?.notes || null,
                entriesCount: stat.entriesCount,
                totalVolume: stat.totalVolume
            }
        })

        return NextResponse.json(result)
    } catch (error: any) {
        console.error('Fiscal periods GET error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحميل الفترات المحاسبية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير العام مطلوبة لإقفال أو فتح الفترات المحاسبية' }, { status: 403 })
        }

        const body = await request.json()
        const periodKey = String(body.periodKey || '').trim()
        const action = String(body.action || '').toUpperCase() // CLOSE | REOPEN
        const notes = body.notes ? String(body.notes).trim() : null

        if (!/^\d{4}-\d{2}$/.test(periodKey)) {
            return NextResponse.json({ error: 'صيغة الفترة المحاسبية غير صالحة (المتوقع YYYY-MM)' }, { status: 400 })
        }
        if (action !== 'CLOSE' && action !== 'REOPEN') {
            return NextResponse.json({ error: 'الإجراء المطلوب غير صالح (CLOSE أو REOPEN)' }, { status: 400 })
        }

        const label = formatArabicPeriodLabel(periodKey)
        const actorName = auth.fullName || auth.username

        const updated = await prisma.fiscalPeriod.upsert({
            where: { periodKey },
            create: {
                periodKey,
                label,
                status: action === 'CLOSE' ? 'CLOSED' : 'OPEN',
                closedAt: action === 'CLOSE' ? new Date() : null,
                closedById: action === 'CLOSE' ? auth.userId : null,
                closedByName: action === 'CLOSE' ? actorName : null,
                notes
            },
            update: {
                status: action === 'CLOSE' ? 'CLOSED' : 'OPEN',
                ...(action === 'CLOSE'
                    ? { closedAt: new Date(), closedById: auth.userId, closedByName: actorName }
                    : { reopenedAt: new Date(), reopenedByName: actorName }),
                ...(notes !== null ? { notes } : {})
            }
        })

        await recordAuditLog({
            action: action === 'CLOSE' ? 'CLOSE_FISCAL_PERIOD' : 'REOPEN_FISCAL_PERIOD',
            severity: action === 'CLOSE' ? 'WARNING' : 'CRITICAL',
            entityType: 'FISCAL_PERIOD',
            entityId: updated.periodKey,
            summary:
                action === 'CLOSE'
                    ? `إقفال الفترة المحاسبية (${label}) ومنع التعديل بأثر رجعي بواسطة (${actorName})`
                    : `إعادة فتح الفترة المحاسبية (${label}) بواسطة (${actorName})${notes ? ` — السبب: ${notes}` : ''}`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('Fiscal periods POST error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث حالة الفترة المحاسبية' }, { status: 500 })
    }
}
