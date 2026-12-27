export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, assertTenantWritable } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)
        const accounts = await prisma.glAccount.findMany({
            where: { tenantId: auth.tenantId },
            orderBy: { code: 'asc' },
            include: {
                _count: { select: { lines: true } }
            }
        })
        return NextResponse.json({ accounts })
    } catch (error) {
        console.error('Error loading accounts:', error)
        return NextResponse.json({ error: 'تعذر تحميل شجرة الحسابات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeGuard = assertTenantWritable(auth)
        if (writeGuard) return writeGuard
        if (!auth!.isAdmin) return NextResponse.json({ error: 'إضافة الحسابات للمدير فقط' }, { status: 403 })

        const json = await request.json()
        const code = String(json.code || '').trim()
        const name = String(json.name || '').trim()
        const type = String(json.type || 'EXPENSE').toUpperCase()
        if (!code || !name) return NextResponse.json({ error: 'رقم الحساب واسمه مطلوبان' }, { status: 400 })

        const normalSide = type === 'ASSET' || type === 'EXPENSE' ? 'DEBIT' : 'CREDIT'
        const created = await prisma.glAccount.create({
            data: {
                tenantId: auth!.tenantId,
                code,
                name,
                nameEn: json.nameEn ? String(json.nameEn).trim() : null,
                type,
                normalSide,
                isSystem: false,
                description: json.description ? String(json.description).trim() : null
            }
        })
        return NextResponse.json({ success: true, account: created }, { status: 201 })
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json({ error: 'رقم الحساب موجود بالفعل في شجرة حسابات شركتك' }, { status: 409 })
        }
        return NextResponse.json({ error: 'تعذر إضافة الحساب' }, { status: 500 })
    }
}
