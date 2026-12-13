export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { getSudanDateStr } from '@/lib/bankReceipt'

export async function GET() {
    try {
        const branchId = await resolveBranchId()
        const setting = await prisma.setting.findFirst({
            where: { branchId },
            select: { exchangeRate: true, aedExchangeRate: true }
        })
        let rate = setting?.exchangeRate || 0
        let aedRate = setting?.aedExchangeRate || 0

        if (!rate || !aedRate) {
            const fallback = await prisma.setting.findFirst({
                where: { exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
            if (!rate) rate = fallback?.exchangeRate || 0
            if (!aedRate) aedRate = fallback?.aedExchangeRate || 0
        }

        return NextResponse.json({
            rate,
            aedRate
        })
    } catch (error) {
        console.error('Exchange Rate API Error:', error)
        return NextResponse.json({ rate: 0, aedRate: 0, error: 'Failed to fetch exchange rate' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !hasPermission(auth, 'canChangeExchangeRate')) {
            return NextResponse.json({ error: 'ليس لديك صلاحية تعديل أسعار الصرف' }, { status: 403 })
        }
        const branchId = auth.activeBranchId || (await resolveBranchId())
        const json = await request.json()
        const rate = parseFloat(json.rate)
        const currency = json.currency === 'AED' ? 'AED' : 'USD'

        if (isNaN(rate) || rate <= 0) {
            return NextResponse.json({ error: 'معدل صرف غير صالح' }, { status: 400 })
        }

        const setting = await prisma.setting.findFirst({ where: { branchId } })
        const settingId = setting?.id || `branch-${branchId}`

        const updatedSetting = await prisma.setting.upsert({
            where: { id: settingId },
            create: {
                id: settingId,
                exchangeRate: currency === 'USD' ? rate : 0,
                aedExchangeRate: currency === 'AED' ? rate : 0,
                branchId
            },
            update: currency === 'AED' ? { aedExchangeRate: rate } : { exchangeRate: rate }
        })

        // Keep USD and AED exchange rates synchronized across all branches
        await prisma.setting.updateMany({
            data: currency === 'AED' ? { aedExchangeRate: rate } : { exchangeRate: rate }
        })

        // Record clean ExchangeRateHistory instead of polluting Expense table
        await prisma.exchangeRateHistory.create({
            data: {
                currency,
                rate,
                branchId,
                updatedById: auth?.userId ?? null,
                updatedBy: auth?.username ?? 'النظام'
            }
        })

        // If USD exchange rate is updated ON the 1st day of the month (Sudan time), auto-capture that month's payroll rate!
        const todaySudan = getSudanDateStr()
        if (currency === 'USD' && todaySudan.endsWith('-01')) {
            const monthKey = todaySudan.slice(0, 7)
            const existingPayroll = await prisma.monthlyPayrollRate.findUnique({ where: { monthKey } })
            if (!existingPayroll || existingPayroll.source !== 'MANUAL_LOCKED') {
                await prisma.monthlyPayrollRate.upsert({
                    where: { monthKey },
                    create: {
                        monthKey,
                        rate,
                        source: 'AUTO_FIRST_DAY',
                        effectiveDate: todaySudan,
                        notes: 'التقاط تلقائي من تحديث سعر الصرف في أول يوم من الشهر',
                        setById: auth?.userId ?? null,
                        setByName: auth?.displayName ?? auth?.username ?? 'النظام'
                    },
                    update: {
                        rate,
                        source: 'AUTO_FIRST_DAY',
                        setById: auth?.userId ?? null,
                        setByName: auth?.displayName ?? auth?.username ?? 'النظام'
                    }
                })
            }
        }

        await recordAuditLog({
            action: 'UPDATE_EXCHANGE_RATE',
            severity: 'INFO',
            entityType: 'EXCHANGE_RATE',
            entityId: currency,
            summary: `تحديث سعر صرف (${currency}) إلى ${rate.toLocaleString()} ج.س`,
            auth,
            branchId
        })

        return NextResponse.json({
            rate: updatedSetting.exchangeRate,
            aedRate: updatedSetting.aedExchangeRate,
            success: true
        })
    } catch (error) {
        console.error('Exchange Rate Update Error:', error)
        return NextResponse.json({ error: 'فشل حفظ التحديث' }, { status: 500 })
    }
}
