export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { parseScannedDeliveryInput } from '@/lib/barcode'

/**
 * GET /api/sales/lookup?code=...
 * Looks up ANY invoice across ALL branches by its unique deliveryCode barcode/QR,
 * QR URL (?scan=SMF-...), invoiceNumber, or sale ID.
 * Also attaches live cross-branch stock for every item on the invoice so the warehouse
 * keeper can immediately see which branch has stock if a warehouse transfer is needed.
 */
export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح — يرجى تسجيل الدخول أولاً' }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const rawCode = searchParams.get('code') || ''
        const parsed = parseScannedDeliveryInput(rawCode)

        if (!parsed.cleaned) {
            return NextResponse.json({ error: 'يرجى مسح الباركود أو إدخال رقم الفاتورة' }, { status: 400 })
        }

        const includeConfig = {
            branch: { select: { id: true, name: true, code: true } },
            dispatchBranch: { select: { id: true, name: true, code: true } },
            items: {
                include: {
                    product: true,
                    dispatchBranch: { select: { id: true, name: true, code: true } }
                },
                orderBy: { id: 'asc' as const }
            }
        }

        let sale: any = null

        // 1. Exact deliveryCode match strictly within this Tenant's branches
        if (parsed.deliveryCode) {
            sale = await prisma.sale.findFirst({
                where: { branchId: { in: auth.tenantBranchIds }, deliveryCode: parsed.deliveryCode },
                include: includeConfig
            })
            if (!sale) {
                sale = await prisma.sale.findFirst({
                    where: {
                        branchId: { in: auth.tenantBranchIds },
                        deliveryCode: { contains: parsed.deliveryCode, mode: 'insensitive' }
                    },
                    include: includeConfig,
                    orderBy: { createdAt: 'desc' }
                })
            }
        }

        // 2. Numeric lookup strictly within this Tenant's branches
        if (!sale && parsed.numericId) {
            sale = await prisma.sale.findFirst({
                where: { branchId: auth.activeBranchId, invoiceNumber: parsed.numericId },
                include: includeConfig
            })
            if (!sale) {
                sale = await prisma.sale.findFirst({
                    where: { id: parsed.numericId, branchId: { in: auth.tenantBranchIds } },
                    include: includeConfig
                })
            }
            if (!sale) {
                sale = await prisma.sale.findFirst({
                    where: { branchId: { in: auth.tenantBranchIds }, invoiceNumber: parsed.numericId },
                    include: includeConfig,
                    orderBy: { createdAt: 'desc' }
                })
            }
        }

        if (!sale) {
            return NextResponse.json(
                { error: `لم يتم العثور على أي فاتورة مطابقة للكود (${parsed.cleaned})` },
                { status: 404 }
            )
        }

        // Fetch branches & cross-branch availability strictly within this Tenant
        const [branches, allMatchingProducts] = await Promise.all([
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                orderBy: { id: 'asc' },
                select: { id: true, name: true, code: true }
            }),
            prisma.product.findMany({
                where: {
                    branchId: { in: auth.tenantBranchIds },
                    OR: [
                        ...sale.items
                            .map((it: any) => it.product?.sku)
                            .filter(Boolean)
                            .map((sku: string) => ({ sku })),
                        ...sale.items
                            .map((it: any) => it.product?.name)
                            .filter(Boolean)
                            .map((name: string) => ({ name }))
                    ]
                },
                select: {
                    id: true,
                    sku: true,
                    name: true,
                    quantity: true,
                    branchId: true
                }
            })
        ])

        // Build per-saleItem stock availability map across all branches
        const stockByItem: Record<number, Record<number, number>> = {}
        for (const it of sale.items) {
            const perBranch: Record<number, number> = {}
            for (const b of branches) {
                const match =
                    (it.product?.sku
                        ? allMatchingProducts.find(p => p.branchId === b.id && p.sku === it.product.sku)
                        : null) ||
                    allMatchingProducts.find(p => p.branchId === b.id && p.name === it.product?.name)
                perBranch[b.id] = match ? match.quantity : 0
            }
            stockByItem[it.id] = perBranch
        }

        return NextResponse.json({
            sale,
            branches,
            stockByItem
        })
    } catch (error) {
        console.error('Error looking up invoice barcode:', error)
        return NextResponse.json({ error: 'حدث خطأ أثناء البحث عن باركود الفاتورة' }, { status: 500 })
    }
}
