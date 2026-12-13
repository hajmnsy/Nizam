export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { computeLiveCreditValuation } from '@/lib/creditPricing'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId') || 'ALL'

        const whereClause: any = {
            branchId: { in: auth.tenantBranchIds },
            status: 'CREDIT',
            remainingAmount: { gt: 0 }
        }
        if (!auth.isAdmin) {
            whereClause.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) whereClause.branchId = bId
        }

        const [creditSales, setting, branches, customersWithLimits] = await Promise.all([
            prisma.sale.findMany({
                where: whereClause,
                include: {
                    branch: { select: { id: true, name: true } },
                    customerRel: { select: { id: true, name: true, phone: true, creditLimit: true } }
                },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.setting.findFirst({
                where: { branchId: { in: auth.tenantBranchIds }, exchangeRate: { gt: 0 } },
                select: { exchangeRate: true, aedExchangeRate: true }
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.customer.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true, phone: true, creditLimit: true }
            })
        ])

        const currentUsdRate = setting?.exchangeRate || 0
        const currentAedRate = setting?.aedExchangeRate || 0
        const nowMs = Date.now()

        const enrichedSales = creditSales.map(s => {
            const live = computeLiveCreditValuation(s, { usdRate: currentUsdRate, aedRate: currentAedRate })
            const ageDays = Math.max(0, Math.floor((nowMs - new Date(s.createdAt).getTime()) / (1000 * 60 * 60 * 24)))
            const bucket: '0_7' | '8_30' | '31_PLUS' =
                ageDays <= 7 ? '0_7' : ageDays <= 30 ? '8_30' : '31_PLUS'

            return {
                id: s.id,
                invoiceNumber: s.invoiceNumber || s.id,
                customer: s.customerRel?.name || s.customer || 'عميل غير مسمى',
                customerId: s.customerId,
                customerPhone: s.customerRel?.phone || null,
                creditLimit: s.customerRel?.creditLimit || 0,
                branch: s.branch,
                createdAt: s.createdAt,
                ageDays,
                bucket,
                total: s.total,
                paidAmount: s.paidAmount,
                recordedRemainingSDG: s.remainingAmount,
                liveRemainingSDG: live.liveRemainingSDG,
                revaluationDiffSDG: live.revaluationDiffSDG,
                creditPricingMode: s.creditPricingMode,
                isFloating: live.isFloating,
                remainingUSD: live.remainingUSD,
                remainingAED: live.remainingAED
            }
        })

        // Group by customer for Credit Limit Monitoring
        const customerMap = new Map<
            string,
            {
                key: string
                customerId: number | null
                name: string
                phone: string | null
                creditLimit: number
                openInvoicesCount: number
                recordedDebtSDG: number
                liveDebtSDG: number
                maxAgeDays: number
                utilizationPct: number
                overLimit: boolean
            }
        >()

        for (const s of enrichedSales) {
            const key = s.customerId ? `ID:${s.customerId}` : `NAME:${s.customer}`
            const ex = customerMap.get(key)
            if (ex) {
                ex.openInvoicesCount += 1
                ex.recordedDebtSDG += s.recordedRemainingSDG
                ex.liveDebtSDG += s.liveRemainingSDG
                if (s.ageDays > ex.maxAgeDays) ex.maxAgeDays = s.ageDays
            } else {
                customerMap.set(key, {
                    key,
                    customerId: s.customerId,
                    name: s.customer,
                    phone: s.customerPhone,
                    creditLimit: s.creditLimit,
                    openInvoicesCount: 1,
                    recordedDebtSDG: s.recordedRemainingSDG,
                    liveDebtSDG: s.liveRemainingSDG,
                    maxAgeDays: s.ageDays,
                    utilizationPct: 0,
                    overLimit: false
                })
            }
        }

        const customerSummary = Array.from(customerMap.values())
            .map(c => {
                const pct = c.creditLimit > 0 ? Math.round((c.liveDebtSDG / c.creditLimit) * 100) : 0
                return {
                    ...c,
                    utilizationPct: pct,
                    overLimit: c.creditLimit > 0 && c.liveDebtSDG > c.creditLimit
                }
            })
            .sort((a, b) => b.liveDebtSDG - a.liveDebtSDG)

        const buckets = {
            d0_7: {
                count: enrichedSales.filter(s => s.bucket === '0_7').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '0_7').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            },
            d8_30: {
                count: enrichedSales.filter(s => s.bucket === '8_30').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '8_30').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            },
            d31_plus: {
                count: enrichedSales.filter(s => s.bucket === '31_PLUS').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '31_PLUS').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            }
        }

        return NextResponse.json({
            sales: enrichedSales,
            customerSummary,
            buckets,
            branches,
            exchangeRates: { usd: currentUsdRate, aed: currentAedRate },
            summary: {
                totalOpenInvoices: enrichedSales.length,
                totalRecordedSDG: enrichedSales.reduce((sum, s) => sum + s.recordedRemainingSDG, 0),
                totalLiveSDG: enrichedSales.reduce((sum, s) => sum + s.liveRemainingSDG, 0),
                totalRevaluationDiffSDG: enrichedSales.reduce((sum, s) => sum + s.revaluationDiffSDG, 0),
                overLimitCustomersCount: customerSummary.filter(c => c.overLimit).length,
                customersWithLimitCount: customersWithLimits.filter(c => (c.creditLimit || 0) > 0).length
            }
        })
    } catch (error) {
        console.error('Error computing aging report:', error)
        return NextResponse.json({ error: 'فشل استخراج تقرير أعمار الديون' }, { status: 500 })
    }
}
