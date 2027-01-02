export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { repriceTenantProductsFromFxAndMargin } from '@/lib/pricingSync'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json().catch(() => ({}))
        const usdRate = body.exchangeRate !== undefined ? Number(body.exchangeRate) : undefined
        const marginPct =
            body.targetNetProfitMargin !== undefined && body.targetNetProfitMargin !== ''
                ? Math.max(0, Number(body.targetNetProfitMargin))
                : undefined

        // If user explicitly updated targetNetProfitMargin here, persist it on tenant branch settings too
        if (marginPct !== undefined && Number.isFinite(marginPct)) {
            await prisma.setting.updateMany({
                where: { branchId: { in: auth!.tenantBranchIds } },
                data: { targetNetProfitMargin: marginPct }
            })
        }

        const result = await repriceTenantProductsFromFxAndMargin(
            prisma,
            auth!.tenantBranchIds,
            usdRate && usdRate > 0 ? usdRate : undefined,
            marginPct
        )

        if (result.updatedCount > 0) {
            await recordAuditLog({
                action: 'REPRICE_PRODUCTS_DYNAMIC',
                severity: 'INFO',
                entityType: 'PRODUCT',
                entityId: 'BULK',
                summary: `إعادة تسعير ${result.updatedCount} صنف تلقائياً وفق سعر الصرف (${result.usdRate.toLocaleString()} ج.س) ونسبة الربح (${result.targetMarginPct}%) — مع استثناء الإسكراب (${result.skippedScrapCount}) بواسطة (${auth!.displayName})`,
                auth,
                branchId: auth!.activeBranchId
            })
        }

        return NextResponse.json(result)
    } catch (error) {
        console.error('Error repricing products:', error)
        return NextResponse.json({ error: 'تعذر تحديث أسعار البيع تلقائياً' }, { status: 500 })
    }
}
