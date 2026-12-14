export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { getUnitWeightKg } from '@/lib/tonnage'

export async function GET(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }

        const id = parseInt(params.id, 10)
        if (isNaN(id)) {
            return NextResponse.json({ error: 'رقم إذن الخروج غير صالح' }, { status: 400 })
        }

        const dispatch = await prisma.deliveryDispatch.findUnique({
            where: { id },
            include: {
                branch: { select: { id: true, name: true, code: true, phone: true, address: true } },
                items: true,
                sale: {
                    include: {
                        branch: { select: { id: true, name: true, phone: true, address: true } },
                        customerRel: { select: { id: true, name: true, phone: true, company: true } },
                        items: {
                            include: {
                                product: {
                                    select: {
                                        id: true,
                                        name: true,
                                        weightPerUnit: true,
                                        thickness: true,
                                        width: true,
                                        length: true
                                    }
                                },
                                dispatchBranch: { select: { id: true, name: true } }
                            },
                            orderBy: { id: 'asc' }
                        }
                    }
                }
            }
        })

        if (!dispatch) {
            return NextResponse.json({ error: 'إذن خروج البوابة غير موجود' }, { status: 404 })
        }

        const setting =
            (await prisma.setting.findFirst({ where: { branchId: dispatch.branchId } })) ||
            (await prisma.setting.findFirst())

        // Enrich dispatched items with unit weight & tonnage
        const productById = new Map(
            dispatch.sale.items.map(si => [si.productId, si.product])
        )

        let totalDispatchedPieces = 0
        let totalDispatchedKg = 0
        const enrichedItems = dispatch.items.map(it => {
            const prod = it.productId ? productById.get(it.productId) : null
            const unitKg = prod ? getUnitWeightKg(prod) : 0
            const lineKg = unitKg * it.quantity
            totalDispatchedPieces += it.quantity
            totalDispatchedKg += lineKg
            return {
                ...it,
                unitWeightKg: Number(unitKg.toFixed(2)),
                lineWeightKg: Number(lineKg.toFixed(2))
            }
        })

        const remainingInvoiceItems = dispatch.sale.items
            .map(si => ({
                id: si.id,
                productName: si.product?.name || `صنف #${si.productId}`,
                ordered: si.quantity,
                delivered: si.deliveredQuantity || 0,
                remaining: Math.max(0, si.quantity - (si.deliveredQuantity || 0)),
                warehouseName: si.dispatchBranch?.name || dispatch.sale.branch?.name || ''
            }))
            .filter(x => x.remaining > 0)

        return NextResponse.json({
            dispatch: {
                ...dispatch,
                items: enrichedItems,
                totalDispatchedPieces,
                totalDispatchedTons: Number((totalDispatchedKg / 1000).toFixed(3))
            },
            remainingInvoiceItems,
            company: {
                name: setting?.companyName || 'المصنع السوداني الماليزي',
                phone: setting?.phone || dispatch.branch?.phone || '',
                address: setting?.address || dispatch.branch?.address || ''
            }
        })
    } catch (error) {
        console.error('Dispatch GET error:', error)
        return NextResponse.json({ error: 'فشل تحميل إذن خروج البوابة' }, { status: 500 })
    }
}
