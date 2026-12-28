export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, hashPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { resolveUserPermissions } from '@/lib/permissions'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }

        const [users, recentUserAudits] = await Promise.all([
            prisma.user.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(auth.isSuperAdmin ? {} : { role: { not: 'SUPER_ADMIN' } })
                },
                select: {
                    id: true,
                    username: true,
                    fullName: true,
                    role: true,
                    permissions: true,
                    createdAt: true,
                    branchId: true,
                    branch: { select: { id: true, name: true, code: true } }
                },
                orderBy: [{ branchId: 'asc' }, { role: 'asc' }, { id: 'asc' }]
            }),
            prisma.auditLog.findMany({
                where: {
                    branchId: { in: auth.tenantBranchIds },
                    action: {
                        in: [
                            'CREATE_SALE',
                            'CASHIER_EDIT_SALE',
                            'WAREHOUSE_DELIVERY_EDIT',
                            'WAREHOUSE_STOCK_EDIT',
                            'SHIFT_CLOSE',
                            'DELETE_SALE',
                            'DUPLICATE_RECEIPT_BLOCKED'
                        ]
                    }
                },
                include: { branch: { select: { name: true } } },
                orderBy: { createdAt: 'desc' },
                take: 50
            })
        ])

        const enrichedUsers = users.map(u => ({
            ...u,
            permissions: resolveUserPermissions(u.role, u.permissions)
        }))

        return NextResponse.json({ users: enrichedUsers, recentUserAudits })
    } catch (error) {
        console.error('Error fetching users:', error)
        return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const { username, fullName, password, role, branchId, permissions } = await request.json()
        if (!username || !password) {
            return NextResponse.json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' }, { status: 400 })
        }

        // Enforce SaaS Plan maxUsers limit
        const currentUsers = await prisma.user.count({
            where: { tenantId: auth.tenantId, role: { not: 'SUPER_ADMIN' } }
        })
        if (!auth.isSuperAdmin && currentUsers >= auth.tenant.maxUsers) {
            return NextResponse.json(
                {
                    error: `وصلت للحد الأقصى لعدد المستخدمين في باقتك الحالية (${auth.tenant.maxUsers} مستخدمين). يرجى ترقية الباقة لإضافة موظفين جدد.`,
                    code: 'PLAN_USER_LIMIT'
                },
                { status: 403 }
            )
        }

        const safeRole = role === 'ADMIN' || role === 'WAREHOUSE' || role === 'CASHIER' ? role : 'CASHIER'

        const existingUser = await prisma.user.findUnique({
            where: { username: String(username).trim() }
        })
        if (existingUser) {
            return NextResponse.json({ error: 'اسم المستخدم مسجل مسبقاً — يرجى اختيار اسم آخر' }, { status: 400 })
        }

        let finalBranchId: number | null = null
        if (safeRole !== 'ADMIN') {
            const parsedB = branchId ? parseInt(String(branchId), 10) : auth.activeBranchId
            finalBranchId = auth.tenantBranchIds.includes(parsedB) ? parsedB : auth.activeBranchId
        }

        const hashedPassword = await hashPasswordSecure(password)
        const normalizedPerms =
            safeRole === 'ADMIN'
                ? null
                : permissions && typeof permissions === 'object'
                ? JSON.stringify(resolveUserPermissions(safeRole, permissions))
                : null

        const user = await prisma.user.create({
            data: {
                username: String(username).trim(),
                fullName: fullName?.trim() || null,
                password: hashedPassword,
                role: safeRole,
                permissions: normalizedPerms,
                tenantId: auth.tenantId,
                branchId: finalBranchId
            },
            select: {
                id: true,
                username: true,
                fullName: true,
                role: true,
                permissions: true,
                createdAt: true,
                branchId: true
            }
        })

        const finalResolved = resolveUserPermissions(user.role, user.permissions)
        await recordAuditLog({
            action: 'CREATE_USER',
            severity: 'INFO',
            entityType: 'USER',
            entityId: user.id,
            summary: `إضافة حساب موظف (${user.fullName || user.username}) بصلاحية (${user.role})`,
            after: {
                username: user.username,
                fullName: user.fullName,
                role: user.role,
                branchId: user.branchId,
                activePermissionsCount: Object.values(finalResolved).filter(Boolean).length
            },
            auth
        })

        return NextResponse.json({
            ...user,
            permissions: finalResolved
        })
    } catch (error) {
        console.error('Error creating user:', error)
        return NextResponse.json({ error: 'Failed to create user' }, { status: 500 })
    }
}
