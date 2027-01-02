export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postPurchaseJournal } from '@/lib/accounting'
import { getUnitWeightKg } from '@/lib/tonnage'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const json = await request.json()

        if (!Array.isArray(json.items) || json.items.length === 0) {
            return NextResponse.json({ error: 'يجب إضافة صنف واحد على الأقل لفاتورة المشتريات' }, { status: 400 })
        }

        const total = json.items.reduce(
            (sum: number, item: any) => sum + Math.round(parseFloat(item.price) * parseInt(item.quantity, 10)),
            0
        )
        const supplierId = json.supplierId ? parseInt(json.supplierId, 10) : null
        if (supplierId) {
            const sup = await prisma.supplier.findUnique({ where: { id: supplierId }, select: { branchId: true } })
            if (!sup || !auth!.tenantBranchIds.includes(sup.branchId)) {
                return NextResponse.json({ error: 'المورد المحدد غير موجود داخل منشأتك' }, { status: 404 })
            }
        }
        const reqProdIds: number[] = Array.from(
            new Set(json.items.map((i: any) => parseInt(i.productId, 10)).filter((n: number) => !isNaN(n)))
        )
        const tenantProductsCount = await prisma.product.count({
            where: { id: { in: reqProdIds }, branchId: { in: auth!.tenantBranchIds } }
        })
        if (tenantProductsCount !== reqProdIds.length) {
            return NextResponse.json({ error: 'أحد الأصناف المحددة غير موجود داخل منشأتك' }, { status: 404 })
        }
        const currency = json.currency || 'SDG'
        const currencyRate = parseFloat(json.currencyRate) || 1
        const paymentMethod = json.paymentMethod || 'CASH'
        const depositDeducted = parseFloat(json.depositDeducted || '0') || 0
        const purchaseDate = json.createdAt ? new Date(`${json.createdAt}T12:00:00.000+02:00`) : new Date()

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, purchaseDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const result = await prisma.$transaction(async tx => {
            const isDirectPaid =
                total > 0 &&
                paymentMethod !== 'CREDIT' &&
                paymentMethod !== 'DEPOSIT' &&
                paymentMethod !== 'DEPOSIT_DEDUCTION'

            let linkedExpenseId: number | null = null
            if (isDirectPaid) {
                const exp = await tx.expense.create({
                    data: {
                        description: `فاتورة مشتريات #${json.invoiceNumber?.trim() || 'جديدة'} — المورد (${json.supplier?.trim() || 'مورد عام'})${currency !== 'SDG' ? ` (${currency} × ${currencyRate})` : ''}${json.bankRef?.trim() ? ` [إشعار #${json.bankRef.trim()}]` : json.chequeNumber?.trim() ? ` [شيك #${json.chequeNumber.trim()}]` : ''}`,
                        amount: total,
                        amountUSD: currency === 'USD' && currencyRate > 0 ? Number((total / currencyRate).toFixed(2)) : null,
                        exchangeRateUsed: currency !== 'SDG' ? currencyRate : null,
                        paymentMethod,
                        category: 'مشتريات',
                        date: purchaseDate,
                        supplierId,
                        createdById: auth?.userId ?? null,
                        branchId
                    }
                })
                linkedExpenseId = exp.id
            }

            const purchase = await tx.purchase.create({
                data: {
                    invoiceNumber: json.invoiceNumber?.trim() || null,
                    supplier: json.supplier?.trim() || 'مورد عام',
                    supplierId,
                    total,
                    currency,
                    currencyRate,
                    paymentMethod,
                    bankName: json.bankName?.trim() || null,
                    bankRef: json.bankRef?.trim() || null,
                    chequeNumber: json.chequeNumber?.trim() || null,
                    chequeBank: json.chequeBank?.trim() || null,
                    depositDeducted,
                    expenseId: linkedExpenseId,
                    status: 'COMPLETED',
                    receiptStatus: 'PENDING',
                    stockApplied: false, // Stock ONLY enters warehouse upon confirmed Goods Receipt (الوارد المستلم)!
                    createdAt: purchaseDate,
                    branchId,
                    items: {
                        create: json.items.map((item: any) => ({
                            productId: parseInt(item.productId, 10),
                            quantity: parseInt(item.quantity, 10),
                            price: parseFloat(item.price),
                            purchasePriceCurrency: item.purchasePriceCurrency ? parseFloat(item.purchasePriceCurrency) : null,
                            sellingPrice: item.sellingPrice ? parseFloat(item.sellingPrice) : null
                        }))
                    }
                },
                include: {
                    items: { include: { product: true } },
                    branch: true
                }
            })

            if (paymentMethod === 'CHEQUE' && json.chequeNumber?.trim() && total > 0) {
                const defaultDue = new Date(purchaseDate)
                defaultDue.setDate(defaultDue.getDate() + 7)
                await tx.cheque.create({
                    data: {
                        chequeNumber: json.chequeNumber.trim(),
                        bankName: json.chequeBank?.trim() || 'بنك الشيك',
                        direction: 'OUTGOING',
                        partyName: purchase.supplier || 'مورد',
                        amount: total,
                        currency: 'SDG',
                        currencyRate: 1,
                        issueDate: purchaseDate,
                        dueDate: defaultDue,
                        status: 'PENDING',
                        notes: `شيك صادر لفاتورة مشتريات #${purchase.invoiceNumber || purchase.id}`,
                        purchaseId: purchase.id,
                        supplierId,
                        branchId,
                        createdById: auth?.userId ?? null,
                        createdByName: auth?.displayName ?? null
                    }
                })
            }

            // Optionally update pricing metadata ONLY (NEVER increment Product.quantity here — GoodsReceipt owns stock!)
            const branchRateSetting = await tx.setting.findFirst({
                where: { branchId: { in: auth!.tenantBranchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true }
            })
            const activeUsdRate =
                currency === 'USD' && currencyRate > 0
                    ? currencyRate
                    : Number(branchRateSetting?.exchangeRate || 0)

            for (const item of json.items) {
                const updateData: any = {}
                if (item.sellingPrice && parseFloat(item.sellingPrice) > 0) {
                    updateData.price = Math.round(parseFloat(item.sellingPrice))
                }
                const itemCurrPrice = parseFloat(item.purchasePriceCurrency) || 0
                const itemSdgPrice = parseFloat(item.price) || 0
                if (currency === 'USD' && itemCurrPrice > 0) {
                    updateData.purchasePriceUSD = Math.round(itemCurrPrice * 10000) / 10000
                } else if (itemSdgPrice > 0 && activeUsdRate > 0) {
                    updateData.purchasePriceUSD = Math.round((itemSdgPrice / activeUsdRate) * 10000) / 10000
                } else if (currency === 'AED' && itemCurrPrice > 0) {
                    updateData.purchasePriceUSD = Math.round((itemCurrPrice / 3.6725) * 10000) / 10000
                }
                if (Object.keys(updateData).length > 0) {
                    await tx.product.update({
                        where: { id: parseInt(item.productId, 10) },
                        data: updateData
                    })
                }
            }

            return purchase
        })

        // SAP FI Automatic Journal Entry for Purchase
        await postPurchaseJournal(result.id)

        await recordAuditLog({
            action: 'CREATE_PURCHASE',
            severity: 'INFO',
            entityType: 'PURCHASE',
            entityId: result.id,
            summary: `تسجيل فاتورة مشتريات #${result.invoiceNumber || result.id} من (${result.supplier}) بمبلغ ${result.total.toLocaleString()} ج.س (بانتظار استلام الوارد الفعلي بالمخزن)`,
            auth,
            branchId
        })

        return NextResponse.json(result, { status: 201 })
    } catch (error: any) {
        console.error('Error creating purchase:', error)
        return NextResponse.json(
            {
                error: 'Error creating purchase',
                details: error instanceof Error ? error.message : String(error)
            },
            { status: 500 }
        )
    }
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const dateParam = searchParams.get('date')
    const allBranches = searchParams.get('allBranches') === 'true'

    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const branchId = auth.activeBranchId
        const whereClause: any = allBranches ? { branchId: { in: auth.tenantBranchIds } } : { branchId }

        const supplier = searchParams.get('supplier')
        if (supplier) {
            whereClause.supplier = { contains: supplier, mode: 'insensitive' }
        }

        if (dateParam) {
            const startDate = new Date(`${dateParam}T00:00:00.000+02:00`)
            const endDate = new Date(`${dateParam}T23:59:59.999+02:00`)
            whereClause.createdAt = { gte: startDate, lte: endDate }
        }

        const purchases = await prisma.purchase.findMany({
            where: whereClause,
            include: {
                branch: { select: { id: true, name: true, code: true } },
                supplierRel: { select: { id: true, name: true, company: true, address: true, phone: true } },
                items: { include: { product: true } },
                truckTrips: {
                    select: { id: true, tripNumber: true, plateNumber: true, driverName: true, status: true, departedAt: true },
                    orderBy: { departedAt: 'desc' }
                },
                goodsReceipts: {
                    include: {
                        warehouseBranch: { select: { id: true, name: true } },
                        items: { include: { product: true } }
                    },
                    orderBy: { receivedAt: 'desc' }
                }
            },
            orderBy: { createdAt: 'desc' }
        })

        const enriched = purchases.map(p => {
            const orderedTotalQty = p.items.reduce((s, it) => s + (it.quantity || 0), 0)
            const receivedTotalQty = p.goodsReceipts.reduce(
                (s, gr) => s + gr.items.reduce((gs, git) => gs + (git.receivedQuantity || 0), 0),
                0
            )
            const scrapTotalQty = p.goodsReceipts.reduce(
                (s, gr) => s + gr.items.reduce((gs, git) => gs + (git.scrapQuantity || 0), 0),
                0
            )
            const remainingTotalQty = Math.max(0, orderedTotalQty - (receivedTotalQty + scrapTotalQty))
            const totalKg = p.items.reduce(
                (s, it) => s + getUnitWeightKg(it.product) * (it.quantity || 0),
                0
            )
            const calculatedWeightTons = Number((totalKg / 1000).toFixed(3))
            const cargoSummary = p.items
                .map(it => `${Number(it.quantity || 0).toLocaleString('en-US')} × ${it.product?.name || 'صنف'}`)
                .join(' + ')
            return {
                ...p,
                orderedTotalQty,
                receivedTotalQty,
                scrapTotalQty,
                remainingTotalQty,
                varianceTotalQty: receivedTotalQty - orderedTotalQty,
                calculatedWeightTons,
                cargoSummary
            }
        })

        return NextResponse.json(enriched)
    } catch (error) {
        console.error('Error fetching purchases:', error)
        return NextResponse.json({ error: 'Error fetching purchases' }, { status: 500 })
    }
}
