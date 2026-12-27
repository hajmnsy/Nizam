export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.billOfMaterials.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'قائمة المواد غير موجودة' }, { status: 404 })

        const body = await request.json()
        const rawItems = Array.isArray(body.items) ? body.items : null

        const updated = await prisma.$transaction(async tx => {
            if (rawItems) {
                const cleanItems = rawItems
                    .map((it: any) => ({
                        rawProductId: parseInt(String(it.rawProductId || ''), 10),
                        quantityPerBatch: parseFloat(String(it.quantityPerBatch || '0')),
                        notes: it.notes ? String(it.notes).trim() : null
                    }))
                    .filter((it: any) => !isNaN(it.rawProductId) && it.quantityPerBatch > 0 && it.rawProductId !== existing.outputProductId)

                await tx.bomItem.deleteMany({ where: { bomId: id } })
                if (cleanItems.length > 0) {
                    await tx.bomItem.createMany({
                        data: cleanItems.map((it: any) => ({ ...it, bomId: id }))
                    })
                }
            }

            return tx.billOfMaterials.update({
                where: { id },
                data: {
                    ...(body.name !== undefined ? { name: String(body.name).trim() } : {}),
                    ...(body.outputQuantity !== undefined ? { outputQuantity: Math.max(0.01, parseFloat(String(body.outputQuantity)) || 1) } : {}),
                    ...(body.expectedScrapPct !== undefined ? { expectedScrapPct: Math.max(0, parseFloat(String(body.expectedScrapPct)) || 0) } : {}),
                    ...(body.laborCostPerBatch !== undefined ? { laborCostPerBatch: Math.max(0, parseFloat(String(body.laborCostPerBatch)) || 0) } : {}),
                    ...(body.overheadCostPerBatch !== undefined ? { overheadCostPerBatch: Math.max(0, parseFloat(String(body.overheadCostPerBatch)) || 0) } : {}),
                    ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {}),
                    ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {})
                },
                include: {
                    outputProduct: { select: { id: true, name: true } },
                    items: { include: { rawProduct: { select: { id: true, name: true } } } }
                }
            })
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('PUT /api/manufacturing/boms/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث قائمة المواد' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.billOfMaterials.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'قائمة المواد غير موجودة' }, { status: 404 })

        await prisma.billOfMaterials.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/manufacturing/boms/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر حذف قائمة المواد' }, { status: 500 })
    }
}
