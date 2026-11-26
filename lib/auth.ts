import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'

export interface AuthContext {
    userId: number
    username: string
    role: 'ADMIN' | 'CASHIER' | string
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
    // Legacy SHA-256 compatibility with seamless upgrade flag
    const legacySha = crypto.createHash('sha256').update(password).digest('hex')
    const valid = legacySha === storedHash || password === storedHash
    return { valid, needsRehash: valid }
}

/**
 * Resolves the authenticated session from DB and enforces strict server-side branch isolation:
 * - ADMIN users may switch between branches via `active_branch_id` cookie.
 * - Non-ADMIN users (CASHIER, etc.) are strictly locked to their DB `user.branchId`, ignoring any tampered cookie.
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
        let activeBranchId = user.branchId || 1

        if (user.role === 'ADMIN') {
            const cookieBranch = cookieStore.get('active_branch_id')?.value
            const parsed = cookieBranch ? parseInt(cookieBranch, 10) : NaN
            if (!isNaN(parsed) && parsed > 0) {
                activeBranchId = parsed
            }
        } else if (user.branchId) {
            // Strictly enforce assigned branch for non-admins!
            activeBranchId = user.branchId
        }

        return {
            userId: user.id,
            username: user.username,
            role: user.role,
            assignedBranchId: user.branchId,
            activeBranchId
        }
    } catch {
        return null
    }
}
