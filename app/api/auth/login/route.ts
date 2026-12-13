export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import crypto from 'crypto'
import { hashPasswordSecure, isAdminRole, verifyPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { serializeTenantPublic } from '@/lib/tenant'

function generateToken(): string {
    return crypto.randomBytes(32).toString('hex')
}

export async function POST(request: Request) {
    try {
        const { username, password } = await request.json()

        if (!username || !password) {
            return NextResponse.json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' }, { status: 400 })
        }

        const user = await prisma.user.findUnique({
            where: { username: String(username).trim() },
            include: { tenant: true }
        })

        if (!user) {
            return NextResponse.json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, { status: 401 })
        }

        const { valid, needsRehash } = await verifyPasswordSecure(password, user.password)
        if (!valid) {
            return NextResponse.json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, { status: 401 })
        }

        const isSuperAdmin = user.role === 'SUPER_ADMIN'
        let tenantRecord = user.tenant
        if (!tenantRecord) {
            tenantRecord = await prisma.tenant.findFirst({ orderBy: { id: 'asc' } })
        }
        if (!tenantRecord) {
            return NextResponse.json({ error: 'تعذر تحديد حساب المنشأة المرتبط بهذا المستخدم' }, { status: 403 })
        }

        if (!isSuperAdmin && (!tenantRecord.isActive || tenantRecord.subscriptionStatus === 'SUSPENDED')) {
            return NextResponse.json(
                { error: 'تم تعليق حساب المنشأة مؤقتاً. يرجى التواصل مع إدارة المنصة لتجديد الاشتراك.' },
                { status: 403 }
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
            data: { token, userId: user.id, expiresAt }
        })

        const tenantBranches = await prisma.branch.findMany({
            where: { tenantId: tenantRecord.id },
            orderBy: { id: 'asc' },
            select: { id: true }
        })
        const tenantBranchIds = tenantBranches.map(b => b.id)
        const branchIdToSet =
            user.branchId && tenantBranchIds.includes(user.branchId)
                ? user.branchId
                : tenantBranchIds[0] || 1

        const tenantPublic = serializeTenantPublic(tenantRecord)

        await recordAuditLog({
            action: 'USER_LOGIN',
            severity: 'INFO',
            entityType: 'USER',
            entityId: user.id,
            summary: `تسجيل دخول (${user.fullName || user.username}) إلى (${tenantRecord.name})`,
            auth: {
                userId: user.id,
                username: user.username,
                fullName: user.fullName ?? null,
                displayName: user.fullName || user.username,
                role: user.role,
                isSuperAdmin,
                isAdmin: isAdminRole(user.role),
                tenantId: tenantRecord.id,
                tenant: tenantPublic,
                tenantBranchIds,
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
                isSuperAdmin,
                branchId: branchIdToSet,
                tenantId: tenantRecord.id
            },
            tenant: tenantPublic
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

        // Reset any previous super-admin tenant impersonation cookie on fresh login
        response.cookies.delete('saas_active_tenant_id')

        return response
    } catch (error) {
        console.error('Login error:', error)
        return NextResponse.json({ error: 'حدث خطأ في الخادم' }, { status: 500 })
    }
}
