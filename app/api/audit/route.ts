export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض سجل الرقابة والتدقيق' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId') || 'ALL'
        const severityParam = searchParams.get('severity') || 'ALL'
        const riskOnly = searchParams.get('riskOnly') === 'true'
        const actionParam = searchParams.get('action') || 'ALL'
        const startDate = searchParams.get('startDate')
        const endDate = searchParams.get('endDate')
        const q = (searchParams.get('q') || '').trim()

        const whereClause: any = { branchId: { in: auth.tenantBranchIds } }
        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) whereClause.branchId = bId
        }
        if (riskOnly) {
            whereClause.severity = { in: ['CRITICAL', 'WARNING'] }
        } else if (severityParam && severityParam !== 'ALL') {
            whereClause.severity = severityParam
        }
        if (actionParam && actionParam !== 'ALL') {
            whereClause.action = actionParam
        }
        if (startDate || endDate) {
            whereClause.createdAt = {}
            if (startDate) whereClause.createdAt.gte = new Date(`${startDate}T00:00:00.000+02:00`)
            if (endDate) whereClause.createdAt.lte = new Date(`${endDate}T23:59:59.999+02:00`)
        }
        if (q) {
            whereClause.OR = [
                { summary: { contains: q, mode: 'insensitive' } },
                { username: { contains: q, mode: 'insensitive' } },
                { action: { contains: q, mode: 'insensitive' } },
                { entityType: { contains: q, mode: 'insensitive' } },
                { entityId: { contains: q, mode: 'insensitive' } }
            ]
        }

        const dupWhere: any = { branchId: { in: auth.tenantBranchIds } }
        if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) dupWhere.branchId = bId
        }

        const todayStart = new Date()
        todayStart.setHours(0, 0, 0, 0)

        const [logs, duplicateAttempts, branches, distinctActions] = await Promise.all([
            prisma.auditLog.findMany({
                where: whereClause,
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 300
            }),
            prisma.duplicateReceiptAttempt.findMany({
                where: dupWhere,
                include: {
                    branch: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 150
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.auditLog.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                distinct: ['action'],
                select: { action: true },
                orderBy: { action: 'asc' }
            })
        ])

        const distinctActors = new Set(logs.map(l => l.username).filter(Boolean)).size
        const withDiffCount = logs.filter(l => {
            if (!l.details) return false
            try {
                const parsed = JSON.parse(l.details)
                return Array.isArray(parsed?.changes) && parsed.changes.length > 0
            } catch {
                return false
            }
        }).length

        const summary = {
            totalLogs: logs.length,
            criticalCount: logs.filter(l => l.severity === 'CRITICAL').length,
            warningCount: logs.filter(l => l.severity === 'WARNING').length,
            todayCount: logs.filter(l => new Date(l.createdAt) >= todayStart).length,
            duplicateAttemptsCount: duplicateAttempts.length,
            distinctActors,
            withDiffCount
        }

        return NextResponse.json({
            logs,
            duplicateAttempts,
            branches,
            actions: distinctActions.map(a => a.action),
            summary
        })
    } catch (error) {
        console.error('Error fetching audit logs:', error)
        return NextResponse.json({ error: 'فشل تحميل سجل الرقابة والتدقيق' }, { status: 500 })
    }
}
