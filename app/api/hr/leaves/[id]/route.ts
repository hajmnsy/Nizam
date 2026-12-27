export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employeeLeave.findUnique({ where: { id }, include: { employee: true } })
        if (!existing || existing.tenantId !== auth!.tenantId) {
            return NextResponse.json({ error: 'طلب الإجازة غير موجود' }, { status: 404 })
        }

        const json = await request.json()
        const nextStatus = ['APPROVED', 'REJECTED', 'PENDING'].includes(json.status) ? json.status : existing.status

        const updated = await prisma.employeeLeave.update({
            where: { id },
            data: {
                status: nextStatus,
                approvedById: nextStatus !== 'PENDING' ? auth?.userId ?? null : null,
                approvedByName: nextStatus !== 'PENDING' ? auth?.displayName ?? 'المدير' : null,
                approvedAt: nextStatus !== 'PENDING' ? new Date() : null
            },
            include: {
                employee: { select: { id: true, name: true, employeeCode: true } },
                branch: { select: { id: true, name: true } }
            }
        })

        if (nextStatus === 'APPROVED') {
            const cur = new Date(`${existing.startDate}T00:00:00Z`)
            const end = new Date(`${existing.endDate}T00:00:00Z`)
            for (let i = 0; i < 60 && cur <= end; i++) {
                const ds = cur.toISOString().slice(0, 10)
                await prisma.employeeAttendance.upsert({
                    where: { employeeId_dateStr: { employeeId: existing.employeeId, dateStr: ds } },
                    create: {
                        tenantId: auth!.tenantId,
                        employeeId: existing.employeeId,
                        branchId: existing.branchId,
                        dateStr: ds,
                        monthKey: ds.slice(0, 7),
                        status: 'LEAVE',
                        deductionDays: existing.leaveType === 'UNPAID' ? 1 : 0,
                        notes: `إجازة معتمدة (${existing.leaveType})`,
                        recordedById: auth?.userId ?? null,
                        recordedByName: auth?.displayName ?? 'الإدارة'
                    },
                    update: {
                        status: 'LEAVE',
                        deductionDays: existing.leaveType === 'UNPAID' ? 1 : 0,
                        notes: `إجازة معتمدة (${existing.leaveType})`
                    }
                })
                cur.setUTCDate(cur.getUTCDate() + 1)
            }
        }

        await recordAuditLog({
            action: nextStatus === 'APPROVED' ? 'HR_LEAVE_APPROVE' : 'HR_LEAVE_REJECT',
            severity: 'INFO',
            entityType: 'EMPLOYEE_LEAVE',
            entityId: id,
            summary: `${nextStatus === 'APPROVED' ? 'اعتماد' : 'رفض'} إجازة الموظف (${existing.employee.name})`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true, leave: updated })
    } catch (error) {
        console.error('Failed to update leave:', error)
        return NextResponse.json({ error: 'تعذر تحديث حالة طلب الإجازة' }, { status: 500 })
    }
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        const existing = await prisma.employeeLeave.findUnique({ where: { id } })
        if (!existing || existing.tenantId !== auth!.tenantId) {
            return NextResponse.json({ error: 'غير موجود' }, { status: 404 })
        }
        await prisma.employeeLeave.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Failed to delete leave:', error)
        return NextResponse.json({ error: 'تعذر حذف طلب الإجازة' }, { status: 500 })
    }
}
