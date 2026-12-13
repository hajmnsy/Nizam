export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getAuthContext, hashPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { resolveUserPermissions } from '@/lib/permissions'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية مدير النظام مطلوبة' }, { status: 403 })
        }

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const json = await request.json()
        const updateData: any = {
            role: json.role,
            fullName: json.fullName !== undefined ? (json.fullName?.trim() || null) : undefined,
            branchId: json.role === 'ADMIN' ? null : json.branchId ? parseInt(json.branchId) : null
        }

        if (json.permissions !== undefined) {
            updateData.permissions =
                json.role === 'ADMIN'
                    ? null
                    : json.permissions && typeof json.permissions === 'object'
                    ? JSON.stringify(resolveUserPermissions(json.role || 'CASHIER', json.permissions))
                    : null
        }

        if (json.password) {
            updateData.password = await hashPasswordSecure(json.password)
        }

        const user = await prisma.user.update({
            where: { id },
            data: updateData,
            select: { id: true, username: true, fullName: true, role: true, permissions: true, createdAt: true, branchId: true }
        })

        await recordAuditLog({
            action: 'UPDATE_USER',
            severity: 'WARNING',
            entityType: 'USER',
            entityId: user.id,
            summary: `تعديل بيانات/صلاحية الموظف (${user.fullName || user.username})`,
            auth
        })

        return NextResponse.json({
            ...user,
            permissions: resolveUserPermissions(user.role, user.permissions)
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
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية مدير النظام مطلوبة' }, { status: 403 })
        }

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } })
        const userToDelete = await prisma.user.findUnique({ where: { id } })

        if (userToDelete?.role === 'ADMIN' && adminCount <= 1) {
            return NextResponse.json({ error: 'لا يمكن حذف حساب المدير الوحيد في النظام' }, { status: 400 })
        }

        await prisma.user.delete({ where: { id } })

        await recordAuditLog({
            action: 'DELETE_USER',
            severity: 'WARNING',
            entityType: 'USER',
            entityId: id,
            summary: `حذف حساب الموظف (${userToDelete?.fullName || userToDelete?.username || id})`,
            auth
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting user:', error)
        return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 })
    }
}
