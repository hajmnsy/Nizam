export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked, postMaintenanceOrderJournal } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const tenantId = auth.tenantId
        const now = new Date()

        const [orders, assets, journals] = await Promise.all([
            prisma.maintenanceOrder.findMany({
                where: { tenantId },
                include: {
                    branch: { select: { id: true, name: true } },
                    asset: { select: { id: true, assetCode: true, name: true, category: true, location: true, status: true } }
                },
                orderBy: [{ orderNumber: 'desc' }]
            }),
            prisma.fixedAsset.findMany({
                where: { tenantId, status: { not: 'DISPOSED' } },
                select: { id: true, assetCode: true, name: true, category: true, branchId: true, location: true },
                orderBy: { assetCode: 'asc' }
            }),
            prisma.journalEntry.findMany({
                where: { tenantId, sourceType: 'MAINTENANCE_ORDER' },
                select: { id: true, entryNumber: true, sourceId: true }
            })
        ])

        const jvByOrderId = new Map<number, number>()
        for (const j of journals) {
            if (j.sourceId != null) jvByOrderId.set(j.sourceId, j.entryNumber)
        }

        const enriched = orders.map(o => ({
            ...o,
            journalEntryNumber: jvByOrderId.get(o.id) || null,
            isOverdue: (o.status === 'SCHEDULED' || o.status === 'IN_PROGRESS') && new Date(o.scheduledDate).getTime() < now.getTime()
        }))

        const openCount = enriched.filter(o => o.status === 'SCHEDULED' || o.status === 'IN_PROGRESS').length
        const overdueCount = enriched.filter(o => o.isOverdue).length
        const completedOrders = enriched.filter(o => o.status === 'COMPLETED')
        const totalMaintenanceCost = Math.round(completedOrders.reduce((s, o) => s + (o.totalCost || 0), 0))
        const totalDowntimeHours = Math.round(enriched.reduce((s, o) => s + (o.downtimeHours || 0), 0) * 10) / 10

        return NextResponse.json({
            orders: enriched,
            assets,
            summary: {
                total: enriched.length,
                openCount,
                overdueCount,
                completedCount: completedOrders.length,
                totalMaintenanceCost,
                totalDowntimeHours
            }
        })
    } catch (error) {
        console.error('GET /api/maintenance error:', error)
        return NextResponse.json({ error: 'تعذر تحميل أوامر الصيانة' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const assetId = parseInt(String(body.assetId || '0'), 10)
        const title = String(body.title || '').trim()
        if (!assetId || !title) {
            return NextResponse.json({ error: 'يرجى اختيار الأصل الثابت وإدخال عنوان أمر الصيانة' }, { status: 400 })
        }

        const asset = await prisma.fixedAsset.findFirst({
            where: { id: assetId, tenantId: auth.tenantId }
        })
        if (!asset) {
            return NextResponse.json({ error: 'الأصل الثابت غير موجود' }, { status: 404 })
        }

        const maintenanceType = ['PREVENTIVE', 'CORRECTIVE', 'INSPECTION'].includes(String(body.maintenanceType))
            ? String(body.maintenanceType)
            : 'PREVENTIVE'
        const priority = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(String(body.priority))
            ? String(body.priority)
            : 'MEDIUM'
        const status = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(String(body.status))
            ? String(body.status)
            : 'SCHEDULED'

        const partsCost = Math.max(0, Number(body.partsCost || 0))
        const laborCost = Math.max(0, Number(body.laborCost || 0))
        const totalCost = Math.round((partsCost + laborCost) * 100) / 100
        const downtimeHours = Math.max(0, Number(body.downtimeHours || 0))
        const paymentMethod = ['CASH', 'BANK', 'CREDIT_PAYABLE'].includes(String(body.paymentMethod))
            ? String(body.paymentMethod)
            : 'CASH'

        if (status === 'COMPLETED' && totalCost > 0) {
            const lock = await checkFiscalPeriodLocked(auth.tenantId, new Date())
            if (lock.locked) return NextResponse.json({ error: lock.error }, { status: 400 })
        }

        const maxNum = await prisma.maintenanceOrder.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { orderNumber: true }
        })
        const nextNum = (maxNum._max.orderNumber || 0) + 1

        const created = await prisma.maintenanceOrder.create({
            data: {
                tenantId: auth.tenantId,
                branchId: asset.branchId || auth.activeBranchId,
                orderNumber: nextNum,
                assetId: asset.id,
                assetCode: asset.assetCode,
                assetName: asset.name,
                maintenanceType,
                priority,
                title,
                description: body.description ? String(body.description).trim() : null,
                technicianName: body.technicianName ? String(body.technicianName).trim() : null,
                vendorName: body.vendorName ? String(body.vendorName).trim() : null,
                scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : new Date(),
                nextDueDate: body.nextDueDate ? new Date(body.nextDueDate) : null,
                completedAt: status === 'COMPLETED' ? new Date() : null,
                downtimeHours,
                partsCost,
                laborCost,
                totalCost,
                paymentMethod,
                bankName: body.bankName ? String(body.bankName).trim() : null,
                status,
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        let journalEntryNumber: number | null = null
        if (status === 'COMPLETED' && totalCost > 0) {
            const jv = await postMaintenanceOrderJournal(created.id)
            if (jv) journalEntryNumber = jv.entryNumber
        }

        return NextResponse.json(
            { success: true, order: { ...created, journalEntryNumber } },
            { status: 201 }
        )
    } catch (error: any) {
        console.error('POST /api/maintenance error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء أمر الصيانة' }, { status: 500 })
    }
}
