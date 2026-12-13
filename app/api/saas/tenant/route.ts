export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import {
    BRAND_THEMES,
    CURRENCY_PRESETS,
    INDUSTRY_PRESETS,
    MODULE_CATALOG,
    parseTenantModules,
    SAAS_PLANS,
    serializeTenantPublic
} from '@/lib/tenant'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const [branchCount, userCount, salesCount, branches] = await Promise.all([
            prisma.branch.count({ where: { tenantId: auth.tenantId } }),
            prisma.user.count({ where: { tenantId: auth.tenantId, role: { not: 'SUPER_ADMIN' } } }),
            prisma.sale.count({ where: { branchId: { in: auth.tenantBranchIds } } }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } })
        ])

        return NextResponse.json({
            tenant: auth.tenant,
            usage: { branchCount, userCount, salesCount },
            branches,
            catalog: {
                plans: Object.values(SAAS_PLANS),
                industries: Object.values(INDUSTRY_PRESETS),
                currencies: CURRENCY_PRESETS,
                themes: BRAND_THEMES,
                modules: MODULE_CATALOG
            }
        })
    } catch (error) {
        console.error('Error fetching tenant config:', error)
        return NextResponse.json({ error: 'تعذر تحميل إعدادات المنشأة' }, { status: 500 })
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'صلاحية مدير المنشأة مطلوبة لتعديل الهوية والتخصيص' }, { status: 403 })
        }
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const body = await request.json()
        const updateData: any = {}

        if (typeof body.name === 'string' && body.name.trim()) {
            updateData.name = body.name.trim()
        }
        if (body.tagline !== undefined) {
            updateData.tagline = body.tagline ? String(body.tagline).trim() : null
        }
        if (body.phone !== undefined) {
            updateData.phone = body.phone ? String(body.phone).trim() : null
        }
        if (body.address !== undefined) {
            updateData.address = body.address ? String(body.address).trim() : null
        }
        if (body.taxNumber !== undefined) {
            updateData.taxNumber = body.taxNumber ? String(body.taxNumber).trim() : null
        }
        if (body.invoiceFooter !== undefined) {
            updateData.invoiceFooter = body.invoiceFooter ? String(body.invoiceFooter).trim() : null
        }
        if (typeof body.primaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.primaryColor.trim())) {
            updateData.primaryColor = body.primaryColor.trim()
        }
        if (body.logoUrl !== undefined) {
            if (body.logoUrl === null || body.logoUrl === '') {
                updateData.logoUrl = null
            } else if (typeof body.logoUrl === 'string') {
                if (body.logoUrl.length > 350000) {
                    return NextResponse.json(
                        { error: 'حجم الشعار يتجاوز الحد المسموح (350 كيلوبايت) — يرجى استخدام صورة أصغر' },
                        { status: 400 }
                    )
                }
                updateData.logoUrl = body.logoUrl.trim()
            }
        }
        if (body.industryType && body.industryType in INDUSTRY_PRESETS) {
            updateData.industryType = body.industryType
        }
        if (typeof body.baseCurrency === 'string' && body.baseCurrency.trim()) {
            const code = body.baseCurrency.trim().toUpperCase()
            const preset = CURRENCY_PRESETS.find(c => c.code === code)
            updateData.baseCurrency = code
            updateData.baseCurrencySymbol =
                (typeof body.baseCurrencySymbol === 'string' && body.baseCurrencySymbol.trim()) ||
                preset?.symbol ||
                code
        }
        if (Array.isArray(body.enabledCurrencies)) {
            const base = updateData.baseCurrency || auth.tenant.baseCurrency
            const cleaned = Array.from(new Set([base, ...body.enabledCurrencies.map((c: any) => String(c).toUpperCase())]))
            updateData.enabledCurrencies = JSON.stringify(cleaned)
        }
        if (body.enabledModules && typeof body.enabledModules === 'object') {
            // Respect current plan entitlements when saving module toggles
            const safeModules = parseTenantModules(body.enabledModules, auth.tenant.plan)
            updateData.enabledModules = JSON.stringify(safeModules)
        }

        const updated = await prisma.$transaction(async tx => {
            const t = await tx.tenant.update({
                where: { id: auth.tenantId },
                data: updateData
            })

            // Sync core branding fields onto all branch Settings of this tenant
            const settingSync: any = {}
            if (updateData.name !== undefined) settingSync.companyName = updateData.name
            if (updateData.phone !== undefined) settingSync.phone = updateData.phone
            if (updateData.address !== undefined) settingSync.address = updateData.address
            if (updateData.logoUrl !== undefined) settingSync.logoUrl = updateData.logoUrl
            if (Object.keys(settingSync).length > 0) {
                await tx.setting.updateMany({
                    where: { branchId: { in: auth.tenantBranchIds } },
                    data: settingSync
                })
            }

            return t
        })

        await recordAuditLog({
            action: 'UPDATE_TENANT_BRANDING',
            severity: 'INFO',
            entityType: 'TENANT',
            entityId: auth.tenantId,
            summary: `تحديث هوية وتخصيص المنشأة (${updated.name}) بواسطة (${auth.displayName})`,
            auth
        })

        return NextResponse.json({
            success: true,
            tenant: serializeTenantPublic(updated)
        })
    } catch (error) {
        console.error('Error updating tenant branding:', error)
        return NextResponse.json({ error: 'تعذر حفظ تخصيص المنشأة' }, { status: 500 })
    }
}
