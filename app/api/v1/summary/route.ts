export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'

export async function GET(request: Request) {
    try {
        const headerKey = request.headers.get('x-api-key') || ''
        const authHeader = request.headers.get('authorization') || ''
        const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
        const rawKey = (headerKey || bearerKey).trim()

        if (!rawKey || !rawKey.startsWith('mz_live_')) {
            return NextResponse.json(
                { error: 'Missing or invalid API key. Pass X-API-Key: mz_live_...' },
                { status: 401 }
            )
        }

        const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex')
        const apiKey = await prisma.tenantApiKey.findUnique({
            where: { keyHash },
            include: {
                tenant: {
                    select: {
                        id: true,
                        slug: true,
                        name: true,
                        baseCurrency: true,
                        baseCurrencySymbol: true,
                        plan: true,
                        isActive: true,
                        branches: { select: { id: true, name: true, code: true } }
                    }
                }
            }
        })

        if (!apiKey || !apiKey.isActive || !apiKey.tenant?.isActive) {
            return NextResponse.json({ error: 'API key is revoked or tenant inactive' }, { status: 403 })
        }

        const tenantId = apiKey.tenantId
        const branchIds = apiKey.tenant.branches.map(b => b.id)

        const [
            salesAgg,
            productsCount,
            lowStockRows,
            assetsAgg,
            openPipelineAgg,
            openRfqsCount,
            journalsCount,
            activeEmployeesCount,
            qcRows,
            pmOpenCount,
            pmCostAgg,
            psAgg
        ] = await Promise.all([
            prisma.sale.aggregate({
                where: { branchId: { in: branchIds }, status: { not: 'QUOTATION' } },
                _count: { id: true },
                _sum: { total: true, paidAmount: true, remainingAmount: true }
            }),
            prisma.product.count({ where: { branchId: { in: branchIds } } }),
            prisma.product.findMany({
                where: { branchId: { in: branchIds }, minStock: { gt: 0 } },
                select: { quantity: true, minStock: true }
            }),
            prisma.fixedAsset.aggregate({
                where: { tenantId, status: { not: 'DISPOSED' } },
                _count: { id: true },
                _sum: { purchaseCost: true, accumulatedDepreciation: true, netBookValue: true }
            }),
            prisma.crmLead.aggregate({
                where: { tenantId, stage: { notIn: ['WON', 'LOST'] } },
                _count: { id: true },
                _sum: { expectedValue: true }
            }),
            prisma.supplierRfq.count({ where: { tenantId, status: 'OPEN' } }),
            prisma.journalEntry.count({ where: { tenantId, status: 'POSTED' } }),
            prisma.employee.count({ where: { branchId: { in: branchIds }, isActive: true } }),
            prisma.qualityInspection.findMany({ where: { tenantId }, select: { decision: true } }),
            prisma.maintenanceOrder.count({ where: { tenantId, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } }),
            prisma.maintenanceOrder.aggregate({ where: { tenantId, status: 'COMPLETED' }, _sum: { totalCost: true } }),
            prisma.projectContract.aggregate({ where: { tenantId, status: 'ACTIVE' }, _count: { id: true }, _sum: { contractValue: true, collectedAmount: true } })
        ])

        await prisma.tenantApiKey.update({
            where: { id: apiKey.id },
            data: { requestCount: { increment: 1 }, lastUsedAt: new Date() }
        })

        const lowStockCount = lowStockRows.filter(p => p.quantity <= p.minStock).length
        const finalizedQc = qcRows.filter(q => q.decision !== 'PENDING')
        const passedQc = finalizedQc.filter(q => q.decision === 'PASSED' || q.decision === 'CONDITIONAL').length
        const qualityPassRatePct = finalizedQc.length > 0 ? Math.round((passedQc / finalizedQc.length) * 1000) / 10 : 100

        return NextResponse.json({
            apiVersion: 'v1',
            generatedAt: new Date().toISOString(),
            tenant: {
                id: apiKey.tenant.id,
                slug: apiKey.tenant.slug,
                name: apiKey.tenant.name,
                currency: apiKey.tenant.baseCurrency,
                currencySymbol: apiKey.tenant.baseCurrencySymbol,
                plan: apiKey.tenant.plan,
                branchesCount: branchIds.length
            },
            kpis: {
                salesCount: salesAgg._count.id || 0,
                totalSalesRevenue: Math.round(salesAgg._sum.total || 0),
                totalCollected: Math.round(salesAgg._sum.paidAmount || 0),
                totalReceivables: Math.round(salesAgg._sum.remainingAmount || 0),
                productsCount,
                lowStockCount,
                fixedAssetsCount: assetsAgg._count.id || 0,
                fixedAssetsNetBookValue: Math.round(assetsAgg._sum.netBookValue || 0),
                crmOpenDealsCount: openPipelineAgg._count.id || 0,
                crmOpenPipelineValue: Math.round(openPipelineAgg._sum.expectedValue || 0),
                openRfqsCount,
                glPostedJournalsCount: journalsCount,
                activeEmployeesCount,
                qualityPendingCount: qcRows.filter(q => q.decision === 'PENDING').length,
                qualityPassRatePct,
                maintenanceOpenCount: pmOpenCount,
                maintenanceTotalCost: Math.round(pmCostAgg._sum.totalCost || 0),
                activeContractsCount: psAgg._count.id || 0,
                activeContractsValue: Math.round(psAgg._sum.contractValue || 0),
                activeContractsCollected: Math.round(psAgg._sum.collectedAmount || 0)
            }
        })
    } catch (error) {
        console.error('GET /api/v1/summary error:', error)
        return NextResponse.json({ error: 'Internal API error' }, { status: 500 })
    }
}
