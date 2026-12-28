export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { computeLiveCreditValuation } from '@/lib/creditPricing'

function resolveDunningLevel(maxAgeDays: number, overLimit: boolean, creditHold: boolean): { level: 1 | 2 | 3 | 4; label: string } {
    if (creditHold || maxAgeDays > 90 || overLimit) {
        return { level: 4, label: creditHold ? 'مستوى 4 — مجمّد ائتمانياً' : 'مستوى 4 — إنذار تجميد (+90 يوم)' }
    }
    if (maxAgeDays > 60) return { level: 3, label: 'مستوى 3 — إنذار نهائي (61–90 يوم)' }
    if (maxAgeDays > 30) return { level: 2, label: 'مستوى 2 — إشعار ثانٍ (31–60 يوم)' }
    return { level: 1, label: 'مستوى 1 — تذكير لطيف (0–30 يوم)' }
}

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
                    customerRel: {
                        select: {
                            id: true,
                            name: true,
                            phone: true,
                            creditLimit: true,
                            creditHold: true,
                            promiseToPayDate: true,
                            promiseToPayNote: true,
                            lastDunnedAt: true,
                            portalToken: true
                        }
                    }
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
                select: { id: true, creditLimit: true, creditHold: true }
            })
        ])

        const currentUsdRate = setting?.exchangeRate || 0
        const currentAedRate = setting?.aedExchangeRate || 0
        const nowMs = Date.now()

        const enrichedSales = creditSales.map(s => {
            const live = computeLiveCreditValuation(s, { usdRate: currentUsdRate, aedRate: currentAedRate })
            const ageDays = Math.max(0, Math.floor((nowMs - new Date(s.createdAt).getTime()) / (1000 * 60 * 60 * 24)))
            const bucket: '0_30' | '31_60' | '61_90' | '91_PLUS' =
                ageDays <= 30 ? '0_30' : ageDays <= 60 ? '31_60' : ageDays <= 90 ? '61_90' : '91_PLUS'

            return {
                id: s.id,
                invoiceNumber: s.invoiceNumber || s.id,
                customer: s.customerRel?.name || s.customer || 'عميل غير مسمى',
                customerId: s.customerId,
                customerPhone: s.customerRel?.phone || null,
                creditLimit: s.customerRel?.creditLimit || 0,
                creditHold: Boolean(s.customerRel?.creditHold),
                portalToken: s.customerRel?.portalToken || null,
                promiseToPayDate: s.customerRel?.promiseToPayDate || null,
                promiseToPayNote: s.customerRel?.promiseToPayNote || null,
                lastDunnedAt: s.customerRel?.lastDunnedAt || null,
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

        // Group by customer for SAP FSCM Collections & Dunning Queue
        const customerMap = new Map<
            string,
            {
                key: string
                customerId: number | null
                name: string
                phone: string | null
                creditLimit: number
                creditHold: boolean
                portalToken: string | null
                promiseToPayDate: Date | null
                promiseToPayNote: string | null
                lastDunnedAt: Date | null
                openInvoicesCount: number
                invoiceNumbers: number[]
                recordedDebtSDG: number
                liveDebtSDG: number
                maxAgeDays: number
                utilizationPct: number
                overLimit: boolean
                dunningLevel: 1 | 2 | 3 | 4
                dunningLabel: string
            }
        >()

        for (const s of enrichedSales) {
            const key = s.customerId ? `ID:${s.customerId}` : `NAME:${s.customer}`
            const ex = customerMap.get(key)
            if (ex) {
                ex.openInvoicesCount += 1
                ex.invoiceNumbers.push(s.invoiceNumber)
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
                    creditHold: s.creditHold,
                    portalToken: s.portalToken,
                    promiseToPayDate: s.promiseToPayDate,
                    promiseToPayNote: s.promiseToPayNote,
                    lastDunnedAt: s.lastDunnedAt,
                    openInvoicesCount: 1,
                    invoiceNumbers: [s.invoiceNumber],
                    recordedDebtSDG: s.recordedRemainingSDG,
                    liveDebtSDG: s.liveRemainingSDG,
                    maxAgeDays: s.ageDays,
                    utilizationPct: 0,
                    overLimit: false,
                    dunningLevel: 1,
                    dunningLabel: ''
                })
            }
        }

        const customerSummary = Array.from(customerMap.values())
            .map(c => {
                const pct = c.creditLimit > 0 ? Math.round((c.liveDebtSDG / c.creditLimit) * 100) : 0
                const overLimit = c.creditLimit > 0 && c.liveDebtSDG > c.creditLimit
                const dun = resolveDunningLevel(c.maxAgeDays, overLimit, c.creditHold)
                return {
                    ...c,
                    utilizationPct: pct,
                    overLimit,
                    dunningLevel: dun.level,
                    dunningLabel: dun.label
                }
            })
            .sort((a, b) => {
                if (b.dunningLevel !== a.dunningLevel) return b.dunningLevel - a.dunningLevel
                return b.liveDebtSDG - a.liveDebtSDG
            })

        const buckets = {
            d0_30: {
                count: enrichedSales.filter(s => s.bucket === '0_30').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '0_30').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            },
            d31_60: {
                count: enrichedSales.filter(s => s.bucket === '31_60').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '31_60').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            },
            d61_90: {
                count: enrichedSales.filter(s => s.bucket === '61_90').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '61_90').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            },
            d91_plus: {
                count: enrichedSales.filter(s => s.bucket === '91_PLUS').length,
                amountSDG: enrichedSales.filter(s => s.bucket === '91_PLUS').reduce((sum, s) => sum + s.liveRemainingSDG, 0)
            }
        }

        return NextResponse.json({
            tenantName: auth.tenant.name,
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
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
                creditHoldCount: customersWithLimits.filter(c => c.creditHold).length,
                activePromisesCount: customerSummary.filter(c => Boolean(c.promiseToPayDate)).length,
                customersWithLimitCount: customersWithLimits.filter(c => (c.creditLimit || 0) > 0).length
            }
        })
    } catch (error) {
        console.error('Error computing aging report:', error)
        return NextResponse.json({ error: 'فشل استخراج تقرير أعمار الديون والتحصيل' }, { status: 500 })
    }
}

