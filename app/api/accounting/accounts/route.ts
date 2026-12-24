export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ensureChartOfAccounts } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (
            !auth ||
            (auth.role !== 'ADMIN' &&
                !hasPermission(auth, 'canViewAuditAndExecutive') &&
                !hasPermission(auth, 'canViewCostsAndProfit'))
        ) {
            return NextResponse.json({ error: 'غير مصرح بالوصول لدفتر الأستاذ وشجرة الحسابات' }, { status: 403 })
        }

        await ensureChartOfAccounts()

        const { searchParams } = new URL(request.url)
        const branchIdParam = searchParams.get('branchId')
        const branchFilter =
            branchIdParam && branchIdParam !== 'ALL' ? parseInt(branchIdParam, 10) : null

        const [accounts, totals] = await Promise.all([
            prisma.glAccount.findMany({ orderBy: { code: 'asc' } }),
            prisma.journalLine.groupBy({
                by: ['accountId'],
                where: {
                    ...(branchFilter && !isNaN(branchFilter) ? { branchId: branchFilter } : {})
                },
                _sum: { debit: true, credit: true },
                _count: { id: true }
            })
        ])

        const sumMap = new Map(
            totals.map(t => [
                t.accountId,
                {
                    debit: Math.round((t._sum.debit || 0) * 100) / 100,
                    credit: Math.round((t._sum.credit || 0) * 100) / 100,
                    lineCount: t._count.id
                }
            ])
        )

        const enriched = accounts.map(acc => {
            const agg = sumMap.get(acc.id) || { debit: 0, credit: 0, lineCount: 0 }
            const balance =
                acc.normalSide === 'DEBIT'
                    ? Math.round((agg.debit - agg.credit) * 100) / 100
                    : Math.round((agg.credit - agg.debit) * 100) / 100
            return {
                ...acc,
                totalDebit: agg.debit,
                totalCredit: agg.credit,
                balance,
                lineCount: agg.lineCount
            }
        })

        return NextResponse.json(enriched)
    } catch (error: any) {
        console.error('Accounting accounts GET error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحميل شجرة الحسابات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير العام مطلوبة لإضافة حساب محاسبي جديد' }, { status: 403 })
        }

        const body = await request.json()
        const code = String(body.code || '').trim()
        const name = String(body.name || '').trim()
        const nameEn = body.nameEn ? String(body.nameEn).trim() : null
        const type = String(body.type || 'EXPENSE').toUpperCase()
        const subType = String(body.subType || 'GENERAL').toUpperCase()
        const normalSide =
            body.normalSide === 'DEBIT' || body.normalSide === 'CREDIT'
                ? body.normalSide
                : type === 'ASSET' || type === 'EXPENSE'
                ? 'DEBIT'
                : 'CREDIT'
        const parentCode = body.parentCode ? String(body.parentCode).trim() : null
        const description = body.description ? String(body.description).trim() : null

        if (!code || !name) {
            return NextResponse.json({ error: 'رمز الحساب واسم الحساب مطلوبان' }, { status: 400 })
        }
        if (!['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].includes(type)) {
            return NextResponse.json({ error: 'تصنيف الحساب غير صالح' }, { status: 400 })
        }

        const existing = await prisma.glAccount.findUnique({ where: { code } })
        if (existing) {
            return NextResponse.json({ error: `رمز الحساب (${code}) مستخدم بالفعل` }, { status: 409 })
        }

        const created = await prisma.glAccount.create({
            data: {
                code,
                name,
                nameEn,
                type,
                subType,
                normalSide,
                parentCode,
                description,
                isSystem: false,
                isActive: true
            }
        })

        await recordAuditLog({
            action: 'CREATE_GL_ACCOUNT',
            severity: 'INFO',
            entityType: 'GL_ACCOUNT',
            entityId: created.id,
            summary: `إضافة حساب محاسبي جديد (${created.code} - ${created.name}) ضمن تصنيف ${created.type}`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('Accounting accounts POST error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إضافة الحساب المحاسبي' }, { status: 500 })
    }
}
