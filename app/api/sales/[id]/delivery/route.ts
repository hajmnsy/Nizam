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

/**
 * Finds or clones a matching Product record in `targetBranchId` so stock-safe warehouse
 * redirection ALWAYS maps cleanly to the destination branch's exact inventory row.
 */
async function findOrCreateProductInBranch(tx: any, sourceProduct: any, targetBranchId: number) {
    let targetProd = null
    if (sourceProduct.sku) {
        targetProd = await tx.product.findFirst({
            where: { branchId: targetBranchId, sku: sourceProduct.sku }
        })
    }
    if (!targetProd) {
        targetProd = await tx.product.findFirst({
            where: { branchId: targetBranchId, name: sourceProduct.name }
        })
    }
    if (targetProd) return targetProd

    // Match or create category in target branch
    let targetCategoryId = sourceProduct.categoryId
    const srcCat = await tx.category.findUnique({ where: { id: sourceProduct.categoryId } })
    if (srcCat) {
        let destCat = await tx.category.findFirst({
            where: { branchId: targetBranchId, name: srcCat.name }
        })
        if (!destCat) {
            destCat = await tx.category.create({
                data: { name: srcCat.name, branchId: targetBranchId }
            })
        }
        targetCategoryId = destCat.id
    }

    return tx.product.create({
        data: {
            sku: sourceProduct.sku || null,
            name: sourceProduct.name,
            type: sourceProduct.type,
            thickness: sourceProduct.thickness,
            width: sourceProduct.width,
            length: sourceProduct.length,
            weightPerUnit: sourceProduct.weightPerUnit,
            price: sourceProduct.price,
            purchasePriceUSD: sourceProduct.purchasePriceUSD,
            transportCostUSD: sourceProduct.transportCostUSD,
            quantity: 0,
            unit: sourceProduct.unit,
            categoryId: targetCategoryId,
            branchId: targetBranchId
        }
    })
}