// SAP FSCM Collections Actions: LOG_DUNNING | PROMISE_TO_PAY | TOGGLE_CREDIT_HOLD
export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()
        const customerId = parseInt(String(body.customerId || ''), 10)

        if (isNaN(customerId)) {
            return NextResponse.json({ error: 'معرف العميل غير صالح' }, { status: 400 })
        }

        const customer = await prisma.customer.findFirst({
            where: { id: customerId, branchId: { in: auth.tenantBranchIds } }
        })
        if (!customer) {
            return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
        }

        if (action === 'LOG_DUNNING') {
            const token = customer.portalToken || crypto.randomBytes(12).toString('hex')
            const now = new Date()
            const dunningLevel = parseInt(String(body.dunningLevel || '1'), 10) || 1
            const amountDue = Math.round(parseFloat(String(body.amountDue || '0')) || 0)

            await prisma.customer.update({
                where: { id: customer.id },
                data: {
                    portalToken: token,
                    lastDunnedAt: now
                }
            })

            await prisma.auditLog.create({
                data: {
                    action: 'FSCM_DUNNING_SENT',
                    severity: dunningLevel >= 3 ? 'WARNING' : 'INFO',
                    entityType: 'Customer',
                    entityId: String(customer.id),
                    summary: `إصدار مطالبة تحصيل (مستوى ${dunningLevel}) للعميل (${customer.name}) بمبلغ ${amountDue.toLocaleString()} مع رابط البوابة الذاتية`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: customer.branchId
                }
            })

            return NextResponse.json({
                portalToken: token,
                portalPath: `/portal/${token}`,
                lastDunnedAt: now.toISOString(),
                customerName: customer.name,
                customerPhone: customer.phone
            })
        }

        if (action === 'PROMISE_TO_PAY') {
            const dateStr = String(body.promiseToPayDate || '').trim()
            const note = body.promiseToPayNote ? String(body.promiseToPayNote).trim().slice(0, 300) : null
            const promiseDate = dateStr ? new Date(dateStr) : null

            if (dateStr && isNaN(promiseDate!.getTime())) {
                return NextResponse.json({ error: 'تاريخ الوعد بالسداد غير صالح' }, { status: 400 })
            }

            const updated = await prisma.customer.update({
                where: { id: customer.id },
                data: {
                    promiseToPayDate: promiseDate,
                    promiseToPayNote: note
                },
                select: { id: true, name: true, promiseToPayDate: true, promiseToPayNote: true }
            })

            await prisma.auditLog.create({
                data: {
                    action: 'FSCM_PROMISE_TO_PAY',
                    severity: 'INFO',
                    entityType: 'Customer',
                    entityId: String(customer.id),
                    summary: promiseDate
                        ? `تسجيل وعد بالسداد للعميل (${customer.name}) بتاريخ ${dateStr}${note ? ` — ${note}` : ''}`
                        : `مسح موعد الوعد بالسداد للعميل (${customer.name})`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: customer.branchId
                }
            })

            return NextResponse.json({ customer: updated })
        }

        if (action === 'TOGGLE_CREDIT_HOLD') {
            const nextHold = typeof body.creditHold === 'boolean' ? body.creditHold : !customer.creditHold
            const updated = await prisma.customer.update({
                where: { id: customer.id },
                data: { creditHold: nextHold },
                select: { id: true, name: true, creditHold: true }
            })

            await prisma.auditLog.create({
                data: {
                    action: 'FSCM_CREDIT_HOLD_UPDATED',
                    severity: nextHold ? 'WARNING' : 'INFO',
                    entityType: 'Customer',
                    entityId: String(customer.id),
                    summary: nextHold
                        ? `تفعيل تجميد الائتمان (Credit Hold) على العميل (${customer.name})`
                        : `فك تجميد الائتمان عن العميل (${customer.name})`,
                    userId: auth.userId,
                    username: auth.username,
                    userRole: auth.role,
                    branchId: customer.branchId
                }
            })

            return NextResponse.json({ customer: updated })
        }

        return NextResponse.json({ error: 'إجراء تحصيل غير معروف' }, { status: 400 })
    } catch (error: any) {
        console.error('POST /api/customers/aging FSCM error:', error)
        return NextResponse.json({ error: error?.message || 'تعذر تنفيذ إجراء التحصيل' }, { status: 500 })
    }
}
