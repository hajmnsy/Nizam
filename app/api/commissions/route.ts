export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createBalancedJournalEntry, ensureChartOfAccounts, toPeriodKey } from '@/lib/accounting'

function getMonthBounds(monthKey: string): { start: Date; end: Date } {
    const [yStr, mStr] = monthKey.split('-')
    const y = parseInt(yStr, 10) || new Date().getFullYear()
    const m = parseInt(mStr, 10) || new Date().getMonth() + 1
    // Use Sudan UTC+2 boundary safely with slight buffer
    const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0))
    const end = new Date(Date.UTC(y, m, 1, 0, 0, 0))
    return { start, end }
}

function calcTieredCommission(eligible: number, targetAmount: number, baseRatePct: number, accelRatePct: number) {
    const basePortion = targetAmount > 0 ? Math.min(eligible, targetAmount) : eligible
    const excessPortion = targetAmount > 0 ? Math.max(0, eligible - targetAmount) : 0
    const baseCommission = Math.round(basePortion * (baseRatePct / 100))
    const acceleratorBonus = Math.round(excessPortion * (accelRatePct / 100))
    const totalCommission = baseCommission + acceleratorBonus
    const achievementPct = targetAmount > 0 ? Number(((eligible / targetAmount) * 100).toFixed(1)) : 0
    return { baseCommission, acceleratorBonus, totalCommission, achievementPct, excessPortion }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const requestedMonth = String(searchParams.get('monthKey') || '').trim()
        const monthKey = /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : toPeriodKey(new Date())
        const { start, end } = getMonthBounds(monthKey)

        const [branches, users, sales] = await Promise.all([
            prisma.branch.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, name: true, code: true },
                orderBy: { id: 'asc' }
            }),
            prisma.user.findMany({
                where: { tenantId: auth.tenantId },
                select: { id: true, username: true, fullName: true, role: true, branchId: true },
                orderBy: { id: 'asc' }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: auth.tenantBranchIds },
                    status: { not: 'QUOTATION' },
                    createdAt: { gte: start, lt: end }
                },
                select: {
                    id: true,
                    total: true,
                    paidAmount: true,
                    remainingAmount: true,
                    branchId: true,
                    createdById: true,
                    createdBy: { select: { id: true, username: true, fullName: true } },
                    branch: { select: { id: true, name: true } }
                }
            })
        ])

        let targets = await prisma.salesTarget.findMany({
            where: { tenantId: auth.tenantId, monthKey },
            orderBy: [{ scopeType: 'asc' }, { targetAmount: 'desc' }]
        })

        // Auto-seed realistic baseline targets on first visit for a month that has sales
        if (targets.length === 0 && branches.length > 0 && sales.length > 0) {
            const mainBranch = branches[0]
            const topCreator = sales.find(s => s.createdById)?.createdBy || users[0]
            const seedRows: Array<{
                scopeType: 'BRANCH' | 'USER'
                branchId: number | null
                userId: number | null
                targetName: string
                targetAmount: number
                baseRatePct: number
                acceleratorRatePct: number
            }> = [
                {
                    scopeType: 'BRANCH',
                    branchId: mainBranch.id,
                    userId: null,
                    targetName: mainBranch.name,
                    targetAmount: 100000000,
                    baseRatePct: 0.5,
                    acceleratorRatePct: 1.25
                }
            ]
            if (topCreator) {
                seedRows.push({
                    scopeType: 'USER',
                    branchId: mainBranch.id,
                    userId: topCreator.id,
                    targetName: topCreator.fullName || topCreator.username,
                    targetAmount: 85000000,
                    baseRatePct: 0.75,
                    acceleratorRatePct: 1.5
                })
            }

            for (const row of seedRows) {
                await prisma.salesTarget.upsert({
                    where: {
                        tenantId_monthKey_scopeType_targetName: {
                            tenantId: auth.tenantId,
                            monthKey,
                            scopeType: row.scopeType,
                            targetName: row.targetName
                        }
                    },
                    create: {
                        tenantId: auth.tenantId,
                        monthKey,
                        scopeType: row.scopeType,
                        branchId: row.branchId,
                        userId: row.userId,
                        targetName: row.targetName,
                        targetAmount: row.targetAmount,
                        baseRatePct: row.baseRatePct,
                        acceleratorRatePct: row.acceleratorRatePct,
                        basis: 'COLLECTED',
                        status: 'ACTIVE'
                    },
                    update: {}
                })
            }
            targets = await prisma.salesTarget.findMany({
                where: { tenantId: auth.tenantId, monthKey },
                orderBy: [{ scopeType: 'asc' }, { targetAmount: 'desc' }]
            })
        }

        // Aggregate sales by Branch and by User
        const byBranch = new Map<number, { name: string; invoiced: number; collected: number; count: number }>()
        const byUser = new Map<number, { name: string; invoiced: number; collected: number; count: number }>()

        for (const s of sales) {
            const bPrev = byBranch.get(s.branchId) || {
                name: s.branch?.name || `فرع #${s.branchId}`,
                invoiced: 0,
                collected: 0,
                count: 0
            }
            bPrev.invoiced += Math.round(s.total || 0)
            bPrev.collected += Math.round(s.paidAmount || 0)
            bPrev.count += 1
            byBranch.set(s.branchId, bPrev)

            if (s.createdById) {
                const uPrev = byUser.get(s.createdById) || {
                    name: s.createdBy?.fullName || s.createdBy?.username || `مستخدم #${s.createdById}`,
                    invoiced: 0,
                    collected: 0,
                    count: 0
                }
                uPrev.invoiced += Math.round(s.total || 0)
                uPrev.collected += Math.round(s.paidAmount || 0)
                uPrev.count += 1
                byUser.set(s.createdById, uPrev)
            }
        }

        const enrichedTargets = targets.map(t => {
            const stats =
                t.scopeType === 'BRANCH' && t.branchId
                    ? byBranch.get(t.branchId) || { invoiced: 0, collected: 0, count: 0 }
                    : t.scopeType === 'USER' && t.userId
                    ? byUser.get(t.userId) || { invoiced: 0, collected: 0, count: 0 }
                    : { invoiced: 0, collected: 0, count: 0 }

            const eligibleAmount = t.basis === 'INVOICED' ? stats.invoiced : stats.collected
            const calc = calcTieredCommission(eligibleAmount, t.targetAmount, t.baseRatePct, t.acceleratorRatePct)
            const collectionRatePct = stats.invoiced > 0 ? Number(((stats.collected / stats.invoiced) * 100).toFixed(1)) : 0

            return {
                ...t,
                invoicesCount: stats.count,
                invoicedSales: stats.invoiced,
                collectedSales: stats.collected,
                collectionRatePct,
                eligibleAmount,
                ...calc
            }
        })

        // Sales Leaderboard (Reps + Branches ranked by cash collected)
        const leaderboard = [
            ...Array.from(byUser.entries()).map(([id, v]) => ({
                key: `USER-${id}`,
                scopeType: 'USER',
                name: v.name,
                invoicesCount: v.count,
                invoiced: v.invoiced,
                collected: v.collected,
                collectionPct: v.invoiced > 0 ? Number(((v.collected / v.invoiced) * 100).toFixed(1)) : 0
            })),
            ...Array.from(byBranch.entries()).map(([id, v]) => ({
                key: `BRANCH-${id}`,
                scopeType: 'BRANCH',
                name: v.name,
                invoicesCount: v.count,
                invoiced: v.invoiced,
                collected: v.collected,
                collectionPct: v.invoiced > 0 ? Number(((v.collected / v.invoiced) * 100).toFixed(1)) : 0
            }))
        ].sort((a, b) => b.collected - a.collected)

        const totalInvoicedAll = sales.reduce((s, sl) => s + Math.round(sl.total || 0), 0)
        const totalCollectedAll = sales.reduce((s, sl) => s + Math.round(sl.paidAmount || 0), 0)
        const totalTargetAmount = enrichedTargets.reduce((s, t) => s + (t.targetAmount || 0), 0)
        const totalAccruedCommission = enrichedTargets.reduce((s, t) => s + t.totalCommission, 0)
        const totalPostedCommission = enrichedTargets
            .filter(t => t.status === 'PAID')
            .reduce((s, t) => s + (t.postedAmount || t.totalCommission), 0)

        return NextResponse.json({
            monthKey,
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            branches,
            users,
            summary: {
                targetsCount: enrichedTargets.length,
                totalTargetAmount,
                totalInvoicedAll,
                totalCollectedAll,
                collectionEfficiencyPct: totalInvoicedAll > 0 ? Number(((totalCollectedAll / totalInvoicedAll) * 100).toFixed(1)) : 0,
                totalAccruedCommission,
                totalPostedCommission
            },
            targets: enrichedTargets,
            leaderboard
        })
    } catch (error) {
        console.error('GET /api/commissions error:', error)
        return NextResponse.json({ error: 'تعذر تحميل مستهدفات المبيعات والعمولات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const action = String(body.action || 'UPSERT_TARGET').toUpperCase()

        if (action === 'POST_COMMISSION_GL') {
            if (!auth!.isAdmin && !hasPermission(auth, 'canPostAccountingAndAssets')) {
                return NextResponse.json({ error: 'صلاحية غير كافية لترحيل العمولات للأستاذ العام' }, { status: 403 })
            }

            const targetId = parseInt(String(body.targetId || ''), 10)
            const paymentChannel = String(body.paymentChannel || 'ACCRUED').toUpperCase() // ACCRUED (2140) | CASH (1110) | BANK (1121)
            if (isNaN(targetId)) return NextResponse.json({ error: 'معرف الهدف غير صالح' }, { status: 400 })

            const target = await prisma.salesTarget.findFirst({
                where: { id: targetId, tenantId: auth!.tenantId }
            })
            if (!target) return NextResponse.json({ error: 'الهدف غير موجود' }, { status: 404 })
            if (target.status === 'PAID') {
                return NextResponse.json(
                    { error: `تم ترحيل عمولة هذا الهدف مسبقاً بالقيد #JV-${String(target.postedJournalNumber || 0).padStart(5, '0')}` },
                    { status: 409 }
                )
            }

            const { start, end } = getMonthBounds(target.monthKey)
            const sales = await prisma.sale.findMany({
                where: {
                    branchId: { in: auth!.tenantBranchIds },
                    status: { not: 'QUOTATION' },
                    createdAt: { gte: start, lt: end },
                    ...(target.scopeType === 'BRANCH' && target.branchId ? { branchId: target.branchId } : {}),
                    ...(target.scopeType === 'USER' && target.userId ? { createdById: target.userId } : {})
                },
                select: { total: true, paidAmount: true }
            })
            const eligible = sales.reduce(
                (s, sl) => s + Math.round(target.basis === 'INVOICED' ? sl.total || 0 : sl.paidAmount || 0),
                0
            )
            const calc = calcTieredCommission(eligible, target.targetAmount, target.baseRatePct, target.acceleratorRatePct)
            if (calc.totalCommission <= 0) {
                return NextResponse.json({ error: 'لا توجد عمولة مستحقة أكبر من الصفر للترحيل' }, { status: 400 })
            }

            await ensureChartOfAccounts(auth!.tenantId)
            const creditCode = paymentChannel === 'CASH' ? '1110' : paymentChannel === 'BANK' ? '1121' : '2140'
            const branchIdForEntry =
                target.branchId && isBranchInTenant(auth!, target.branchId) ? target.branchId : auth!.activeBranchId

            const entry = await createBalancedJournalEntry({
                tenantId: auth!.tenantId,
                entryDate: new Date(),
                sourceType: 'SALES_COMMISSION',
                sourceId: target.id,
                sourceRef: `COMM-${target.monthKey}-${target.id}`,
                description: `عمولات وحوافز مبيعات (${target.targetName}) عن شهر ${target.monthKey} — إنجاز ${calc.achievementPct}% (أساسي ${calc.baseCommission.toLocaleString()} + مضاعف ${calc.acceleratorBonus.toLocaleString()})`,
                branchId: branchIdForEntry,
                createdById: auth!.userId,
                createdByName: auth!.displayName,
                lines: [
                    {
                        accountCode: '5230',
                        debit: calc.totalCommission,
                        memo: `عمولة مبيعات (${target.targetName}) — ${target.monthKey}`,
                        branchId: branchIdForEntry
                    },
                    {
                        accountCode: creditCode,
                        credit: calc.totalCommission,
                        memo:
                            creditCode === '2140'
                                ? `استحقاق عمولات مبيعات للموظف/الفرع (${target.targetName})`
                                : `صرف عمولات مبيعات (${target.targetName})`,
                        branchId: branchIdForEntry
                    }
                ]
            })

            const updated = await prisma.salesTarget.update({
                where: { id: target.id },
                data: {
                    status: 'PAID',
                    postedJournalId: entry?.id ?? null,
                    postedJournalNumber: entry?.entryNumber ?? null,
                    postedAmount: calc.totalCommission,
                    paidAt: new Date()
                }
            })

            await prisma.auditLog.create({
                data: {
                    action: 'SD_COMMISSION_POSTED',
                    severity: 'INFO',
                    entityType: 'SalesTarget',
                    entityId: String(target.id),
                    summary: `ترحيل عمولة مبيعات (${target.targetName}) لشهر ${target.monthKey} بمبلغ ${calc.totalCommission.toLocaleString()} بقيد #JV-${String(entry?.entryNumber || 0).padStart(5, '0')}`,
                    userId: auth!.userId,
                    username: auth!.username,
                    userRole: auth!.role,
                    branchId: branchIdForEntry
                }
            })

            return NextResponse.json({ success: true, target: updated, entry }, { status: 201 })
        }

        // Default: UPSERT_TARGET
        if (!auth!.isAdmin) {
            return NextResponse.json({ error: 'إعداد مستهدفات المبيعات للمدير العام فقط' }, { status: 403 })
        }

        const monthKey = /^\d{4}-\d{2}$/.test(String(body.monthKey || '')) ? String(body.monthKey) : toPeriodKey(new Date())
        const scopeType = String(body.scopeType || 'USER').toUpperCase() === 'BRANCH' ? 'BRANCH' : 'USER'
        const basis = String(body.basis || 'COLLECTED').toUpperCase() === 'INVOICED' ? 'INVOICED' : 'COLLECTED'
        const targetAmount = Math.max(1, Math.round(parseFloat(String(body.targetAmount || '0')) || 0))
        const baseRatePct = Math.max(0, Math.min(25, parseFloat(String(body.baseRatePct || '0.5')) || 0))
        const acceleratorRatePct = Math.max(0, Math.min(35, parseFloat(String(body.acceleratorRatePct || '1.25')) || 0))

        let userId: number | null = null
        let branchId: number | null = null
        let targetName = String(body.targetName || '').trim()

        if (scopeType === 'BRANCH') {
            const bId = parseInt(String(body.branchId || ''), 10)
            if (isNaN(bId) || !isBranchInTenant(auth!, bId)) {
                return NextResponse.json({ error: 'يرجى اختيار فرع صالح' }, { status: 400 })
            }
            const br = await prisma.branch.findUnique({ where: { id: bId }, select: { id: true, name: true } })
            if (!br) return NextResponse.json({ error: 'الفرع غير موجود' }, { status: 404 })
            branchId = br.id
            targetName = br.name
        } else {
            const uId = parseInt(String(body.userId || ''), 10)
            if (isNaN(uId)) return NextResponse.json({ error: 'يرجى اختيار مندوب / مستخدم صالح' }, { status: 400 })
            const usr = await prisma.user.findFirst({
                where: { id: uId, tenantId: auth!.tenantId },
                select: { id: true, fullName: true, username: true, branchId: true }
            })
            if (!usr) return NextResponse.json({ error: 'المستخدم غير موجود' }, { status: 404 })
            userId = usr.id
            branchId = usr.branchId || auth!.activeBranchId
            targetName = usr.fullName || usr.username
        }

        const saved = await prisma.salesTarget.upsert({
            where: {
                tenantId_monthKey_scopeType_targetName: {
                    tenantId: auth!.tenantId,
                    monthKey,
                    scopeType,
                    targetName
                }
            },
            create: {
                tenantId: auth!.tenantId,
                monthKey,
                scopeType,
                userId,
                branchId,
                targetName,
                targetAmount,
                baseRatePct,
                acceleratorRatePct,
                basis,
                notes: body.notes ? String(body.notes).trim().slice(0, 200) : null
            },
            update: {
                targetAmount,
                baseRatePct,
                acceleratorRatePct,
                basis,
                notes: body.notes ? String(body.notes).trim().slice(0, 200) : null
            }
        })

        await prisma.auditLog.create({
            data: {
                action: 'SD_COMMISSION_TARGET_SAVED',
                severity: 'INFO',
                entityType: 'SalesTarget',
                entityId: String(saved.id),
                summary: `اعتماد هدف مبيعات (${targetName}) لشهر ${monthKey} بمبلغ ${targetAmount.toLocaleString()} (عمولة ${baseRatePct}% / مضاعف ${acceleratorRatePct}%)`,
                userId: auth!.userId,
                username: auth!.username,
                userRole: auth!.role,
                branchId: branchId || auth!.activeBranchId
            }
        })

        return NextResponse.json(saved, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/commissions error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تنفيذ العملية' }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked
        if (!auth!.isAdmin) return NextResponse.json({ error: 'صلاحية للمدير فقط' }, { status: 403 })

        const { searchParams } = new URL(request.url)
        const id = parseInt(searchParams.get('id') || '', 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const existing = await prisma.salesTarget.findFirst({ where: { id, tenantId: auth!.tenantId } })
        if (!existing) return NextResponse.json({ error: 'الهدف غير موجود' }, { status: 404 })
        if (existing.status === 'PAID') {
            return NextResponse.json({ error: 'لا يمكن حذف هدف تم ترحيل عمولته للأستاذ العام' }, { status: 400 })
        }

        await prisma.salesTarget.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/commissions error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر الحذف' }, { status: 500 })
    }
}
