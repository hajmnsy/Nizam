export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { POST as createSalePOST } from '@/app/api/sales/route'

export async function PATCH(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json(
                { error: 'صلاحية الاعتماد والرفض حصرية للمدير العام.' },
                { status: 403 }
            )
        }

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.approvalRequest.findUnique({
            where: { id },
            include: { branch: { select: { id: true, name: true } } }
        })
        if (!existing) return NextResponse.json({ error: 'طلب الاعتماد غير موجود' }, { status: 404 })
        if (existing.status !== 'PENDING') {
            return NextResponse.json({ error: 'تم البت في هذا الطلب مسبقاً.' }, { status: 400 })
        }

        const json = await request.json()
        const action = String(json.action || '').toUpperCase()
        const reviewNotes = json.reviewNotes ? String(json.reviewNotes).trim() : null

        if (action === 'REJECT') {
            const rejected = await prisma.approvalRequest.update({
                where: { id },
                data: {
                    status: 'REJECTED',
                    reviewedById: auth.userId,
                    reviewedByName: auth.displayName,
                    reviewedAt: new Date(),
                    reviewNotes
                }
            })

            await prisma.notification.create({
                data: {
                    title: `❌ رفض طلب الاعتماد #APR-${String(existing.requestNumber).padStart(4, '0')}`,
                    message: `تم رفض الطلب (${existing.title}) بواسطة المدير (${auth.displayName}).${reviewNotes ? ` السبب: ${reviewNotes}` : ''}`,
                    type: 'WARNING',
                    branchId: existing.branchId
                }
            })

            await recordAuditLog({
                action: 'APPROVAL_REQUEST_REJECT',
                severity: 'WARNING',
                entityType: 'APPROVAL_REQUEST',
                entityId: id,
                summary: `رفض طلب الاعتماد #APR-${String(existing.requestNumber).padStart(4, '0')} (${existing.title})`,
                details: { reviewNotes },
                auth,
                branchId: existing.branchId
            })

            return NextResponse.json({ success: true, request: rejected })
        }

        if (action === 'APPROVE' || action === 'APPROVE_AND_EXECUTE') {
            let resultSaleId: number | null = null
            let createdSale: any = null

            // If this is a POS sale request with stored payloadJson and Manager wants instant execution
            if (
                action === 'APPROVE_AND_EXECUTE' &&
                existing.payloadJson &&
                (existing.type === 'CREDIT_LIMIT_OVERRIDE' || existing.type === 'BELOW_MIN_MARGIN_SALE')
            ) {
                let parsedPayload: any = null
                try {
                    parsedPayload = JSON.parse(existing.payloadJson)
                } catch {
                    return NextResponse.json({ error: 'تعذر قراءة بيانات الفاتورة المرفقة بالطلب.' }, { status: 400 })
                }

                const saleReqBody = {
                    ...parsedPayload,
                    targetBranchId: existing.branchId,
                    overrideCreditLimit: true,
                    confirmBelowCost: true
                }

                const syntheticReq = new Request(request.url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(saleReqBody)
                })
                const saleRes = await createSalePOST(syntheticReq)
                const saleData = await saleRes.json().catch(() => ({}))

                if (!saleRes.ok) {
                    return NextResponse.json(
                        {
                            error: `تعذر إصدار الفاتورة تلقائياً: ${saleData.error || 'خطأ غير متوقع'}`,
                            details: saleData.details
                        },
                        { status: saleRes.status }
                    )
                }

                createdSale = saleData
                resultSaleId = saleData?.id ?? null
            }

            const updated = await prisma.approvalRequest.update({
                where: { id },
                data: {
                    status: resultSaleId ? 'EXECUTED' : 'APPROVED',
                    resultSaleId,
                    reviewedById: auth.userId,
                    reviewedByName: auth.displayName,
                    reviewedAt: new Date(),
                    reviewNotes
                }
            })

            await prisma.notification.create({
                data: {
                    title: resultSaleId
                        ? `✅ اعتماد وإصدار فاتورة #${createdSale?.invoiceNumber || resultSaleId} (طلب #APR-${String(existing.requestNumber).padStart(4, '0')})`
                        : `✅ اعتماد الطلب #APR-${String(existing.requestNumber).padStart(4, '0')}`,
                    message: resultSaleId
                        ? `وافق المدير (${auth.displayName}) على (${existing.title}) وتم إصدار الفاتورة #${createdSale?.invoiceNumber || resultSaleId} وترحيلها محاسبياً — جاهزة للطباعة من سجل المبيعات.`
                        : `تم اعتماد (${existing.title}) بواسطة المدير (${auth.displayName}).${reviewNotes ? ` ملاحظة: ${reviewNotes}` : ''}`,
                    type: 'SUCCESS',
                    branchId: existing.branchId
                }
            })

            await recordAuditLog({
                action: resultSaleId ? 'APPROVAL_REQUEST_EXECUTED' : 'APPROVAL_REQUEST_APPROVED',
                severity: 'INFO',
                entityType: 'APPROVAL_REQUEST',
                entityId: id,
                summary: resultSaleId
                    ? `اعتماد وتنفيذ طلب #APR-${String(existing.requestNumber).padStart(4, '0')} وإصدار فاتورة #${createdSale?.invoiceNumber || resultSaleId}`
                    : `اعتماد طلب #APR-${String(existing.requestNumber).padStart(4, '0')} (${existing.title})`,
                details: { resultSaleId, reviewNotes },
                auth,
                branchId: existing.branchId
            })

            return NextResponse.json({
                success: true,
                request: updated,
                createdSale
            })
        }

        return NextResponse.json({ error: 'إجراء غير مدعوم' }, { status: 400 })
    } catch (error) {
        console.error('Failed to review approval request:', error)
        return NextResponse.json({ error: 'تعذر معالجة طلب الاعتماد' }, { status: 500 })
    }
}
