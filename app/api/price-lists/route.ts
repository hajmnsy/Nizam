export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

const DEFAULT_PRICE_LISTS = [
    {
        code: 'PL-VIP',
        name: 'قائمة كبار العملاء والمقاولين (VIP)',
        tierType: 'VIP_CONTRACT',
        discountPct: 5,
        minOrderQty: 10,
        isDefault: false,
        notes: 'خصم تجاري معتمد لشركات المقاولات الكبرى والمشاريع التعاقدية.'
    },
    {
        code: 'PL-WHOLE',
        name: 'قائمة تجار الجملة والموزعين',
        tierType: 'WHOLESALE',
        discountPct: 3,
        minOrderQty: 5,
        isDefault: false,
        notes: 'أسعار الجملة للطلبات المتكررة وتجار مواد البناء.'
    },
    {
        code: 'PL-RETAIL',
        name: 'قائمة التجزئة القياسية (الافتراضية)',
        tierType: 'RETAIL',
        discountPct: 0,
        minOrderQty: 1,
        isDefault: true,
        notes: 'الأسعار القياسية الرسمية لكتالوج الأصناف.'
    }
]

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const existingCount = await prisma.priceList.count({ where: { tenantId: auth.tenantId } })
        if (existingCount === 0) {
            for (const tpl of DEFAULT_PRICE_LISTS) {
                await prisma.priceList.upsert({
                    where: { tenantId_code: { tenantId: auth.tenantId, code: tpl.code } },
                    create: { tenantId: auth.tenantId, ...tpl },
                    update: {}
                })
            }
        }

        const [priceLists, products, customers] = await Promise.all([
            prisma.priceList.findMany({
                where: { tenantId: auth.tenantId },
                include: {
                    items: {
                        include: {
                            product: {
                                select: { id: true, sku: true, name: true, price: true, branch: { select: { name: true } } }
                            }
                        },
                        orderBy: { createdAt: 'desc' }
                    },
                    customers: {
                        select: { id: true, name: true, company: true, phone: true, creditLimit: true, creditHold: true },
                        orderBy: { name: 'asc' }
                    }
                },
                orderBy: [{ isDefault: 'desc' }, { discountPct: 'desc' }, { id: 'asc' }]
            }),
            prisma.product.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, sku: true, name: true, price: true, branch: { select: { name: true } } },
                orderBy: { name: 'asc' }
            }),
            prisma.customer.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true, company: true, phone: true, priceListId: true, creditHold: true },
                orderBy: { name: 'asc' }
            })
        ])

        const totalAssignedCustomers = priceLists.reduce((s, pl) => s + pl.customers.length, 0)
        const totalCustomItems = priceLists.reduce((s, pl) => s + pl.items.length, 0)
        const maxDiscountPct = priceLists.reduce((m, pl) => Math.max(m, pl.discountPct || 0), 0)

        return NextResponse.json({
            currencySymbol: auth.tenant.baseCurrencySymbol || 'ج.س',
            summary: {
                activeListsCount: priceLists.filter(p => p.isActive).length,
                totalListsCount: priceLists.length,
                totalAssignedCustomers,
                totalCustomItems,
                maxDiscountPct
            },
            priceLists,
            products,
            customers
        })
    } catch (error) {
        console.error('GET /api/price-lists error:', error)
        return NextResponse.json({ error: 'تعذر تحميل قوائم الأسعار' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const body = await request.json()
        const name = String(body.name || '').trim()
        const rawCode = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
        const code = rawCode || `PL-${Date.now().toString().slice(-4)}`
        const tierType = ['WHOLESALE', 'CONTRACTOR', 'RETAIL', 'VIP_CONTRACT'].includes(String(body.tierType || '').toUpperCase())
            ? String(body.tierType).toUpperCase()
            : 'WHOLESALE'
        const discountPct = Math.max(0, Math.min(50, parseFloat(String(body.discountPct || '0')) || 0))
        const minOrderQty = Math.max(1, parseInt(String(body.minOrderQty || '1'), 10) || 1)
        const notes = body.notes ? String(body.notes).trim().slice(0, 300) : null

        if (!name) return NextResponse.json({ error: 'يرجى إدخال اسم قائمة الأسعار' }, { status: 400 })

        const created = await prisma.priceList.create({
            data: {
                tenantId: auth.tenantId,
                code,
                name,
                tierType,
                discountPct,
                minOrderQty,
                notes
            },
            include: { items: true, customers: true }
        })

        await prisma.auditLog.create({
            data: {
                action: 'SD_PRICE_LIST_CREATED',
                severity: 'INFO',
                entityType: 'PriceList',
                entityId: String(created.id),
                summary: `إنشاء قائمة أسعار تجارية جديدة (${created.code} — ${created.name}) بنسبة خصم ${discountPct}%`,
                userId: auth.userId,
                username: auth.username,
                userRole: auth.role,
                branchId: auth.activeBranchId
            }
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error: any) {
        if (error?.code === 'P2002') {
            return NextResponse.json({ error: 'رمز قائمة الأسعار مستخدم مسبقاً في شركتك' }, { status: 409 })
        }
        console.error('POST /api/price-lists error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء قائمة الأسعار' }, { status: 500 })
    }
}
