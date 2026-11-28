export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { extractAndValidateTransfers, getSudanDateStr } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const id = parseInt(params.id)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })
        }

        const branchId = await resolveBranchId()

        const includeRelations = {
            branch: { select: { id: true, name: true, code: true, phone: true, address: true } },
            dispatchBranch: { select: { id: true, name: true, code: true, phone: true, address: true } },
            createdBy: { select: { id: true, username: true, fullName: true, role: true } },
            customerRel: {
                select: {
                    id: true,
                    name: true,
                    phone: true,
                    sales: {
                        select: { id: true, total: true, paidAmount: true, remainingAmount: true, status: true }
                    },
                    deposits: {
                        select: { id: true, amount: true, currency: true, currencyRate: true }
                    }
                }
            },
            items: {
                include: {
                    product: true,
                    dispatchBranch: { select: { id: true, name: true, code: true, phone: true, address: true } }
                }
            },
            payments: true
        }

        // Lookup by primary key id first (canonical for /sales/[id]), then fallback to invoiceNumber in current branch
        let sale = await prisma.sale.findUnique({
            where: { id },
            include: includeRelations
        })

        if (!sale) {
            sale = await prisma.sale.findFirst({
                where: { branchId, invoiceNumber: id },
                include: includeRelations
            })
        }

        if (!sale) {
            return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
        }

        // Attach edit history (Cashier & Warehouse edits) from AuditLog
        const editHistory = await prisma.auditLog.findMany({
            where: {
                entityType: 'SALE',
                entityId: String(sale.id)
            },
            orderBy: { createdAt: 'desc' },
            take: 25
        })

        return NextResponse.json({ ...sale, editHistory })
    } catch (error) {
        console.error('Error fetching sale:', error)
        return NextResponse.json({ error: 'Error fetching sale' }, { status: 500 })
    }
}

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const json = await request.json()
        const { status, items, discount, customer, createdAt } = json

        let parsedCreatedAt: Date | undefined = undefined
        if (createdAt) {
            const todayLocalStr = getSudanDateStr()
            if (createdAt === todayLocalStr) {
                parsedCreatedAt = new Date()
            } else {
                parsedCreatedAt = new Date(`${createdAt}T00:00:00.000+02:00`)
            }
        }

        // Scenario 0: Delivery status update
        if (json.deliveryStatus !== undefined || status === 'DELIVERED') {
            const targetDeliveryStatus = json.deliveryStatus || (status === 'DELIVERED' ? 'DELIVERED' : 'PENDING')
            const updatedSale = await prisma.sale.update({
                where: { id },
                data: {
                    deliveryStatus: targetDeliveryStatus,
                    deliveredAt:
                        targetDeliveryStatus === 'DELIVERED'
                            ? json.deliveredAt
                                ? new Date(json.deliveredAt)
                                : new Date()
                            : null,
                    updatedById: auth?.userId ?? null,
                    updatedByName: auth?.displayName ?? null,
                    ...(json.deliveredBy !== undefined && { deliveredBy: json.deliveredBy?.trim() || null }),
                    ...(json.deliveryNotes !== undefined && { deliveryNotes: json.deliveryNotes?.trim() || null })
                }
            })

            await recordAuditLog({
                action: 'WAREHOUSE_DELIVERY_EDIT',
                severity: 'INFO',
                entityType: 'SALE',
                entityId: id,
                summary: `قام (${auth?.displayName || 'موظف المخزن'}) بتعديل حالة تسليم الفاتورة #${updatedSale.invoiceNumber || id} إلى (${targetDeliveryStatus})`,
                auth,
                branchId: updatedSale.branchId
            })

            return NextResponse.json(updatedSale)
        }

        // Scenario 1: Converting QUOTATION to PAID
        if (status === 'PAID' && !items) {
            const sale = await prisma.sale.findUnique({
                where: { id },
                include: { items: true }
            })

            if (!sale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
            if (sale.status === 'PAID') return NextResponse.json({ error: 'Sale already paid' }, { status: 400 })

            const updatedSale = await prisma.$transaction(async tx => {
                for (const item of sale.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { quantity: { decrement: item.quantity } }
                    })
                }

                const branchId = sale.branchId
                let newInvoiceNumber = sale.invoiceNumber
                if (!newInvoiceNumber) {
                    const maxInvoice = await tx.sale.aggregate({
                        where: { branchId },
                        _max: { invoiceNumber: true }
                    })
                    newInvoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
                }

                return tx.sale.update({
                    where: { id },
                    data: {
                        status: 'PAID',
                        paidAmount: sale.total - sale.discount,
                        remainingAmount: 0,
                        invoiceNumber: newInvoiceNumber,
                        updatedById: auth?.userId ?? null,
                        updatedByName: auth?.displayName ?? null,
                        ...(parsedCreatedAt && { createdAt: parsedCreatedAt }),
                        payments:
                            sale.total - sale.discount > 0
                                ? {
                                      create: {
                                          amount: sale.total - sale.discount,
                                          createdById: auth?.userId ?? null
                                      }
                                  }
                                : undefined
                    }
                })
            })

            await recordAuditLog({
                action: 'CASHIER_EDIT_SALE',
                severity: 'INFO',
                entityType: 'SALE',
                entityId: id,
                summary: `قام (${auth?.displayName || 'الكاشير'}) بتحويل عرض السعر إلى فاتورة بيع معتمدة #${updatedSale.invoiceNumber || id}`,
                auth,
                branchId: updatedSale.branchId
            })

            return NextResponse.json(updatedSale)
        }

        // Scenario 2: Full Invoice Editing by Cashier / Admin
        if (items && Array.isArray(items)) {
            const originalSale = await prisma.sale.findUnique({
                where: { id },
                include: { items: true }
            })

            if (!originalSale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })

            // Same-Day Editing Rule for non-admins (Admins may edit anytime)
            if (auth?.role !== 'ADMIN') {
                const saleDay = getSudanDateStr(originalSale.createdAt)
                const todayDay = getSudanDateStr()
                if (saleDay !== todayDay) {
                    return NextResponse.json(
                        {
                            error: 'عذراً، تم إغلاق يومية هذه الفاتورة في تاريخ سابق ولا يمكن تعديلها إلا بصلاحية المدير العام، أو عبر صفحة "راجع البضاعة".'
                        },
                        { status: 400 }
                    )
                }
            }

            const newSubtotal = items.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0)
            const newTotal = Math.max(0, Math.round(newSubtotal - (discount || 0)))

            const targetStatus = status || originalSale.status
            let newPaidAmount = newTotal
            if (targetStatus === 'CREDIT' && json.paidAmount !== undefined) {
                newPaidAmount = Math.min(parseFloat(json.paidAmount), newTotal)
            } else if (targetStatus === 'QUOTATION') {
                newPaidAmount = 0
            }
            const newRemainingAmount = Math.max(0, newTotal - newPaidAmount)
            const finalStatus = newRemainingAmount === 0 && targetStatus === 'CREDIT' ? 'PAID' : targetStatus

            // Validate bank receipts on edit (excluding current saleId!)
            const effectivePaymentMethod = json.paymentMethod || originalSale.paymentMethod
            const effectiveReceiptDate = getSudanDateStr(createdAt || originalSale.createdAt)
            let validatedEditTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []

            if (
                finalStatus !== 'QUOTATION' &&
                (effectivePaymentMethod === 'BANK' || effectivePaymentMethod === 'MULTIPLE') &&
                (json.bankTransfers !== undefined || json.bankRef !== undefined)
            ) {
                const extraction = extractAndValidateTransfers({
                    bankTransfersJson: json.bankTransfers,
                    fallbackBankName: json.bankName ?? originalSale.bankName,
                    fallbackBankRef: json.bankRef ?? originalSale.bankRef,
                    fallbackAmount: parseFloat(json.bankAmount ?? String(originalSale.bankAmount || newPaidAmount)),
                    defaultReceiptDate: effectiveReceiptDate
                })

                if (extraction.intraPayloadDuplicate) {
                    return NextResponse.json(
                        { error: `رقم الإشعار (${extraction.intraPayloadDuplicate}) مكرر داخل نفس الفاتورة!` },
                        { status: 409 }
                    )
                }

                validatedEditTransfers = extraction.transfers
                if (validatedEditTransfers.length > 0) {
                    const dupMatch = await prisma.bankReceiptRegistry.findFirst({
                        where: {
                            NOT: { saleId: id },
                            OR: validatedEditTransfers.map(t => ({
                                receiptDate: t.receiptDate,
                                normalizedRef: t.normalizedRef
                            }))
                        },
                        include: { branch: { select: { name: true } } }
                    })

                    if (dupMatch) {
                        return NextResponse.json(
                            {
                                code: 'DUPLICATE_BANK_RECEIPT',
                                error: `إشعار مكرر بنفس اليوم (${dupMatch.receiptDate})! آخر 5 أرقام (${dupMatch.normalizedRef}) مسجلة في فاتورة #${dupMatch.invoiceNumber || dupMatch.saleId} باسم (${dupMatch.customerName}).`
                            },
                            { status: 409 }
                        )
                    }
                }
            }

            const updatedSale = await prisma.$transaction(async tx => {
                if (originalSale.status === 'PAID' || originalSale.status === 'CREDIT') {
                    for (const oldItem of originalSale.items) {
                        await tx.product.update({
                            where: { id: oldItem.productId },
                            data: { quantity: { increment: oldItem.quantity } }
                        })
                    }
                }

                await tx.saleItem.deleteMany({ where: { saleId: id } })

                const newItemsData = []
                for (const item of items) {
                    const itemDispatchId = item.dispatchBranchId
                        ? parseInt(item.dispatchBranchId)
                        : originalSale.dispatchBranchId || originalSale.branchId
                    let targetProductId = parseInt(item.productId)
                    const origProd = await tx.product.findUnique({ where: { id: targetProductId } })

                    if (origProd && origProd.branchId !== itemDispatchId) {
                        const targetBranchProd = await tx.product.findFirst({
                            where: origProd.sku
                                ? { branchId: itemDispatchId, sku: origProd.sku }
                                : { branchId: itemDispatchId, name: origProd.name }
                        })
                        if (targetBranchProd) targetProductId = targetBranchProd.id
                    }

                    newItemsData.push({
                        productId: targetProductId,
                        quantity: parseInt(item.quantity),
                        deliveredQuantity: parseInt(item.deliveredQuantity) || 0,
                        price: parseFloat(item.price),
                        unitCostUSD: origProd?.purchasePriceUSD || 0,
                        transportCostUSD: origProd?.transportCostUSD ?? 15,
                        dispatchBranchId: itemDispatchId
                    })

                    if (finalStatus === 'PAID' || finalStatus === 'CREDIT') {
                        await tx.product.update({
                            where: { id: targetProductId },
                            data: { quantity: { decrement: parseInt(item.quantity) } }
                        })
                    }
                }

                let newInvoiceNumber = originalSale.invoiceNumber
                if (!newInvoiceNumber && finalStatus !== 'QUOTATION') {
                    const maxInvoice = await tx.sale.aggregate({
                        where: { branchId: originalSale.branchId },
                        _max: { invoiceNumber: true }
                    })
                    newInvoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
                }

                const paymentDiff = newPaidAmount - originalSale.paidAmount

                const newSale = await tx.sale.update({
                    where: { id },
                    data: {
                        customer,
                        total: newTotal,
                        discount: discount || 0,
                        paidAmount: newPaidAmount,
                        remainingAmount: newRemainingAmount,
                        status: finalStatus,
                        invoiceNumber: newInvoiceNumber,
                        updatedById: auth?.userId ?? null,
                        updatedByName: auth?.displayName ?? null,
                        ...(parsedCreatedAt && { createdAt: parsedCreatedAt }),
                        ...(json.bankName !== undefined && { bankName: json.bankName?.trim() || null }),
                        ...(json.bankRef !== undefined && { bankRef: json.bankRef?.trim() || null }),
                        ...(json.bankTransfers !== undefined && {
                            bankTransfers: json.bankTransfers
                                ? typeof json.bankTransfers === 'string'
                                    ? json.bankTransfers
                                    : JSON.stringify(json.bankTransfers)
                                : null
                        }),
                        ...(json.paymentMethod && { paymentMethod: json.paymentMethod }),
                        ...(json.cashAmount !== undefined && { cashAmount: parseFloat(json.cashAmount || '0') }),
                        ...(json.bankAmount !== undefined && { bankAmount: parseFloat(json.bankAmount || '0') }),
                        ...(json.chequeAmount !== undefined && { chequeAmount: parseFloat(json.chequeAmount || '0') }),
                        ...(json.bankSender !== undefined && { bankSender: json.bankSender?.trim() || null }),
                        ...(json.bankRecipient !== undefined && { bankRecipient: json.bankRecipient?.trim() || null }),
                        ...(json.chequeNumber !== undefined && { chequeNumber: json.chequeNumber?.trim() || null }),
                        ...(json.chequeBank !== undefined && { chequeBank: json.chequeBank?.trim() || null }),
                        ...(json.currency && { currency: json.currency }),
                        ...(json.currencyRate !== undefined && { currencyRate: parseFloat(json.currencyRate) || 1 }),
                        items: { create: newItemsData },
                        payments:
                            paymentDiff > 0
                                ? {
                                      create: {
                                          amount: paymentDiff,
                                          createdById: auth?.userId ?? null
                                      }
                                  }
                                : undefined
                    },
                    include: { items: true, payments: true }
                })

                if (json.bankTransfers !== undefined || json.bankRef !== undefined) {
                    await tx.bankReceiptRegistry.deleteMany({ where: { saleId: id, sourceType: 'SALE' } })
                    for (const tr of validatedEditTransfers) {
                        await tx.bankReceiptRegistry.create({
                            data: {
                                receiptDate: tr.receiptDate,
                                normalizedRef: tr.normalizedRef,
                                rawRef: tr.rawRef,
                                bankName: tr.bankName,
                                bankKey: tr.bankKey,
                                amount: tr.amount,
                                sourceType: 'SALE',
                                saleId: id,
                                invoiceNumber: newSale.invoiceNumber,
                                customerName: newSale.customer,
                                branchId: originalSale.branchId,
                                createdById: auth?.userId ?? null
                            }
                        })
                    }
                }

                return newSale
            })

            await recordAuditLog({
                action: 'CASHIER_EDIT_SALE',
                severity: 'WARNING',
                entityType: 'SALE',
                entityId: id,
                summary: `تعديل بيانات الفاتورة #${updatedSale.invoiceNumber || id} بواسطة (${auth?.displayName || 'الموظف'}) — الإجمالي من ${originalSale.total.toLocaleString()} إلى ${updatedSale.total.toLocaleString()} ج.س`,
                details: {
                    previousTotal: originalSale.total,
                    newTotal: updatedSale.total,
                    previousCustomer: originalSale.customer,
                    newCustomer: updatedSale.customer,
                    previousItemsCount: originalSale.items.length,
                    newItemsCount: updatedSale.items.length
                },
                auth,
                branchId: originalSale.branchId
            })

            return NextResponse.json(updatedSale)
        }

        return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 })
    } catch (error) {
        console.error('Error updating sale:', error)
        return NextResponse.json({ error: 'Update failed' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const sale = await prisma.sale.findUnique({
            where: { id },
            include: { items: true }
        })

        if (!sale) {
            return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
        }

        await prisma.$transaction(async tx => {
            if (sale.status === 'PAID' || sale.status === 'CREDIT') {
                for (const item of sale.items) {
                    await tx.product.update({
                        where: { id: item.productId },
                        data: { quantity: { increment: item.quantity } }
                    })
                }
            }

            await tx.saleItem.deleteMany({ where: { saleId: id } })
            await tx.sale.delete({ where: { id } })
        })

        await recordAuditLog({
            action: 'DELETE_SALE',
            severity: 'CRITICAL',
            entityType: 'SALE',
            entityId: id,
            summary: `حذف الفاتورة #${sale.invoiceNumber || id} للعميل (${sale.customer}) بمبلغ ${sale.total.toLocaleString()} ج.س بواسطة (${auth?.displayName || 'الموظف'})`,
            auth,
            branchId: sale.branchId
        })

        return NextResponse.json({ success: true, message: 'Sale deleted successfully' })
    } catch (error) {
        console.error('Error deleting sale:', error)
        return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
    }
}
