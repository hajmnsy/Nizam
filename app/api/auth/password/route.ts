export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { cookies } from 'next/headers'
import { getAuthContext, hashPasswordSecure, verifyPasswordSecure } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(request: Request) {
    try {
        const token = cookies().get('session_token')?.value
        if (!token) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const session = await prisma.session.findUnique({
            where: { token },
            include: { user: true }
        })

        if (!session || !session.user) {
            return NextResponse.json({ error: 'Invalid session' }, { status: 401 })
        }

        const { currentPassword, newPassword } = await request.json()
        if (!currentPassword || !newPassword) {
            return NextResponse.json({ error: 'كلمة المرور الحالية والجديدة مطلوبتان' }, { status: 400 })
        }

        const { valid } = await verifyPasswordSecure(currentPassword, session.user.password)
        if (!valid) {
            return NextResponse.json({ error: 'كلمة المرور الحالية غير صحيحة' }, { status: 400 })
        }

        const hashedPassword = await hashPasswordSecure(newPassword)
        await prisma.user.update({
            where: { id: session.user.id },
            data: { password: hashedPassword }
        })

        await prisma.session.deleteMany({
            where: {
                userId: session.user.id,
                NOT: { token }
            }
        })

        const auth = await getAuthContext()
        await recordAuditLog({
            action: 'CHANGE_PASSWORD',
            severity: 'INFO',
            entityType: 'USER',
            entityId: session.user.id,
            summary: `قام المستخدم (${session.user.username}) بتحديث كلمة المرور الخاصة به`,
            auth,
            branchId: auth?.activeBranchId || session.user.branchId || undefined
        })

        return NextResponse.json({ success: true, message: 'تم تحديث كلمة المرور بنجاح' })
    } catch (error) {
        console.error('Password Update Error:', error)
        return NextResponse.json({ error: 'Failed to update password' }, { status: 500 })
    }
}
