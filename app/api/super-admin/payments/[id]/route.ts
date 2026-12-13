export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { normalizePlanKey, SAAS_PLANS, serializeTenantPublic } from '@/lib/tenant'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'صلاحية Super Admin مطلوبة' }, { status: 403 })
        }

        const paymentId = parseInt(params.id, 10)
        if (isNaN(paymentId)) return NextResponse.json({ error: 'معرف الطلب غير صالح' }, { status: 400 })

        const payment = await prisma.subscriptionPayment.findUnique({
            where: { id: paymentId },
            include: { tenant: true }
        })
        if (!payment) return NextResponse.json({ error: 'طلب الاشتراك غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = body.action === 'REJECT' ? 'REJECT' : 'APPROVE'

        if (action === 'REJECT') {
            const rejected = await prisma.subscriptionPayment.update({
                where: { id: paymentId },
                data: {
                    status: 'REJECTED',
                    notes: body.notes ? `${payment.notes || ''} | رفض: ${body.notes}` : payment.notes,
                    reviewedById: auth.userId,
                    reviewedAt: new Date()
                }
            })
            return NextResponse.json({ success: true, payment: rejected })
        }

        const planKey = normalizePlanKey(payment.plan)
        const planCfg = SAAS_PLANS[planKey]
        const daysToAdd = payment.billingCycle === 'ANNUAL' ? 365 : 30
        const currentEndMs = Math.max(
            Date.now(),
            payment.tenant.subscriptionEndsAt ? payment.tenant.subscriptionEndsAt.getTime() : 0
        )
        const nextEndDate = new Date(currentEndMs + daysToAdd * 24 * 60 * 60 * 1000)

        const result = await prisma.$transaction(async tx => {
            const approvedPayment = await tx.subscriptionPayment.update({
                where: { id: paymentId },
                data: {
                    status: 'APPROVED',
                    reviewedById: auth.userId,
                    reviewedAt: new Date()
                }
            })

            const updatedTenant = await tx.tenant.update({
                where: { id: payment.tenantId },
                data: {
                    plan: planKey,
                    subscriptionStatus: 'ACTIVE',
                    isActive: true,
                    subscriptionEndsAt: nextEndDate,
                    maxBranches: planCfg.maxBranches,
                    maxUsers: planCfg.maxUsers,
                    enabledModules: JSON.stringify(planCfg.entitledModules)
                }
            })

            const firstBranch = await tx.branch.findFirst({
                where: { tenantId: payment.tenantId },
                orderBy: { id: 'asc' }
            })
            if (firstBranch) {
                await tx.notification.create({
                    data: {
                        title: `✅ تم تفعيل اشتراكك — ${planCfg.nameAr}`,
                        message: `تم اعتماد إشعار السداد وتفعيل باقة (${planCfg.nameAr}) بنجاح حتى تاريخ ${nextEndDate.toLocaleDateString('ar-SD')}.`,
                        type: 'SUCCESS',
                        branchId: firstBranch.id
                    }
                })
            }

            return { approvedPayment, updatedTenant }
        })

        return NextResponse.json({
            success: true,
            payment: result.approvedPayment,
            tenant: serializeTenantPublic(result.updatedTenant)
        })
    } catch (error: any) {
        console.error('Error reviewing subscription payment:', error)
        return NextResponse.json({ error: error?.message || 'فشل مراجعة طلب الاشتراك' }, { status: 500 })
    }
}
