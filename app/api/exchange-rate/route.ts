export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { recordAuditLog } from '@/lib/audit'
import { getSudanDateStr } from '@/lib/bankReceipt'
import { repriceTenantProductsFromFxAndMargin } from '@/lib/pricingSync'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ rate: 0, aedRate: 0 }, { status: 401 })
        const branchId = auth.activeBranchId
        const setting = await prisma.setting.findFirst({
            where: { branchId },
            select: { exchangeRate: true, aedExchangeRate: true }
        })
        let rate = setting?.exchangeRate || 0
        let aedRate = setting?.aedExchangeRate || 0

        if (!rate || !aedRate) {
            const fallback = await prisma.setting.findFirst({
                where: { branchId: { in: auth.tenantBranchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
            if (!rate) rate = fallback?.exchangeRate || 0
            if (!aedRate) aedRate = fallback?.aedExchangeRate || 0
        }

        return NextResponse.json({ rate, aedRate })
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
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth.activeBranchId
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

        // Keep USD and AED exchange rates synchronized strictly across THIS Tenant's branches
        await prisma.setting.updateMany({
            where: { branchId: { in: auth.tenantBranchIds } },
            data: currency === 'AED' ? { aedExchangeRate: rate } : { exchangeRate: rate }
        })

        // Record clean ExchangeRateHistory instead of polluting Expense table
        await prisma.exchangeRateHistory.create({
            data: {
                currency,
                rate,
                branchId,
                updatedById: auth.userId,
                updatedBy: auth.username
            }
        })

        // If USD exchange rate is updated ON the 1st day of the month (Sudan time), auto-capture strictly for this Tenant
        const todaySudan = getSudanDateStr()
        if (currency === 'USD' && todaySudan.endsWith('-01')) {
            const monthKey = todaySudan.slice(0, 7)
            const existingPayroll = await prisma.monthlyPayrollRate.findUnique({
                where: { tenantId_monthKey: { tenantId: auth.tenantId, monthKey } }
            })
            if (!existingPayroll || existingPayroll.source !== 'MANUAL_LOCKED') {
                await prisma.monthlyPayrollRate.upsert({
                    where: { tenantId_monthKey: { tenantId: auth.tenantId, monthKey } },
                    create: {
                        tenantId: auth.tenantId,
                        monthKey,
                        rate,
                        source: 'AUTO_FIRST_DAY',
                        effectiveDate: todaySudan,
                        notes: 'التقاط تلقائي من تحديث سعر الصرف في أول يوم من الشهر',
                        setById: auth.userId,
                        setByName: auth.displayName || auth.username
                    },
                    update: {
                        rate,
                        source: 'AUTO_FIRST_DAY',
                        setById: auth.userId,
                        setByName: auth.displayName || auth.username
                    }
                })
            }
        }

        let repricedCount = 0
        if (currency === 'USD' && !json.skipReprice) {
            const repriceRes = await repriceTenantProductsFromFxAndMargin(prisma, auth.tenantBranchIds, rate)
            repricedCount = repriceRes.updatedCount
        }

        await recordAuditLog({
            action: 'UPDATE_EXCHANGE_RATE',
            severity: 'INFO',
            entityType: 'EXCHANGE_RATE',
            entityId: currency,
            summary: `تحديث سعر صرف (${currency}) إلى ${rate.toLocaleString()} ج.س${repricedCount > 0 ? ` — مع تحديث أسعار ${repricedCount} صنف تلقائياً` : ''}`,
            auth,
            branchId
        })

        return NextResponse.json({
            rate: updatedSetting.exchangeRate,
            aedRate: updatedSetting.aedExchangeRate,
            repricedCount,
            success: true
        })
    } catch (error) {
        console.error('Exchange Rate Update Error:', error)
        return NextResponse.json({ error: 'فشل حفظ التحديث' }, { status: 500 })
    }
}
