export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { computeLiveCreditValuation } from '@/lib/creditPricing'
import {
    createBalancedJournalEntry,
    ensureChartOfAccounts,
    toPeriodKey,
    type JournalLineInput
} from '@/lib/accounting'

interface FxExposureRow {
    id: string
    category: 'AR_RECEIVABLE' | 'SUPPLIER_ADVANCE' | 'CUSTOMER_ADVANCE'
    categoryLabel: string
    glAccountCode: string
    partyName: string
    reference: string
    currency: 'USD' | 'AED'
    foreignAmount: number
    historicalRate: number
    closingRate: number
    bookValueLocal: number
    revaluedLocal: number
    fxGainLoss: number // > 0 Gain (Cr 4300), < 0 Loss (Dr 5250)
    date: string
}

async function computeFxValuation(tenantId: number, branchIds: number[], opts: { usdRateOverride?: number; aedRateOverride?: number; periodKey?: string }) {
    await ensureChartOfAccounts(tenantId)
    const activePeriodKey = opts.periodKey && /^\d{4}-\d{2}$/.test(opts.periodKey) ? opts.periodKey : toPeriodKey(new Date())
    const valRef = `FX-VAL-${activePeriodKey}`

    const [setting, creditSales, supplierDeposits, supplierPurchases, customerDeposits, rateHistory, existingReval, pastRevals] =
        await Promise.all([
            prisma.setting.findFirst({
                where: { branchId: { in: branchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: branchIds },
                    status: 'CREDIT',
                    remainingAmount: { gt: 0 }
                },
                include: {
                    customerRel: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.supplierDeposit.findMany({
                where: {
                    branchId: { in: branchIds },
                    currency: { in: ['USD', 'AED'] },
                    sourceType: { not: 'CUSTOMER_DIRECT_TRANSFER' }
                },
                include: { supplier: { select: { id: true, name: true } } },
                orderBy: { date: 'desc' }
            }),
            prisma.purchase.findMany({
                where: {
                    branchId: { in: branchIds },
                    currency: { in: ['USD', 'AED'] },
                    depositDeducted: { gt: 0 }
                },
                select: { supplierId: true, currency: true, depositDeducted: true }
            }),
            prisma.customerDeposit.findMany({
                where: {
                    branchId: { in: branchIds },
                    currency: { in: ['USD', 'AED'] }
                },
                include: { customer: { select: { id: true, name: true } } },
                orderBy: { date: 'desc' }
            }),
            prisma.exchangeRateHistory.findMany({
                where: { branchId: { in: branchIds } },
                orderBy: { createdAt: 'desc' },
                take: 25
            }),
            prisma.journalEntry.findFirst({
                where: { tenantId, sourceType: 'FX_REVALUATION', sourceRef: valRef, status: 'POSTED' },
                orderBy: { id: 'desc' }
            }),
            prisma.journalEntry.findMany({
                where: { tenantId, sourceType: 'FX_REVALUATION' },
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: { id: true, entryNumber: true, periodKey: true, sourceRef: true, status: true, totalDebit: true, description: true, createdAt: true }
            })
        ])

    const currentUsdRate = opts.usdRateOverride && opts.usdRateOverride > 0 ? opts.usdRateOverride : setting?.exchangeRate || 1
    const currentAedRate = opts.aedRateOverride && opts.aedRateOverride > 0 ? opts.aedRateOverride : setting?.aedExchangeRate || 1

    const exposures: FxExposureRow[] = []

    // 1. Floating FX Accounts Receivable (GL 1140 — Asset)
    for (const s of creditSales) {
        const live = computeLiveCreditValuation(s, { usdRate: currentUsdRate, aedRate: currentAedRate })
        const hasUsd = (live.remainingUSD || 0) > 0.01
        const hasAed = (live.remainingAED || 0) > 0.01
        if (!live.isFloating && s.currency === 'SDG' && !hasUsd && !hasAed) continue

        const curr: 'USD' | 'AED' = hasAed || s.currency === 'AED' || s.creditPricingMode === 'FLOATING_AED' ? 'AED' : 'USD'
        const closingRate = curr === 'USD' ? currentUsdRate : currentAedRate
        const foreignAmt =
            curr === 'USD'
                ? live.remainingUSD > 0
                    ? Number(live.remainingUSD.toFixed(2))
                    : Number((s.remainingAmount / (s.saleExchangeRate || currentUsdRate || 1)).toFixed(2))
                : live.remainingAED > 0
                ? Number(live.remainingAED.toFixed(2))
                : Number((s.remainingAmount / (s.saleAedRate || currentAedRate || 1)).toFixed(2))

        if (foreignAmt <= 0.01) continue
        const histRate =
            curr === 'USD'
                ? s.saleExchangeRate || s.currencyRate || currentUsdRate
                : s.saleAedRate || s.currencyRate || currentAedRate
        const bookLocal = Math.round(s.remainingAmount || 0)
        const revalLocal = Math.round(foreignAmt * closingRate)
        const gainLoss = revalLocal - bookLocal // Asset increases -> FX Gain

        exposures.push({
            id: `AR-${s.id}`,
            category: 'AR_RECEIVABLE',
            categoryLabel: 'ذمم عملاء بالعملة الأجنبية (1140)',
            glAccountCode: '1140',
            partyName: s.customerRel?.name || s.customer || 'عميل آجل',
            reference: `فاتورة #${s.invoiceNumber || s.id}`,
            currency: curr,
            foreignAmount: foreignAmt,
            historicalRate: Math.round(histRate),
            closingRate: Math.round(closingRate),
            bookValueLocal: bookLocal,
            revaluedLocal: revalLocal,
            fxGainLoss: gainLoss,
            date: s.createdAt.toISOString()
        })
    }

    // 2. Supplier Foreign-Currency Advance Balances (GL 1160 — Asset)
    const deductedBySupCurr = new Map<string, number>()
    for (const p of supplierPurchases) {
        if (!p.supplierId) continue
        const key = `${p.supplierId}:${p.currency}`
        deductedBySupCurr.set(key, (deductedBySupCurr.get(key) || 0) + (p.depositDeducted || 0))
    }

    const supAgg = new Map<string, { supplierName: string; currency: 'USD' | 'AED'; foreignTotal: number; bookTotal: number; latestDate: Date }>()
    for (const d of supplierDeposits) {
        const curr = d.currency === 'AED' ? 'AED' : 'USD'
        const key = `${d.supplierId}:${curr}`
        const rate = d.currencyRate && d.currencyRate > 0 ? d.currencyRate : curr === 'USD' ? currentUsdRate : currentAedRate
        const prev = supAgg.get(key) || {
            supplierName: d.supplier?.name || `مورد #${d.supplierId}`,
            currency: curr,
            foreignTotal: 0,
            bookTotal: 0,
            latestDate: d.date
        }
        prev.foreignTotal += d.amount || 0
        prev.bookTotal += (d.amount || 0) * rate
        if (d.date > prev.latestDate) prev.latestDate = d.date
        supAgg.set(key, prev)
    }

    for (const [key, v] of Array.from(supAgg.entries())) {
        const deducted = deductedBySupCurr.get(key) || 0
        const netForeign = Math.max(0, Number((v.foreignTotal - deducted).toFixed(2)))
        if (netForeign <= 0.01) continue
        const avgHistRate = v.foreignTotal > 0 ? v.bookTotal / v.foreignTotal : v.currency === 'USD' ? currentUsdRate : currentAedRate
        const closingRate = v.currency === 'USD' ? currentUsdRate : currentAedRate
        const bookLocal = Math.round(netForeign * avgHistRate)
        const revalLocal = Math.round(netForeign * closingRate)
        const gainLoss = revalLocal - bookLocal // Asset increases -> FX Gain

        exposures.push({
            id: `SUP-${key}`,
            category: 'SUPPLIER_ADVANCE',
            categoryLabel: 'ودائع مقدمة بالمصانع (1160)',
            glAccountCode: '1160',
            partyName: v.supplierName,
            reference: `وديعة ${v.currency}`,
            currency: v.currency,
            foreignAmount: netForeign,
            historicalRate: Math.round(avgHistRate),
            closingRate: Math.round(closingRate),
            bookValueLocal: bookLocal,
            revaluedLocal: revalLocal,
            fxGainLoss: gainLoss,
            date: v.latestDate.toISOString()
        })
    }

    // 3. Customer Foreign-Currency Deposits (GL 2120 — Liability)
    const custAgg = new Map<string, { customerName: string; currency: 'USD' | 'AED'; foreignTotal: number; bookTotal: number; latestDate: Date }>()
    for (const d of customerDeposits) {
        const curr = d.currency === 'AED' ? 'AED' : 'USD'
        const key = `${d.customerId}:${curr}`
        const rate = d.currencyRate && d.currencyRate > 0 ? d.currencyRate : curr === 'USD' ? currentUsdRate : currentAedRate
        const prev = custAgg.get(key) || {
            customerName: d.customer?.name || `عميل #${d.customerId}`,
            currency: curr,
            foreignTotal: 0,
            bookTotal: 0,
            latestDate: d.date
        }
        prev.foreignTotal += d.amount || 0
        prev.bookTotal += (d.amount || 0) * rate
        if (d.date > prev.latestDate) prev.latestDate = d.date
        custAgg.set(key, prev)
    }

    for (const [key, v] of Array.from(custAgg.entries())) {
        if (v.foreignTotal <= 0.01) continue
        const avgHistRate = v.bookTotal / v.foreignTotal
        const closingRate = v.currency === 'USD' ? currentUsdRate : currentAedRate
        const bookLocal = Math.round(v.bookTotal)
        const revalLocal = Math.round(v.foreignTotal * closingRate)
        // Liability: higher closing rate => higher obligation => FX LOSS (bookLocal - revalLocal)
        const gainLoss = bookLocal - revalLocal

        exposures.push({
            id: `CUST-${key}`,
            category: 'CUSTOMER_ADVANCE',
            categoryLabel: 'أمانات وودائع عملاء أجنبية (2120)',
            glAccountCode: '2120',
            partyName: v.customerName,
            reference: `أمانة ${v.currency}`,
            currency: v.currency,
            foreignAmount: Number(v.foreignTotal.toFixed(2)),
            historicalRate: Math.round(avgHistRate),
            closingRate: Math.round(closingRate),
            bookValueLocal: bookLocal,
            revaluedLocal: revalLocal,
            fxGainLoss: gainLoss,
            date: v.latestDate.toISOString()
        })
    }

    // Build proposed IAS 21 balanced journal lines aggregated by GL account (1140, 1160, 2120)
    const deltaByAccount = new Map<string, { label: string; delta: number; isLiability: boolean }>()
    for (const ex of exposures) {
        if (Math.abs(ex.fxGainLoss) < 1) continue
        const prev = deltaByAccount.get(ex.glAccountCode) || {
            label: ex.categoryLabel,
            delta: 0,
            isLiability: ex.category === 'CUSTOMER_ADVANCE'
        }
        prev.delta += ex.fxGainLoss
        deltaByAccount.set(ex.glAccountCode, prev)
    }

    const proposedJournalLines: Array<{ accountCode: string; accountName: string; debit: number; credit: number; memo: string }> = []
    let totalFxGain = 0
    let totalFxLoss = 0

    for (const [accCode, info] of Array.from(deltaByAccount.entries())) {
        const amt = Math.round(info.delta)
        if (Math.abs(amt) < 1) continue
        if (!info.isLiability) {
            // Asset account (1140 or 1160): positive gain = debit asset, credit 4300; negative loss = credit asset, debit 5250
            if (amt > 0) {
                proposedJournalLines.push({
                    accountCode: accCode,
                    accountName: info.label,
                    debit: amt,
                    credit: 0,
                    memo: `فروق إعادة تقييم أصول أجنبية (IAS 21 — ${activePeriodKey})`
                })
                totalFxGain += amt
            } else {
                proposedJournalLines.push({
                    accountCode: accCode,
                    accountName: info.label,
                    debit: 0,
                    credit: Math.abs(amt),
                    memo: `فروق إعادة تقييم أصول أجنبية (IAS 21 — ${activePeriodKey})`
                })
                totalFxLoss += Math.abs(amt)
            }
        } else {
            // Liability account (2120): positive gain = debit liability, credit 4300; negative loss = credit liability, debit 5250
            if (amt > 0) {
                proposedJournalLines.push({
                    accountCode: accCode,
                    accountName: info.label,
                    debit: amt,
                    credit: 0,
                    memo: `انخفاض التزامات عملة أجنبية (IAS 21 — ${activePeriodKey})`
                })
                totalFxGain += amt
            } else {
                proposedJournalLines.push({
                    accountCode: accCode,
                    accountName: info.label,
                    debit: 0,
                    credit: Math.abs(amt),
                    memo: `زيادة التزامات عملة أجنبية (IAS 21 — ${activePeriodKey})`
                })
                totalFxLoss += Math.abs(amt)
            }
        }
    }

    if (totalFxGain > 0) {
        proposedJournalLines.push({
            accountCode: '4300',
            accountName: 'أرباح فروقات أسعار الصرف (IAS 21)',
            debit: 0,
            credit: totalFxGain,
            memo: `أرباح إعادة تقييم العملات الأجنبية — ${activePeriodKey}`
        })
    }
    if (totalFxLoss > 0) {
        proposedJournalLines.push({
            accountCode: '5250',
            accountName: 'خسائر فروقات أسعار الصرف (IAS 21)',
            debit: totalFxLoss,
            credit: 0,
            memo: `خسائر إعادة تقييم العملات الأجنبية — ${activePeriodKey}`
        })
    }

    const totalUsdExposure = Number(exposures.filter(e => e.currency === 'USD').reduce((s, e) => s + e.foreignAmount, 0).toFixed(2))
    const totalAedExposure = Number(exposures.filter(e => e.currency === 'AED').reduce((s, e) => s + e.foreignAmount, 0).toFixed(2))
    const totalBookLocal = exposures.reduce((s, e) => s + e.bookValueLocal, 0)
    const totalRevaluedLocal = exposures.reduce((s, e) => s + e.revaluedLocal, 0)
    const netFxGainLoss = exposures.reduce((s, e) => s + e.fxGainLoss, 0)

    return {
        periodKey: activePeriodKey,
        rates: {
            systemUsd: setting?.exchangeRate || 1,
            systemAed: setting?.aedExchangeRate || 1,
            appliedUsd: currentUsdRate,
            appliedAed: currentAedRate
        },
        isPostedForPeriod: Boolean(existingReval),
        postedEntry: existingReval
            ? {
                  id: existingReval.id,
                  entryNumber: existingReval.entryNumber,
                  entryDate: existingReval.entryDate,
                  totalDebit: existingReval.totalDebit,
                  description: existingReval.description
              }
            : null,
        summary: {
            positionsCount: exposures.length,
            totalUsdExposure,
            totalAedExposure,
            totalBookLocal,
            totalRevaluedLocal,
            unrealizedGain: totalFxGain,
            unrealizedLoss: totalFxLoss,
            netFxGainLoss
        },
        exposures,
        proposedJournalLines,
        rateHistory,
        pastRevals
    }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض إعادة تقييم العملات' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const usdRateOverride = parseFloat(searchParams.get('usdRate') || '0') || undefined
        const aedRateOverride = parseFloat(searchParams.get('aedRate') || '0') || undefined
        const periodKey = searchParams.get('periodKey') || undefined

        const data = await computeFxValuation(auth.tenantId, auth.tenantBranchIds, {
            usdRateOverride,
            aedRateOverride,
            periodKey
        })

        return NextResponse.json({
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            ...data
        })
    } catch (error) {
        console.error('GET /api/accounting/fx-valuation error:', error)
        return NextResponse.json({ error: 'تعذر احتساب إعادة تقييم العملات الأجنبية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked
        if (!auth!.isAdmin && !hasPermission(auth, 'canPostAccountingAndAssets')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لترحيل قيد إعادة التقييم' }, { status: 403 })
        }

        const body = await request.json()
        const periodKey = body.periodKey && /^\d{4}-\d{2}$/.test(String(body.periodKey)) ? String(body.periodKey) : toPeriodKey(new Date())
        const usdRateOverride = parseFloat(String(body.usdRate || '0')) || undefined
        const aedRateOverride = parseFloat(String(body.aedRate || '0')) || undefined

        const valuation = await computeFxValuation(auth!.tenantId, auth!.tenantBranchIds, {
            usdRateOverride,
            aedRateOverride,
            periodKey
        })

        if (valuation.isPostedForPeriod) {
            return NextResponse.json(
                { error: `تم ترحيل قيد إعادة تقييم العملات للفترة ${periodKey} مسبقاً (#JV-${String(valuation.postedEntry?.entryNumber || 0).padStart(5, '0')})` },
                { status: 409 }
            )
        }

        if (valuation.proposedJournalLines.length < 2) {
            return NextResponse.json(
                { error: 'لا توجد فروقات صرف غير محققة تستدعي الترحيل بأسعار الإقفال المحددة.' },
                { status: 400 }
            )
        }

        const lines: JournalLineInput[] = valuation.proposedJournalLines.map(l => ({
            accountCode: l.accountCode,
            debit: l.debit,
            credit: l.credit,
            memo: l.memo,
            branchId: auth!.activeBranchId
        }))

        const entry = await createBalancedJournalEntry({
            tenantId: auth!.tenantId,
            entryDate: new Date(),
            sourceType: 'FX_REVALUATION',
            sourceRef: `FX-VAL-${periodKey}`,
            description: `قيد إعادة تقييم العملات الأجنبية (IAS 21 / FAGL_FCV) للفترة ${periodKey} — USD=${valuation.rates.appliedUsd} / AED=${valuation.rates.appliedAed}`,
            branchId: auth!.activeBranchId,
            createdById: auth!.userId,
            createdByName: auth!.displayName,
            lines
        })

        await prisma.auditLog.create({
            data: {
                action: 'FX_REVALUATION_POSTED',
                severity: 'INFO',
                entityType: 'JournalEntry',
                entityId: String(entry?.id || periodKey),
                summary: `ترحيل قيد إعادة تقييم العملات الأجنبية (IAS 21) للفترة ${periodKey} بقيد #JV-${String(entry?.entryNumber || 0).padStart(5, '0')} بصافي فرق (${valuation.summary.netFxGainLoss.toLocaleString()})`,
                userId: auth!.userId,
                username: auth!.username,
                userRole: auth!.role,
                branchId: auth!.activeBranchId
            }
        })

        return NextResponse.json({ success: true, entry, summary: valuation.summary }, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/accounting/fx-valuation error:', error)
        return NextResponse.json({ error: error?.message || 'فشل ترحيل قيد إعادة التقييم' }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await getAuthContext()
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked
        if (!auth!.isAdmin) return NextResponse.json({ error: 'عكس قيد إعادة التقييم للمدير العام فقط' }, { status: 403 })

        const { searchParams } = new URL(request.url)
        const periodKey = searchParams.get('periodKey') || toPeriodKey(new Date())
        const valRef = `FX-VAL-${periodKey}`

        const existing = await prisma.journalEntry.findFirst({
            where: { tenantId: auth!.tenantId, sourceType: 'FX_REVALUATION', sourceRef: valRef, status: 'POSTED' },
            orderBy: { id: 'desc' }
        })
        if (!existing) {
            return NextResponse.json({ error: `لا يوجد قيد إعادة تقييم عملات مرحّل للفترة ${periodKey}` }, { status: 404 })
        }

        await prisma.$transaction(async tx => {
            await tx.journalEntry.update({
                where: { id: existing.id },
                data: {
                    status: 'REVERSED',
                    description: `${existing.description} [تم عكس قيد التقييم]`
                }
            })

            await tx.auditLog.create({
                data: {
                    action: 'FX_REVALUATION_REVERSED',
                    severity: 'WARNING',
                    entityType: 'JournalEntry',
                    entityId: String(existing.id),
                    summary: `عكس قيد إعادة تقييم العملات (IAS 21) للفترة ${periodKey} (#JV-${String(existing.entryNumber).padStart(5, '0')})`,
                    userId: auth!.userId,
                    username: auth!.username,
                    userRole: auth!.role,
                    branchId: auth!.activeBranchId
                }
            })
        })

        return NextResponse.json({ success: true, reversedEntryNumber: existing.entryNumber })
    } catch (error: any) {
        console.error('DELETE /api/accounting/fx-valuation error:', error)
        return NextResponse.json({ error: error?.message || 'فشل عكس قيد إعادة التقييم' }, { status: 500 })
    }
}
