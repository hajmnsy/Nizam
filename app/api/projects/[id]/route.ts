export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

async function recomputeContractTotals(contractId: number) {
    const milestones = await prisma.projectMilestone.findMany({ where: { contractId } })
    const totalWeight = milestones.reduce((s, m) => s + (m.weightPct || 0), 0)
    const deliveredWeight = milestones
        .filter(m => ['DELIVERED', 'BILLED', 'COLLECTED'].includes(m.status))
        .reduce((s, m) => s + (m.weightPct || 0), 0)
    const progressPct = totalWeight > 0
        ? Math.min(100, Math.round((deliveredWeight / totalWeight) * 1000) / 10)
        : 0
    const billedAmount = Math.round(
        milestones.filter(m => ['BILLED', 'COLLECTED'].includes(m.status)).reduce((s, m) => s + (m.amount || 0), 0)
    )
    const collectedAmount = Math.round(
        milestones.filter(m => m.status === 'COLLECTED').reduce((s, m) => s + (m.amount || 0), 0)
    )
    const actualCost = Math.round(milestones.reduce((s, m) => s + (m.actualCost || 0), 0))
    const allCollected = milestones.length > 0 && milestones.every(m => m.status === 'COLLECTED')

    return prisma.projectContract.update({
        where: { id: contractId },
        data: {
            progressPct,
            billedAmount,
            collectedAmount,
            actualCost,
            ...(allCollected ? { status: 'COMPLETED' } : {})
        },
        include: {
            branch: { select: { id: true, name: true } },
            milestones: { orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }
        }
    })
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

        const existing = await prisma.projectContract.findFirst({
            where: { id, tenantId: auth.tenantId },
            include: { milestones: true }
        })
        if (!existing) return NextResponse.json({ error: 'العقد غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'ADD_MILESTONE') {
            const title = String(body.title || '').trim()
            if (!title) return NextResponse.json({ error: 'يرجى إدخال وصف المرحلة/الدفعة' }, { status: 400 })

            await prisma.projectMilestone.create({
                data: {
                    contractId: existing.id,
                    title,
                    weightPct: Math.max(0, Number(body.weightPct || 0)),
                    amount: Math.max(0, Number(body.amount || 0)),
                    actualCost: Math.max(0, Number(body.actualCost || 0)),
                    dueDate: body.dueDate ? new Date(body.dueDate) : null,
                    status: 'PENDING',
                    notes: body.notes ? String(body.notes).trim() : null
                }
            })

            const updated = await recomputeContractTotals(existing.id)
            return NextResponse.json({ success: true, contract: updated })
        }

        if (action === 'UPDATE_MILESTONE') {
            const milestoneId = parseInt(String(body.milestoneId || '0'), 10)
            const targetMs = existing.milestones.find(m => m.id === milestoneId)
            if (!targetMs) return NextResponse.json({ error: 'المرحلة غير موجودة' }, { status: 404 })

            const nextStatus = ['PENDING', 'DELIVERED', 'BILLED', 'COLLECTED'].includes(String(body.status))
                ? String(body.status)
                : targetMs.status
            const nextActualCost = body.actualCost !== undefined
                ? Math.max(0, Number(body.actualCost || 0))
                : targetMs.actualCost

            await prisma.projectMilestone.update({
                where: { id: targetMs.id },
                data: {
                    status: nextStatus,
                    actualCost: nextActualCost,
                    completedAt: nextStatus !== 'PENDING' ? (targetMs.completedAt || new Date()) : null,
                    notes: body.notes !== undefined ? (String(body.notes).trim() || null) : targetMs.notes
                }
            })

            const updated = await recomputeContractTotals(existing.id)

            await recordAuditLog({
                action: 'PROJECT_MILESTONE_UPDATED',
                severity: nextStatus === 'COLLECTED' ? 'INFO' : 'WARNING',
                entityType: 'PROJECT_CONTRACT',
                entityId: existing.id,
                summary: `تحديث مرحلة (${targetMs.title}) في العقد #PRJ-${String(existing.contractNumber).padStart(4, '0')} ← ${nextStatus}`,
                before: { milestoneStatus: targetMs.status, milestoneActualCost: targetMs.actualCost, progressPct: existing.progressPct, collectedAmount: existing.collectedAmount },
                after: { milestoneStatus: nextStatus, milestoneActualCost: nextActualCost, progressPct: updated.progressPct, collectedAmount: updated.collectedAmount },
                auth,
                branchId: existing.branchId
            })

            return NextResponse.json({ success: true, contract: updated })
        }

        // Update contract status or metadata
        const nextStatus = ['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'].includes(String(body.status))
            ? String(body.status)
            : existing.status

        const updated = await prisma.projectContract.update({
            where: { id: existing.id },
            data: {
                status: nextStatus,
                title: body.title ? String(body.title).trim() : existing.title,
                contractValue: body.contractValue !== undefined ? Math.max(0, Number(body.contractValue || 0)) : existing.contractValue,
                budgetedCost: body.budgetedCost !== undefined ? Math.max(0, Number(body.budgetedCost || 0)) : existing.budgetedCost,
                endDate: body.endDate ? new Date(body.endDate) : existing.endDate,
                notes: body.notes !== undefined ? (String(body.notes).trim() || null) : existing.notes
            },
            include: {
                branch: { select: { id: true, name: true } },
                milestones: { orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }
            }
        })

        await recordAuditLog({
            action: 'PROJECT_CONTRACT_UPDATED',
            severity: 'WARNING',
            entityType: 'PROJECT_CONTRACT',
            entityId: existing.id,
            summary: `تحديث حالة/بيانات العقد #PRJ-${String(existing.contractNumber).padStart(4, '0')} (${existing.title})`,
            before: { status: existing.status, contractValue: existing.contractValue, budgetedCost: existing.budgetedCost },
            after: { status: updated.status, contractValue: updated.contractValue, budgetedCost: updated.budgetedCost },
            auth,
            branchId: existing.branchId
        })

        return NextResponse.json({ success: true, contract: updated })
    } catch (error: any) {
        console.error('PUT /api/projects/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث العقد' }, { status: 500 })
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

        const existing = await prisma.projectContract.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!existing) return NextResponse.json({ error: 'العقد غير موجود' }, { status: 404 })

        await prisma.projectContract.delete({ where: { id: existing.id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/projects/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف العقد' }, { status: 500 })
    }
}
