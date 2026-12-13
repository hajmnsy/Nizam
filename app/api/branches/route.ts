import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { INDUSTRY_PRESETS } from '@/lib/tenant'

export const dynamic = 'force-dynamic'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const branches = await prisma.branch.findMany({
            where: { tenantId: auth.tenantId },
            orderBy: { id: 'asc' }
        })
        return NextResponse.json(branches)
    } catch (error) {
        console.error('Error fetching branches:', error)
        return NextResponse.json({ error: 'Failed to fetch branches' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة لإضافة فرع جديد' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const { name, code, address, phone } = await request.json()
        if (!name || !String(name).trim()) {
            return NextResponse.json({ error: 'اسم الفرع مطلوب' }, { status: 400 })
        }

        // Enforce SaaS Plan branch limit
        const currentCount = await prisma.branch.count({ where: { tenantId: auth.tenantId } })
        if (!auth.isSuperAdmin && currentCount >= auth.tenant.maxBranches) {
            return NextResponse.json(
                {
                    error: `وصلت للحد الأقصى لعدد الفروع في باقتك الحالية (${auth.tenant.maxBranches} فروع). يرجى ترقية الباقة من صفحة الاشتراك لإضافة المزيد.`,
                    code: 'PLAN_BRANCH_LIMIT'
                },
                { status: 403 }
            )
        }

        const cleanName = String(name).trim()
        const cleanCode = (
            code ? String(code).trim() : `BR${currentCount + 1}_${Date.now().toString(36).slice(-3)}`
        )
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '')
            .slice(0, 20) || `BR${currentCount + 1}`

        const existing = await prisma.branch.findFirst({
            where: {
                tenantId: auth.tenantId,
                OR: [{ name: cleanName }, { code: cleanCode }]
            }
        })
        if (existing) {
            return NextResponse.json({ error: 'اسم الفرع أو الرمز مستخدم مسبقاً داخل منشأتك' }, { status: 400 })
        }

        const refSetting = await prisma.setting.findUnique({
            where: { branchId: auth.activeBranchId }
        })

        const branch = await prisma.branch.create({
            data: {
                tenantId: auth.tenantId,
                name: cleanName,
                code: cleanCode,
                address: address?.trim() || null,
                phone: phone?.trim() || auth.tenant.phone || null
            }
        })

        await prisma.setting.create({
            data: {
                id: `branch_${branch.id}`,
                companyName: auth.tenant.name,
                vatRate: refSetting?.vatRate || 0,
                exchangeRate: refSetting?.exchangeRate || 0,
                aedExchangeRate: refSetting?.aedExchangeRate || 0,
                address: address?.trim() || auth.tenant.address || null,
                phone: phone?.trim() || auth.tenant.phone || null,
                logoUrl: auth.tenant.logoUrl || null,
                branchId: branch.id
            }
        })

        // Copy categories from active branch strictly inside this tenant, or use industry defaults
        const tenantCategories = await prisma.category.findMany({
            where: { branchId: auth.activeBranchId }
        })
        if (tenantCategories.length > 0) {
            await prisma.category.createMany({
                data: tenantCategories.map(cat => ({
                    name: cat.name,
                    sellingPricePerTonUSD: cat.sellingPricePerTonUSD || 0,
                    branchId: branch.id
                }))
            })
        } else {
            const preset = INDUSTRY_PRESETS[auth.tenant.industryType] || INDUSTRY_PRESETS.GENERAL
            await prisma.category.createMany({
                data: preset.defaultCategories.map(catName => ({
                    name: catName,
                    sellingPricePerTonUSD: 0,
                    branchId: branch.id
                }))
            })
        }

        return NextResponse.json(branch, { status: 201 })
    } catch (error) {
        console.error('Error creating branch:', error)
        return NextResponse.json({ error: 'فشل إنشاء الفرع الجديد' }, { status: 500 })
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const { id, name, address, phone } = await request.json()
        const branchId = parseInt(String(id), 10)
        if (isNaN(branchId) || !auth.tenantBranchIds.includes(branchId)) {
            return NextResponse.json({ error: 'الفرع غير موجود داخل منشأتك' }, { status: 404 })
        }
        if (!name || !String(name).trim()) {
            return NextResponse.json({ error: 'اسم الفرع مطلوب' }, { status: 400 })
        }

        const updated = await prisma.branch.update({
            where: { id: branchId },
            data: {
                name: String(name).trim(),
                address: address !== undefined ? address?.trim() || null : undefined,
                phone: phone !== undefined ? phone?.trim() || null : undefined
            }
        })
        return NextResponse.json(updated)
    } catch (error) {
        console.error('Error updating branch:', error)
        return NextResponse.json({ error: 'تعذر تحديث بيانات الفرع' }, { status: 500 })
    }
}
