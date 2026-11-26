export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthContext, hashPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية مدير النظام مطلوبة' }, { status: 403 })
        }

        const users = await prisma.user.findMany({
            select: {
                id: true,
                username: true,
                role: true,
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
            orderBy: { createdAt: 'desc' }
        })
        return NextResponse.json(users)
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

        const { username, password, role, branchId } = await request.json()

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

        const user = await prisma.user.create({
            data: {
                username: String(username).trim(),
                password: hashedPassword,
                role: role || 'CASHIER',
                branchId: finalBranchId
            },
            select: { id: true, username: true, role: true, createdAt: true, branchId: true }
        })

        await recordAuditLog({
            action: 'CREATE_USER',
            severity: 'INFO',
            entityType: 'USER',
            entityId: user.id,
            summary: `إنشاء حساب مستخدم جديد (${user.username}) بصلاحية (${user.role})`,
            auth
        })

        return NextResponse.json(user)
    } catch (error) {
        console.error('Error creating user:', error)
        return NextResponse.json({ error: 'Failed to create user' }, { status: 500 })
    }
}
