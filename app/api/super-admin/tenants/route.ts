export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext, hashPasswordSecure } from '@/lib/auth'
import {
    CURRENCY_PRESETS,
    INDUSTRY_PRESETS,
    IndustryKey,
    normalizePlanKey,
    SAAS_PLANS,
    sanitizeSlug,
    serializeTenantPublic
} from '@/lib/tenant'
import { ensureChartOfAccounts, formatArabicPeriodLabel, toPeriodKey } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'هذه الصلاحية مخصصة لمدير المنصة (Super Admin) فقط' }, { status: 403 })
        }

        const [tenants, payments, salesByBranch, employeesByBranch, journalsByTenant] = await Promise.all([
            prisma.tenant.findMany({
                include: {
                    branches: { select: { id: true, name: true, code: true }, orderBy: { id: 'asc' } },
                    _count: { select: { users: true, branches: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.subscriptionPayment.findMany({
                include: {
                    tenant: { select: { id: true, name: true, slug: true, plan: true, subscriptionStatus: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 100
            }),
            prisma.sale.groupBy({
                by: ['branchId'],
                _count: { id: true }
            }),
            prisma.employee.groupBy({
                by: ['branchId'],
                _count: { id: true }
            }),
            prisma.journalEntry.groupBy({
                by: ['tenantId'],
                where: { status: 'POSTED' },
                _count: { id: true }
            })
        ])

        const branchSaleCount = new Map<number, number>()
        for (const row of salesByBranch) {
            branchSaleCount.set(row.branchId, row._count.id)
        }
        const branchEmpCount = new Map<number, number>()
        for (const row of employeesByBranch) {
            branchEmpCount.set(row.branchId, row._count.id)
        }
        const tenantJournalCount = new Map<number, number>()
        for (const row of journalsByTenant) {
            tenantJournalCount.set(row.tenantId, row._count.id)
        }

        const enrichedTenants = tenants.map(t => {
            const pub = serializeTenantPublic(t)
            const totalSalesCount = t.branches.reduce((sum, b) => sum + (branchSaleCount.get(b.id) || 0), 0)
            const employeesCount = t.branches.reduce((sum, b) => sum + (branchEmpCount.get(b.id) || 0), 0)
            const journalsCount = tenantJournalCount.get(t.id) || 0
            return {
                ...pub,
                ownerName: t.ownerName,
                ownerPhone: t.ownerPhone,
                ownerEmail: t.ownerEmail,
                isActive: t.isActive,
                createdAt: t.createdAt,
                trialEndsAt: t.trialEndsAt,
                subscriptionEndsAt: t.subscriptionEndsAt,
                branches: t.branches,
                branchesCount: t._count.branches,
                usersCount: t._count.users,
                totalSalesCount,
                employeesCount,
                journalsCount
            }
        })

        let estimatedMRRUSD = 0
        for (const t of enrichedTenants) {
            if (t.effectiveStatus === 'ACTIVE' && t.plan !== 'TRIAL') {
                estimatedMRRUSD += SAAS_PLANS[t.plan].monthlyUSD
            }
        }

        const summary = {
            totalTenants: enrichedTenants.length,
            activePaidCount: enrichedTenants.filter(t => t.effectiveStatus === 'ACTIVE').length,
            trialCount: enrichedTenants.filter(t => t.effectiveStatus === 'TRIAL').length,
            readOnlyCount: enrichedTenants.filter(t => t.effectiveStatus === 'READ_ONLY').length,
            suspendedCount: enrichedTenants.filter(t => t.effectiveStatus === 'SUSPENDED').length,
            pendingPaymentsCount: payments.filter(p => p.status === 'PENDING').length,
            estimatedMRRUSD
        }

        return NextResponse.json({
            summary,
            tenants: enrichedTenants,
            payments,
            activeTenantId: auth.tenantId
        })
    } catch (error) {
        console.error('Super admin fetch error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات لوحة السوبر أدمن' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'صلاحية Super Admin مطلوبة' }, { status: 403 })
        }

        const body = await request.json()
        const companyName = String(body.companyName || '').trim()
        const username = String(body.username || '').trim()
        const password = String(body.password || '')

        if (!companyName || !username || !password) {
            return NextResponse.json({ error: 'اسم المنشأة واسم المستخدم وكلمة المرور مطلوبة' }, { status: 400 })
        }

        const existingUser = await prisma.user.findUnique({ where: { username } })
        if (existingUser) {
            return NextResponse.json({ error: 'اسم المستخدم مستخدم مسبقاً' }, { status: 409 })
        }

        const planKey = normalizePlanKey(body.plan || 'BUSINESS')
        const planCfg = SAAS_PLANS[planKey]
        const industryKey: IndustryKey =
            body.industryType && body.industryType in INDUSTRY_PRESETS
                ? (body.industryType as IndustryKey)
                : 'STEEL_FACTORY'
        const preset = INDUSTRY_PRESETS[industryKey]
        const currencyPreset =
            CURRENCY_PRESETS.find(c => c.code === String(body.baseCurrency || 'SDG').toUpperCase()) ||
            CURRENCY_PRESETS[0]

        const durationDays = Math.max(1, parseInt(String(body.durationDays || (planKey === 'TRIAL' ? 14 : 30)), 10) || 30)
        const endsAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000)
        const hashedPassword = await hashPasswordSecure(password)

        const created = await prisma.$transaction(async tx => {
            const tenant = await tx.tenant.create({
                data: {
                    slug: sanitizeSlug(body.slug || companyName),
                    name: companyName,
                    tagline: preset.labelAr,
                    primaryColor: /^#[0-9a-fA-F]{6}$/.test(String(body.primaryColor || ''))
                        ? String(body.primaryColor)
                        : '#0f172a',
                    phone: body.phone?.trim() || null,
                    address: body.address?.trim() || null,
                    industryType: industryKey,
                    baseCurrency: currencyPreset.code,
                    baseCurrencySymbol: currencyPreset.symbol,
                    enabledCurrencies: JSON.stringify(Array.from(new Set([currencyPreset.code, 'USD', 'AED']))),
                    enabledModules: JSON.stringify(planCfg.entitledModules),
                    plan: planKey,
                    subscriptionStatus: planKey === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
                    trialEndsAt: planKey === 'TRIAL' ? endsAt : null,
                    subscriptionEndsAt: planKey === 'TRIAL' ? null : endsAt,
                    maxBranches: parseInt(String(body.maxBranches || planCfg.maxBranches), 10) || planCfg.maxBranches,
                    maxUsers: parseInt(String(body.maxUsers || planCfg.maxUsers), 10) || planCfg.maxUsers,
                    ownerName: body.ownerName?.trim() || username,
                    ownerPhone: body.phone?.trim() || null,
                    ownerEmail: body.email?.trim() || null
                }
            })

            const branch = await tx.branch.create({
                data: {
                    tenantId: tenant.id,
                    name: body.mainBranchName?.trim() || 'الفرع الرئيسي',
                    code: 'MAIN',
                    phone: body.phone?.trim() || null,
                    address: body.address?.trim() || null
                }
            })

            await tx.setting.create({
                data: {
                    id: `branch_${branch.id}`,
                    branchId: branch.id,
                    companyName,
                    phone: body.phone?.trim() || null,
                    address: body.address?.trim() || null,
                    exchangeRate: currencyPreset.code === 'SDG' ? 3000 : 1,
                    aedExchangeRate: currencyPreset.code === 'SDG' ? 815 : 1
                }
            })

            await tx.category.createMany({
                data: preset.defaultCategories.map(c => ({
                    name: c,
                    sellingPricePerTonUSD: 0,
                    branchId: branch.id
                }))
            })

            const adminUser = await tx.user.create({
                data: {
                    username,
                    fullName: body.ownerName?.trim() || `مدير ${companyName}`,
                    password: hashedPassword,
                    role: 'ADMIN',
                    tenantId: tenant.id,
                    branchId: branch.id
                }
            })

            return { tenant, branch, adminUser }
        })

        // Auto-provision SAP FI/CO Chart of Accounts (28 accounts) & current open Fiscal Period
        try {
            await ensureChartOfAccounts(created.tenant.id)
            const currentPeriodKey = toPeriodKey(new Date())
            await prisma.fiscalPeriod.upsert({
                where: { tenantId_periodKey: { tenantId: created.tenant.id, periodKey: currentPeriodKey } },
                create: {
                    tenantId: created.tenant.id,
                    periodKey: currentPeriodKey,
                    label: formatArabicPeriodLabel(currentPeriodKey),
                    status: 'OPEN'
                },
                update: {}
            })
        } catch (coaErr) {
            console.error('Super admin CoA auto-provision warning:', coaErr)
        }

        return NextResponse.json(
            {
                success: true,
                tenant: serializeTenantPublic(created.tenant),
                adminUsername: created.adminUser.username
            },
            { status: 201 }
        )
    } catch (error: any) {
        console.error('Super admin create tenant error:', error)
        return NextResponse.json({ error: error?.message || 'فشل إنشاء حساب المنشأة' }, { status: 500 })
    }
}
