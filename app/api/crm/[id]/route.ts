export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

const STAGE_PROB: Record<string, number> = {
    LEAD: 25,
    QUOTED: 50,
    NEGOTIATION: 75,
    WON: 100,
    LOST: 0
}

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

        const existing = await prisma.crmLead.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'الفرصة غير موجودة' }, { status: 404 })

        const body = await request.json()

        // 1-Click Convert Lead -> Official Customer ready for POS / Quotation
        if (body.action === 'CONVERT_TO_CUSTOMER') {
            let customerId = existing.customerId
            if (!customerId) {
                const createdCustomer = await prisma.customer.create({
                    data: {
                        name: existing.contactName,
                        company: existing.company || null,
                        phone: existing.phone || null,
                        notes: `تم التحويل من CRM فرصة #CRM-${String(existing.leadNumber).padStart(4, '0')} (${existing.title})`,
                        branchId: existing.branchId
                    }
                })
                customerId = createdCustomer.id
            }

            const updated = await prisma.crmLead.update({
                where: { id },
                data: {
                    customerId,
                    stage: existing.stage === 'LEAD' ? 'QUOTED' : existing.stage,
                    probability: existing.stage === 'LEAD' ? 50 : existing.probability
                },
                include: { branch: { select: { id: true, name: true } } }
            })

            return NextResponse.json({
                lead: updated,
                customerId,
                salesNewUrl: `/sales/new?customerId=${customerId}`
            })
        }

        const nextStage = body.stage ? String(body.stage).toUpperCase() : undefined
        const updateData: any = {}

        if (nextStage && nextStage in STAGE_PROB) {
            updateData.stage = nextStage
            if (body.probability === undefined) {
                updateData.probability = STAGE_PROB[nextStage]
            }
        }
        if (body.probability !== undefined) {
            updateData.probability = Math.max(0, Math.min(100, parseInt(String(body.probability), 10) || 0))
        }
        if (body.title !== undefined) updateData.title = String(body.title).trim()
        if (body.contactName !== undefined) updateData.contactName = String(body.contactName).trim()
        if (body.company !== undefined) updateData.company = body.company ? String(body.company).trim() : null
        if (body.phone !== undefined) updateData.phone = body.phone ? String(body.phone).trim() : null
        if (body.expectedValue !== undefined) updateData.expectedValue = Math.max(0, parseFloat(String(body.expectedValue)) || 0)
        if (body.nextFollowUp !== undefined) updateData.nextFollowUp = body.nextFollowUp ? new Date(body.nextFollowUp) : null
        if (body.assignedToName !== undefined) updateData.assignedToName = body.assignedToName ? String(body.assignedToName).trim() : null
        if (body.lostReason !== undefined) updateData.lostReason = body.lostReason ? String(body.lostReason).trim() : null
        if (body.notes !== undefined) updateData.notes = body.notes ? String(body.notes).trim() : null

        const updated = await prisma.crmLead.update({
            where: { id },
            data: updateData,
            include: { branch: { select: { id: true, name: true } } }
        })

        return NextResponse.json(updated)
    } catch (error: any) {
        console.error('PUT /api/crm/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث الفرصة' }, { status: 500 })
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

        const existing = await prisma.crmLead.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!existing) return NextResponse.json({ error: 'الفرصة غير موجودة' }, { status: 404 })

        await prisma.crmLead.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/crm/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر حذف الفرصة' }, { status: 500 })
    }
}
