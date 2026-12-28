import { prisma } from '@/lib/prisma'
import { AuthContext } from '@/lib/auth'

export interface AuditDiffEntry {
    field: string
    before: any
    after: any
}

export function computeAuditDiff(
    before?: Record<string, any> | null,
    after?: Record<string, any> | null
): AuditDiffEntry[] {
    if (!before || !after) return []
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    const changes: AuditDiffEntry[] = []
    for (const key of keys) {
        const bVal = before[key] ?? null
        const aVal = after[key] ?? null
        if (JSON.stringify(bVal) !== JSON.stringify(aVal)) {
            changes.push({ field: key, before: bVal, after: aVal })
        }
    }
    return changes
}

export async function recordAuditLog(params: {
    action: string
    severity?: 'INFO' | 'WARNING' | 'CRITICAL'
    entityType: string
    entityId?: string | number | null
    summary: string
    details?: Record<string, any> | string | null
    before?: Record<string, any> | null
    after?: Record<string, any> | null
    auth?: AuthContext | null
    branchId?: number | null
}) {
    try {
        let detailsPayload: any = null
        if (params.before || params.after) {
            const changes = computeAuditDiff(params.before, params.after)
            const baseExtra =
                params.details && typeof params.details === 'object'
                    ? params.details
                    : params.details
                    ? { note: params.details }
                    : {}
            detailsPayload = {
                ...baseExtra,
                before: params.before || null,
                after: params.after || null,
                changes
            }
        } else if (params.details != null) {
            detailsPayload = params.details
        }

        const detailsStr =
            detailsPayload == null
                ? null
                : typeof detailsPayload === 'string'
                  ? detailsPayload
                  : JSON.stringify(detailsPayload)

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
