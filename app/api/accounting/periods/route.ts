export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, assertTenantWritable } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { formatArabicPeriodLabel, toPeriodKey } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        const curKey = toPeriodKey(new Date())
        await prisma.fiscalPeriod.upsert({
            where: { tenantId_periodKey: { tenantId: auth.tenantId, periodKey: curKey } },
            create: { tenantId: auth.tenantId, periodKey: curKey, label: formatArabicPeriodLabel(curKey), status: 'OPEN' },
            update: {}
        })

        const periods = await prisma.fiscalPeriod.findMany({
            where: { tenantId: auth.tenantId },
            orderBy: { periodKey: 'desc' }
        })
        return NextResponse.json({ periods })
    } catch {
        return NextResponse.json({ error: 'تعذر تحميل الفترات المحاسبية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeGuard = assertTenantWritable(auth)
        if (writeGuard) return writeGuard
        if (!auth!.isAdmin) return NextResponse.json({ error: 'إغلاق الفترات للمدير العام فقط' }, { status: 403 })

        const json = await request.json()
        const periodKey = String(json.periodKey || '').trim().slice(0, 7)
        const action = String(json.action || '').toUpperCase()
        if (!/^\d{4}-\d{2}$/.test(periodKey)) return NextResponse.json({ error: 'فترة غير صالحة' }, { status: 400 })

        const isClose = action === 'CLOSE'
        const updated = await prisma.fiscalPeriod.upsert({
            where: { tenantId_periodKey: { tenantId: auth!.tenantId, periodKey } },
            create: {
                tenantId: auth!.tenantId,
                periodKey,
                label: formatArabicPeriodLabel(periodKey),
                status: isClose ? 'CLOSED' : 'OPEN',
                closedAt: isClose ? new Date() : null,
                closedById: isClose ? auth!.userId : null,
                closedByName: isClose ? auth!.displayName : null
            },
            update: {
                status: isClose ? 'CLOSED' : 'OPEN',
                closedAt: isClose ? new Date() : undefined,
                closedById: isClose ? auth!.userId : undefined,
                closedByName: isClose ? auth!.displayName : undefined,
                reopenedAt: !isClose ? new Date() : undefined,
                reopenedByName: !isClose ? auth!.displayName : undefined
            }
        })
        return NextResponse.json({ success: true, period: updated })
    } catch {
        return NextResponse.json({ error: 'تعذر تحديث الفترة المحاسبية' }, { status: 500 })
    }
}
