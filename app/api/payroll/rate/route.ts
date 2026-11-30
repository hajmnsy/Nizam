export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { normalizeMonthKey, resolveFirstOfMonthRate } from '@/lib/payroll'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const { searchParams } = new URL(request.url)
        const monthKey = normalizeMonthKey(searchParams.get('month'))

        const [resolved, history] = await Promise.all([
            resolveFirstOfMonthRate(monthKey, branchId),
            prisma.monthlyPayrollRate.findMany({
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
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const json = await request.json()

        const monthKey = normalizeMonthKey(json.monthKey || json.month)
        const rate = parseFloat(json.rate)
        const notes = json.notes ? String(json.notes).trim() : null

        if (isNaN(rate) || rate <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال سعر صرف صحيح أكبر من صفر' }, { status: 400 })
        }

        const effectiveDate = `${monthKey}-01`
        const saved = await prisma.monthlyPayrollRate.upsert({
            where: { monthKey },
            create: {
                monthKey,
                rate,
                source: 'MANUAL_LOCKED',
                effectiveDate,
                notes,
                setById: auth?.userId ?? null,
                setByName: auth?.displayName ?? 'النظام'
            },
            update: {
                rate,
                source: 'MANUAL_LOCKED',
                effectiveDate,
                notes,
                setById: auth?.userId ?? null,
                setByName: auth?.displayName ?? 'النظام'
            }
        })

        // Also refresh legacy Employee.monthlySalary snapshot if setting current month's rate
        const currentMonthKey = normalizeMonthKey()
        if (monthKey === currentMonthKey) {
            const activeEmployees = await prisma.employee.findMany({
                where: { monthlySalaryUSD: { gt: 0 } },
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
            summary: `تثبيت سعر صرف مرتبات شهر (${monthKey}) لأول الشهر (${effectiveDate}) عند ${rate.toLocaleString()} ج.س/دولار بواسطة (${auth?.displayName || 'المستخدم'})`,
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
