import { getAuthContext, AuthContext } from '@/lib/auth'

/**
 * Strict Multi-Tenant Branch Resolver:
 * Always resolves the active branch strictly within the authenticated user's Tenant.
 * Returns -1 when unauthenticated so unauthenticated queries never fall back to Tenant #1.
 */
export async function resolveBranchId(): Promise<number> {
    const auth = await getAuthContext()
    if (auth) {
        return auth.activeBranchId
    }
    return -1
}

export async function resolveTenantContext(): Promise<AuthContext | null> {
    return getAuthContext()
}

export function getActiveBranchId(): number {
    return -1
}
