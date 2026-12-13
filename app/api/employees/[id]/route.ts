export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employee.findUnique({ where: { id } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })
        }

        const json = await request.json()
        const nextSalaryUSD =
            json.monthlySalaryUSD !== undefined
                ? parseFloat(json.monthlySalaryUSD)
                : json.monthlySalary !== undefined
                ? parseFloat(json.monthlySalary)
                : existing.monthlySalaryUSD

        if (isNaN(nextSalaryUSD) || nextSalaryUSD < 0) {
            return NextResponse.json({ error: 'يرجى إدخال راتب شهري صالح بالدولار' }, { status: 400 })
        }

        const parsedTargetB = json.branchId ? parseInt(json.branchId, 10) : NaN
        const targetBranchId =
            auth!.isAdmin && !isNaN(parsedTargetB) && auth!.tenantBranchIds.includes(parsedTargetB)
                ? parsedTargetB
                : existing.branchId

        const rateInfo = await resolveFirstOfMonthRate(null, targetBranchId, auth!.tenantId, auth!.tenantBranchIds)
        const nextSalarySDG = Math.round(nextSalaryUSD * (rateInfo.rate || 0))

        const employee = await prisma.employee.update({
            where: { id },
            data: {
                name: json.name !== undefined ? String(json.name).trim() : existing.name,
                jobTitle: json.jobTitle !== undefined ? (String(json.jobTitle).trim() || null) : existing.jobTitle,
                phone: json.phone !== undefined ? (String(json.phone).trim() || null) : existing.phone,
                monthlySalaryUSD: nextSalaryUSD,
                monthlySalary: nextSalarySDG,
                branchId: targetBranchId,
                isActive: json.isActive !== undefined ? Boolean(json.isActive) : existing.isActive
            },
            include: {
                branch: { select: { id: true, name: true, code: true } }
            }
        })

        await recordAuditLog({
            action: 'UPDATE_EMPLOYEE',
            severity: 'INFO',
            entityType: 'EMPLOYEE',
            entityId: employee.id,
            summary: `تعديل بيانات الموظف (${employee.name}) — الراتب الأساسي: ${employee.monthlySalaryUSD.toLocaleString()} دولار`,
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json(employee)
    } catch (error) {
        console.error('Failed to update employee:', error)
        return NextResponse.json({ error: 'فشل تحديث بيانات الموظف' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employee.findUnique({ where: { id } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })
        }

        const attachedExpenses = await prisma.expense.count({
            where: { employeeId: id }
        })

        if (attachedExpenses > 0) {
            await prisma.employee.update({
                where: { id },
                data: { isActive: false }
            })
            await recordAuditLog({
                action: 'DEACTIVATE_EMPLOYEE',
                severity: 'WARNING',
                entityType: 'EMPLOYEE',
                entityId: id,
                summary: `إيقاف الموظف (${existing.name}) مع الاحتفاظ بسجلات رواتبه السابقة`,
                auth,
                branchId: existing.branchId
            })
            return NextResponse.json({
                success: true,
                softDeleted: true,
                message: 'تم إيقاف الموظف مع الاحتفاظ بسجل الرواتب والسلفيات السابقة.'
            })
        } else {
            await prisma.employee.delete({
                where: { id }
            })
            await recordAuditLog({
                action: 'DELETE_EMPLOYEE',
                severity: 'WARNING',
                entityType: 'EMPLOYEE',
                entityId: id,
                summary: `حذف الموظف (${existing.name}) نهائياً`,
                auth,
                branchId: existing.branchId
            })
            return NextResponse.json({ success: true, softDeleted: false })
        }
    } catch (error) {
        console.error('Failed to delete employee:', error)
        return NextResponse.json({ error: 'فشل حذف الموظف' }, { status: 500 })
    }
}
