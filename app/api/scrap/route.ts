export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { getUnitWeightKg } from '@/lib/tonnage'
import { checkFiscalPeriodLocked, postScrapSaleJournal } from '@/lib/accounting'

async function backfillGoodsReceiptScrap() {
    const scrapReceiptItems = await prisma.goodsReceiptItem.findMany({
        where: { scrapQuantity: { gt: 0 } },
        include: {
            receipt: {
                select: {
                    id: true,
                    receiptNumber: true,
                    warehouseBranchId: true,
                    supplierId: true,
                    supplierName: true,
                    receivedAt: true,
                    createdById: true,
                    createdByName: true
                }
            },
            product: { select: { id: true, name: true, weightPerUnit: true, thickness: true, width: true, length: true } }
        }
    })

    if (scrapReceiptItems.length === 0) return

    const existingReceiptIds = new Set(
        (
            await prisma.scrapMovement.findMany({
                where: { type: 'RECEIPT_IN', goodsReceiptId: { not: null } },
                select: { goodsReceiptId: true, productId: true }
            })
        ).map(m => `${m.goodsReceiptId}:${m.productId || 0}`)
    )

    let nextNum =
        ((await prisma.scrapMovement.aggregate({ _max: { movementNumber: true } }))._max.movementNumber || 0) + 1

    for (const item of scrapReceiptItems) {
        const key = `${item.receipt.id}:${item.productId}`
        if (existingReceiptIds.has(key)) continue
        const unitKg = getUnitWeightKg(item.product)
        const tons = unitKg > 0 ? Number(((unitKg * item.scrapQuantity) / 1000).toFixed(4)) : 0
        await prisma.scrapMovement.create({
            data: {
                movementNumber: nextNum++,
                type: 'RECEIPT_IN',
                productId: item.productId,
                productName: item.productName,
                quantity: item.scrapQuantity,
                weightTons: tons,
                supplierId: item.receipt.supplierId,
                supplierName: item.receipt.supplierName,
                goodsReceiptId: item.receipt.id,
                notes: `وارد إسكراب من سند استلام #${item.receipt.receiptNumber}`,
                branchId: item.receipt.warehouseBranchId,
                createdById: item.receipt.createdById,
                createdByName: item.receipt.createdByName,
                date: item.receipt.receivedAt
            }
        })
    }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        await backfillGoodsReceiptScrap()

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const scopeAll = auth.role === 'ADMIN' && branchParam === 'ALL'
        const targetBranchId =
            auth.role === 'ADMIN' && branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : auth.activeBranchId

        const whereClause = scopeAll ? {} : { branchId: targetBranchId }

        const [movements, suppliers, branches, products] = await Promise.all([
            prisma.scrapMovement.findMany({
                where: whereClause,
                include: { branch: { select: { id: true, name: true } } },
                orderBy: [{ date: 'desc' }, { id: 'desc' }],
                take: 200
            }),
            prisma.supplier.findMany({
                select: { id: true, name: true },
                orderBy: { name: 'asc' }
            }),
            prisma.branch.findMany({
                select: { id: true, name: true },
                orderBy: { id: 'asc' }
            }),
            prisma.product.findMany({
                where: scopeAll ? {} : { branchId: targetBranchId },
                select: { id: true, name: true, quantity: true, weightPerUnit: true, branchId: true },
                orderBy: { name: 'asc' }
            })
        ])

        // Aggregate available scrap inventory by (branchId + productName)
        const stockMap = new Map<
            string,
            {
                productId: number | null
                productName: string
                branchId: number
                branchName: string
                inQty: number
                outQty: number
                availableQty: number
                availableTons: number
            }
        >()

        let totalInQty = 0
        let totalAvailableQty = 0
        let totalAvailableTons = 0
        let totalSalesSDG = 0
        let totalClaimsSDG = 0

        for (const m of movements) {
            const key = `${m.branchId}::${m.productName.trim().toLowerCase()}`
            const isIn = m.type === 'RECEIPT_IN' || m.type === 'ADJUSTMENT'
            const cur = stockMap.get(key) || {
                productId: m.productId,
                productName: m.productName,
                branchId: m.branchId,
                branchName: m.branch?.name || `فرع #${m.branchId}`,
                inQty: 0,
                outQty: 0,
                availableQty: 0,
                availableTons: 0
            }

            if (isIn) {
                cur.inQty += m.quantity
                cur.availableQty += m.quantity
                cur.availableTons = Number((cur.availableTons + (m.weightTons || 0)).toFixed(4))
                totalInQty += m.quantity
            } else {
                cur.outQty += m.quantity
                cur.availableQty -= m.quantity
                cur.availableTons = Number((cur.availableTons - (m.weightTons || 0)).toFixed(4))
            }

            if (m.type === 'SALE') totalSalesSDG += m.totalAmount || 0
            if (m.type === 'SUPPLIER_CLAIM') totalClaimsSDG += m.totalAmount || 0

            stockMap.set(key, cur)
        }

        const balances = Array.from(stockMap.values()).sort((a, b) => b.availableQty - a.availableQty)
        for (const b of balances) {
            totalAvailableQty += Math.max(0, b.availableQty)
            totalAvailableTons = Number((totalAvailableTons + Math.max(0, b.availableTons)).toFixed(3))
        }

        return NextResponse.json({
            summary: {
                totalInQty,
                totalAvailableQty,
                totalAvailableTons,
                totalSalesSDG: Math.round(totalSalesSDG),
                totalClaimsSDG: Math.round(totalClaimsSDG)
            },
            balances,
            movements,
            suppliers,
            branches,
            products
        })
    } catch (error) {
        console.error('Scrap GET error:', error)
        return NextResponse.json({ error: 'فشل تحميل بيانات مخزن الإسكراب' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const body = await request.json()
        const type = String(body.type || 'SALE').toUpperCase()
        if (!['SALE', 'SUPPLIER_CLAIM', 'ADJUSTMENT'].includes(type)) {
            return NextResponse.json({ error: 'نوع حركة الإسكراب غير صالح' }, { status: 400 })
        }

        const branchId = body.branchId ? parseInt(String(body.branchId), 10) : auth.activeBranchId
        const productId = body.productId ? parseInt(String(body.productId), 10) : null
        const quantity = Math.max(1, parseInt(String(body.quantity || '0'), 10) || 0)
        const weightTons = Math.max(0, parseFloat(String(body.weightTons || '0')) || 0)
        const unitPrice = Math.max(0, parseFloat(String(body.unitPrice || '0')) || 0)
        const totalAmount =
            parseFloat(String(body.totalAmount || '0')) > 0
                ? parseFloat(String(body.totalAmount))
                : Math.round(unitPrice * quantity)
        const paymentMethod = String(body.paymentMethod || 'CASH').toUpperCase()
        const bankName = paymentMethod === 'BANK' ? String(body.bankName || 'بنك الخرطوم (بنكك)').trim() : null
        const bankRef = paymentMethod === 'BANK' ? String(body.bankRef || '').trim() || null : null
        const buyerName = body.buyerName ? String(body.buyerName).trim() : null
        const supplierId = body.supplierId ? parseInt(String(body.supplierId), 10) : null
        const notes = body.notes ? String(body.notes).trim() : null
        const deductFromStock = Boolean(body.deductFromStock)

        let productName = String(body.productName || '').trim()
        if (!productName && productId) {
            const p = await prisma.product.findUnique({ where: { id: productId }, select: { name: true } })
            if (p) productName = p.name
        }
        if (!productName) {
            return NextResponse.json({ error: 'يرجى تحديد اسم الصنف / نوع الإسكراب' }, { status: 400 })
        }

        if ((type === 'SALE' || type === 'SUPPLIER_CLAIM') && totalAmount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال قيمة مالية صحيحة أكبر من صفر' }, { status: 400 })
        }
        if (type === 'SUPPLIER_CLAIM' && !supplierId) {
            return NextResponse.json({ error: 'يرجى اختيار المورد لتسجيل خصم تعويض الإسكراب' }, { status: 400 })
        }

        const periodLock = await checkFiscalPeriodLocked(new Date())
        if (periodLock.locked) {
            return NextResponse.json({ error: periodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
        }

        const created = await prisma.$transaction(async tx => {
            const maxNum = await tx.scrapMovement.aggregate({ _max: { movementNumber: true } })
            const movementNumber = (maxNum._max.movementNumber || 0) + 1

            let supplierName: string | null = null
            let supplierDepositId: number | null = null

            if (type === 'SUPPLIER_CLAIM' && supplierId) {
                const sup = await tx.supplier.findUnique({ where: { id: supplierId } })
                if (!sup) throw new Error('المورد غير موجود')
                supplierName = sup.name

                // Automatically credit our account with the supplier for the damaged/scrap claim!
                const dep = await tx.supplierDeposit.create({
                    data: {
                        supplierId,
                        amount: totalAmount,
                        currency: 'SDG',
                        currencyRate: 1,
                        paymentMethod: 'SCRAP_CLAIM',
                        sourceType: 'SCRAP_CLAIM',
                        description: `تسوية وخصم تعويض إسكراب (${quantity} قطعة ${productName})${notes ? ` — ${notes}` : ''}`,
                        date: new Date(),
                        branchId
                    }
                })
                supplierDepositId = dep.id
            }

            if (type === 'ADJUSTMENT' && deductFromStock && productId) {
                await tx.product.update({
                    where: { id: productId },
                    data: { quantity: { decrement: quantity } }
                })
            }

            return tx.scrapMovement.create({
                data: {
                    movementNumber,
                    type,
                    productId,
                    productName,
                    quantity,
                    weightTons,
                    unitPrice: unitPrice || (quantity > 0 ? Math.round(totalAmount / quantity) : 0),
                    totalAmount,
                    paymentMethod,
                    bankName,
                    bankRef,
                    buyerName,
                    supplierId,
                    supplierName,
                    supplierDepositId,
                    notes,
                    branchId,
                    createdById: auth.userId,
                    createdByName: auth.fullName || auth.username,
                    date: new Date()
                }
            })
        })

        await recordAuditLog({
            action: `SCRAP_${type}`,
            severity: 'INFO',
            entityType: 'SCRAP_MOVEMENT',
            entityId: created.id,
            summary:
                type === 'SALE'
                    ? `بيع إسكراب #${created.movementNumber}: ${quantity} (${productName}) بمبلغ ${totalAmount.toLocaleString()} ج.س للمشتري (${buyerName || 'نقدي'})`
                    : type === 'SUPPLIER_CLAIM'
                    ? `مطالبة تعويض إسكراب #${created.movementNumber} ضد المورد (${created.supplierName}) بمبلغ ${totalAmount.toLocaleString()} ج.س`
                    : `تسجيل تالف/إسكراب #${created.movementNumber}: ${quantity} (${productName})`,
            auth,
            branchId
        })

        if (type === 'SALE') {
            await postScrapSaleJournal(created.id)
        }

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('Scrap POST error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تسجيل حركة الإسكراب' }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير مطلوبة لحذف حركة الإسكراب' }, { status: 403 })
        }
        const { searchParams } = new URL(request.url)
        const id = parseInt(searchParams.get('id') || '', 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرّف غير صالح' }, { status: 400 })

        const existing = await prisma.scrapMovement.findUnique({ where: { id } })
        if (!existing) return NextResponse.json({ error: 'السجل غير موجود' }, { status: 404 })
        if (existing.type === 'RECEIPT_IN') {
            return NextResponse.json({ error: 'لا يمكن حذف وارد الإسكراب مباشرة؛ احذف سند الوارد المستلم المرتبط به' }, { status: 400 })
        }

        await prisma.$transaction(async tx => {
            if (existing.supplierDepositId) {
                await tx.supplierDeposit.delete({ where: { id: existing.supplierDepositId } }).catch(() => {})
            }
            await tx.scrapMovement.delete({ where: { id } })
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Scrap DELETE error:', error)
        return NextResponse.json({ error: 'فشل حذف حركة الإسكراب' }, { status: 500 })
    }
}