async function handleDeliveryUpdate(request: Request, idParam: string) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(idParam)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        }

        const json = await request.json()
        const {
            deliveryStatus: explicitStatus,
            deliveredBy,
            deliveryNotes,
            deliveredAt,
            items,
            warehouseChangeReason,
            vehicleNumber,
            driverName,
            driverPhone,
            receiverName
        } = json

        const existingSale = await prisma.sale.findUnique({
            where: { id },
            include: {
                branch: { select: { id: true, name: true } },
                dispatchBranch: { select: { id: true, name: true } },
                items: {
                    include: {
                        product: true,
                        dispatchBranch: { select: { id: true, name: true } }
                    },
                    orderBy: { id: 'asc' }
                }
            }
        })

        if (!existingSale) {
            return NextResponse.json({ error: 'الفاتورة غير موجودة' }, { status: 404 })
        }

        const allBranches = await prisma.branch.findMany({ select: { id: true, name: true } })
        const branchNameMap = new Map(allBranches.map(b => [b.id, b.name]))

        let finalStatus = explicitStatus
        const itemChangesSummary: string[] = []
        const warehouseTransferLogs: Array<{
            itemName: string
            quantity: number
            fromBranchId: number
            fromBranchName: string
            toBranchId: number
            toBranchName: string
            wasPartialSplit: boolean
        }> = []
        const dispatchedDeltaItems: Array<{
            saleItemId: number
            productId: number
            productName: string
            quantity: number
            dispatchBranchId: number
        }> = []
        let createdDispatch: any = null

        const updatedSale = await prisma.$transaction(async tx => {
            if (Array.isArray(items) && items.length > 0) {
                for (const existingItem of existingSale.items) {
                    const submittedItem = items.find((it: any) => Number(it.id) === existingItem.id)
                    if (!submittedItem) continue

                    const oldDelivered = existingItem.deliveredQuantity || 0
                    const newDeliv =
                        submittedItem.deliveredQuantity !== undefined
                            ? Math.max(0, Math.min(existingItem.quantity, parseInt(submittedItem.deliveredQuantity, 10) || 0))
                            : oldDelivered

                    const oldBranchId =
                        existingItem.dispatchBranchId || existingSale.dispatchBranchId || existingSale.branchId
                    const requestedBranchId =
                        submittedItem.dispatchBranchId !== undefined && submittedItem.dispatchBranchId !== null
                            ? parseInt(String(submittedItem.dispatchBranchId), 10)
                            : oldBranchId

                    const isChangingWarehouse =
                        !isNaN(requestedBranchId) &&
                        requestedBranchId > 0 &&
                        requestedBranchId !== oldBranchId &&
                        branchNameMap.has(requestedBranchId) &&
                        existingSale.status !== 'QUOTATION'

                    if (isChangingWarehouse && existingItem.product) {
                        const targetProduct = await findOrCreateProductInBranch(
                            tx,
                            existingItem.product,
                            requestedBranchId
                        )
                        const oldBranchName = branchNameMap.get(oldBranchId) || `فرع #${oldBranchId}`
                        const newBranchName = branchNameMap.get(requestedBranchId) || `فرع #${requestedBranchId}`

                        // Case A: Partial delivery ALREADY occurred in old branch -> split!
                        // Already-delivered units stay attributed to old branch; remaining units transfer to new branch!
                        if (oldDelivered > 0 && oldDelivered < existingItem.quantity && submittedItem.transferRemainingOnly !== false) {
                            const remainingToMove = existingItem.quantity - oldDelivered
                            const deliveredFromNewBranch = Math.max(0, newDeliv - oldDelivered)

                            // 1. Restore only the undelivered remaining units back to OLD branch stock
                            await tx.product.update({
                                where: { id: existingItem.productId },
                                data: { quantity: { increment: remainingToMove } }
                            })

                            // 2. Deduct those remaining units from NEW branch stock
                            await tx.product.update({
                                where: { id: targetProduct.id },
                                data: { quantity: { decrement: remainingToMove } }
                            })

                            // 3. Keep old SaleItem locked at alreadyDelivered units in OLD branch
                            const oldRatio = oldDelivered / existingItem.quantity
                            const remRatio = remainingToMove / existingItem.quantity
                            await tx.saleItem.update({
                                where: { id: existingItem.id },
                                data: {
                                    quantity: oldDelivered,
                                    deliveredQuantity: oldDelivered,
                                    unpaidQuantity:
                                        existingItem.unpaidQuantity !== null && existingItem.unpaidQuantity !== undefined
                                            ? Number((existingItem.unpaidQuantity * oldRatio).toFixed(4))
                                            : null
                                }
                            })

                            // 4. Create new split SaleItem assigned to NEW branch for the remaining units
                            const splitItem = await tx.saleItem.create({
                                data: {
                                    saleId: existingSale.id,
                                    productId: targetProduct.id,
                                    dispatchBranchId: requestedBranchId,
                                    quantity: remainingToMove,
                                    deliveredQuantity: deliveredFromNewBranch,
                                    deliveredByUserName: deliveredFromNewBranch > 0 ? (auth?.displayName ?? null) : null,
                                    unpaidQuantity:
                                        existingItem.unpaidQuantity !== null && existingItem.unpaidQuantity !== undefined
                                            ? Number((existingItem.unpaidQuantity * remRatio).toFixed(4))
                                            : null,
                                    price: existingItem.price,
                                    unitCostUSD: existingItem.unitCostUSD,
                                    transportCostUSD: existingItem.transportCostUSD,
                                    exchangeRateAtSale: existingItem.exchangeRateAtSale
                                }
                            })

                            if (deliveredFromNewBranch > 0) {
                                dispatchedDeltaItems.push({
                                    saleItemId: splitItem.id,
                                    productId: targetProduct.id,
                                    productName: existingItem.product.name,
                                    quantity: deliveredFromNewBranch,
                                    dispatchBranchId: requestedBranchId
                                })
                            }

                            warehouseTransferLogs.push({
                                itemName: existingItem.product.name,
                                quantity: remainingToMove,
                                fromBranchId: oldBranchId,
                                fromBranchName: oldBranchName,
                                toBranchId: requestedBranchId,
                                toBranchName: newBranchName,
                                wasPartialSplit: true
                            })
                            itemChangesSummary.push(
                                `تحويل المتبقي (${remainingToMove}× ${existingItem.product.name}) من (${oldBranchName}) إلى (${newBranchName})${deliveredFromNewBranch > 0 ? ` وصرف ${deliveredFromNewBranch}` : ''}`
                            )
                        } else {
                            // Case B: Full item warehouse transfer (0 delivered so far, or full warehouse correction)
                            // 1. Restore full quantity back to OLD branch stock
                            await tx.product.update({
                                where: { id: existingItem.productId },
                                data: { quantity: { increment: existingItem.quantity } }
                            })

                            // 2. Deduct full quantity from NEW branch stock
                            await tx.product.update({
                                where: { id: targetProduct.id },
                                data: { quantity: { decrement: existingItem.quantity } }
                            })

                            // 3. Reassign SaleItem to NEW branch & targetProduct
                            await tx.saleItem.update({
                                where: { id: existingItem.id },
                                data: {
                                    productId: targetProduct.id,
                                    dispatchBranchId: requestedBranchId,
                                    deliveredQuantity: newDeliv,
                                    deliveredByUserName:
                                        newDeliv > 0 ? (auth?.displayName ?? existingItem.deliveredByUserName) : null
                                }
                            })

                            if (newDeliv > oldDelivered) {
                                dispatchedDeltaItems.push({
                                    saleItemId: existingItem.id,
                                    productId: targetProduct.id,
                                    productName: existingItem.product.name,
                                    quantity: newDeliv - oldDelivered,
                                    dispatchBranchId: requestedBranchId
                                })
                            }

                            warehouseTransferLogs.push({
                                itemName: existingItem.product.name,
                                quantity: existingItem.quantity,
                                fromBranchId: oldBranchId,
                                fromBranchName: oldBranchName,
                                toBranchId: requestedBranchId,
                                toBranchName: newBranchName,
                                wasPartialSplit: false
                            })
                            itemChangesSummary.push(
                                `تغيير مخزن (${existingItem.quantity}× ${existingItem.product.name}) من (${oldBranchName}) إلى (${newBranchName})${newDeliv !== oldDelivered ? ` [صرف: ${oldDelivered}→${newDeliv}]` : ''}`
                            )
                        }
                    } else if (newDeliv !== oldDelivered) {
                        itemChangesSummary.push(
                            `${existingItem.product?.name || 'صنف'}: من ${oldDelivered} إلى ${newDeliv}`
                        )
                        await tx.saleItem.update({
                            where: { id: existingItem.id },
                            data: {
                                deliveredQuantity: newDeliv,
                                deliveredByUserName: newDeliv > 0 ? (auth?.displayName ?? undefined) : null
                            }
                        })
                        if (newDeliv > oldDelivered) {
                            dispatchedDeltaItems.push({
                                saleItemId: existingItem.id,
                                productId: existingItem.productId,
                                productName: existingItem.product?.name || `صنف #${existingItem.productId}`,
                                quantity: newDeliv - oldDelivered,
                                dispatchBranchId: oldBranchId
                            })
                        }
                    }
                }

                // Re-query all items after any splits/updates to compute exact status & header dispatchBranchId
                const refreshedItems = await tx.saleItem.findMany({ where: { saleId: id } })
                const totalOrdered = refreshedItems.reduce((s, it) => s + it.quantity, 0)
                const totalDelivered = refreshedItems.reduce((s, it) => s + (it.deliveredQuantity || 0), 0)

                if (totalDelivered === 0) finalStatus = 'PENDING'
                else if (totalDelivered >= totalOrdered) finalStatus = 'DELIVERED'
                else finalStatus = 'PARTIAL'

                // Send inter-branch notifications when warehouse changes occurred
                for (const tr of warehouseTransferLogs) {
                    await tx.notification.create({
                        data: {
                            title: `🔄 تحويل صرف فاتورة #${existingSale.invoiceNumber || id} لمخزن آخر`,
                            message: `تم تحويل (${tr.quantity}× ${tr.itemName}) للعميل (${existingSale.customer}) من مخزنكم (${tr.fromBranchName}) إلى (${tr.toBranchName}) بواسطة (${auth?.displayName || 'المخزنجي'})، وتمت إعادة الكمية لرصيد مخزنكم تلقائياً.${warehouseChangeReason ? ` السبب: ${warehouseChangeReason}` : ''}`,
                            type: 'INFO',
                            branchId: tr.fromBranchId
                        }
                    })
                    await tx.notification.create({
                        data: {
                            title: `📦 توجيه استلام محوَّل من (${tr.fromBranchName}) — فاتورة #${existingSale.invoiceNumber || id}`,
                            message: `تم توجيه (${tr.quantity}× ${tr.itemName}) للعميل (${existingSale.customer}) للاستلام من مخزنكم (${tr.toBranchName}) وخصمها من رصيدكم.${warehouseChangeReason ? ` السبب: ${warehouseChangeReason}` : ''}`,
                            type: 'WARNING',
                            branchId: tr.toBranchId
                        }
                    })
                }
            } else if (explicitStatus === 'DELIVERED') {
                for (const item of existingSale.items) {
                    const prevDeliv = item.deliveredQuantity || 0
                    const delta = Math.max(0, item.quantity - prevDeliv)
                    if (delta > 0) {
                        dispatchedDeltaItems.push({
                            saleItemId: item.id,
                            productId: item.productId,
                            productName: item.product?.name || `صنف #${item.productId}`,
                            quantity: delta,
                            dispatchBranchId: item.dispatchBranchId || existingSale.dispatchBranchId || existingSale.branchId
                        })
                    }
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

            // Compute clean header dispatchBranchId from current items
            const currentItems = await tx.saleItem.findMany({
                where: { saleId: id },
                select: { dispatchBranchId: true }
            })
            const distinctBranches = Array.from(
                new Set(currentItems.map(i => i.dispatchBranchId).filter((b): b is number => Boolean(b)))
            )
            const nextHeaderDispatchBranchId =
                distinctBranches.length === 1
                    ? distinctBranches[0]
                    : distinctBranches.find(b => b !== existingSale.branchId) || existingSale.dispatchBranchId || existingSale.branchId

            const saleUpdateData: any = {
                deliveryStatus: finalStatus,
                dispatchBranchId: nextHeaderDispatchBranchId,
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
            if (vehicleNumber !== undefined && String(vehicleNumber || '').trim()) {
                saleUpdateData.vehicleNumber = String(vehicleNumber).trim()
            }
            if (driverName !== undefined && String(driverName || '').trim()) {
                saleUpdateData.driverName = String(driverName).trim()
            }

            // Auto-issue a numbered Official Gate Pass (DeliveryDispatch) whenever positive quantities are dispatched!
            if (dispatchedDeltaItems.length > 0 && existingSale.status !== 'QUOTATION') {
                const maxDisp = await tx.deliveryDispatch.aggregate({ _max: { dispatchNumber: true } })
                const nextDispatchNum = (maxDisp._max.dispatchNumber || 0) + 1
                const dispatchBranchForPass =
                    dispatchedDeltaItems[0]?.dispatchBranchId || auth?.activeBranchId || nextHeaderDispatchBranchId

                createdDispatch = await tx.deliveryDispatch.create({
                    data: {
                        dispatchNumber: nextDispatchNum,
                        saleId: existingSale.id,
                        branchId: dispatchBranchForPass,
                        vehicleNumber: vehicleNumber ? String(vehicleNumber).trim() : existingSale.vehicleNumber || null,
                        driverName: driverName ? String(driverName).trim() : existingSale.driverName || null,
                        driverPhone: driverPhone ? String(driverPhone).trim() : null,
                        receiverName:
                            (receiverName ? String(receiverName).trim() : null) ||
                            (deliveredBy ? String(deliveredBy).trim() : null) ||
                            existingSale.customer ||
                            null,
                        dispatchedBy: auth?.displayName || 'أمين المخزن',
                        notes: deliveryNotes ? String(deliveryNotes).trim() : null,
                        dispatchedAt: deliveredAt ? new Date(deliveredAt) : new Date(),
                        items: {
                            create: dispatchedDeltaItems.map(d => ({
                                saleItemId: d.saleItemId,
                                productId: d.productId,
                                productName: d.productName,
                                quantity: d.quantity,
                                dispatchBranchId: d.dispatchBranchId
                            }))
                        }
                    },
                    include: {
                        items: true,
                        branch: { select: { id: true, name: true } }
                    }
                })
            }

            return tx.sale.update({
                where: { id },
                data: saleUpdateData,
                include: {
                    items: {
                        include: { product: true, dispatchBranch: true },
                        orderBy: { id: 'asc' }
                    },
                    dispatches: {
                        include: {
                            items: true,
                            branch: { select: { id: true, name: true } }
                        },
                        orderBy: { dispatchedAt: 'desc' }
                    },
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
            action: warehouseTransferLogs.length > 0 ? 'WAREHOUSE_BRANCH_CHANGE' : 'WAREHOUSE_DELIVERY_EDIT',
            severity: warehouseTransferLogs.length > 0 ? 'WARNING' : 'INFO',
            entityType: 'SALE',
            entityId: id,
            summary: `${warehouseTransferLogs.length > 0 ? 'تغيير مخزن الصرف وتحديث الاستلام' : 'تعديل/صرف مخزني'} للفاتورة #${existingSale.invoiceNumber || id} بواسطة (${auth?.displayName || 'موظف المخزن'}) -> (${statusArabic})${itemChangesSummary.length > 0 ? ` [${itemChangesSummary.join(' | ')}]` : ''}`,
            details: {
                previousDeliveryStatus: existingSale.deliveryStatus,
                newDeliveryStatus: finalStatus,
                deliveredBy: updatedSale.deliveredBy,
                deliveryNotes: updatedSale.deliveryNotes,
                warehouseChangeReason: warehouseChangeReason || null,
                warehouseTransfers: warehouseTransferLogs,
                itemChanges: itemChangesSummary
            },
            auth,
            branchId: auth?.activeBranchId ?? existingSale.branchId
        })

        let message = 'تم تحديث حالة الاستلام بنجاح'
        if (warehouseTransferLogs.length > 0) {
            message = `تم تحويل المخزن ونقل الأرصدة وتحديث حالة الاستلام (${statusArabic}) بنجاح!`
        } else if (finalStatus === 'DELIVERED') {
            message = 'تم تأكيد استلام وصرف البضاعة بالكامل'
        } else if (finalStatus === 'PARTIAL') {
            message = 'تم تسجيل الاستلام الجزئي للبضاعة'
        } else {
            message = 'تم تصحيح الحالة إلى بانتظار الاستلام'
        }

        return NextResponse.json({
            success: true,
            sale: updatedSale,
            createdDispatch,
            warehouseTransfers: warehouseTransferLogs,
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
