export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthContext, hashPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { resolveUserPermissions } from '@/lib/permissions'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية مدير النظام مطلوبة' }, { status: 403 })
        }

        const [users, recentUserAudits] = await Promise.all([
            prisma.user.findMany({
                select: {
                    id: true,
                    username: true,
                    fullName: true,
                    role: true,
                    permissions: true,
                    createdAt: true,
                    branchId: true,
                    branch: {
                        select: {
                            id: true,
                            name: true,
                            code: true
                        }
                    }
                },
                orderBy: [{ branchId: 'asc' }, { role: 'asc' }, { id: 'asc' }]
            }),
            prisma.auditLog.findMany({
                where: {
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
                include: {
                    branch: { select: { name: true } }
                },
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
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية مدير النظام مطلوبة' }, { status: 403 })
        }

        const { username, fullName, password, role, branchId, permissions } = await request.json()

        if (!username || !password) {
            return NextResponse.json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' }, { status: 400 })
        }

        const existingUser = await prisma.user.findUnique({
            where: { username: String(username).trim() }
        })

        if (existingUser) {
            return NextResponse.json({ error: 'اسم المستخدم مسجل مسبقاً' }, { status: 400 })
        }

        const finalBranchId = role === 'ADMIN' ? null : branchId ? parseInt(branchId) : 1
        const hashedPassword = await hashPasswordSecure(password)

        const normalizedPerms =
            role === 'ADMIN'
                ? null
                : permissions && typeof permissions === 'object'
                ? JSON.stringify(resolveUserPermissions(role || 'CASHIER', permissions))
                : null

        const user = await prisma.user.create({
            data: {
                username: String(username).trim(),
                fullName: fullName?.trim() || null,
                password: hashedPassword,
                role: role || 'CASHIER',
                permissions: normalizedPerms,
                branchId: finalBranchId
            },
            select: { id: true, username: true, fullName: true, role: true, permissions: true, createdAt: true, branchId: true }
        })

        await recordAuditLog({
            action: 'CREATE_USER',
            severity: 'INFO',
            entityType: 'USER',
            entityId: user.id,
            summary: `إضافة حساب موظف (${user.fullName || user.username}) بصلاحية (${user.role})`,
            auth
        })

        return NextResponse.json({
            ...user,
            permissions: resolveUserPermissions(user.role, user.permissions)
        })
    } catch (error) {
        console.error('Error creating user:', error)
        return NextResponse.json({ error: 'Failed to create user' }, { status: 500 })
    }
}
