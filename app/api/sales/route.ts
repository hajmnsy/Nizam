export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { extractAndValidateTransfers } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const json = await request.json()

        // 1. Offline Sync Idempotency Check: never create duplicate sales on network retry
        const clientLocalId = json.clientLocalId ? String(json.clientLocalId).trim() : null
        if (clientLocalId) {
            const existingByLocalId = await prisma.sale.findUnique({
                where: { clientLocalId },
                include: {
                    items: true,
                    payments: true,
                    branch: true,
                    dispatchBranch: true
                }
            })
            if (existingByLocalId) {
                return NextResponse.json({ ...existingByLocalId, idempotentReplay: true })
            }
        }

        const status = json.status || 'PAID'
        const discount = parseFloat(json.discount || '0')

        let finalCreatedAt: Date | undefined = undefined
        if (json.createdAt) {
            const todayLocalStr = new Date(new Date().getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
            if (json.createdAt === todayLocalStr) {
                finalCreatedAt = new Date()
            } else if (String(json.createdAt).includes('T')) {
                finalCreatedAt = new Date(json.createdAt)
            } else {
                finalCreatedAt = new Date(`${json.createdAt}T00:00:00.000+02:00`)
            }
        }

        const subtotal = (json.items || []).reduce(
            (sum: number, item: any) => sum + Math.round(parseFloat(item.price) * parseInt(item.quantity)),
            0
        )
        const total = Math.max(0, Math.round(subtotal - discount))

        // 2. Payment & Surplus (فائض السداد الدائن) calculation
        let rawPaidAmount = total
        if (status === 'QUOTATION') {
            rawPaidAmount = 0
        } else if (json.paidAmount !== undefined && json.paidAmount !== null) {
            rawPaidAmount = Math.round(parseFloat(json.paidAmount))
        }

        const surplusAmount = status !== 'QUOTATION' && rawPaidAmount > total ? Math.round(rawPaidAmount - total) : 0
        const adjustedPaidAmount = status === 'QUOTATION' ? 0 : Math.round(Math.min(rawPaidAmount, total))
        const actualRemainingAmount = status === 'QUOTATION' ? 0 : Math.max(0, total - adjustedPaidAmount)
        const finalStatus = actualRemainingAmount === 0 && status === 'CREDIT' ? 'PAID' : status

        const paymentMethod = json.paymentMethod || 'CASH'
        let cashAmount = parseFloat(json.cashAmount || '0')
        let bankAmount = parseFloat(json.bankAmount || '0')
        let chequeAmount = parseFloat(json.chequeAmount || '0')

        if (paymentMethod === 'CASH') {
            cashAmount = rawPaidAmount
            bankAmount = 0
            chequeAmount = 0
        } else if (paymentMethod === 'BANK') {
            bankAmount = rawPaidAmount
            cashAmount = 0
            chequeAmount = 0
        } else if (paymentMethod === 'CHEQUE') {
            chequeAmount = rawPaidAmount
            cashAmount = 0
            bankAmount = 0
        } else if (paymentMethod === 'MULTIPLE') {
            const sumSplit = cashAmount + bankAmount + chequeAmount
            if (sumSplit === 0 && rawPaidAmount > 0) {
                cashAmount = rawPaidAmount
            }
        }

        // 3. Duplicate Bank Payment Receipt Detection (كشف الإشعار البنكي المكرر)
        let validatedTransfers: ReturnType<typeof extractAndValidateTransfers>['transfers'] = []
        if (
            finalStatus !== 'QUOTATION' &&
            (paymentMethod === 'BANK' || (paymentMethod === 'MULTIPLE' && bankAmount > 0))
        ) {
            const extraction = extractAndValidateTransfers({
                bankTransfersJson: json.bankTransfers,
                fallbackBankName: json.bankName,
                fallbackBankRef: json.bankRef,
                fallbackAmount: bankAmount,
                fallbackSender: json.bankSender,
                fallbackRecipient: json.bankRecipient
            })

            if (extraction.intraPayloadDuplicate) {
                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT_INTERNAL',
                        error: `رقم الإشعار البنكي (${extraction.intraPayloadDuplicate}) مكرر مرتين داخل نفس الفاتورة!`,
                        details: `تم إدخال رقم الإشعار (${extraction.intraPayloadDuplicate}) أكثر من مرة في جدول التحويلات لنفس الفاتورة.`
                    },
                    { status: 409 }
                )
            }

            validatedTransfers = extraction.transfers

            if (validatedTransfers.length > 0) {
                const normalizedRefs = validatedTransfers.map(t => t.normalizedRef)
                const existingMatches = await prisma.bankReceiptRegistry.findMany({
                    where: {
                        normalizedRef: { in: normalizedRefs }
                    },
                    include: {
                        branch: { select: { name: true } },
                        createdBy: { select: { username: true } }
                    }
                })

                if (existingMatches.length > 0) {
                    const dup = existingMatches[0]
                    const attempted = validatedTransfers.find(t => t.normalizedRef === dup.normalizedRef) || validatedTransfers[0]
                    const origDateFormatted = new Date(dup.createdAt).toLocaleDateString('ar-SD')

                    // Forensic record + Admin notification + Audit Log
                    await Promise.all([
                        prisma.duplicateReceiptAttempt.create({
                            data: {
                                attemptedRef: attempted.rawRef,
                                normalizedRef: attempted.normalizedRef,
                                attemptedBank: attempted.bankName,
                                attemptedAmount: attempted.amount,
                                attemptedCustomer: json.customer || 'عميل نقدي',
                                originalReceiptId: dup.id,
                                originalInvoiceNo: dup.invoiceNumber,
                                originalBranchName: dup.branch?.name || 'فرع رئيسي',
                                originalCustomer: dup.customerName,
                                originalAmount: dup.amount,
                                originalDate: dup.createdAt,
                                sourceContext: 'SALE_SUBMIT_BLOCKED',
                                branchId,
                                userId: auth?.userId ?? null,
                                username: auth?.username ?? 'غير معروف'
                            }
                        }),
                        prisma.notification.create({
                            data: {
                                title: 'تنبيه أمني: محاولة استخدام إشعار بنكي مكرر',
                                message: `تم إيقاف استخدام رقم الإشعار (${attempted.rawRef}) للعميل (${json.customer || 'نقدي'}) لأنه مسجل مسبقاً في فاتورة #${dup.invoiceNumber || dup.saleId || '-'} بفرع (${dup.branch?.name || 'الرئيسي'}) بمبلغ ${dup.amount.toLocaleString()} ج.س.`,
                                type: 'WARNING',
                                branchId
                            }
                        }),
                        recordAuditLog({
                            action: 'DUPLICATE_RECEIPT_BLOCKED',
                            severity: 'CRITICAL',
                            entityType: 'BANK_RECEIPT',
                            entityId: attempted.normalizedRef,
                            summary: `حظر إشعار بنكي مكرر رقم (${attempted.rawRef}) - مستخدم سابقاً في فاتورة #${dup.invoiceNumber || dup.saleId || '-'}`,
                            details: {
                                attempted,
                                original: {
                                    invoiceNumber: dup.invoiceNumber,
                                    customerName: dup.customerName,
                                    amount: dup.amount,
                                    bankName: dup.bankName,
                                    branchName: dup.branch?.name,
                                    createdAt: dup.createdAt
                                }
                            },
                            auth,
                            branchId
                        })
                    ]).catch(console.error)

                    return NextResponse.json(
                        {
                            code: 'DUPLICATE_BANK_RECEIPT',
                            error: 'إشعار دفع بنكي مكرر ومستخدم مسبقاً!',
                            details: `رقم الإشعار (${attempted.rawRef}) مسجل مسبقاً باسم (${dup.customerName || 'عميل نقدي'}) في فاتورة رقم #${dup.invoiceNumber || dup.saleId || '-'} بتاريخ ${origDateFormatted} بمبلغ ${dup.amount.toLocaleString()} ج.س (${dup.branch?.name || 'الفرع الرئيسي'}).`,
                            duplicateDetails: {
                                rawRef: dup.rawRef,
                                bankName: dup.bankName,
                                amount: dup.amount,
                                invoiceNumber: dup.invoiceNumber,
                                saleId: dup.saleId,
                                customerName: dup.customerName,
                                branchName: dup.branch?.name || 'الفرع الرئيسي',
                                cashierName: dup.createdBy?.username || 'النظام',
                                createdAt: dup.createdAt
                            }
                        },
                        { status: 409 }
                    )
                }
            }
        }

        const dispatchBranchId = json.dispatchBranchId ? parseInt(json.dispatchBranchId) : branchId
        const customerId = json.customerId ? parseInt(json.customerId) : null

        // Fetch current branch exchange rate & product cost snapshot for accurate historical COGS
        const [setting, productRecords] = await Promise.all([
            prisma.setting.findFirst({ where: { branchId }, select: { exchangeRate: true } }),
            prisma.product.findMany({
                where: {
                    id: { in: (json.items || []).map((i: any) => parseInt(i.productId)) }
                }
            })
        ])
        const activeRate = setting?.exchangeRate || parseFloat(json.currencyRate) || 1
        const productMap = new Map(productRecords.map(p => [p.id, p]))

        const initialDeliveryStatus = json.deliveryStatus || 'PENDING'
        const newItemsData = (json.items || []).map((item: any) => {
            const pId = parseInt(item.productId)
            const prod = productMap.get(pId)
            return {
                productId: pId,
                quantity: parseInt(item.quantity),
                deliveredQuantity:
                    initialDeliveryStatus === 'DELIVERED'
                        ? parseInt(item.quantity)
                        : parseInt(item.deliveredQuantity) || 0,
                price: Math.round(parseFloat(item.price)),
                unitCostUSD: prod?.purchasePriceUSD || 0,
                transportCostUSD: prod?.transportCostUSD ?? 15,
                exchangeRateAtSale: activeRate,
                dispatchBranchId: item.dispatchBranchId ? parseInt(item.dispatchBranchId) : dispatchBranchId
            }
        })

        const result = await prisma.$transaction(async tx => {
            let invoiceNumber: number | null = null
            if (finalStatus !== 'QUOTATION') {
                const maxInvoice = await tx.sale.aggregate({
                    where: { branchId },
                    _max: { invoiceNumber: true }
                })
                invoiceNumber = (maxInvoice._max.invoiceNumber || 0) + 1
            }

            const sale = await tx.sale.create({
                data: {
                    clientLocalId,
                    invoiceNumber,
                    customer: json.customer || 'عميل نقدي',
                    customerId,
                    total,
                    discount,
                    paidAmount: adjustedPaidAmount,
                    remainingAmount: actualRemainingAmount,
                    surplusAmount,
                    status: finalStatus,
                    paymentMethod,
                    currency: json.currency || 'SDG',
                    currencyRate: parseFloat(json.currencyRate) || activeRate || 1,
                    cashAmount,
                    bankAmount,
                    chequeAmount,
                    bankName: json.bankName?.trim() || null,
                    bankRef: json.bankRef?.trim() || null,
                    bankTransfers: json.bankTransfers
                        ? typeof json.bankTransfers === 'string'
                            ? json.bankTransfers
                            : JSON.stringify(json.bankTransfers)
                        : null,
                    bankSender: json.bankSender?.trim() || null,
                    bankRecipient: json.bankRecipient?.trim() || null,
                    chequeNumber: json.chequeNumber?.trim() || null,
                    chequeBank: json.chequeBank?.trim() || null,
                    chequeSender: json.chequeSender?.trim() || null,
                    chequeRecipient: json.chequeRecipient?.trim() || null,
                    deliveryStatus: initialDeliveryStatus,
                    deliveredAt:
                        initialDeliveryStatus === 'DELIVERED'
                            ? json.deliveredAt
                                ? new Date(json.deliveredAt)
                                : new Date()
                            : null,
                    deliveredBy: json.deliveredBy?.trim() || null,
                    deliveryNotes: json.deliveryNotes?.trim() || null,
                    vehicleNumber: json.vehicleNumber?.trim() || null,
                    driverName: json.driverName?.trim() || null,
                    createdById: auth?.userId ?? null,
                    createdAt: finalCreatedAt,
                    branchId,
                    dispatchBranchId: dispatchBranchId || branchId,
                    items: {
                        create: newItemsData
                    },
                    payments:
                        adjustedPaidAmount > 0
                            ? {
                                  create: {
                                      amount: adjustedPaidAmount,
                                      paymentMethod,
                                      bankName: json.bankName?.trim() || null,
                                      bankRef: json.bankRef?.trim() || null,
                                      createdById: auth?.userId ?? null
                                  }
                              }
                            : undefined
                },
                include: {
                    items: true,
                    payments: true,
                    branch: true,
                    dispatchBranch: true
                }
            })

            // Register verified bank receipts atomically
            if (validatedTransfers.length > 0 && finalStatus !== 'QUOTATION') {
                for (const tr of validatedTransfers) {
                    await tx.bankReceiptRegistry.create({
                        data: {
                            normalizedRef: tr.normalizedRef,
                            rawRef: tr.rawRef,
                            bankName: tr.bankName,
                            bankKey: tr.bankKey,
                            amount: tr.amount,
                            currency: json.currency || 'SDG',
                            exchangeRate: parseFloat(json.currencyRate) || activeRate || 1,
                            senderName: tr.senderName,
                            recipientName: tr.recipientName,
                            sourceType: 'SALE',
                            saleId: sale.id,
                            invoiceNumber: sale.invoiceNumber,
                            customerName: sale.customer,
                            branchId,
                            createdById: auth?.userId ?? null
                        }
                    })
                }
            }

            // Auto-credit customer surplus (فائض سداد دائن) if customer is registered
            if (surplusAmount > 0 && customerId && finalStatus !== 'QUOTATION') {
                await tx.customerDeposit.create({
                    data: {
                        customerId,
                        amount: surplusAmount,
                        currency: 'SDG',
                        currencyRate: 1,
                        paymentMethod,
                        description: `فائض سداد دائن تلقائي من فاتورة رقم #${sale.invoiceNumber || sale.id}`,
                        branchId
                    }
                })
            }

            // Deduct stock (SKU-first matching for cross-branch dispatch)
            if (finalStatus !== 'QUOTATION') {
                for (const item of json.items) {
                    let targetProductId = parseInt(item.productId)
                    const originalProduct = productMap.get(targetProductId)

                    if (dispatchBranchId && dispatchBranchId !== branchId && originalProduct) {
                        const dispatchProduct = await tx.product.findFirst({
                            where: originalProduct.sku
                                ? { branchId: dispatchBranchId, sku: originalProduct.sku }
                                : { branchId: dispatchBranchId, name: originalProduct.name }
                        })
                        if (dispatchProduct) {
                            targetProductId = dispatchProduct.id
                        }
                    }

                    const updatedProduct = await tx.product.update({
                        where: { id: targetProductId },
                        data: {
                            quantity: { decrement: parseInt(item.quantity) }
                        }
                    })

                    if (updatedProduct.quantity <= 5) {
                        await tx.notification.create({
                            data: {
                                title: 'تنبيه مخزون منخفض',
                                message: `انخفض مخزون ${updatedProduct.name} إلى ${updatedProduct.quantity} قطعة بقسم ${updatedProduct.type || 'عام'}. يرجى إعادة الطلب.`,
                                type: 'WARNING',
                                branchId: dispatchBranchId || branchId
                            }
                        })
                    }
                }
            }

            return sale
        })

        await recordAuditLog({
            action: finalStatus === 'QUOTATION' ? 'CREATE_QUOTATION' : 'CREATE_SALE',
            severity: 'INFO',
            entityType: 'SALE',
            entityId: result.id,
            summary: `إصدار ${finalStatus === 'QUOTATION' ? 'عرض سعر' : `فاتورة #${result.invoiceNumber}`} للعميل (${result.customer}) بمبلغ ${result.total.toLocaleString()} ج.س`,
            details: {
                invoiceNumber: result.invoiceNumber,
                total: result.total,
                paidAmount: result.paidAmount,
                surplusAmount: result.surplusAmount,
                paymentMethod: result.paymentMethod,
                receiptsCount: validatedTransfers.length
            },
            auth,
            branchId
        })

        return NextResponse.json(result)
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json(
                {
                    code: 'DUPLICATE_BANK_RECEIPT',
                    error: 'إشعار دفع بنكي مكرر ومستخدم مسبقاً!',
                    details: 'تم رفض الحفظ لأن رقم الإشعار البنكي مسجل مسبقاً في النظام.'
                },
                { status: 409 }
            )
        }
        console.error('Error creating sale:', error)
        return NextResponse.json(
            {
                error: 'حدث خطأ أثناء إنشاء الفاتورة',
                details: error instanceof Error ? error.message : String(error)
            },
            { status: 500 }
        )
    }
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const deliveryStatus = searchParams.get('deliveryStatus')
    const dateParam = searchParams.get('date')
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')
    const limitParam = searchParams.get('limit')

    try {
        const auth = await getAuthContext()
        const branchParam = searchParams.get('branchId')
        const whereClause: any = {}

        if (auth && auth.role !== 'ADMIN') {
            // Non-admin strictly sees only their assigned branch
            whereClause.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            whereClause.branchId = parseInt(branchParam)
        } else if (!branchParam) {
            whereClause.branchId = auth ? auth.activeBranchId : await resolveBranchId()
        }

        const customer = searchParams.get('customer')
        if (customer) {
            whereClause.customer = { contains: customer, mode: 'insensitive' }
        }

        if (status && status !== 'ALL') {
            whereClause.status = status
        }

        if (deliveryStatus && deliveryStatus !== 'ALL') {
            whereClause.deliveryStatus = deliveryStatus
        }

        if (startDateParam && endDateParam) {
            whereClause.createdAt = {
                gte: new Date(`${startDateParam}T00:00:00.000+02:00`),
                lte: new Date(`${endDateParam}T23:59:59.999+02:00`)
            }
        } else if (dateParam) {
            whereClause.createdAt = {
                gte: new Date(`${dateParam}T00:00:00.000+02:00`),
                lte: new Date(`${dateParam}T23:59:59.999+02:00`)
            }
        }

        const take = limitParam ? Math.min(1000, Math.max(1, parseInt(limitParam))) : 500

        const sales = await prisma.sale.findMany({
            where: whereClause,
            include: {
                items: { include: { product: true } },
                branch: true,
                dispatchBranch: true,
                createdBy: { select: { id: true, username: true } }
            },
            orderBy: { createdAt: 'desc' },
            take
        })
        return NextResponse.json(sales)
    } catch (error) {
        return NextResponse.json({ error: 'Error fetching sales' }, { status: 500 })
    }
}
