export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PATCH(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employeeCustody.findUnique({
            where: { id },
            include: { employee: true }
        })
        if (!existing) return NextResponse.json({ error: 'العهدة غير موجودة' }, { status: 404 })

        const json = await request.json()
        const nextStatus = ['ASSIGNED', 'RETURNED', 'LOST'].includes(json.status)
            ? json.status
            : existing.status

        const custody = await prisma.employeeCustody.update({
            where: { id },
            data: {
                status: nextStatus,
                returnedDate: nextStatus === 'RETURNED' ? new Date() : nextStatus === 'ASSIGNED' ? null : existing.returnedDate,
                notes: json.notes !== undefined ? (String(json.notes).trim() || null) : existing.notes
            },
            include: {
                employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true } },
                branch: { select: { id: true, name: true } }
            }
        })

        await recordAuditLog({
            action: 'HR_CUSTODY_UPDATE',
            severity: nextStatus === 'LOST' ? 'WARNING' : 'INFO',
            entityType: 'EMPLOYEE_CUSTODY',
            entityId: id,
            summary: `تحديث حالة عهدة (${existing.itemName}) للموظف (${existing.employee.name}) إلى (${nextStatus === 'RETURNED' ? 'مُرتجعة / إخلاء طرف' : nextStatus === 'LOST' ? 'مفقودة / تالفة' : 'بحوزة الموظف'})`,
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true, custody })
    } catch (error) {
        console.error('Failed to update custody:', error)
        return NextResponse.json({ error: 'تعذر تحديث حالة العهدة' }, { status: 500 })
    }
}

export async function DELETE(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        await prisma.employeeCustody.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Failed to delete custody:', error)
        return NextResponse.json({ error: 'تعذر حذف العهدة' }, { status: 500 })
    }
}
