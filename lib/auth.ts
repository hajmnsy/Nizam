import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { resolveUserPermissions, UserPermissions } from '@/lib/permissions'
import { serializeTenantPublic, TenantPublic } from '@/lib/tenant'

export interface AuthContext {
    userId: number
    username: string
    fullName: string | null
    displayName: string
    role: 'SUPER_ADMIN' | 'ADMIN' | 'CASHIER' | 'WAREHOUSE' | string
    isSuperAdmin: boolean
    isAdmin: boolean
    permissions?: UserPermissions
    tenantId: number
    tenant: TenantPublic
    tenantBranchIds: number[]
    assignedBranchId: number | null
    activeBranchId: number
}

export function isAdminRole(role?: string | null): boolean {
    const r = String(role || '').toUpperCase()
    return r === 'ADMIN' || r === 'SUPER_ADMIN'
}

export async function hashPasswordSecure(password: string): Promise<string> {
    return bcrypt.hash(password, 10)
}

export async function verifyPasswordSecure(
    password: string,
    storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
    if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$')) {
        const valid = await bcrypt.compare(password, storedHash)
        return { valid, needsRehash: false }
    }
    const legacySha = crypto.createHash('sha256').update(password).digest('hex')
    const valid = legacySha === storedHash || password === storedHash
    return { valid, needsRehash: valid }
}

/**
 * Multi-Tenant Auth & Isolation Engine:
 * - Resolves session -> user -> tenant -> tenantBranchIds in a strict tenant boundary.
 * - SUPER_ADMIN may inspect/switch into any tenant via `saas_active_tenant_id` cookie.
 * - Regular ADMIN users may switch ONLY among branches belonging to their own `tenantId`.
 * - CASHIER and WAREHOUSE users are strictly locked to their own `user.branchId` within their `tenantId`.
 * - Any spoofed `active_branch_id` cookie outside `tenantBranchIds` is rejected and safely falls back to `tenantBranchIds[0]`.
 */
export async function getAuthContext(): Promise<AuthContext | null> {
    try {
        const cookieStore = cookies()
        const token = cookieStore.get('session_token')?.value
        if (!token) return null

        const session = await prisma.session.findUnique({
            where: { token },
            include: {
                user: {
                    include: {
                        tenant: true
                    }
                }
            }
        })

        if (!session || session.expiresAt < new Date()) {
            return null
        }

        const user = session.user
        const isSuperAdmin = user.role === 'SUPER_ADMIN'
        const isAdmin = isAdminRole(user.role)

        // Resolve active Tenant (Super Admin can switch into any tenant for support)
        let tenantRecord = user.tenant
        if (isSuperAdmin) {
            const switchTenantIdRaw = cookieStore.get('saas_active_tenant_id')?.value
            const parsedTenantId = switchTenantIdRaw ? parseInt(switchTenantIdRaw, 10) : NaN
            if (!isNaN(parsedTenantId) && parsedTenantId > 0) {
                const target = await prisma.tenant.findUnique({ where: { id: parsedTenantId } })
                if (target) tenantRecord = target
            }
        }

        if (!tenantRecord) {
            tenantRecord = await prisma.tenant.findFirst({ orderBy: { id: 'asc' } })
        }
        if (!tenantRecord) return null

        // Load all branches strictly inside this tenant
        const tenantBranches = await prisma.branch.findMany({
            where: { tenantId: tenantRecord.id },
            orderBy: { id: 'asc' },
            select: { id: true }
        })
        const tenantBranchIds = tenantBranches.map(b => b.id)
        if (tenantBranchIds.length === 0) return null

        // Resolve activeBranchId strictly within tenantBranchIds
        let activeBranchId: number = tenantBranchIds[0]
        if (isAdmin) {
            const cookieBranch = cookieStore.get('active_branch_id')?.value
            const parsed = cookieBranch ? parseInt(cookieBranch, 10) : NaN
            if (!isNaN(parsed) && tenantBranchIds.includes(parsed)) {
                activeBranchId = parsed
            } else if (user.branchId && tenantBranchIds.includes(user.branchId)) {
                activeBranchId = user.branchId
            }
        } else if (user.branchId && tenantBranchIds.includes(user.branchId)) {
            activeBranchId = user.branchId
        }

        return {
            userId: user.id,
            username: user.username,
            fullName: user.fullName ?? null,
            displayName: user.fullName ? `${user.fullName} (${user.username})` : user.username,
            role: user.role,
            isSuperAdmin,
            isAdmin,
            permissions: resolveUserPermissions(user.role, user.permissions),
            tenantId: tenantRecord.id,
            tenant: serializeTenantPublic(tenantRecord),
            tenantBranchIds,
            assignedBranchId: user.branchId,
            activeBranchId
        }
    } catch {
        return null
    }
}

/**
 * Enforces subscription write access (returns 402 Payment Required JSON when a tenant's
 * trial or paid subscription has expired and entered Read-Only mode).
 * SUPER_ADMIN is exempt for support operations.
 */
export function assertTenantWritable(auth: AuthContext | null): NextResponse | null {
    if (!auth) {
        return NextResponse.json({ error: 'يرجى تسجيل الدخول أولاً' }, { status: 401 })
    }
    if (!auth.isSuperAdmin && !auth.tenant.isWritable) {
        return NextResponse.json(
            {
                error:
                    auth.tenant.bannerMessage ||
                    'انتهت صلاحية الاشتراك — الحساب في وضع القراءة والطباعة فقط. يرجى تجديد الباقة للمتابعة.',
                code: 'SUBSCRIPTION_READ_ONLY',
                effectiveStatus: auth.tenant.effectiveStatus
            },
            { status: 402 }
        )
    }
    return null
}

export function isBranchInTenant(auth: AuthContext, branchId: number | null | undefined): boolean {
    if (!branchId) return false
    return auth.tenantBranchIds.includes(branchId)
}
