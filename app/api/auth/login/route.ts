export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import crypto from 'crypto'
import { hashPasswordSecure, verifyPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

function generateToken(): string {
    return crypto.randomBytes(32).toString('hex')
}

export async function POST(request: Request) {
    try {
        const { username, password } = await request.json()

        if (!username || !password) {
            return NextResponse.json(
                { error: 'اسم المستخدم وكلمة المرور مطلوبان' },
                { status: 400 }
            )
        }

        const user = await prisma.user.findUnique({
            where: { username: String(username).trim() }
        })

        if (!user) {
            return NextResponse.json(
                { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
                { status: 401 }
            )
        }

        const { valid, needsRehash } = await verifyPasswordSecure(password, user.password)
        if (!valid) {
            return NextResponse.json(
                { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' },
                { status: 401 }
            )
        }

        if (needsRehash) {
            const upgradedHash = await hashPasswordSecure(password)
            await prisma.user.update({
                where: { id: user.id },
                data: { password: upgradedHash }
            })
        }

        await prisma.session.deleteMany({
            where: { userId: user.id, expiresAt: { lt: new Date() } }
        })

        const token = generateToken()
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

        await prisma.session.create({
            data: {
                token,
                userId: user.id,
                expiresAt
            }
        })

        let branchIdToSet = user.branchId || 0
        const validBranch = branchIdToSet
            ? await prisma.branch.findUnique({ where: { id: branchIdToSet }, select: { id: true } })
            : null
        if (!validBranch) {
            const firstBranch = await prisma.branch.findFirst({ orderBy: { id: 'asc' }, select: { id: true } })
            branchIdToSet = firstBranch?.id || 1
        }

        await recordAuditLog({
            action: 'USER_LOGIN',
            severity: 'INFO',
            entityType: 'USER',
            entityId: user.id,
            summary: `تسجيل دخول (${user.fullName || user.username}) بصلاحية (${user.role === 'WAREHOUSE' ? 'موظف مخزن' : user.role === 'ADMIN' ? 'مدير عام' : 'موظف كاشير'})`,
            auth: {
                userId: user.id,
                username: user.username,
                fullName: user.fullName ?? null,
                displayName: user.fullName || user.username,
                role: user.role,
                assignedBranchId: user.branchId,
                activeBranchId: branchIdToSet
            },
            branchId: branchIdToSet
        })

        const response = NextResponse.json({
            success: true,
            user: {
                id: user.id,
                username: user.username,
                fullName: user.fullName,
                role: user.role,
                branchId: user.branchId
            }
        })

        response.cookies.set('session_token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            expires: expiresAt,
            sameSite: 'lax'
        })

        response.cookies.set('active_branch_id', branchIdToSet.toString(), {
            httpOnly: false,
            path: '/',
            expires: expiresAt,
            sameSite: 'lax'
        })

        return response
    } catch (error) {
        console.error('Login error:', error)
        return NextResponse.json(
            { error: 'حدث خطأ في الخادم' },
            { status: 500 }
        )
    }
}
