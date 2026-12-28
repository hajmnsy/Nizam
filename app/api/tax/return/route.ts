export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'

function getPeriodBounds(period: string) {
    const now = new Date(Date.now() + 2 * 60 * 60 * 1000)
    const y = now.getUTCFullYear()
    const m = now.getUTCMonth() // 0-indexed
    if (period === 'month') {
        return { gte: new Date(Date.UTC(y, m, 1)) }
    }
    if (period === 'quarter') {
        const qStart = Math.floor(m / 3) * 3
        return { gte: new Date(Date.UTC(y, qStart, 1)) }
    }
    if (period === 'year') {
        return { gte: new Date(Date.UTC(y, 0, 1)) }
    }
    return null
}

function calcVat(grossOrBase: number, ratePct: number, mode: 'INCLUSIVE' | 'EXCLUSIVE') {
    const amt = Math.max(0, Number(grossOrBase) || 0)
    if (ratePct <= 0) return { base: Math.round(amt), vat: 0, gross: Math.round(amt) }
    if (mode === 'INCLUSIVE') {
        const base = amt / (1 + ratePct / 100)
        const vat = amt - base
        return { base: Math.round(base), vat: Math.round(vat), gross: Math.round(amt) }
    }
    const vat = amt * (ratePct / 100)
    return { base: Math.round(amt), vat: Math.round(vat), gross: Math.round(amt + vat) }
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        if (!auth.isAdmin && !hasPermission(auth, 'canViewAuditAndExecutive')) {
            return NextResponse.json({ error: 'صلاحية غير كافية لعرض مركز الضرائب والزكاة' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const period = searchParams.get('period') || 'all'
        const branchParam = searchParams.get('branchId') || 'ALL'
        const modeParam = String(searchParams.get('mode') || 'INCLUSIVE').toUpperCase()
        const taxMode: 'INCLUSIVE' | 'EXCLUSIVE' = modeParam === 'EXCLUSIVE' ? 'EXCLUSIVE' : 'INCLUSIVE'

        const scopedBranchIds =
            branchParam !== 'ALL' && auth.tenantBranchIds.includes(parseInt(branchParam, 10))
                ? [parseInt(branchParam, 10)]
                : auth.tenantBranchIds

        const dateBounds = getPeriodBounds(period)

        const [tenant, branches, setting, sales, saleReturns, purchases, maintOrders, glLines] = await Promise.all([
            prisma.tenant.findUnique({
                where: { id: auth.tenantId },
                select: { name: true, taxNumber: true, baseCurrencySymbol: true, address: true }
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, select: { id: true, name: true }, orderBy: { id: 'asc' } }),
            prisma.setting.findFirst({ where: { branchId: { in: auth.tenantBranchIds } }, select: { vatRate: true } }),
            prisma.sale.findMany({
                where: {
                    branchId: { in: scopedBranchIds },
                    status: { in: ['PAID', 'CREDIT'] },
                    ...(dateBounds ? { createdAt: dateBounds } : {})
                },
                select: {
                    id: true,
                    invoiceNumber: true,
                    customer: true,
                    total: true,
                    status: true,
                    createdAt: true,
                    branch: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 250
            }),
            prisma.saleReturn.findMany({
                where: {
                    branchId: { in: scopedBranchIds },
                    ...(dateBounds ? { createdAt: dateBounds } : {})
                },
                select: {
                    id: true,
                    returnNumber: true,
                    totalRefund: true,
                    createdAt: true,
                    branch: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.purchase.findMany({
                where: {
                    branchId: { in: scopedBranchIds },
                    ...(dateBounds ? { createdAt: dateBounds } : {})
                },
                select: {
                    id: true,
                    invoiceNumber: true,
                    supplier: true,
                    total: true,
                    createdAt: true,
                    branch: { select: { name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 200
            }),
            prisma.maintenanceOrder.findMany({
                where: {
                    tenantId: auth.tenantId,
                    branchId: { in: scopedBranchIds },
                    status: 'COMPLETED',
                    totalCost: { gt: 0 },
                    ...(dateBounds ? { completedAt: dateBounds } : {})
                },
                select: {
                    id: true,
                    orderNumber: true,
                    assetName: true,
                    vendorName: true,
                    totalCost: true,
                    completedAt: true,
                    branch: { select: { name: true } }
                },
                orderBy: { completedAt: 'desc' }
            }),
            prisma.journalLine.findMany({
                where: {
                    tenantId: auth.tenantId,
                    entry: { tenantId: auth.tenantId, status: 'POSTED' }
                },
                select: {
                    debit: true,
                    credit: true,
                    account: { select: { code: true, type: true } }
                }
            })
        ])

        const rateParam = searchParams.get('vatRate')
        const vatRate = rateParam !== null && !isNaN(Number(rateParam))
            ? Math.min(30, Math.max(0, Number(rateParam)))
            : (setting?.vatRate && setting.vatRate > 0 ? setting.vatRate : 15)

        // Output VAT (Sales - Returns)
        const grossSalesTotal = sales.reduce((s, x) => s + (x.total || 0), 0)
        const returnsTotal = saleReturns.reduce((s, x) => s + (x.totalRefund || 0), 0)
        const salesCalc = calcVat(grossSalesTotal, vatRate, taxMode)
        const returnsCalc = calcVat(returnsTotal, vatRate, taxMode)
        const netOutputBase = Math.max(0, salesCalc.base - returnsCalc.base)
        const netOutputVat = Math.max(0, salesCalc.vat - returnsCalc.vat)

        // Input VAT (Purchases + Maintenance)
        const purchasesTotal = purchases.reduce((s, x) => s + (x.total || 0), 0)
        const maintTotal = maintOrders.reduce((s, x) => s + (x.totalCost || 0), 0)
        const purchasesCalc = calcVat(purchasesTotal, vatRate, taxMode)
        const maintCalc = calcVat(maintTotal, vatRate, taxMode)
        const totalInputBase = purchasesCalc.base + maintCalc.base
        const totalInputVat = purchasesCalc.vat + maintCalc.vat

        const netVatDue = netOutputVat - totalInputVat

        // Zakat Base (Working Capital Method from Universal GL: Current Assets - Current Liabilities)
        let currentAssets = 0
        let currentLiabilities = 0
        let totalRevenue = 0
        let totalExpenses = 0
        for (const l of glLines) {
            const code = l.account.code
            const netDebit = l.debit - l.credit
            const netCredit = l.credit - l.debit
            if (code.startsWith('11')) currentAssets += netDebit
            if (code.startsWith('21')) currentLiabilities += netCredit
            if (l.account.type === 'REVENUE') totalRevenue += netCredit
            if (l.account.type === 'EXPENSE') totalExpenses += netDebit
        }
        const workingCapitalBase = Math.max(0, Math.round(currentAssets - currentLiabilities))
        const estimatedZakat = Math.round(workingCapitalBase * 0.025)
        const netProfit = Math.round(totalRevenue - totalExpenses)

        // Unified Invoice-Level Tax Register
        const register: Array<{
            id: string
            docNo: string
            kind: 'SALE' | 'RETURN' | 'PURCHASE' | 'MAINTENANCE'
            direction: 'OUTPUT' | 'INPUT'
            partyName: string
            branchName: string
            date: string
            taxableBase: number
            vatAmount: number
            grossTotal: number
            zatcaReady: boolean
        }> = []

        for (const s of sales) {
            const c = calcVat(s.total, vatRate, taxMode)
            register.push({
                id: `S-${s.id}`,
                docNo: `#INV-${s.invoiceNumber || s.id}`,
                kind: 'SALE',
                direction: 'OUTPUT',
                partyName: s.customer || 'عميل نقدي',
                branchName: s.branch?.name || '-',
                date: s.createdAt.toISOString(),
                taxableBase: c.base,
                vatAmount: c.vat,
                grossTotal: c.gross,
                zatcaReady: Boolean(tenant?.taxNumber)
            })
        }
        for (const r of saleReturns) {
            const c = calcVat(r.totalRefund, vatRate, taxMode)
            register.push({
                id: `R-${r.id}`,
                docNo: `#RET-${r.returnNumber || r.id}`,
                kind: 'RETURN',
                direction: 'OUTPUT',
                partyName: 'مرتجع مبيعات (إشعار دائن)',
                branchName: r.branch?.name || '-',
                date: r.createdAt.toISOString(),
                taxableBase: -c.base,
                vatAmount: -c.vat,
                grossTotal: -c.gross,
                zatcaReady: Boolean(tenant?.taxNumber)
            })
        }
        for (const p of purchases) {
            const c = calcVat(p.total, vatRate, taxMode)
            register.push({
                id: `P-${p.id}`,
                docNo: p.invoiceNumber || `#PO-${p.id}`,
                kind: 'PURCHASE',
                direction: 'INPUT',
                partyName: p.supplier || 'مورد',
                branchName: p.branch?.name || '-',
                date: p.createdAt.toISOString(),
                taxableBase: c.base,
                vatAmount: c.vat,
                grossTotal: c.gross,
                zatcaReady: true
            })
        }
        for (const m of maintOrders) {
            const c = calcVat(m.totalCost, vatRate, taxMode)
            register.push({
                id: `M-${m.id}`,
                docNo: `#PM-${String(m.orderNumber).padStart(4, '0')}`,
                kind: 'MAINTENANCE',
                direction: 'INPUT',
                partyName: m.vendorName || `صيانة ${m.assetName}`,
                branchName: m.branch?.name || '-',
                date: (m.completedAt || new Date()).toISOString(),
                taxableBase: c.base,
                vatAmount: c.vat,
                grossTotal: c.gross,
                zatcaReady: true
            })
        }

        register.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

        return NextResponse.json({
            generatedAt: new Date().toISOString(),
            period,
            vatRate,
            taxMode,
            tenant,
            branches,
            vatReturn: {
                salesCount: sales.length,
                returnsCount: saleReturns.length,
                purchasesCount: purchases.length,
                maintenanceCount: maintOrders.length,
                grossSalesTotal: Math.round(grossSalesTotal),
                returnsTotal: Math.round(returnsTotal),
                netOutputBase,
                netOutputVat,
                purchasesBase: purchasesCalc.base,
                purchasesVat: purchasesCalc.vat,
                maintenanceBase: maintCalc.base,
                maintenanceVat: maintCalc.vat,
                totalInputBase,
                totalInputVat,
                netVatDue,
                position: netVatDue >= 0 ? 'PAYABLE' : 'REFUNDABLE'
            },
            zakat: {
                currentAssets: Math.round(currentAssets),
                currentLiabilities: Math.round(currentLiabilities),
                workingCapitalBase,
                zakatRatePct: 2.5,
                estimatedZakat,
                netProfit,
                hasTaxNumber: Boolean(tenant?.taxNumber)
            },
            register: register.slice(0, 120)
        })
    } catch (error) {
        console.error('GET /api/tax/return error:', error)
        return NextResponse.json({ error: 'تعذر احتساب الإقرار الضريبي' }, { status: 500 })
    }
}
