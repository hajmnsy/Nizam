export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked, postMaintenanceOrderJournal } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.maintenanceOrder.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'أمر الصيانة غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'START') {
            if (existing.status === 'COMPLETED') {
                return NextResponse.json({ error: 'أمر الصيانة مكتمل مسبقاً' }, { status: 400 })
            }
            const updated = await prisma.maintenanceOrder.update({
                where: { id: existing.id },
                data: { status: 'IN_PROGRESS' }
            })
            return NextResponse.json({ success: true, order: updated })
        }

        if (action === 'CANCEL') {
            if (existing.status === 'COMPLETED') {
                return NextResponse.json({ error: 'لا يمكن إلغاء أمر صيانة مكتمل ومرحّل محاسبياً' }, { status: 400 })
            }
            const updated = await prisma.maintenanceOrder.update({
                where: { id: existing.id },
                data: { status: 'CANCELLED' }
            })
            return NextResponse.json({ success: true, order: updated })
        }

        if (action === 'COMPLETE') {
            if (existing.status === 'COMPLETED') {
                return NextResponse.json({ error: 'أمر الصيانة مكتمل ومرحّل مسبقاً' }, { status: 400 })
            }

            const partsCost = Math.max(0, Number(body.partsCost ?? existing.partsCost ?? 0))
            const laborCost = Math.max(0, Number(body.laborCost ?? existing.laborCost ?? 0))
            const totalCost = Math.round((partsCost + laborCost) * 100) / 100
            const downtimeHours = Math.max(0, Number(body.downtimeHours ?? existing.downtimeHours ?? 0))
            const paymentMethod = ['CASH', 'BANK', 'CREDIT_PAYABLE'].includes(String(body.paymentMethod))
                ? String(body.paymentMethod)
                : existing.paymentMethod
            const bankName = body.bankName !== undefined ? (String(body.bankName).trim() || null) : existing.bankName
            const completedAt = new Date()

            if (totalCost > 0) {
                const lock = await checkFiscalPeriodLocked(auth.tenantId, completedAt)
                if (lock.locked) return NextResponse.json({ error: lock.error }, { status: 400 })
            }

            const updated = await prisma.maintenanceOrder.update({
                where: { id: existing.id },
                data: {
                    partsCost,
                    laborCost,
                    totalCost,
                    downtimeHours,
                    paymentMethod,
                    bankName,
                    technicianName: body.technicianName !== undefined ? (String(body.technicianName).trim() || null) : existing.technicianName,
                    vendorName: body.vendorName !== undefined ? (String(body.vendorName).trim() || null) : existing.vendorName,
                    nextDueDate: body.nextDueDate ? new Date(body.nextDueDate) : existing.nextDueDate,
                    description: body.description !== undefined ? (String(body.description).trim() || null) : existing.description,
                    status: 'COMPLETED',
                    completedAt
                }
            })

            let journalEntryNumber: number | null = null
            if (totalCost > 0) {
                const jv = await postMaintenanceOrderJournal(updated.id, { upsert: true })
                if (jv) journalEntryNumber = jv.entryNumber
            }

            await recordAuditLog({
                action: 'PM_ORDER_COMPLETED',
                severity: 'WARNING',
                entityType: 'MAINTENANCE_ORDER',
                entityId: updated.id,
                summary: `إغلاق أمر الصيانة #PM-${String(updated.orderNumber).padStart(4, '0')} (${updated.assetName}) بتكلفة ${totalCost}${journalEntryNumber ? ` وترحيل قيد #JV-${String(journalEntryNumber).padStart(5, '0')}` : ''}`,
                before: { status: existing.status, totalCost: existing.totalCost, downtimeHours: existing.downtimeHours },
                after: { status: updated.status, totalCost: updated.totalCost, downtimeHours: updated.downtimeHours, journalEntryNumber },
                auth,
                branchId: updated.branchId
            })

            return NextResponse.json({
                success: true,
                order: { ...updated, journalEntryNumber },
                journalEntryNumber
            })
        }

        // General edit for non-completed orders
        if (existing.status === 'COMPLETED') {
            return NextResponse.json({ error: 'لا يمكن تعديل أمر صيانة مكتمل ومرحّل محاسبياً' }, { status: 400 })
        }

        const partsCost = Math.max(0, Number(body.partsCost ?? existing.partsCost ?? 0))
        const laborCost = Math.max(0, Number(body.laborCost ?? existing.laborCost ?? 0))
        const totalCost = Math.round((partsCost + laborCost) * 100) / 100

        const updated = await prisma.maintenanceOrder.update({
            where: { id: existing.id },
            data: {
                title: body.title ? String(body.title).trim() : existing.title,
                description: body.description !== undefined ? (String(body.description).trim() || null) : existing.description,
                priority: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].includes(String(body.priority)) ? String(body.priority) : existing.priority,
                technicianName: body.technicianName !== undefined ? (String(body.technicianName).trim() || null) : existing.technicianName,
                vendorName: body.vendorName !== undefined ? (String(body.vendorName).trim() || null) : existing.vendorName,
                scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : existing.scheduledDate,
                nextDueDate: body.nextDueDate ? new Date(body.nextDueDate) : existing.nextDueDate,
                partsCost,
                laborCost,
                totalCost
            }
        })

        return NextResponse.json({ success: true, order: updated })
    } catch (error: any) {
        console.error('PUT /api/maintenance/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث أمر الصيانة' }, { status: 500 })
    }
}

export async function DELETE(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.maintenanceOrder.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'أمر الصيانة غير موجود' }, { status: 404 })

        if (existing.status === 'COMPLETED' && existing.journalEntryId) {
            return NextResponse.json(
                { error: 'لا يمكن حذف أمر صيانة مكتمل ومرتبط بقيد محاسبي مرحّل في دفتر الأستاذ' },
                { status: 400 }
            )
        }

        await prisma.maintenanceOrder.delete({ where: { id: existing.id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/maintenance/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف أمر الصيانة' }, { status: 500 })
    }
}
