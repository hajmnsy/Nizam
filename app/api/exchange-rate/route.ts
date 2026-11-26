export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const branchId = await resolveBranchId()
        const setting = await prisma.setting.findFirst({
            where: { branchId },
            select: { exchangeRate: true, aedExchangeRate: true }
        })

        return NextResponse.json({
            rate: setting?.exchangeRate || 0,
            aedRate: setting?.aedExchangeRate || 0
        })
    } catch (error) {
        console.error('Exchange Rate API Error:', error)
        return NextResponse.json({ rate: 0, error: 'Failed to fetch exchange rate' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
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
