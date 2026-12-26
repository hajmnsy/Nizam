export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getSudanDateStr } from '@/lib/bankReceipt'
import { normalizeMonthKey } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

function defaultDeductionDaysForStatus(status: string): number {
    if (status === 'ABSENT') return 1
    if (status === 'HALF_DAY') return 0.5
    return 0
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const { searchParams } = new URL(request.url)

        const dateStr = searchParams.get('date') || getSudanDateStr()
        const monthKey = normalizeMonthKey(searchParams.get('month') || dateStr.slice(0, 7))
        const branchParam = searchParams.get('branchId')

        const empWhere: any = { isActive: true }
        if (auth && auth.role !== 'ADMIN') {
            empWhere.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const parsedB = parseInt(branchParam, 10)
            if (!isNaN(parsedB)) empWhere.branchId = parsedB
        }

        const [employees, dayRecords, monthRecords] = await Promise.all([
            prisma.employee.findMany({
                where: empWhere,
                select: {
                    id: true,
                    employeeCode: true,
                    name: true,
                    jobTitle: true,
                    department: true,
                    branchId: true,
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ branchId: 'asc' }, { name: 'asc' }]
            }),
            prisma.employeeAttendance.findMany({
                where: {
                    dateStr,
                    ...(empWhere.branchId ? { branchId: empWhere.branchId } : {})
                }
            }),
            prisma.employeeAttendance.findMany({
                where: {
                    monthKey,
                    ...(empWhere.branchId ? { branchId: empWhere.branchId } : {})
                }
            })
        ])

        const dayMap = new Map(dayRecords.map(r => [r.employeeId, r]))
        const monthSummaryMap = new Map<
            number,
            { present: number; late: number; absent: number; halfDay: number; leave: number; overtimeHours: number; deductionDays: number }
        >()

        for (const r of monthRecords) {
            const cur = monthSummaryMap.get(r.employeeId) || {
                present: 0,
                late: 0,
                absent: 0,
                halfDay: 0,
                leave: 0,
                overtimeHours: 0,
                deductionDays: 0
            }
            if (r.status === 'PRESENT') cur.present++
            else if (r.status === 'LATE') cur.late++
            else if (r.status === 'ABSENT') cur.absent++
            else if (r.status === 'HALF_DAY') cur.halfDay++
            else if (r.status === 'LEAVE') cur.leave++
            cur.overtimeHours += r.overtimeHours || 0
            cur.deductionDays += r.deductionDays || 0
            monthSummaryMap.set(r.employeeId, cur)
        }

        const rows = employees.map(emp => ({
            employeeId: emp.id,
            employeeCode: emp.employeeCode || `EMP-${String(emp.id).padStart(3, '0')}`,
            name: emp.name,
            jobTitle: emp.jobTitle,
            department: emp.department || 'العمليات',
            branchId: emp.branchId,
            branchName: emp.branch?.name || '',
            today: dayMap.get(emp.id) || null,
            monthSummary: monthSummaryMap.get(emp.id) || {
                present: 0,
                late: 0,
                absent: 0,
                halfDay: 0,
                leave: 0,
                overtimeHours: 0,
                deductionDays: 0
            }
        }))

        const counts = {
            total: rows.length,
            present: rows.filter(r => r.today?.status === 'PRESENT').length,
            late: rows.filter(r => r.today?.status === 'LATE').length,
            halfDay: rows.filter(r => r.today?.status === 'HALF_DAY').length,
            absent: rows.filter(r => r.today?.status === 'ABSENT').length,
            leave: rows.filter(r => r.today?.status === 'LEAVE').length,
            unmarked: rows.filter(r => !r.today).length
        }

        return NextResponse.json({ dateStr, monthKey, counts, rows })
    } catch (error) {
        console.error('Failed to fetch attendance:', error)
        return NextResponse.json({ error: 'تعذر تحميل سجل الحضور والانصراف' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const json = await request.json()

        const dateStr = String(json.dateStr || getSudanDateStr()).slice(0, 10)
        const monthKey = dateStr.slice(0, 7)

        // Bulk 1-click mark all unmarked active employees as PRESENT
        if (json.mode === 'BULK_PRESENT') {
            const empWhere: any = { isActive: true }
            if (auth && auth.role !== 'ADMIN') {
                empWhere.branchId = activeBranchId
            } else if (json.branchId && json.branchId !== 'ALL') {
                const parsedB = parseInt(String(json.branchId), 10)
                if (!isNaN(parsedB)) empWhere.branchId = parsedB
            }

            const [employees, existingToday] = await Promise.all([
                prisma.employee.findMany({ where: empWhere, select: { id: true, branchId: true } }),
                prisma.employeeAttendance.findMany({
                    where: { dateStr },
                    select: { employeeId: true }
                })
            ])
            const existingIds = new Set(existingToday.map(e => e.employeeId))
            const toMark = employees.filter(e => !existingIds.has(e.id))

            if (toMark.length > 0) {
                await prisma.employeeAttendance.createMany({
                    data: toMark.map(e => ({
                        employeeId: e.id,
                        branchId: e.branchId,
                        dateStr,
                        monthKey,
                        status: 'PRESENT',
                        checkIn: json.checkIn || '08:00',
                        checkOut: json.checkOut || '17:00',
                        overtimeHours: 0,
                        deductionDays: 0,
                        recordedById: auth?.userId ?? null,
                        recordedByName: auth?.displayName ?? 'الإدارة'
                    })),
                    skipDuplicates: true
                })

                await recordAuditLog({
                    action: 'HR_BULK_ATTENDANCE',
                    severity: 'INFO',
                    entityType: 'ATTENDANCE',
                    entityId: dateStr,
                    summary: `تحضير جماعي لعدد (${toMark.length}) موظفين (حاضر) ليوم ${dateStr}`,
                    auth,
                    branchId: activeBranchId
                })
            }

            return NextResponse.json({ success: true, markedCount: toMark.length })
        }

        // Single Employee Attendance Upsert
        const employeeId = parseInt(String(json.employeeId), 10)
        if (isNaN(employeeId)) {
            return NextResponse.json({ error: 'يرجى تحديد الموظف' }, { status: 400 })
        }

        const emp = await prisma.employee.findUnique({ where: { id: employeeId } })
        if (!emp) {
            return NextResponse.json({ error: 'الموظف غير موجود' }, { status: 404 })
        }

        const allowedStatuses = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE', 'OFF']
        const status = allowedStatuses.includes(json.status) ? json.status : 'PRESENT'
        const deductionDays =
            json.deductionDays !== undefined && json.deductionDays !== null && json.deductionDays !== ''
                ? Math.max(0, parseFloat(String(json.deductionDays)) || 0)
                : defaultDeductionDaysForStatus(status)
        const overtimeHours = Math.max(0, parseFloat(String(json.overtimeHours ?? '0')) || 0)

        const record = await prisma.employeeAttendance.upsert({
            where: { employeeId_dateStr: { employeeId, dateStr } },
            create: {
                employeeId,
                branchId: emp.branchId,
                dateStr,
                monthKey,
                status,
                checkIn: json.checkIn ? String(json.checkIn).trim() : status === 'PRESENT' ? '08:00' : null,
                checkOut: json.checkOut ? String(json.checkOut).trim() : null,
                overtimeHours,
                deductionDays,
                notes: json.notes ? String(json.notes).trim() : null,
                recordedById: auth?.userId ?? null,
                recordedByName: auth?.displayName ?? 'الإدارة'
            },
            update: {
                status,
                checkIn: json.checkIn !== undefined ? (String(json.checkIn).trim() || null) : undefined,
                checkOut: json.checkOut !== undefined ? (String(json.checkOut).trim() || null) : undefined,
                overtimeHours,
                deductionDays,
                notes: json.notes !== undefined ? (String(json.notes).trim() || null) : undefined,
                recordedById: auth?.userId ?? null,
                recordedByName: auth?.displayName ?? 'الإدارة'
            }
        })

        return NextResponse.json({ success: true, record })
    } catch (error) {
        console.error('Failed to record attendance:', error)
        return NextResponse.json({ error: 'تعذر حفظ حالة الحضور' }, { status: 500 })
    }
}
