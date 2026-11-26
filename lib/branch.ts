import { cookies } from 'next/headers'
import { getAuthContext } from '@/lib/auth'

/**
 * Secure server-side branch resolver (v2):
 * Always enforces the authenticated user's assigned branch for non-admins.
 */
export async function resolveBranchId(): Promise<number> {
    const auth = await getAuthContext()
    if (auth) {
        return auth.activeBranchId
    }
    return getActiveBranchId()
}

/**
 * Synchronous fallback for legacy callers, preferring `resolveBranchId()` in all v2 routes.
 */
export function getActiveBranchId(): number {
    try {
        const cookieStore = cookies()
        const branchIdStr = cookieStore.get('active_branch_id')?.value
        if (branchIdStr) {
            const parsed = parseInt(branchIdStr, 10)
            if (!isNaN(parsed) && parsed > 0) {
                return parsed
            }
        }
    } catch {
        // Build-time fallback
    }
    return 1
}
