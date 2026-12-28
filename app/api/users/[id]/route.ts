export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, hashPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { resolveUserPermissions } from '@/lib/permissions'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const target = await prisma.user.findUnique({ where: { id } })
        if (!target || target.tenantId !== auth.tenantId || (!auth.isSuperAdmin && target.role === 'SUPER_ADMIN')) {
            return NextResponse.json({ error: 'المستخدم غير موجود داخل منشأتك' }, { status: 404 })
        }

        const json = await request.json()
        const safeRole =
            json.role === 'ADMIN' || json.role === 'WAREHOUSE' || json.role === 'CASHIER'
                ? json.role
                : target.role

        let finalBranchId: number | null = null
        if (safeRole !== 'ADMIN' && safeRole !== 'SUPER_ADMIN') {
            const parsedB = json.branchId ? parseInt(String(json.branchId), 10) : auth.activeBranchId
            finalBranchId = auth.tenantBranchIds.includes(parsedB) ? parsedB : auth.activeBranchId
        }

        const updateData: any = {
            role: safeRole,
            fullName: json.fullName !== undefined ? json.fullName?.trim() || null : undefined,
            branchId: finalBranchId
        }

        if (json.permissions !== undefined) {
            updateData.permissions =
                safeRole === 'ADMIN' || safeRole === 'SUPER_ADMIN'
                    ? null
                    : json.permissions && typeof json.permissions === 'object'
                    ? JSON.stringify(resolveUserPermissions(safeRole, json.permissions))
                    : null
        }

        if (json.password) {
            updateData.password = await hashPasswordSecure(json.password)
        }

        const user = await prisma.user.update({
            where: { id },
            data: updateData,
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

        const beforePerms = resolveUserPermissions(target.role, target.permissions)
        const afterPerms = resolveUserPermissions(user.role, user.permissions)

        await recordAuditLog({
            action: 'UPDATE_USER',
            severity: 'WARNING',
            entityType: 'USER',
            entityId: user.id,
            summary: `تعديل بيانات/صلاحية الموظف (${user.fullName || user.username})`,
            before: {
                fullName: target.fullName,
                role: target.role,
                branchId: target.branchId,
                ...beforePerms
            },
            after: {
                fullName: user.fullName,
                role: user.role,
                branchId: user.branchId,
                ...afterPerms
            },
            auth
        })

        return NextResponse.json({
            ...user,
            permissions: afterPerms
        })
    } catch (error) {
        console.error('Error updating user:', error)
        return NextResponse.json({ error: 'Failed to update user' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const userToDelete = await prisma.user.findUnique({ where: { id } })
        if (!userToDelete || userToDelete.tenantId !== auth.tenantId || userToDelete.role === 'SUPER_ADMIN') {
            return NextResponse.json({ error: 'المستخدم غير موجود داخل منشأتك' }, { status: 404 })
        }

        if (userToDelete.role === 'ADMIN') {
            const adminCount = await prisma.user.count({
                where: { tenantId: auth.tenantId, role: 'ADMIN' }
            })
            if (adminCount <= 1) {
                return NextResponse.json({ error: 'لا يمكن حذف حساب المدير الوحيد في المنشأة' }, { status: 400 })
            }
        }

        await prisma.user.delete({ where: { id } })

        await recordAuditLog({
            action: 'DELETE_USER',
            severity: 'WARNING',
            entityType: 'USER',
            entityId: id,
            summary: `حذف حساب الموظف (${userToDelete.fullName || userToDelete.username})`,
            auth
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting user:', error)
        return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 })
    }
}
