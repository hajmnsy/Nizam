export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import {
    checkFiscalPeriodLocked,
    formatArabicPeriodLabel,
    postDepreciationJournal,
    toPeriodKey
} from '@/lib/accounting'

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية' }, { status: 403 })
        }
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json().catch(() => ({}))
        const periodKey = /^\d{4}-\d{2}$/.test(String(body.periodKey || ''))
            ? String(body.periodKey)
            : toPeriodKey(new Date())

        const checkDate = new Date(`${periodKey}-15T12:00:00Z`)
        const periodCheck = await checkFiscalPeriodLocked(auth.tenantId, checkDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error }, { status: 409 })
        }

        const activeAssets = await prisma.fixedAsset.findMany({
            where: {
                tenantId: auth.tenantId,
                status: 'ACTIVE'
            },
            include: {
                depreciations: {
                    where: { periodKey },
                    select: { id: true }
                }
            }
        })

        let postedCount = 0
        let skippedCount = 0
        let totalDepreciationAmount = 0
        const postedJournalNumbers: number[] = []

        for (const asset of activeAssets) {
            if (asset.depreciations.length > 0) {
                skippedCount++
                continue
            }

            const remainingDepreciable = Math.round((asset.purchaseCost - asset.salvageValue - asset.accumulatedDepreciation) * 100) / 100
            if (remainingDepreciable <= 0.5) {
                await prisma.fixedAsset.update({
                    where: { id: asset.id },
                    data: { status: 'FULLY_DEPRECIATED', netBookValue: asset.salvageValue }
                })
                skippedCount++
                continue
            }

            const depAmount = Math.min(asset.monthlyDepreciation || remainingDepreciable, remainingDepreciable)
            if (depAmount <= 0.5) {
                skippedCount++
                continue
            }

            const newAccum = Math.round((asset.accumulatedDepreciation + depAmount) * 100) / 100
            const newNbv = Math.max(asset.salvageValue, Math.round((asset.purchaseCost - newAccum) * 100) / 100)
            const nextStatus = newNbv <= asset.salvageValue + 1 ? 'FULLY_DEPRECIATED' : 'ACTIVE'

            const depRecord = await prisma.$transaction(async tx => {
                const dep = await tx.assetDepreciation.create({
                    data: {
                        tenantId: auth.tenantId,
                        assetId: asset.id,
                        branchId: asset.branchId,
                        periodKey,
                        amount: depAmount,
                        accumulatedAfter: newAccum,
                        netBookValueAfter: newNbv,
                        postedById: auth.userId,
                        postedByName: auth.displayName
                    }
                })

                await tx.fixedAsset.update({
                    where: { id: asset.id },
                    data: {
                        accumulatedDepreciation: newAccum,
                        netBookValue: newNbv,
                        status: nextStatus
                    }
                })

                return dep
            })

            const journal = await postDepreciationJournal(depRecord.id, { upsert: true })
            if (journal) {
                await prisma.assetDepreciation.update({
                    where: { id: depRecord.id },
                    data: { journalEntryId: journal.id }
                })
                postedJournalNumbers.push(journal.entryNumber)
            }

            postedCount++
            totalDepreciationAmount += depAmount
        }

        if (postedCount > 0) {
            await prisma.auditLog.create({
                data: {
                    action: 'FIXED_ASSET_DEPRECIATION_RUN',
                    severity: 'INFO',
                    entityType: 'AssetDepreciation',
                    entityId: periodKey,
                    summary: `تشغيل دورة الإهلاك الشهري (${formatArabicPeriodLabel(periodKey)}) لعدد ${postedCount} أصل بإجمالي ${Math.round(totalDepreciationAmount).toLocaleString()} وترحيل القيود تلقائياً`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: auth.activeBranchId
                }
            })
        }

        return NextResponse.json({
            success: true,
            periodKey,
            periodLabel: formatArabicPeriodLabel(periodKey),
            postedCount,
            skippedCount,
            totalDepreciationAmount: Math.round(totalDepreciationAmount),
            postedJournalNumbers
        })
    } catch (error: any) {
        console.error('POST /api/assets/depreciate error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تشغيل دورة الإهلاك الشهري' }, { status: 500 })
    }
}
