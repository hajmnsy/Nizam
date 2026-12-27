export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext, isBranchInTenant } from '@/lib/auth'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const targetBranchId =
            branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10)) && isBranchInTenant(auth, parseInt(branchParam, 10))
                ? parseInt(branchParam, 10)
                : null

        const [rfqs, suppliers, products, setting] = await Promise.all([
            prisma.supplierRfq.findMany({
                where: {
                    tenantId: auth.tenantId,
                    ...(targetBranchId ? { branchId: targetBranchId } : {})
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    quotes: { orderBy: { totalLocal: 'asc' } }
                },
                orderBy: { createdAt: 'desc' },
                take: 150
            }),
            prisma.supplier.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true, company: true, phone: true },
                orderBy: { name: 'asc' }
            }),
            prisma.product.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, sku: true, name: true, quantity: true, branchId: true, branch: { select: { name: true } } },
                orderBy: { name: 'asc' }
            }),
            prisma.setting.findFirst({
                where: { branchId: auth.activeBranchId },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
        ])

        let totalQuotesReceived = 0
        let estimatedSavingsLocal = 0
        for (const r of rfqs) {
            totalQuotesReceived += r.quotes.length
            if (r.quotes.length >= 2) {
                const maxQ = Math.max(...r.quotes.map(q => q.totalLocal || 0))
                const bestQ = r.quotes.find(q => q.isWinner)?.totalLocal ?? Math.min(...r.quotes.map(q => q.totalLocal || 0))
                if (maxQ > bestQ) estimatedSavingsLocal += maxQ - bestQ
            }
        }

        const summary = {
            totalRfqs: rfqs.length,
            openCount: rfqs.filter(r => r.status === 'OPEN').length,
            awardedCount: rfqs.filter(r => r.status === 'AWARDED').length,
            totalQuotesReceived,
            estimatedSavingsLocal: Math.round(estimatedSavingsLocal)
        }

        return NextResponse.json({
            rfqs,
            suppliers,
            products,
            rates: {
                usd: setting?.exchangeRate || 1,
                aed: setting?.aedExchangeRate || 1
            },
            summary
        })
    } catch (error) {
        console.error('GET /api/rfq error:', error)
        return NextResponse.json({ error: 'تعذر تحميل طلبات عروض الأسعار' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const title = String(body.title || '').trim()
        const quantity = Math.max(1, parseInt(String(body.quantity || '1'), 10) || 1)
        const productId = body.productId ? parseInt(String(body.productId), 10) || null : null

        let productName = String(body.productName || '').trim()
        let branchId = auth.activeBranchId

        if (productId) {
            const prod = await prisma.product.findFirst({
                where: { id: productId, branchId: { in: auth.tenantBranchIds } }
            })
            if (prod) {
                if (!productName) productName = prod.name
                branchId = prod.branchId
            }
        }

        if (!title) return NextResponse.json({ error: 'يرجى إدخال عنوان طلب عرض السعر' }, { status: 400 })
        if (!productName) return NextResponse.json({ error: 'يرجى اختيار الصنف أو كتابة اسمه' }, { status: 400 })

        const maxNum = await prisma.supplierRfq.aggregate({
            where: { tenantId: auth.tenantId },
            _max: { rfqNumber: true }
        })
        const nextNum = (maxNum._max.rfqNumber || 0) + 1

        const created = await prisma.supplierRfq.create({
            data: {
                tenantId: auth.tenantId,
                branchId,
                rfqNumber: nextNum,
                title,
                productId,
                productName,
                quantity,
                unitLabel: body.unitLabel ? String(body.unitLabel).trim() : 'طن / وحدة',
                targetBudget: Math.max(0, parseFloat(String(body.targetBudget || '0')) || 0),
                currency: String(body.currency || 'SDG').toUpperCase(),
                deadline: body.deadline ? new Date(body.deadline) : null,
                status: 'OPEN',
                notes: body.notes ? String(body.notes).trim() : null,
                createdById: auth.userId,
                createdByName: auth.displayName
            },
            include: {
                branch: { select: { id: true, name: true } },
                quotes: true
            }
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        console.error('POST /api/rfq error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء طلب عرض السعر' }, { status: 500 })
    }
}
