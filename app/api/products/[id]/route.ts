export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

export async function GET(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const product = await prisma.product.findUnique({
            where: { id }
        })

        if (!product || !auth.tenantBranchIds.includes(product.branchId)) {
            return NextResponse.json({ error: 'Product not found' }, { status: 404 })
        }

        return NextResponse.json(product)
    } catch (error) {
        return NextResponse.json({ error: 'Error fetching product' }, { status: 500 })
    }
}

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.product.findUnique({ where: { id }, select: { branchId: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }

        const json = await request.json()

        const product = await prisma.product.update({
            where: { id },
            data: {
                name: json.name,
                type: json.type,
                price: parseFloat(json.price),
                purchasePriceUSD: Math.max(0, parseFloat(json.purchasePriceUSD) || 0),
                transportCostUSD: Math.max(0, parseFloat(json.transportCostUSD) || 0),
                quantity: parseInt(json.quantity),
                ...(json.minStock !== undefined ? { minStock: Math.max(0, parseInt(json.minStock) || 0) } : {}),
                weightPerUnit: json.weightPerUnit !== undefined && json.weightPerUnit !== '' ? parseFloat(json.weightPerUnit) : null,
                length: json.length !== undefined && json.length !== '' ? parseFloat(json.length) : null,
                thickness: json.thickness !== undefined && json.thickness !== '' ? parseFloat(json.thickness) : null,
                width: json.width !== undefined && json.width !== '' ? parseFloat(json.width) : null,
                categoryId: parseInt(json.categoryId)
            }
        })

        // Auto-generate notification for low stock on manual edit
        if (product.quantity <= 5) {
            await prisma.notification.create({
                data: {
                    title: 'تنبيه مخزون منخفض (تعديل يدوي)',
                    message: `تم تعديل مخزون ${product.name} إلى ${product.quantity} قطعة بقسم ${product.type}. يرجى التحقق.`,
                    type: 'WARNING',
                    branchId: product.branchId
                }
            })
        }

        return NextResponse.json(product)
    } catch (error) {
        return NextResponse.json({ error: 'Error updating product' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.product.findUnique({ where: { id }, select: { branchId: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'الصنف غير موجود' }, { status: 404 })
        }

        await prisma.product.delete({
            where: { id }
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        return NextResponse.json({ error: 'Error deleting product' }, { status: 500 })
    }
}
