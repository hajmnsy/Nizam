export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { findOrCreateProductInBranch } from '@/lib/branchProduct'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const activeBranchId = auth.activeBranchId
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const statusParam = searchParams.get('status')

        const whereClause: any = { fromBranchId: { in: auth.tenantBranchIds } }
        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) {
                whereClause.OR = [{ fromBranchId: bId }, { toBranchId: bId }]
            }
        } else if (auth.role === 'WAREHOUSE' && !branchParam) {
            whereClause.OR = [{ fromBranchId: activeBranchId }, { toBranchId: activeBranchId }]
        }

        if (statusParam && statusParam !== 'ALL') {
            whereClause.status = statusParam
        }

        const [transfers, branches] = await Promise.all([
            prisma.stockTransfer.findMany({
                where: whereClause,
                include: {
                    fromBranch: { select: { id: true, name: true, code: true } },
                    toBranch: { select: { id: true, name: true, code: true } },
                    items: {
                        include: {
                            sourceProduct: { select: { id: true, sku: true, name: true, quantity: true, thickness: true } },
                            targetProduct: { select: { id: true, sku: true, name: true, quantity: true, thickness: true } }
                        }
                    }
                },
                orderBy: { transferDate: 'desc' },
                take: 200
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } })
        ])

        const summary = {
            totalTransfers: transfers.length,
            completedCount: transfers.filter(t => t.status === 'COMPLETED').length,
            inTransitCount: transfers.filter(t => t.status === 'IN_TRANSIT').length,
            totalUnitsMoved: transfers.reduce(
                (sum, t) => sum + t.items.reduce((s, it) => s + (it.quantity || 0), 0),
                0
            ),
            totalTransportCostSDG: transfers.reduce(
                (sum, t) => sum + Math.round(Number(t.transportCost || 0)),
                0
            )
        }

        return NextResponse.json({
            transfers,
            branches,
            summary
        })
    } catch (error) {
        console.error('Error fetching stock transfers:', error)
        return NextResponse.json({ error: 'فشل تحميل سجل التحويلات بين المخازن' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const activeBranchId = auth!.activeBranchId
        const body = await request.json()

        const fromBranchId = parseInt(String(body.fromBranchId || activeBranchId), 10)
        const toBranchId = parseInt(String(body.toBranchId || ''), 10)
        const executionMode: 'IMMEDIATE' | 'IN_TRANSIT' =
            body.executionMode === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'IMMEDIATE'

        if (isNaN(fromBranchId) || isNaN(toBranchId)) {
            return NextResponse.json({ error: 'يرجى تحديد المخزن المُرسِل والمخزن المُستقبِل' }, { status: 400 })
        }
        if (!auth!.tenantBranchIds.includes(fromBranchId) || !auth!.tenantBranchIds.includes(toBranchId)) {
            return NextResponse.json({ error: 'لا يمكن التحويل خارج فروع منشأتك' }, { status: 403 })
        }
        if (fromBranchId === toBranchId) {
            return NextResponse.json({ error: 'لا يمكن التحويل إلى نفس المخزن — يرجى اختيار مخزن آخر' }, { status: 400 })
        }

        const rawItems: any[] = Array.isArray(body.items) ? body.items : []
        const validItems = rawItems.filter(it => it && it.productId && parseInt(String(it.quantity), 10) > 0)
        if (validItems.length === 0) {
            return NextResponse.json({ error: 'يرجى إضافة صنف واحد على الأقل بكمية أكبر من صفر' }, { status: 400 })
        }

        const [fromBranch, toBranch] = await Promise.all([
            prisma.branch.findUnique({ where: { id: fromBranchId } }),
            prisma.branch.findUnique({ where: { id: toBranchId } })
        ])
        if (!fromBranch || !toBranch) {
            return NextResponse.json({ error: 'أحد المخازن المحددة غير موجود' }, { status: 400 })
        }

        const transferDate = body.transferDate
            ? String(body.transferDate).includes('T')
                ? new Date(body.transferDate)
                : new Date(`${body.transferDate}T12:00:00.000+02:00`)
            : new Date()

        const transportCost = Math.max(0, Math.round(parseFloat(String(body.transportCost || '0')) || 0))
        const paymentMethod = body.paymentMethod === 'BANK' ? 'BANK' : 'CASH'
        const bankName =
            paymentMethod === 'BANK'
                ? body.bankName
                    ? String(body.bankName).trim()
                    : 'بنك الخرطوم (بنكك)'
                : null
        const bankRef = paymentMethod === 'BANK' && body.bankRef ? String(body.bankRef).trim() : null
        const recordAsExpense = body.recordAsExpense !== false

        const created = await prisma.$transaction(async tx => {
            const maxNum = await tx.stockTransfer.aggregate({
                where: { fromBranchId: { in: auth!.tenantBranchIds } },
                _max: { transferNumber: true }
            })
            const transferNumber = (maxNum._max.transferNumber || 0) + 1

            const itemsCreate: Array<{
                sourceProductId: number
                targetProductId: number
                productName: string
                quantity: number
                notes: string | null
            }> = []

            for (const item of validItems) {
                const reqProdId = parseInt(String(item.productId), 10)
                const qty = parseInt(String(item.quantity), 10)
                const passedProd = await tx.product.findUnique({ where: { id: reqProdId } })
                if (!passedProd || !auth!.tenantBranchIds.includes(passedProd.branchId)) {
                    throw new Error(`الصنف المحدد (#${reqProdId}) غير موجود`)
                }

                // Ensure sourceProduct belongs to fromBranchId
                const sourceProd =
                    passedProd.branchId === fromBranchId
                        ? passedProd
                        : await findOrCreateProductInBranch(tx, passedProd, fromBranchId)

                if (sourceProd.quantity < qty) {
                    throw new Error(
                        `الكمية المطلوبة (${qty}) من (${sourceProd.name}) تتجاوز الرصيد المتاح في ${fromBranch.name} (${sourceProd.quantity})`
                    )
                }

                const targetProd = await findOrCreateProductInBranch(tx, sourceProd, toBranchId)

                // Deduct from source warehouse immediately
                await tx.product.update({
                    where: { id: sourceProd.id },
                    data: { quantity: { decrement: qty } }
                })

                // If IMMEDIATE, add to destination warehouse in the same atomic transaction
                if (executionMode === 'IMMEDIATE') {
                    await tx.product.update({
                        where: { id: targetProd.id },
                        data: { quantity: { increment: qty } }
                    })
                }

                itemsCreate.push({
                    sourceProductId: sourceProd.id,
                    targetProductId: targetProd.id,
                    productName: sourceProd.name,
                    quantity: qty,
                    notes: item.notes?.trim() || null
                })
            }

            let expenseId: number | null = null
            if (transportCost > 0 && recordAsExpense) {
                const driverLabel = body.driverName ? ` — السائق: ${String(body.driverName).trim()}` : ''
                const vehicleLabel = body.vehicleNumber ? ` (عربة: ${String(body.vehicleNumber).trim()})` : ''
                const refLabel = bankRef ? ` [إشعار #${bankRef}]` : ''
                const exp = await tx.expense.create({
                    data: {
                        description: `أجرة ترحيل وعتالة تحويل مخزني TR-#${transferNumber} (${fromBranch.name} ⬅️ ${toBranch.name})${driverLabel}${vehicleLabel}${refLabel}`,
                        amount: transportCost,
                        paymentMethod,
                        category: 'عتالة وترحيل',
                        date: transferDate,
                        createdById: auth?.userId ?? null,
                        branchId: activeBranchId
                    }
                })
                expenseId = exp.id
            }

            const transfer = await tx.stockTransfer.create({
                data: {
                    transferNumber,
                    fromBranchId,
                    toBranchId,
                    status: executionMode === 'IMMEDIATE' ? 'COMPLETED' : 'IN_TRANSIT',
                    vehicleNumber: body.vehicleNumber?.trim() || null,
                    driverName: body.driverName?.trim() || null,
                    transportCost,
                    paymentMethod,
                    bankName,
                    bankRef,
                    recordAsExpense,
                    expenseId,
                    transferDate,
                    receivedAt: executionMode === 'IMMEDIATE' ? new Date() : null,
                    receivedBy: executionMode === 'IMMEDIATE' ? (auth?.displayName || null) : null,
                    notes: body.notes?.trim() || null,
                    createdById: auth?.userId ?? null,
                    createdByName: auth?.displayName ?? null,
                    items: { create: itemsCreate }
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

            const totalQty = itemsCreate.reduce((s, it) => s + it.quantity, 0)
            await tx.notification.create({
                data: {
                    title:
                        executionMode === 'IMMEDIATE'
                            ? `تحويل مخزني وارد #${transferNumber} من (${fromBranch.name})`
                            : `بضاعة قيد الطريق #${transferNumber} من (${fromBranch.name}) — بانتظار تأكيد الاستلام`,
                    message: `تم تحويل (${totalQty} قطعة / ${itemsCreate.length} أصناف) من ${fromBranch.name} إلى ${toBranch.name}${body.vehicleNumber ? ` — عربة ${body.vehicleNumber}` : ''}.`,
                    type: executionMode === 'IMMEDIATE' ? 'INFO' : 'WARNING',
                    branchId: toBranchId
                }
            })

            return transfer
        })

        const totalQty = created.items.reduce((s, it) => s + it.quantity, 0)
        await recordAuditLog({
            action: 'STOCK_TRANSFER_CREATE',
            severity: 'INFO',
            entityType: 'STOCK_TRANSFER',
            entityId: created.id,
            summary: `تحويل مخزني #${created.transferNumber} (${totalQty} قطعة) من (${fromBranch.name}) إلى (${toBranch.name}) — الحالة: ${created.status === 'COMPLETED' ? 'مكتمل فوري' : 'قيد الطريق'}${transportCost > 0 ? ` — أجرة ترحيل وعتالة: ${transportCost.toLocaleString()} ج.س` : ''}`,
            details: {
                transferNumber: created.transferNumber,
                fromBranchId,
                toBranchId,
                status: created.status,
                totalQty,
                transportCost,
                paymentMethod,
                expenseId: created.expenseId
            },
            auth,
            branchId: fromBranchId
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('Error creating stock transfer:', error)
        return NextResponse.json(
            { error: error?.message || 'فشل إنشاء إذن التحويل بين المخازن' },
            { status: 400 }
        )
    }
}
