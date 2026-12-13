import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { resolveUserPermissions, UserPermissions } from '@/lib/permissions'

export interface AuthContext {
    userId: number
    username: string
    fullName: string | null
    displayName: string
    role: 'ADMIN' | 'CASHIER' | 'WAREHOUSE' | string
    permissions?: UserPermissions
    assignedBranchId: number | null
    activeBranchId: number
}

export async function hashPasswordSecure(password: string): Promise<string> {
    return bcrypt.hash(password, 10)
}

export async function verifyPasswordSecure(password: string, storedHash: string): Promise<{ valid: boolean; needsRehash: boolean }> {
    if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$')) {
        const valid = await bcrypt.compare(password, storedHash)
        return { valid, needsRehash: false }
    }
    const legacySha = crypto.createHash('sha256').update(password).digest('hex')
    const valid = legacySha === storedHash || password === storedHash
    return { valid, needsRehash: valid }
}

/**
 * Resolves the authenticated session from DB and enforces strict server-side branch isolation:
 * - ADMIN users may switch between branches via `active_branch_id` cookie.
 * - CASHIER and WAREHOUSE users are strictly locked to their DB `user.branchId` for financial/home operations,
 *   while POS cross-branch stock read & cross-branch item dispatch are explicitly permitted.
 */
export async function getAuthContext(): Promise<AuthContext | null> {
    try {
        const cookieStore = cookies()
        const token = cookieStore.get('session_token')?.value
        if (!token) return null

        const session = await prisma.session.findUnique({
            where: { token },
            include: { user: true }
        })

        if (!session || session.expiresAt < new Date()) {
            return null
        }

        const user = session.user
        let activeBranchId: number | null = user.branchId ?? null

        if (user.role === 'ADMIN') {
            const cookieBranch = cookieStore.get('active_branch_id')?.value
            const parsed = cookieBranch ? parseInt(cookieBranch, 10) : NaN
            if (!isNaN(parsed) && parsed > 0) {
                activeBranchId = parsed
            }
        } else if (user.branchId) {
            activeBranchId = user.branchId
        }

        // Verify the resolved branch actually exists (prevents stale cookie or legacy branchId=1 from breaking queries)
        const existingBranch = activeBranchId
            ? await prisma.branch.findUnique({ where: { id: activeBranchId }, select: { id: true } })
            : null
        if (!existingBranch) {
            const firstBranch = await prisma.branch.findFirst({
                orderBy: { id: 'asc' },
                select: { id: true }
            })
            activeBranchId = firstBranch?.id || 1
        }

        return {
            userId: user.id,
            username: user.username,
            fullName: user.fullName ?? null,
            displayName: user.fullName ? `${user.fullName} (${user.username})` : user.username,
            role: user.role,
            permissions: resolveUserPermissions(user.role, user.permissions),
            assignedBranchId: user.branchId,
            activeBranchId: activeBranchId!
        }
    } catch {
        return null
    }
}
