export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const session = await prisma.stocktakeSession.findUnique({
            where: { id },
            include: {
                branch: { select: { id: true, name: true } },
                items: true
            }
        })
        if (!session || !auth.tenantBranchIds.includes(session.branchId)) {
            return NextResponse.json({ error: 'جلسة الجرد غير موجودة' }, { status: 404 })
        }
        if (session.status === 'APPROVED') {
            return NextResponse.json({ error: 'تم اعتماد هذه الجلسة مسبقاً ولا يمكن تعديلها' }, { status: 400 })
        }

        const body = await request.json()
        const action = String(body.action || 'SAVE_COUNTS').toUpperCase()

        if (action === 'SAVE_COUNTS' || action === 'SUBMIT_FOR_APPROVAL') {
            const incomingItems: Array<{ id: number; countedQuantity: number | null; notes?: string | null }> =
                Array.isArray(body.items) ? body.items : []

            const itemMap = new Map(incomingItems.map(i => [Number(i.id), i]))

            const updated = await prisma.$transaction(async tx => {
                let varianceItems = 0
                let totalVarianceQty = 0
                let totalVarianceVal = 0

                for (const dbItem of session.items) {
                    const patch = itemMap.get(dbItem.id)
                    const counted =
                        patch && patch.countedQuantity !== null && patch.countedQuantity !== undefined && String(patch.countedQuantity) !== ''
                            ? Math.max(0, parseInt(String(patch.countedQuantity), 10) || 0)
                            : dbItem.countedQuantity ?? dbItem.systemQuantity
                    const variance = counted - dbItem.systemQuantity
                    const varianceValue = Math.round(variance * (dbItem.unitPrice || 0))
                    if (variance !== 0) {
                        varianceItems += 1
                        totalVarianceQty += variance
                        totalVarianceVal += varianceValue
                    }
                    await tx.stocktakeItem.update({
                        where: { id: dbItem.id },
                        data: {
                            countedQuantity: counted,
                            variance,
                            varianceValue,
                            notes: patch?.notes !== undefined ? (patch.notes?.trim() || null) : dbItem.notes
                        }
                    })
                }

                return tx.stocktakeSession.update({
                    where: { id },
                    data: {
                        status: action === 'SUBMIT_FOR_APPROVAL' ? 'PENDING_APPROVAL' : 'DRAFT',
                        varianceItems,
                        totalVarianceQty,
                        totalVarianceVal,
                        notes: body.notes !== undefined ? (body.notes?.trim() || null) : session.notes
                    },
                    include: {
                        branch: { select: { id: true, name: true } },
                        items: { orderBy: { productName: 'asc' } }
                    }
                })
            })

            if (action === 'SUBMIT_FOR_APPROVAL') {
                await prisma.notification.create({
                    data: {
                        title: `📋 جلسة جرد #${session.sessionNumber} بانتظار اعتماد المدير`,
                        message: `أكمل (${auth.displayName}) جرد (${session.branch.name}) — عدد الأصناف بها فرق: ${updated.varianceItems} (صافي فرق القيمة: ${updated.totalVarianceVal.toLocaleString()} ج.س).`,
                        type: updated.varianceItems > 0 ? 'WARNING' : 'INFO',
                        branchId: session.branchId
                    }
                })
            }

            return NextResponse.json(updated)
        }

        if (action === 'APPROVE') {
            if (!hasPermission(auth, 'canApproveStocktake')) {
                return NextResponse.json({ error: 'اعتماد جلسات الجرد وتعديل الأرصدة متاح للمدير والمصرّح لهم فقط' }, { status: 403 })
            }

            const approved = await prisma.$transaction(async tx => {
                let adjustedCount = 0
                for (const item of session.items) {
                    const finalQty = item.countedQuantity ?? item.systemQuantity
                    if (finalQty !== item.systemQuantity) {
                        await tx.product.update({
                            where: { id: item.productId },
                            data: { quantity: finalQty }
                        })
                        adjustedCount += 1
                    }
                }

                return tx.stocktakeSession.update({
                    where: { id },
                    data: {
                        status: 'APPROVED',
                        approvedById: auth.userId,
                        approvedByName: auth.displayName,
                        approvedAt: new Date()
                    },
                    include: {
                        branch: { select: { id: true, name: true } },
                        items: { orderBy: { productName: 'asc' } }
                    }
                })
            })

            await recordAuditLog({
                action: 'STOCKTAKE_APPROVE',
                severity: session.varianceItems > 0 ? 'WARNING' : 'INFO',
                entityType: 'STOCKTAKE',
                entityId: id,
                summary: `اعتماد جلسة الجرد #${session.sessionNumber} في (${session.branch.name}) — تم تعديل ${session.varianceItems} صنف (صافي فرق: ${session.totalVarianceVal.toLocaleString()} ج.س) بواسطة (${auth.displayName})`,
                details: {
                    sessionNumber: session.sessionNumber,
                    varianceItems: session.varianceItems,
                    totalVarianceQty: session.totalVarianceQty,
                    totalVarianceVal: session.totalVarianceVal
                },
                auth,
                branchId: session.branchId
            })

            return NextResponse.json(approved)
        }

        if (action === 'REJECT') {
            if (!hasPermission(auth, 'canApproveStocktake')) {
                return NextResponse.json({ error: 'صلاحية غير كافية لرفض جلسة الجرد' }, { status: 403 })
            }
            const rejected = await prisma.stocktakeSession.update({
                where: { id },
                data: {
                    status: 'REJECTED',
                    approvedById: auth.userId,
                    approvedByName: auth.displayName,
                    approvedAt: new Date()
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    items: { orderBy: { productName: 'asc' } }
                }
            })
            return NextResponse.json(rejected)
        }

        return NextResponse.json({ error: 'إجراء غير معروف' }, { status: 400 })
    } catch (error) {
        console.error('Error updating stocktake session:', error)
        return NextResponse.json({ error: 'فشل تحديث جلسة الجرد' }, { status: 500 })
    }
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const session = await prisma.stocktakeSession.findUnique({ where: { id } })
        if (!session || !auth.tenantBranchIds.includes(session.branchId)) {
            return NextResponse.json({ error: 'جلسة الجرد غير موجودة' }, { status: 404 })
        }
        if (session.status === 'APPROVED') {
            return NextResponse.json({ error: 'لا يمكن حذف جلسة جرد معتمدة حفاظاً على سجل التدقيق' }, { status: 400 })
        }

        await prisma.stocktakeSession.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting stocktake:', error)
        return NextResponse.json({ error: 'فشل حذف جلسة الجرد' }, { status: 500 })
    }
}
