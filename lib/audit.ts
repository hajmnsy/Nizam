import { prisma } from '@/lib/prisma'
import { AuthContext } from '@/lib/auth'

export async function recordAuditLog(params: {
    action: string
    severity?: 'INFO' | 'WARNING' | 'CRITICAL'
    entityType: string
    entityId?: string | number | null
    summary: string
    details?: Record<string, any> | string | null
    auth?: AuthContext | null
    branchId?: number | null
}) {
    try {
        const detailsStr =
            params.details == null
                ? null
                : typeof params.details === 'string'
                  ? params.details
                  : JSON.stringify(params.details)

        const actorLabel = params.auth
            ? params.auth.fullName
                ? `${params.auth.fullName} (${params.auth.username})`
                : params.auth.username
            : 'النظام'

        await prisma.auditLog.create({
            data: {
                action: params.action,
                severity: params.severity || 'INFO',
                entityType: params.entityType,
                entityId: params.entityId != null ? String(params.entityId) : null,
                summary: params.summary,
                details: detailsStr,
                userId: params.auth?.userId ?? null,
                username: actorLabel,
                userRole: params.auth?.role ?? null,
                branchId: params.branchId ?? params.auth?.activeBranchId ?? 1
            }
        })
    } catch (err) {
        console.error('Failed to write audit log:', err)
    }
}
