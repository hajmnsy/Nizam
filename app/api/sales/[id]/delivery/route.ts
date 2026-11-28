export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    return handleDeliveryUpdate(request, params.id)
}

export async function PATCH(
    request: Request,
    { params }: { params: { id: string } }
) {
    return handleDeliveryUpdate(request, params.id)
}

async function handleDeliveryUpdate(request: Request, idParam: string) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(idParam)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        }

        const json = await request.json()
        const { deliveryStatus: explicitStatus, deliveredBy, deliveryNotes, deliveredAt, items } = json

        const existingSale = await prisma.sale.findUnique({
            where: { id },
            include: { items: { include: { product: true, dispatchBranch: true } } }
        })

        if (!existingSale) {
            return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 })
        }

        let finalStatus = explicitStatus
        const itemChangesSummary: string[] = []

        const updatedSale = await prisma.$transaction(async tx => {
            if (Array.isArray(items) && items.length > 0) {
                let totalOrdered = 0
                let totalDelivered = 0

                for (const existingItem of existingSale.items) {
                    const submittedItem = items.find((it: any) => it.id === existingItem.id)
                    let itemDelivered = existingItem.deliveredQuantity || 0

                    if (submittedItem && submittedItem.deliveredQuantity !== undefined) {
                        const newDeliv = Math.max(
                            0,
                            Math.min(existingItem.quantity, parseInt(submittedItem.deliveredQuantity) || 0)
                        )
                        if (newDeliv !== itemDelivered) {
                            itemChangesSummary.push(
                                `${existingItem.product?.name || 'صنف'}: من ${itemDelivered} إلى ${newDeliv}`
                            )
                        }
                        itemDelivered = newDeliv
                        await tx.saleItem.update({
                            where: { id: existingItem.id },
                            data: {
                                deliveredQuantity: itemDelivered,
                                deliveredByUserName: auth?.displayName ?? undefined
                            }
                        })
                    }

                    totalOrdered += existingItem.quantity
                    totalDelivered += itemDelivered
                }

                if (totalDelivered === 0) {
                    finalStatus = 'PENDING'
                } else if (totalDelivered >= totalOrdered) {
                    finalStatus = 'DELIVERED'
                } else {
                    finalStatus = 'PARTIAL'
                }
            } else if (explicitStatus === 'DELIVERED') {
                for (const item of existingSale.items) {
                    await tx.saleItem.update({
                        where: { id: item.id },
                        data: {
                            deliveredQuantity: item.quantity,
                            deliveredByUserName: auth?.displayName ?? undefined
                        }
                    })
                }
                finalStatus = 'DELIVERED'
            } else if (explicitStatus === 'PENDING') {
                await tx.saleItem.updateMany({
                    where: { saleId: id },
                    data: { deliveredQuantity: 0 }
                })
                finalStatus = 'PENDING'
            }

            if (!finalStatus) finalStatus = 'PENDING'

            const saleUpdateData: any = {
                deliveryStatus: finalStatus,
                deliveredAt:
                    finalStatus !== 'PENDING'
                        ? deliveredAt
                            ? new Date(deliveredAt)
                            : existingSale.deliveredAt || new Date()
                        : null,
                updatedById: auth?.userId ?? null,
                updatedByName: auth?.displayName ?? null
            }

            if (deliveredBy !== undefined) saleUpdateData.deliveredBy = deliveredBy?.trim() || null
            if (deliveryNotes !== undefined) saleUpdateData.deliveryNotes = deliveryNotes?.trim() || null

            return tx.sale.update({
                where: { id },
                data: saleUpdateData,
                include: {
                    items: { include: { product: true, dispatchBranch: true } },
                    branch: true,
                    dispatchBranch: true
                }
            })
        })

        const statusArabic =
            finalStatus === 'DELIVERED'
                ? 'تسليم كامل'
                : finalStatus === 'PARTIAL'
                ? 'تسليم جزئي'
                : 'بانتظار الاستلام'

        await recordAuditLog({
            action: 'WAREHOUSE_DELIVERY_EDIT',
            severity: 'INFO',
            entityType: 'SALE',
            entityId: id,
            summary: `تعديل/صرف مخزني للفاتورة #${existingSale.invoiceNumber || id} بواسطة (${auth?.displayName || 'موظف المخزن'}) -> (${statusArabic})${itemChangesSummary.length > 0 ? ` [${itemChangesSummary.join(' | ')}]` : ''}`,
            details: {
                previousDeliveryStatus: existingSale.deliveryStatus,
                newDeliveryStatus: finalStatus,
                deliveredBy: updatedSale.deliveredBy,
                deliveryNotes: updatedSale.deliveryNotes,
                itemChanges: itemChangesSummary
            },
            auth,
            branchId: auth?.activeBranchId ?? existingSale.branchId
        })

        let message = 'تم تحديث حالة الاستلام بنجاح'
        if (finalStatus === 'DELIVERED') message = 'تم تأكيد استلام وصرف البضاعة بالكامل'
        else if (finalStatus === 'PARTIAL') message = 'تم تسجيل الاستلام الجزئي للبضاعة'
        else message = 'تم تصحيح الحالة إلى بانتظار الاستلام'

        return NextResponse.json({
            success: true,
            sale: updatedSale,
            message
        })
    } catch (error: any) {
        console.error('Error updating delivery status:', error)
        return NextResponse.json(
            {
                error: 'حدث خطأ أثناء تحديث حالة الاستلام',
                details: error instanceof Error ? error.message : String(error)
            },
            { status: 500 }
        )
    }
}
