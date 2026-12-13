export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'صلاحية Super Admin مطلوبة' }, { status: 403 })
        }

        const { tenantId } = await request.json()
        const cookieStore = cookies()

        if (!tenantId) {
            cookieStore.delete('saas_active_tenant_id')
            return NextResponse.json({ success: true, tenantId: null })
        }

        const parsedId = parseInt(String(tenantId), 10)
        const target = await prisma.tenant.findUnique({
            where: { id: parsedId },
            include: { branches: { orderBy: { id: 'asc' }, take: 1 } }
        })
        if (!target || target.branches.length === 0) {
            return NextResponse.json({ error: 'المنشأة غير موجودة' }, { status: 404 })
        }

        cookieStore.set('saas_active_tenant_id', String(target.id), {
            path: '/',
            maxAge: 7 * 24 * 60 * 60,
            httpOnly: true,
            sameSite: 'lax'
        })
        cookieStore.set('active_branch_id', String(target.branches[0].id), {
            path: '/',
            maxAge: 7 * 24 * 60 * 60,
            httpOnly: false,
            sameSite: 'lax'
        })

        return NextResponse.json({
            success: true,
            tenantId: target.id,
            tenantName: target.name,
            activeBranchId: target.branches[0].id
        })
    } catch (error) {
        console.error('Switch tenant error:', error)
        return NextResponse.json({ error: 'فشل تبديل حساب المنشأة' }, { status: 500 })
    }
}
