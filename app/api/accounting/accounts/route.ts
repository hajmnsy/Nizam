export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, assertTenantWritable, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        await ensureChartOfAccounts(auth.tenantId)
        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const parsedBranch =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const [accounts, lines] = await Promise.all([
            prisma.glAccount.findMany({ where: { tenantId: auth.tenantId }, orderBy: { code: 'asc' } }),
            prisma.journalLine.findMany({
                where: {
                    tenantId: auth.tenantId,
                    entry: { tenantId: auth.tenantId, status: 'POSTED' },
                    ...(parsedBranch ? { branchId: parsedBranch } : {})
                },
                select: { accountId: true, debit: true, credit: true }
            })
        ])

        const agg = new Map<number, { debit: number; credit: number; count: number }>()
        for (const l of lines) {
            const c = agg.get(l.accountId) || { debit: 0, credit: 0, count: 0 }
            c.debit += l.debit
            c.credit += l.credit
            c.count += 1
            agg.set(l.accountId, c)
        }

        const enriched = accounts.map(acc => {
            const t = agg.get(acc.id) || { debit: 0, credit: 0, count: 0 }
            const balance = acc.normalSide === 'DEBIT' ? Math.round(t.debit - t.credit) : Math.round(t.credit - t.debit)
            return { ...acc, balance, lineCount: t.count }
        })

        return NextResponse.json(enriched)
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
