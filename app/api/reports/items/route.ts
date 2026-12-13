import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'

export async function GET(request: Request) {
    const auth = await getAuthContext()
    if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const productId = searchParams.get('productId')

    if (!productId || isNaN(parseInt(productId))) {
        return NextResponse.json({ error: 'Valid Product ID is required' }, { status: 400 })
    }

    try {
        const pId = parseInt(productId)
        const branchId = auth.activeBranchId
        const product = await prisma.product.findUnique({ where: { id: pId }, select: { branchId: true } })
        if (!product || !auth.tenantBranchIds.includes(product.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }

        // Get Sales History
        const sales = await prisma.saleItem.findMany({
            where: { 
                productId: pId,
                sale: { branchId }
            },
            include: {
                sale: true
            }
        })

        // Get Purchases History
        const purchases = await prisma.purchaseItem.findMany({
            where: { 
                productId: pId,
                purchase: { branchId }
            },
            include: {
                purchase: true
            }
        })

        // Combine and format
        const history: any[] = []

        sales.forEach(saleItem => {
            if (saleItem.sale.status !== 'QUOTATION') {
                history.push({
                    type: 'SALE',
                    date: saleItem.sale.createdAt,
                    invoiceNumber: saleItem.sale.invoiceNumber || saleItem.sale.id,
                    customerOrSupplier: saleItem.sale.customer || 'عميل نقدي',
                    quantity: saleItem.quantity,
                    price: saleItem.price,
                })
            }
        })

        purchases.forEach(purchaseItem => {
            history.push({
                type: 'PURCHASE',
                date: purchaseItem.purchase.createdAt,
                invoiceNumber: purchaseItem.purchase.invoiceNumber || purchaseItem.purchase.id,
                customerOrSupplier: purchaseItem.purchase.supplier || 'مورد عام',
                quantity: purchaseItem.quantity,
                price: purchaseItem.price,
            })
        })

        // Sort by date descending
        history.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

        return NextResponse.json({ history })
    } catch (error) {
        console.error('Error fetching item history:', error)
        return NextResponse.json({ error: 'Error fetching item history' }, { status: 500 })
    }
}
