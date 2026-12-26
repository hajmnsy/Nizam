export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'

function computeInclusiveDays(startStr: string, endStr: string): number {
    const s = new Date(`${startStr}T00:00:00Z`)
    const e = new Date(`${endStr}T00:00:00Z`)
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 1
    return Math.floor((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const { searchParams } = new URL(request.url)

        const branchParam = searchParams.get('branchId')
        const statusParam = searchParams.get('status')

        const where: any = {}
        if (auth && auth.role !== 'ADMIN') {
            where.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB)) where.branchId = parsedB
        }
        if (statusParam && statusParam !== 'ALL') {
            where.status = statusParam
        }

        const leaves = await prisma.employeeLeave.findMany({
            where,
            include: {
                employee: {
                    select: {
                        id: true,
                        employeeCode: true,
                        name: true,
                        jobTitle: true,
                        department: true,
                        annualLeaveQuota: true
                    }
                },
                branch: { select: { id: true, name: true } }
            },
            orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
            take: 100
        })

        return NextResponse.json({ leaves })
    } catch (error) {
        console.error('Failed to fetch leaves:', error)
        return NextResponse.json({ error: 'تعذر تحميل سجل الإجازات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const json = await request.json()

        const employeeId = parseInt(String(json.employeeId), 10)
        if (isNaN(employeeId)) {
            return NextResponse.json({ error: 'يرجى اختيار الموظف' }, { status: 400 })
        }

        const emp = await prisma.employee.findUnique({ where: { id: employeeId } })
        if (!emp) {
            return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })
        }

        const startDate = String(json.startDate || '').slice(0, 10)
        const endDate = String(json.endDate || startDate).slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
            return NextResponse.json({ error: 'يرجى تحديد تاريخ بداية ونهاية الإجازة' }, { status: 400 })
        }

        const leaveType = ['ANNUAL', 'SICK', 'EMERGENCY', 'UNPAID'].includes(json.leaveType)
            ? json.leaveType
            : 'ANNUAL'
        const days = computeInclusiveDays(startDate, endDate)
        const autoApprove = json.autoApprove === true && auth?.role === 'ADMIN'

        const leave = await prisma.employeeLeave.create({
            data: {
                employeeId: emp.id,
                branchId: emp.branchId,
                leaveType,
                startDate,
                endDate,
                days,
                status: autoApprove ? 'APPROVED' : 'PENDING',
                reason: json.reason ? String(json.reason).trim() : null,
                approvedById: autoApprove ? auth?.userId ?? null : null,
                approvedByName: autoApprove ? auth?.displayName ?? 'المدير' : null,
                approvedAt: autoApprove ? new Date() : null
            },
            include: {
                employee: { select: { id: true, name: true, employeeCode: true } },
                branch: { select: { id: true, name: true } }
            }
        })

        // If auto-approved, populate attendance days cleanly
        if (autoApprove) {
            const cur = new Date(`${startDate}T00:00:00Z`)
            const end = new Date(`${endDate}T00:00:00Z`)
            for (let i = 0; i < 45 && cur <= end; i++) {
                const ds = cur.toISOString().slice(0, 10)
                await prisma.employeeAttendance.upsert({
                    where: { employeeId_dateStr: { employeeId: emp.id, dateStr: ds } },
                    create: {
                        employeeId: emp.id,
                        branchId: emp.branchId,
                        dateStr: ds,
                        monthKey: ds.slice(0, 7),
                        status: 'LEAVE',
                        deductionDays: leaveType === 'UNPAID' ? 1 : 0,
                        notes: `إجازة (${leaveType})`,
                        recordedById: auth?.userId ?? null,
                        recordedByName: auth?.displayName ?? 'النظام'
                    },
                    update: {
                        status: 'LEAVE',
                        deductionDays: leaveType === 'UNPAID' ? 1 : 0,
                        notes: `إجازة (${leaveType})`
                    }
                })
                cur.setUTCDate(cur.getUTCDate() + 1)
            }
        }

        await recordAuditLog({
            action: 'HR_LEAVE_CREATE',
            severity: 'INFO',
            entityType: 'EMPLOYEE_LEAVE',
            entityId: leave.id,
            summary: `تسجيل طلب إجازة (${leaveType}) للموظف (${emp.name}) لمدة ${days} يوم من ${startDate} إلى ${endDate}`,
            auth,
            branchId: emp.branchId
        })

        return NextResponse.json({ success: true, leave })
    } catch (error) {
        console.error('Failed to create leave:', error)
        return NextResponse.json({ error: 'تعذر تسجيل طلب الإجازة' }, { status: 500 })
    }
}
