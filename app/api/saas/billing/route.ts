export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { normalizePlanKey, SAAS_PLANS } from '@/lib/tenant'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const [branchCount, userCount, payments] = await Promise.all([
            prisma.branch.count({ where: { tenantId: auth.tenantId } }),
            prisma.user.count({ where: { tenantId: auth.tenantId, role: { not: 'SUPER_ADMIN' } } }),
            prisma.subscriptionPayment.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { createdAt: 'desc' },
                take: 30
            })
        ])

        return NextResponse.json({
            tenant: auth.tenant,
            usage: { branchCount, userCount },
            plans: Object.values(SAAS_PLANS).filter(p => p.key !== 'TRIAL'),
            payments
        })
    } catch (error) {
        console.error('Error loading billing info:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات الباقة والاشتراك' }, { status: 500 })
    }
}

/**
 * POST /api/saas/billing
 * Intentionally permitted even when tenant is in READ_ONLY mode so expired subscribers can submit renewal proofs!
 */
export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة لإرسال طلب الاشتراك' }, { status: 403 })
        }

        const body = await request.json()
        const planKey = normalizePlanKey(body.plan)
        if (planKey === 'TRIAL') {
            return NextResponse.json({ error: 'يرجى اختيار باقة مدفوعة (الأساسية، الأعمال، أو المصانع)' }, { status: 400 })
        }

        const billingCycle = body.billingCycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY'
        const planCfg = SAAS_PLANS[planKey]
        const amountUSD = billingCycle === 'ANNUAL' ? planCfg.annualUSD : planCfg.monthlyUSD
        const paymentMethod = String(body.paymentMethod || 'BANKK').toUpperCase()
        const bankRef = body.bankRef ? String(body.bankRef).trim() : null

        if ((paymentMethod === 'BANKK' || paymentMethod === 'FAWRY' || paymentMethod === 'BANK_TRANSFER') && !bankRef) {
            return NextResponse.json({ error: 'يرجى إدخال رقم الإشعار البنكي أو المرجع للتحقق السريع' }, { status: 400 })
        }

        const payment = await prisma.subscriptionPayment.create({
            data: {
                tenantId: auth.tenantId,
                plan: planKey,
                billingCycle,
                amountUSD,
                amountLocal: parseFloat(String(body.amountLocal || '0')) || 0,
                currency: body.currency ? String(body.currency).toUpperCase() : auth.tenant.baseCurrency,
                paymentMethod,
                bankRef,
                senderName: body.senderName ? String(body.senderName).trim() : auth.displayName,
                notes: body.notes ? String(body.notes).trim() : null,
                status: 'PENDING'
            }
        })

        return NextResponse.json({ success: true, payment }, { status: 201 })
    } catch (error) {
        console.error('Error submitting subscription payment:', error)
        return NextResponse.json({ error: 'فشل إرسال طلب الاشتراك' }, { status: 500 })
    }
}
