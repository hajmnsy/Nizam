export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const body = await request.json().catch(() => ({}))

        const existing = await prisma.stockTransfer.findUnique({
            where: { id },
            include: {
                fromBranch: { select: { id: true, name: true } },
                toBranch: { select: { id: true, name: true } },
                items: true
            }
        })

        if (!existing || !auth!.tenantBranchIds.includes(existing.fromBranchId)) {
            return NextResponse.json({ error: 'إذن التحويل غير موجود' }, { status: 404 })
        }

        if (existing.status === 'COMPLETED') {
            return NextResponse.json({ error: 'تم تأكيد استلام هذا التحويل مسبقاً' }, { status: 400 })
        }

        const updated = await prisma.$transaction(async tx => {
            for (const item of existing.items) {
                await tx.product.update({
                    where: { id: item.targetProductId },
                    data: { quantity: { increment: item.quantity } }
                })
            }

            const tr = await tx.stockTransfer.update({
                where: { id },
                data: {
                    status: 'COMPLETED',
                    receivedAt: new Date(),
                    receivedBy: body.receivedBy?.trim() || auth?.displayName || 'أمين المخزن'
                },
                include: {
                    fromBranch: { select: { id: true, name: true } },
                    toBranch: { select: { id: true, name: true } },
                    items: {
                        include: {
                            sourceProduct: { select: { id: true, name: true, quantity: true } },
                            targetProduct: { select: { id: true, name: true, quantity: true } }
                        }
                    }
                }
            })

            await tx.notification.create({
                data: {
                    title: `تم استلام التحويل المخزني #${existing.transferNumber} في (${existing.toBranch.name})`,
                    message: `أكد (${tr.receivedBy}) استلام كامل البضاعة المحولة في مخزن ${existing.toBranch.name} وتمت إضافتها للمخزون.`,
                    type: 'INFO',
                    branchId: existing.fromBranchId
                }
            })

            return tr
        })

        await recordAuditLog({
            action: 'STOCK_TRANSFER_RECEIVE',
            severity: 'INFO',
            entityType: 'STOCK_TRANSFER',
            entityId: id,
            summary: `تأكيد استلام التحويل المخزني #${existing.transferNumber} في (${existing.toBranch.name}) وإضافة الكميات للمخزون`,
            auth,
            branchId: existing.toBranchId
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('Error confirming transfer receipt:', error)
        return NextResponse.json({ error: error?.message || 'فشل تأكيد استلام التحويل' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.stockTransfer.findUnique({
            where: { id },
            include: {
                fromBranch: { select: { id: true, name: true } },
                toBranch: { select: { id: true, name: true } },
                items: true
            }
        })

        if (!existing || !auth!.tenantBranchIds.includes(existing.fromBranchId)) {
            return NextResponse.json({ error: 'إذن التحويل غير موجود' }, { status: 404 })
        }

        await prisma.$transaction(async tx => {
            for (const item of existing.items) {
                // Always restore source branch stock
                await tx.product.update({
                    where: { id: item.sourceProductId },
                    data: { quantity: { increment: item.quantity } }
                })

                // If transfer was COMPLETED, also reverse destination branch increment
                if (existing.status === 'COMPLETED') {
                    await tx.product.update({
                        where: { id: item.targetProductId },
                        data: { quantity: { decrement: item.quantity } }
                    })
                }
            }

            if (existing.expenseId) {
                await tx.expense.deleteMany({ where: { id: existing.expenseId } })
            }

            await tx.stockTransfer.delete({ where: { id } })
        })

        await recordAuditLog({
            action: 'STOCK_TRANSFER_DELETE',
            severity: 'WARNING',
            entityType: 'STOCK_TRANSFER',
            entityId: id,
            summary: `إلغاء وحذف إذن التحويل #${existing.transferNumber} (${existing.fromBranch.name} ⬅️ ${existing.toBranch.name}) واستعادة أرصدة المخازن${existing.expenseId ? ' وحذف قيد منصرف العتالة والترحيل المرتبط' : ''}`,
            auth,
            branchId: existing.fromBranchId
        })

        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('Error deleting stock transfer:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف إذن التحويل' }, { status: 500 })
    }
}
