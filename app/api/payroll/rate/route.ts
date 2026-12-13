export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const branchId = auth.activeBranchId
        const { searchParams } = new URL(request.url)
        const monthKey = normalizeMonthKey(searchParams.get('month'))

        const [resolved, history] = await Promise.all([
            resolveFirstOfMonthRate(monthKey, branchId, auth.tenantId, auth.tenantBranchIds),
            prisma.monthlyPayrollRate.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { monthKey: 'desc' },
                take: 12
            })
        ])

        return NextResponse.json({
            current: resolved,
            history
        })
    } catch (error) {
        console.error('Failed to fetch payroll rate:', error)
        return NextResponse.json({ error: 'تعذر تحميل سعر صرف المرتبات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const json = await request.json()

        const monthKey = normalizeMonthKey(json.monthKey || json.month)
        const rate = parseFloat(json.rate)
        const notes = json.notes ? String(json.notes).trim() : null

        if (isNaN(rate) || rate <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال سعر صرف صحيح أكبر من صفر' }, { status: 400 })
        }

        const effectiveDate = `${monthKey}-01`
        const saved = await prisma.monthlyPayrollRate.upsert({
            where: { tenantId_monthKey: { tenantId: auth!.tenantId, monthKey } },
            create: {
                tenantId: auth!.tenantId,
                monthKey,
                rate,
                source: 'MANUAL_LOCKED',
                effectiveDate,
                notes,
                setById: auth!.userId,
                setByName: auth!.displayName
            },
            update: {
                rate,
                source: 'MANUAL_LOCKED',
                effectiveDate,
                notes,
                setById: auth!.userId,
                setByName: auth!.displayName
            }
        })

        // Also refresh legacy Employee.monthlySalary snapshot strictly within this Tenant
        const currentMonthKey = normalizeMonthKey()
        if (monthKey === currentMonthKey) {
            const activeEmployees = await prisma.employee.findMany({
                where: { branchId: { in: auth!.tenantBranchIds }, monthlySalaryUSD: { gt: 0 } },
                select: { id: true, monthlySalaryUSD: true }
            })
            await Promise.all(
                activeEmployees.map(e =>
                    prisma.employee.update({
                        where: { id: e.id },
                        data: { monthlySalary: Math.round(e.monthlySalaryUSD * rate) }
                    })
                )
            )
        }

        await recordAuditLog({
            action: 'SET_MONTHLY_PAYROLL_RATE',
            severity: 'WARNING',
            entityType: 'PAYROLL_RATE',
            entityId: monthKey,
            summary: `تثبيت سعر صرف مرتبات شهر (${monthKey}) لأول الشهر (${effectiveDate}) عند ${rate.toLocaleString()} بواسطة (${auth!.displayName})`,
            details: { monthKey, rate, effectiveDate, notes },
            auth,
            branchId
        })

        return NextResponse.json({
            success: true,
            payrollRate: {
                monthKey: saved.monthKey,
                effectiveDate: saved.effectiveDate,
                rate: saved.rate,
                source: saved.source,
                isLocked: true,
                notes: saved.notes,
                setByName: saved.setByName,
                updatedAt: saved.updatedAt.toISOString()
            }
        })
    } catch (error) {
        console.error('Failed to set payroll rate:', error)
        return NextResponse.json({ error: 'تعذر حفظ سعر صرف أول الشهر' }, { status: 500 })
    }
}
