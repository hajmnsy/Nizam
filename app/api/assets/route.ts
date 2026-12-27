export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { checkFiscalPeriodLocked, postFixedAssetAcquisitionJournal, toPeriodKey } from '@/lib/accounting'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const targetBranchId =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const currentPeriodKey = toPeriodKey(new Date())

        const [assets, depreciations, branches] = await Promise.all([
            prisma.fixedAsset.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(targetBranchId ? { branchId: targetBranchId } : {})
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    depreciations: { orderBy: { periodKey: 'desc' }, take: 12 }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.assetDepreciation.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(targetBranchId ? { branchId: targetBranchId } : {})
                },
                include: {
                    asset: { select: { id: true, assetCode: true, name: true, category: true } },
                    branch: { select: { id: true, name: true } }
                },
                orderBy: [{ periodKey: 'desc' }, { postedAt: 'desc' }],
                take: 150
            }),
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            })
        ])

        const activeAssets = assets.filter(a => a.status !== 'DISPOSED')
        const totalOriginalCost = Math.round(activeAssets.reduce((s, a) => s + (a.purchaseCost || 0), 0))
        const totalAccumulatedDep = Math.round(activeAssets.reduce((s, a) => s + (a.accumulatedDepreciation || 0), 0))
        const totalNetBookValue = Math.round(activeAssets.reduce((s, a) => s + (a.netBookValue || 0), 0))
        const monthlyRunRate = Math.round(
            assets.filter(a => a.status === 'ACTIVE').reduce((s, a) => s + (a.monthlyDepreciation || 0), 0)
        )
        const currentMonthPostedCount = depreciations.filter(d => d.periodKey === currentPeriodKey).length
        const eligibleThisMonthCount = assets.filter(
            a =>
                a.status === 'ACTIVE' &&
                a.purchaseCost - a.salvageValue - a.accumulatedDepreciation > 0.5 &&
                !a.depreciations.some(d => d.periodKey === currentPeriodKey)
        ).length

        return NextResponse.json({
            assets,
            depreciations,
            branches,
            currentPeriodKey,
            summary: {
                totalAssets: assets.length,
                activeCount: assets.filter(a => a.status === 'ACTIVE').length,
                fullyDepreciatedCount: assets.filter(a => a.status === 'FULLY_DEPRECIATED').length,
                disposedCount: assets.filter(a => a.status === 'DISPOSED').length,
                totalOriginalCost,
                totalAccumulatedDep,
                totalNetBookValue,
                monthlyRunRate,
                currentMonthPostedCount,
                eligibleThisMonthCount
            }
        })
    } catch (error) {
        console.error('GET /api/assets error:', error)
        return NextResponse.json({ error: 'تعذر تحميل سجل الأصول الثابتة' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const name = String(body.name || '').trim()
        const category = String(body.category || 'MACHINERY').toUpperCase()
        const purchaseCost = parseFloat(String(body.purchaseCost || '0')) || 0
        const salvageValue = Math.max(0, parseFloat(String(body.salvageValue || '0')) || 0)
        const usefulLifeMonths = Math.max(1, parseInt(String(body.usefulLifeMonths || '60'), 10) || 60)
        const fundingSource = String(body.fundingSource || 'OPENING_EQUITY').toUpperCase()
        const purchaseDate = body.purchaseDate ? new Date(body.purchaseDate) : new Date()
        const requestedBranchId = body.branchId ? parseInt(String(body.branchId), 10) : auth.activeBranchId
        const branchId = isBranchInTenant(auth, requestedBranchId) ? requestedBranchId : auth.activeBranchId

        if (!name) return NextResponse.json({ error: 'يرجى إدخال اسم الأصل الثابت' }, { status: 400 })
        if (purchaseCost <= 0) return NextResponse.json({ error: 'تكلفة الشراء يجب أن تكون أكبر من الصفر' }, { status: 400 })
        if (salvageValue >= purchaseCost) {
            return NextResponse.json({ error: 'القيمة التخريدية يجب أن تكون أقل من تكلفة الشراء' }, { status: 400 })
        }

        const periodCheck = await checkFiscalPeriodLocked(auth.tenantId, purchaseDate)
        if (periodCheck.locked) return NextResponse.json({ error: periodCheck.error }, { status: 409 })

        const depreciableBase = Math.max(0, purchaseCost - salvageValue)
        const monthlyDepreciation = Math.round((depreciableBase / usefulLifeMonths) * 100) / 100

        const existingCount = await prisma.fixedAsset.count({ where: { tenantId: auth.tenantId } })
        const assetCode = String(body.assetCode || '').trim() || `FA-${String(existingCount + 1).padStart(4, '0')}`

        const created = await prisma.fixedAsset.create({
            data: {
                tenantId: auth.tenantId,
                branchId,
                assetCode,
                name,
                category,
                serialNumber: body.serialNumber ? String(body.serialNumber).trim() : null,
                location: body.location ? String(body.location).trim() : null,
                purchaseDate,
                purchaseCost,
                salvageValue,
                usefulLifeMonths,
                depreciationMethod: 'STRAIGHT_LINE',
                monthlyDepreciation,
                accumulatedDepreciation: 0,
                netBookValue: purchaseCost,
                fundingSource,
                bankName: body.bankName ? String(body.bankName).trim() : null,
                status: 'ACTIVE',
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.displayName
            },
            include: { branch: { select: { id: true, name: true } } }
        })

        const journal = await postFixedAssetAcquisitionJournal(created.id, { upsert: true })

        return NextResponse.json(
            {
                asset: created,
                journalPosted: Boolean(journal),
                journalEntryNumber: journal?.entryNumber || null
            },
            { status: 201 }
        )
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json({ error: 'رمز الأصل الثابت مستخدم مسبقاً' }, { status: 409 })
        }
        console.error('POST /api/assets error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تسجيل الأصل الثابت' }, { status: 500 })
    }
}
