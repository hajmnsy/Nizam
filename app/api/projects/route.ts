export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const tenantId = auth.tenantId
        const branchIds = auth.tenantBranchIds
        const now = Date.now()
        const fourteenDaysMs = 14 * 86400000

        const [contracts, customers] = await Promise.all([
            prisma.projectContract.findMany({
                where: { tenantId },
                include: {
                    branch: { select: { id: true, name: true } },
                    milestones: { orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }
                },
                orderBy: [{ contractNumber: 'desc' }]
            }),
            prisma.customer.findMany({
                where: { branchId: { in: branchIds } },
                select: { id: true, name: true, phone: true, company: true },
                orderBy: { name: 'asc' },
                take: 150
            })
        ])

        const enriched = contracts.map(c => {
            const retentionAmount = Math.round((c.contractValue * (c.retentionPct || 0)) / 100)
            const expectedProfit = Math.round(c.contractValue - c.budgetedCost)
            const realizedProfit = Math.round(c.billedAmount - c.actualCost)
            const marginPct = c.contractValue > 0 ? Math.round(((c.contractValue - (c.actualCost > 0 && c.status === 'COMPLETED' ? c.actualCost : Math.max(c.budgetedCost, c.actualCost))) / c.contractValue) * 1000) / 10 : 0
            const remainingToCollect = Math.max(0, Math.round(c.contractValue - c.collectedAmount))
            const isOverBudget = c.budgetedCost > 0 && c.actualCost > c.budgetedCost
            const isNearDeadline =
                c.status === 'ACTIVE' &&
                Boolean(c.endDate) &&
                new Date(c.endDate as Date).getTime() - now <= fourteenDaysMs

            return {
                ...c,
                retentionAmount,
                expectedProfit,
                realizedProfit,
                marginPct,
                remainingToCollect,
                isOverBudget,
                isNearDeadline
            }
        })

        const activeList = enriched.filter(c => c.status === 'ACTIVE')
        const totalContractValue = Math.round(enriched.filter(c => c.status !== 'CANCELLED').reduce((s, c) => s + c.contractValue, 0))
        const totalCollected = Math.round(enriched.filter(c => c.status !== 'CANCELLED').reduce((s, c) => s + c.collectedAmount, 0))
        const totalActualCost = Math.round(enriched.filter(c => c.status !== 'CANCELLED').reduce((s, c) => s + c.actualCost, 0))
        const totalBudgetedCost = Math.round(enriched.filter(c => c.status !== 'CANCELLED').reduce((s, c) => s + c.budgetedCost, 0))
        const nonCancelled = enriched.filter(c => c.status !== 'CANCELLED')
        const avgProgressPct = nonCancelled.length > 0
            ? Math.round((nonCancelled.reduce((s, c) => s + (c.progressPct || 0), 0) / nonCancelled.length) * 10) / 10
            : 0
        const overallMarginPct = totalContractValue > 0
            ? Math.round(((totalContractValue - Math.max(totalBudgetedCost, totalActualCost)) / totalContractValue) * 1000) / 10
            : 0

        return NextResponse.json({
            contracts: enriched,
            customers,
            summary: {
                total: enriched.length,
                activeCount: activeList.length,
                completedCount: enriched.filter(c => c.status === 'COMPLETED').length,
                totalContractValue,
                totalCollected,
                totalActualCost,
                avgProgressPct,
                overallMarginPct
            }
        })
    } catch (error) {
        console.error('GET /api/projects error:', error)
        return NextResponse.json({ error: 'تعذر تحميل العقود والمشاريع' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const title = String(body.title || '').trim()
        const customerName = String(body.customerName || '').trim()
        if (!title || !customerName) {
            return NextResponse.json({ error: 'يرجى إدخال عنوان العقد/المشروع واسم العميل' }, { status: 400 })
        }

        const contractValue = Math.max(0, Number(body.contractValue || 0))
        const budgetedCost = Math.max(0, Number(body.budgetedCost || 0))
        const retentionPct = Math.min(50, Math.max(0, Number(body.retentionPct ?? 5)))
        const contractType = ['SUPPLY', 'TENDER', 'TURNKEY'].includes(String(body.contractType))
            ? String(body.contractType)
            : 'SUPPLY'

        const maxNum = await prisma.projectContract.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { contractNumber: true }
        })
        const nextNum = (maxNum._max.contractNumber || 0) + 1
        const year = new Date().getUTCFullYear()
        const code = String(body.code || `PRJ-${year}-${String(nextNum).padStart(2, '0')}`).trim()

        const defaultMilestones = Array.isArray(body.milestones) && body.milestones.length > 0
            ? body.milestones
            : [
                  { title: 'الدفعة المقدمة وتجهيز التوريد', weightPct: 30, amount: Math.round(contractValue * 0.3), actualCost: 0, status: 'PENDING' },
                  { title: 'توريد الدفعة الرئيسية للموقع', weightPct: 50, amount: Math.round(contractValue * 0.5), actualCost: 0, status: 'PENDING' },
                  { title: 'التسليم النهائي والإقفال وضمان الأداء', weightPct: 20, amount: Math.max(0, Math.round(contractValue - Math.round(contractValue * 0.8))), actualCost: 0, status: 'PENDING' }
              ]

        const created = await prisma.projectContract.create({
            data: {
                tenantId: auth.tenantId,
                branchId: Number(body.branchId) || auth.activeBranchId,
                contractNumber: nextNum,
                code,
                title,
                customerId: body.customerId ? Number(body.customerId) : null,
                customerName,
                contractType,
                status: 'ACTIVE',
                contractValue,
                budgetedCost,
                retentionPct,
                startDate: body.startDate ? new Date(body.startDate) : new Date(),
                endDate: body.endDate ? new Date(body.endDate) : null,
                managerName: body.managerName ? String(body.managerName).trim() : (auth.fullName || auth.username),
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username,
                milestones: {
                    create: defaultMilestones.map((m: any) => ({
                        title: String(m.title || 'مرحلة توريد').trim(),
                        weightPct: Math.max(0, Number(m.weightPct || 0)),
                        amount: Math.max(0, Number(m.amount || 0)),
                        actualCost: Math.max(0, Number(m.actualCost || 0)),
                        dueDate: m.dueDate ? new Date(m.dueDate) : null,
                        status: 'PENDING'
                    }))
                }
            },
            include: {
                branch: { select: { id: true, name: true } },
                milestones: true
            }
        })

        await recordAuditLog({
            action: 'PROJECT_CONTRACT_CREATE',
            severity: 'INFO',
            entityType: 'PROJECT_CONTRACT',
            entityId: created.id,
            summary: `تسجيل عقد/مشروع توريد #PRJ-${String(created.contractNumber).padStart(4, '0')} — ${created.title} (${created.customerName}) بقيمة ${Math.round(contractValue).toLocaleString('en-US')}`,
            after: { code: created.code, title: created.title, customerName: created.customerName, contractValue, budgetedCost },
            auth,
            branchId: created.branchId
        })

        return NextResponse.json({ success: true, contract: created }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/projects error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء العقد' }, { status: 500 })
    }
}
