export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'

const STAGE_DEFAULT_PROB: Record<string, number> = {
    LEAD: 25,
    QUOTED: 50,
    NEGOTIATION: 75,
    WON: 100,
    LOST: 0
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const targetBranchId =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const [leads, customers, branches] = await Promise.all([
            prisma.crmLead.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(targetBranchId ? { branchId: targetBranchId } : {})
                },
                include: { branch: { select: { id: true, name: true } } },
                orderBy: { updatedAt: 'desc' },
                take: 250
            }),
            prisma.customer.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true, company: true, phone: true },
                orderBy: { name: 'asc' },
                take: 200
            }),
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true },
                orderBy: { id: 'asc' }
            })
        ])

        const nowMs = Date.now()
        const openLeads = leads.filter(l => l.stage !== 'WON' && l.stage !== 'LOST')
        const wonLeads = leads.filter(l => l.stage === 'WON')
        const closedCount = leads.filter(l => l.stage === 'WON' || l.stage === 'LOST').length

        const openPipelineValue = Math.round(openLeads.reduce((s, l) => s + (l.expectedValue || 0), 0))
        const weightedForecastValue = Math.round(
            openLeads.reduce((s, l) => s + (l.expectedValue || 0) * ((l.probability || 0) / 100), 0)
        )
        const wonValue = Math.round(wonLeads.reduce((s, l) => s + (l.expectedValue || 0), 0))
        const overdueFollowUps = openLeads.filter(l => l.nextFollowUp && new Date(l.nextFollowUp).getTime() < nowMs).length
        const conversionRatePct = closedCount > 0 ? Number(((wonLeads.length / closedCount) * 100).toFixed(1)) : 0

        return NextResponse.json({
            leads,
            customers,
            branches,
            summary: {
                totalLeads: leads.length,
                openCount: openLeads.length,
                wonCount: wonLeads.length,
                openPipelineValue,
                weightedForecastValue,
                wonValue,
                conversionRatePct,
                overdueFollowUps
            }
        })
    } catch (error) {
        console.error('GET /api/crm error:', error)
        return NextResponse.json({ error: 'تعذر تحميل الفرص البيعية' }, { status: 500 })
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
        const contactName = String(body.contactName || '').trim()
        const stage = String(body.stage || 'LEAD').toUpperCase()
        const validStage = stage in STAGE_DEFAULT_PROB ? stage : 'LEAD'

        if (!title) return NextResponse.json({ error: 'يرجى إدخال عنوان الفرصة البيعية' }, { status: 400 })
        if (!contactName) return NextResponse.json({ error: 'يرجى إدخال اسم العميل أو جهة التواصل' }, { status: 400 })

        const requestedBranch = body.branchId ? parseInt(String(body.branchId), 10) : auth.activeBranchId
        const branchId = isBranchInTenant(auth, requestedBranch) ? requestedBranch : auth.activeBranchId

        const maxNum = await prisma.crmLead.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { leadNumber: true }
        })
        const nextNum = (maxNum._max.leadNumber || 0) + 1

        const expectedValue = Math.max(0, parseFloat(String(body.expectedValue || '0')) || 0)
        const probability =
            body.probability !== undefined && body.probability !== ''
                ? Math.max(0, Math.min(100, parseInt(String(body.probability), 10) || 0))
                : STAGE_DEFAULT_PROB[validStage]

        const created = await prisma.crmLead.create({
            data: {
                tenantId: auth.tenantId,
                branchId,
                leadNumber: nextNum,
                title,
                contactName,
                company: body.company ? String(body.company).trim() : null,
                phone: body.phone ? String(body.phone).trim() : null,
                customerId: body.customerId ? parseInt(String(body.customerId), 10) || null : null,
                stage: validStage,
                source: String(body.source || 'DIRECT').toUpperCase(),
                expectedValue,
                probability,
                nextFollowUp: body.nextFollowUp ? new Date(body.nextFollowUp) : null,
                assignedToName: body.assignedToName ? String(body.assignedToName).trim() : auth.displayName,
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/crm error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إضافة الفرصة البيعية' }, { status: 500 })
    }
}
