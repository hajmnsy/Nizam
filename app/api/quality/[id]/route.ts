export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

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

        const existing = await prisma.qualityInspection.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'أمر الفحص غير موجود' }, { status: 404 })

        const body = await request.json()
        const inspectedQty = Math.max(1, parseInt(String(body.inspectedQty ?? existing.inspectedQty), 10) || existing.inspectedQty)
        const decision = ['PENDING', 'PASSED', 'CONDITIONAL', 'REJECTED'].includes(String(body.decision))
            ? String(body.decision)
            : existing.decision
        const passedQty = Math.min(inspectedQty, Math.max(0, parseInt(String(body.passedQty ?? existing.passedQty), 10) || 0))
        const rejectedQty = Math.min(inspectedQty - passedQty, Math.max(0, parseInt(String(body.rejectedQty ?? (inspectedQty - passedQty)), 10) || 0))

        const checklist = Array.isArray(body.checklist)
            ? body.checklist
            : (() => {
                try { return JSON.parse(existing.checklistJson || '[]') } catch { return [] }
            })()

        const checklistScore = checklist.length > 0
            ? Math.round((checklist.filter((c: any) => c.ok).length / checklist.length) * 100)
            : 100
        const qtyScore = inspectedQty > 0 ? Math.round((passedQty / inspectedQty) * 100) : checklistScore
        const scorePct = decision === 'PENDING' ? 0 : Math.round((checklistScore * 0.4 + qtyScore * 0.6) * 10) / 10

        const updated = await prisma.qualityInspection.update({
            where: { id: existing.id },
            data: {
                inspectedQty,
                passedQty,
                rejectedQty,
                scorePct,
                decision,
                checklistJson: JSON.stringify(checklist),
                inspectorName: body.inspectorName ? String(body.inspectorName).trim() : (existing.inspectorName || auth.fullName || auth.username),
                inspectedAt: decision === 'PENDING' ? null : (existing.inspectedAt || new Date()),
                notes: body.notes !== undefined ? (String(body.notes).trim() || null) : existing.notes
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        await recordAuditLog({
            action: 'QM_DECISION_APPROVED',
            severity: decision === 'REJECTED' ? 'CRITICAL' : 'INFO',
            entityType: 'QUALITY_INSPECTION',
            entityId: updated.id,
            summary: `اعتماد قرار فحص الجودة #QC-${String(updated.inspectionNumber).padStart(4, '0')} (${updated.productName}) — ${decision} (${scorePct}%)`,
            before: { decision: existing.decision, passedQty: existing.passedQty, rejectedQty: existing.rejectedQty, scorePct: existing.scorePct },
            after: { decision: updated.decision, passedQty: updated.passedQty, rejectedQty: updated.rejectedQty, scorePct: updated.scorePct },
            auth,
            branchId: updated.branchId
        })

        return NextResponse.json({ success: true, inspection: updated })
    } catch (error: any) {
        console.error('PUT /api/quality/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث قرار الفحص' }, { status: 500 })
    }
}

export async function DELETE(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.qualityInspection.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'أمر الفحص غير موجود' }, { status: 404 })

        await prisma.qualityInspection.delete({ where: { id: existing.id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/quality/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف أمر الفحص' }, { status: 500 })
    }
}
