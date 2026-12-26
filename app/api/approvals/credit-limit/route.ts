export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PATCH(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json(
                { error: 'تعديل سقف الائتمان للعملاء متاح للمدير العام فقط.' },
                { status: 403 }
            )
        }

        const json = await request.json()
        const customerId = parseInt(String(json.customerId), 10)
        const creditLimit = Math.max(0, Math.round(parseFloat(String(json.creditLimit || '0')) || 0))

        if (isNaN(customerId)) {
            return NextResponse.json({ error: 'معرف العميل غير صالح' }, { status: 400 })
        }

        const existing = await prisma.customer.findUnique({ where: { id: customerId } })
        if (!existing) return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })

        const updated = await prisma.customer.update({
            where: { id: customerId },
            data: { creditLimit }
        })

        await recordAuditLog({
            action: 'UPDATE_CUSTOMER_CREDIT_LIMIT',
            severity: 'WARNING',
            entityType: 'CUSTOMER',
            entityId: customerId,
            summary: `تعديل السقف الائتماني للعميل (${existing.name}) من ${Math.round(existing.creditLimit || 0).toLocaleString()} إلى ${creditLimit.toLocaleString()} ج.س`,
            details: { previousLimit: existing.creditLimit, newLimit: creditLimit },
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true, customer: updated })
    } catch (error) {
        console.error('Failed to update credit limit:', error)
        return NextResponse.json({ error: 'تعذر تحديث سقف الائتمان' }, { status: 500 })
    }
}
