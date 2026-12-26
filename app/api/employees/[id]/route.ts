export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employee.findUnique({ where: { id } })
        if (!existing) return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })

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

        const nextHousingUSD =
            json.housingAllowanceUSD !== undefined
                ? Math.max(0, parseFloat(json.housingAllowanceUSD) || 0)
                : existing.housingAllowanceUSD
        const nextTransportUSD =
            json.transportAllowanceUSD !== undefined
                ? Math.max(0, parseFloat(json.transportAllowanceUSD) || 0)
                : existing.transportAllowanceUSD
        const nextOtherUSD =
            json.otherAllowanceUSD !== undefined
                ? Math.max(0, parseFloat(json.otherAllowanceUSD) || 0)
                : existing.otherAllowanceUSD

        const grossUSD = nextSalaryUSD + nextHousingUSD + nextTransportUSD + nextOtherUSD

        const targetBranchId =
            auth?.role === 'ADMIN' && json.branchId && !isNaN(parseInt(json.branchId, 10))
                ? parseInt(json.branchId, 10)
                : existing.branchId

        const rateInfo = await resolveFirstOfMonthRate(null, targetBranchId)
        const nextSalarySDG = Math.round(grossUSD * (rateInfo.rate || 0))

        const employee = await prisma.employee.update({
            where: { id },
            data: {
                employeeCode:
                    json.employeeCode !== undefined
                        ? String(json.employeeCode).trim().toUpperCase() || existing.employeeCode
                        : existing.employeeCode,
                name: json.name !== undefined ? String(json.name).trim() : existing.name,
                jobTitle: json.jobTitle !== undefined ? String(json.jobTitle).trim() || null : existing.jobTitle,
                department: json.department !== undefined ? String(json.department).trim() || null : existing.department,
                phone: json.phone !== undefined ? String(json.phone).trim() || null : existing.phone,
                nationalId: json.nationalId !== undefined ? String(json.nationalId).trim() || null : existing.nationalId,
                hireDate:
                    json.hireDate !== undefined
                        ? json.hireDate
                            ? new Date(json.hireDate)
                            : null
                        : existing.hireDate,
                contractType:
                    json.contractType !== undefined && ['FULL_TIME', 'CONTRACT', 'DAILY'].includes(json.contractType)
                        ? json.contractType
                        : existing.contractType,
                monthlySalaryUSD: nextSalaryUSD,
                housingAllowanceUSD: nextHousingUSD,
                transportAllowanceUSD: nextTransportUSD,
                otherAllowanceUSD: nextOtherUSD,
                monthlySalary: nextSalarySDG,
                annualLeaveQuota:
                    json.annualLeaveQuota !== undefined
                        ? parseInt(json.annualLeaveQuota, 10) || existing.annualLeaveQuota
                        : existing.annualLeaveQuota,
                bankName: json.bankName !== undefined ? String(json.bankName).trim() || null : existing.bankName,
                bankAccountNumber:
                    json.bankAccountNumber !== undefined
                        ? String(json.bankAccountNumber).trim() || null
                        : existing.bankAccountNumber,
                emergencyContact:
                    json.emergencyContact !== undefined
                        ? String(json.emergencyContact).trim() || null
                        : existing.emergencyContact,
                notes: json.notes !== undefined ? String(json.notes).trim() || null : existing.notes,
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
            summary: `تعديل ملف الموظف (${employee.name}) — إجمالي الراتب والبدلات: ${grossUSD.toLocaleString()} دولار`,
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
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.employee.findUnique({ where: { id } })
        if (!existing) return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })

        const [attachedExpenses, attachedLoans, attachedCustodies] = await Promise.all([
            prisma.expense.count({ where: { employeeId: id } }),
            prisma.employeeLoan.count({ where: { employeeId: id } }),
            prisma.employeeCustody.count({ where: { employeeId: id, status: 'ASSIGNED' } })
        ])

        if (attachedCustodies > 0) {
            return NextResponse.json(
                { error: `لا يمكن حذف الموظف قبل إرجاع وإخلاء طرف (${attachedCustodies}) عهدة مسجلة باسمه.` },
                { status: 400 }
            )
        }

        if (attachedExpenses > 0 || attachedLoans > 0) {
            await prisma.employee.update({
                where: { id },
                data: { isActive: false }
            })
            await recordAuditLog({
                action: 'DEACTIVATE_EMPLOYEE',
                severity: 'WARNING',
                entityType: 'EMPLOYEE',
                entityId: id,
                summary: `إيقاف الموظف (${existing.name}) مع الاحتفاظ بسجلات رواتبه وقروضه السابقة`,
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
