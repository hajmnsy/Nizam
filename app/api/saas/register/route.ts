export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { hashPasswordSecure } from '@/lib/auth'
import {
    CURRENCY_PRESETS,
    INDUSTRY_PRESETS,
    IndustryKey,
    SAAS_PLANS,
    sanitizeSlug,
    serializeTenantPublic
} from '@/lib/tenant'
import {
    createBalancedJournalEntry,
    ensureChartOfAccounts,
    formatArabicPeriodLabel,
    postSaleJournal,
    toPeriodKey
} from '@/lib/accounting'

const CURRENCY_FX_DEFAULTS: Record<string, { usd: number; aed: number }> = {
    SDG: { usd: 3000, aed: 815 },
    EGP: { usd: 50, aed: 13.6 },
    SAR: { usd: 3.75, aed: 1.02 },
    AED: { usd: 3.67, aed: 1 },
    QAR: { usd: 3.64, aed: 0.99 },
    USD: { usd: 1, aed: 0.272 }
}

const STARTER_PRODUCTS_BY_INDUSTRY: Record<
    IndustryKey,
    Array<{
        sku: string
        name: string
        type: string
        weightPerUnit: number
        unitCostUSD: number
        sellingPriceUSD: number
        quantity: number
        minStock: number
    }>
> = {
    STEEL_FACTORY: [
        { sku: 'STL-12', name: 'سيخ تسليح 12 مم — 12 متر', type: 'حديد تسليح', weightPerUnit: 0.01066, unitCostUSD: 8.2, sellingPriceUSD: 10.5, quantity: 250, minStock: 50 },
        { sku: 'PIP-44', name: 'ماسورة مربعة 4×4 سم — سماكة 1.5 مم', type: 'مواسير', weightPerUnit: 0.011, unitCostUSD: 9.5, sellingPriceUSD: 12.2, quantity: 180, minStock: 40 },
        { sku: 'ZNC-35', name: 'لوح زنك أمريكي 0.35 مم — 6 متر', type: 'صاج وألواح', weightPerUnit: 0.0085, unitCostUSD: 11.0, sellingPriceUSD: 14.0, quantity: 140, minStock: 30 }
    ],
    BUILDING_MATERIALS: [
        { sku: 'CEM-50', name: 'أسمنت بورتلاندي مقاوم — 50 كجم', type: 'أسمنت', weightPerUnit: 0.05, unitCostUSD: 6.2, sellingPriceUSD: 7.8, quantity: 300, minStock: 60 },
        { sku: 'CER-60', name: 'سيراميك أرضيات 60×60 سم — كرتون', type: 'سيراميك', weightPerUnit: 0.024, unitCostUSD: 12.0, sellingPriceUSD: 15.5, quantity: 160, minStock: 35 },
        { sku: 'BRK-1K', name: 'طوب حراري ممتاز — وحدة 100 طوبة', type: 'طوب', weightPerUnit: 0.2, unitCostUSD: 18.0, sellingPriceUSD: 23.0, quantity: 90, minStock: 20 }
    ],
    CROPS_CEMENT: [
        { sku: 'SES-01', name: 'سمسم أبيض القضارف — قنطار', type: 'محاصيل', weightPerUnit: 0.045, unitCostUSD: 52.0, sellingPriceUSD: 64.0, quantity: 120, minStock: 25 },
        { sku: 'PNT-50', name: 'فول سوداني مقشور — جوال 50 كجم', type: 'محاصيل', weightPerUnit: 0.05, unitCostUSD: 44.0, sellingPriceUSD: 55.0, quantity: 150, minStock: 30 },
        { sku: 'SRG-100', name: 'ذرة رفيعة (فتريتة) — جوال 100 كجم', type: 'غلال', weightPerUnit: 0.1, unitCostUSD: 32.0, sellingPriceUSD: 40.0, quantity: 200, minStock: 40 }
    ],
    WHOLESALE: [
        { sku: 'SUG-50', name: 'سكر أبيض فاخر — جوال 50 كجم', type: 'غذائية', weightPerUnit: 0.05, unitCostUSD: 34.0, sellingPriceUSD: 41.0, quantity: 220, minStock: 45 },
        { sku: 'OIL-18', name: 'زيت طعام نقي — جركانة 18 لتر', type: 'زيوت', weightPerUnit: 0.018, unitCostUSD: 22.0, sellingPriceUSD: 27.5, quantity: 170, minStock: 35 },
        { sku: 'FLR-25', name: 'دقيق قمح ممتاز — جوال 25 كجم', type: 'مخبوزات', weightPerUnit: 0.025, unitCostUSD: 16.0, sellingPriceUSD: 20.0, quantity: 240, minStock: 50 }
    ],
    GENERAL: [
        { sku: 'PRD-01', name: 'صنف رئيسي ممتاز — عبوة قياسية', type: 'رئيسي', weightPerUnit: 0.01, unitCostUSD: 15.0, sellingPriceUSD: 20.0, quantity: 150, minStock: 25 },
        { sku: 'PRD-02', name: 'صنف تجاري متوسط — عبوة توفير', type: 'تجاري', weightPerUnit: 0.01, unitCostUSD: 9.0, sellingPriceUSD: 12.5, quantity: 200, minStock: 30 },
        { sku: 'PRD-03', name: 'ملحقات وتجهيزات مساندة', type: 'ملحقات', weightPerUnit: 0.005, unitCostUSD: 5.0, sellingPriceUSD: 7.5, quantity: 120, minStock: 20 }
    ]
}

export async function POST(request: Request) {
    try {
        const body = await request.json()
        const companyName = String(body.companyName || '').trim()
        const ownerName = String(body.ownerName || '').trim()
        const ownerPhone = String(body.phone || body.ownerPhone || '').trim() || null
        const ownerEmail = String(body.email || body.ownerEmail || '').trim() || null
        const username = String(body.username || '').trim()
        const password = String(body.password || '')

        if (!companyName || companyName.length < 2) {
            return NextResponse.json({ error: 'يرجى إدخال اسم المنشأة أو النشاط التجاري' }, { status: 400 })
        }
        if (!username || username.length < 3) {
            return NextResponse.json({ error: 'يرجى إدخال اسم مستخدم صالح (3 أحرف على الأقل)' }, { status: 400 })
        }
        if (!password || password.length < 6) {
            return NextResponse.json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' }, { status: 400 })
        }

        const existingUser = await prisma.user.findUnique({ where: { username } })
        if (existingUser) {
            return NextResponse.json(
                { error: 'اسم المستخدم مسجل مسبقاً — يرجى اختيار اسم مستخدم آخر' },
                { status: 409 }
            )
        }

        const industryKey: IndustryKey =
            body.industryType && body.industryType in INDUSTRY_PRESETS
                ? (body.industryType as IndustryKey)
                : 'STEEL_FACTORY'
        const preset = INDUSTRY_PRESETS[industryKey]

        const requestedCurrency = String(body.baseCurrency || 'SDG').toUpperCase()
        const currencyPreset =
            CURRENCY_PRESETS.find(c => c.code === requestedCurrency) || CURRENCY_PRESETS[0]

        const primaryColor = /^#[0-9a-fA-F]{6}$/.test(String(body.primaryColor || ''))
            ? String(body.primaryColor)
            : '#0f172a'

        let logoUrl: string | null = null
        if (typeof body.logoUrl === 'string' && body.logoUrl.trim()) {
            if (body.logoUrl.length > 350000) {
                return NextResponse.json({ error: 'حجم الشعار كبير جداً — يرجى اختيار صورة أصغر' }, { status: 400 })
            }
            logoUrl = body.logoUrl.trim()
        }

        const rawBranches: string[] = Array.isArray(body.branchNames)
            ? body.branchNames.map((b: any) => String(b || '').trim()).filter(Boolean).slice(0, 3)
            : []
        const finalBranchNames = rawBranches.length > 0 ? rawBranches : ['الفرع 1']

        const hashedPassword = await hashPasswordSecure(password)
        const trialPlan = SAAS_PLANS.TRIAL
        const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
        const slug = sanitizeSlug(body.slug || companyName)
        const sessionToken = crypto.randomBytes(32).toString('hex')
        const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

        const enabledCurrencies = Array.from(new Set([currencyPreset.code, 'USD', 'AED']))
        const fxDefaults = CURRENCY_FX_DEFAULTS[currencyPreset.code] || { usd: 1, aed: 1 }
        const seedStarterData = body.seedStarterData !== false

        const result = await prisma.$transaction(async tx => {
            const tenant = await tx.tenant.create({
                data: {
                    slug,
                    name: companyName,
                    tagline: body.tagline ? String(body.tagline).trim() : preset.labelAr,
                    logoUrl,
                    primaryColor,
                    phone: ownerPhone,
                    address: body.address ? String(body.address).trim() : null,
                    invoiceFooter: 'شكراً لتعاملكم معنا',
                    industryType: industryKey,
                    baseCurrency: currencyPreset.code,
                    baseCurrencySymbol: currencyPreset.symbol,
                    enabledCurrencies: JSON.stringify(enabledCurrencies),
                    enabledModules: JSON.stringify(preset.defaultModules),
                    plan: 'TRIAL',
                    subscriptionStatus: 'TRIAL',
                    trialEndsAt,
                    maxBranches: trialPlan.maxBranches,
                    maxUsers: trialPlan.maxUsers,
                    ownerName: ownerName || username,
                    ownerPhone,
                    ownerEmail
                }
            })

            const createdBranches = []
            for (let i = 0; i < finalBranchNames.length; i++) {
                const bName = finalBranchNames[i]
                const branch = await tx.branch.create({
                    data: {
                        tenantId: tenant.id,
                        name: bName,
                        code: i === 0 ? 'MAIN' : `BR${i + 1}`,
                        phone: ownerPhone,
                        address: body.address ? String(body.address).trim() : null
                    }
                })
                createdBranches.push(branch)

                await tx.setting.create({
                    data: {
                        id: `branch_${branch.id}`,
                        branchId: branch.id,
                        companyName,
                        phone: ownerPhone,
                        address: body.address ? String(body.address).trim() : null,
                        logoUrl,
                        exchangeRate: fxDefaults.usd,
                        aedExchangeRate: fxDefaults.aed
                    }
                })

                await tx.category.createMany({
                    data: preset.defaultCategories.map(catName => ({
                        name: catName,
                        sellingPricePerTonUSD: 0,
                        branchId: branch.id
                    }))
                })
            }

            const firstBranch = createdBranches[0]
            const adminUser = await tx.user.create({
                data: {
                    username,
                    fullName: ownerName || `مدير ${companyName}`,
                    password: hashedPassword,
                    role: 'ADMIN',
                    tenantId: tenant.id,
                    branchId: firstBranch.id
                }
            })

            await tx.session.create({
                data: {
                    token: sessionToken,
                    userId: adminUser.id,
                    expiresAt: sessionExpiresAt
                }
            })

            await tx.notification.create({
                data: {
                    title: `🎉 مرحباً بكم في نظام (${companyName})`,
                    message: `تم تفعيل الفترة التجريبية المجانية لمدة 14 يوماً مع شجرة الحسابات (28 حساباً) وكامل وحدات FI/CO و HCM و FD32. يمكنك تخصيص الشعار والألوان من الإعدادات في أي وقت.`,
                    type: 'SUCCESS',
                    branchId: firstBranch.id
                }
            })

            return { tenant, firstBranch, adminUser, createdBranches }
        })

        // Auto-provision SAP FI/CO Chart of Accounts (28 GL accounts) + Current Open Fiscal Period
        let starterSeeded = false
        try {
            const tenantId = result.tenant.id
            const branchId = result.firstBranch.id
            await ensureChartOfAccounts(tenantId)
            // Sync GL bank account names (1121..1123) to match the new tenant's actual branch names
            const slotCodes = ['1121', '1122', '1123']
            for (let i = 0; i < Math.min(result.createdBranches.length, slotCodes.length); i++) {
                const br = result.createdBranches[i]
                const bLabel = br.name.startsWith('بنك') ? br.name : `بنك ${br.name}`
                await prisma.glAccount.updateMany({
                    where: { tenantId, code: slotCodes[i] },
                    data: { name: bLabel, bankKey: `BRANCH_${br.id}` }
                })
            }
            const currentPeriodKey = toPeriodKey(new Date())
            await prisma.fiscalPeriod.upsert({
                where: { tenantId_periodKey: { tenantId, periodKey: currentPeriodKey } },
                create: {
                    tenantId,
                    periodKey: currentPeriodKey,
                    label: formatArabicPeriodLabel(currentPeriodKey),
                    status: 'OPEN'
                },
                update: {}
            })

            if (seedStarterData) {
                const cats = await prisma.category.findMany({
                    where: { branchId },
                    orderBy: { id: 'asc' }
                })
                const primaryCatId = cats[0]?.id
                if (primaryCatId) {
                    const starterTemplates = STARTER_PRODUCTS_BY_INDUSTRY[industryKey] || STARTER_PRODUCTS_BY_INDUSTRY.GENERAL
                    const createdProducts = []
                    for (let i = 0; i < starterTemplates.length; i++) {
                        const tpl = starterTemplates[i]
                        const catId = cats[i % cats.length]?.id || primaryCatId
                        const priceLocal = Math.round(tpl.sellingPriceUSD * fxDefaults.usd * 100) / 100
                        const purchasePricePerTonUSD = tpl.weightPerUnit > 0 ? Math.round(tpl.unitCostUSD / tpl.weightPerUnit) : tpl.unitCostUSD
                        const prod = await prisma.product.create({
                            data: {
                                sku: tpl.sku,
                                name: tpl.name,
                                type: tpl.type,
                                weightPerUnit: tpl.weightPerUnit,
                                quantity: tpl.quantity,
                                minStock: tpl.minStock,
                                price: priceLocal,
                                purchasePriceUSD: purchasePricePerTonUSD,
                                transportCostUSD: 15,
                                categoryId: catId,
                                branchId
                            }
                        })
                        createdProducts.push({ prod, unitCostLocal: Math.round(tpl.unitCostUSD * fxDefaults.usd * 100) / 100 })
                    }

                    const starterCustomer = await prisma.customer.create({
                        data: {
                            name: 'عميل تجريبي — مبيعات فورية',
                            phone: ownerPhone || '0900000000',
                            company: 'شركة النجاح للتجارة والمقاولات',
                            creditLimit: Math.round(5000 * fxDefaults.usd),
                            notes: 'عميل افتراضي مُجهّز تلقائياً لتجربة المبيعات وكشف الحساب وسقف الائتمان',
                            branchId
                        }
                    })

                    await prisma.employee.create({
                        data: {
                            employeeCode: 'EMP-001',
                            name: ownerName || 'أحمد المشرف التجريبي',
                            jobTitle: 'مدير العمليات والمبيعات',
                            department: 'الإدارة والمبيعات',
                            phone: ownerPhone || null,
                            hireDate: new Date(),
                            contractType: 'FULL_TIME',
                            monthlySalaryUSD: 450,
                            housingAllowanceUSD: 50,
                            transportAllowanceUSD: 30,
                            monthlySalary: Math.round(450 * fxDefaults.usd),
                            annualLeaveQuota: 21,
                            isActive: true,
                            branchId
                        }
                    })

                    const openingInventoryVal = Math.round(
                        createdProducts.reduce((sum, item) => sum + item.prod.quantity * item.unitCostLocal, 0) * 100
                    ) / 100
                    const openingCashVal = Math.round(2500 * fxDefaults.usd * 100) / 100

                    if (openingInventoryVal > 0 && openingCashVal > 0) {
                        await createBalancedJournalEntry({
                            tenantId,
                            entryDate: new Date(),
                            sourceType: 'OPENING_BALANCE',
                            sourceId: tenantId,
                            sourceRef: 'OPEN-0001',
                            description: `قيد افتتاحي تلقائي — رأس مال ومخزون بداية التشغيل (${companyName})`,
                            currency: currencyPreset.code,
                            exchangeRate: fxDefaults.usd,
                            branchId,
                            createdById: result.adminUser.id,
                            createdByName: result.adminUser.fullName || result.adminUser.username,
                            skipPeriodCheck: true,
                            upsert: true,
                            lines: [
                                { accountCode: '1110', debit: openingCashVal, memo: 'رصيد خزينة افتتاحي تجريبي', costCenter: result.firstBranch.name, branchId },
                                { accountCode: '1150', debit: openingInventoryVal, memo: 'قيمة المخزون الافتتاحي التجريبي', costCenter: result.firstBranch.name, branchId },
                                { accountCode: '3100', credit: Math.round((openingCashVal + openingInventoryVal) * 100) / 100, memo: 'رأس المال والأرصدة الافتتاحية', costCenter: result.firstBranch.name, branchId }
                            ]
                        })
                    }

                    const firstProd = createdProducts[0]?.prod
                    if (firstProd) {
                        const sampleQty = 5
                        const sampleTotal = Math.round(firstProd.price * sampleQty * 100) / 100
                        const sampleTotalUSD = fxDefaults.usd > 0 ? Math.round((sampleTotal / fxDefaults.usd) * 100) / 100 : sampleTotal
                        const deliveryCode = `MZ-${tenantId}-0001-${Math.random().toString(36).slice(2, 6).toUpperCase()}`

                        const sampleSale = await prisma.sale.create({
                            data: {
                                invoiceNumber: 1,
                                deliveryCode,
                                customer: starterCustomer.name,
                                customerId: starterCustomer.id,
                                total: sampleTotal,
                                originalTotal: sampleTotal,
                                paidAmount: sampleTotal,
                                remainingAmount: 0,
                                saleExchangeRate: fxDefaults.usd,
                                totalUSD: sampleTotalUSD,
                                paidUSD: sampleTotalUSD,
                                remainingUSD: 0,
                                remainingRatio: 0,
                                status: 'PAID',
                                paymentMethod: 'CASH',
                                currency: currencyPreset.code,
                                currencyRate: 1,
                                cashAmount: sampleTotal,
                                deliveryStatus: 'DELIVERED',
                                deliveredAt: new Date(),
                                deliveredBy: result.adminUser.fullName || result.adminUser.username,
                                createdById: result.adminUser.id,
                                branchId,
                                dispatchBranchId: branchId,
                                items: {
                                    create: [
                                        {
                                            productId: firstProd.id,
                                            quantity: sampleQty,
                                            deliveredQuantity: sampleQty,
                                            price: firstProd.price,
                                            catalogPriceAtSale: firstProd.price,
                                            unitCostUSD: firstProd.purchasePriceUSD,
                                            transportCostUSD: firstProd.transportCostUSD,
                                            exchangeRateAtSale: fxDefaults.usd,
                                            dispatchBranchId: branchId
                                        }
                                    ]
                                }
                            }
                        })

                        await prisma.product.update({
                            where: { id: firstProd.id },
                            data: { quantity: { decrement: sampleQty } }
                        })

                        await postSaleJournal(sampleSale.id, { skipPeriodCheck: true, upsert: true })
                    }
                    starterSeeded = true
                }
            }
        } catch (provisionErr) {
            console.error('Auto-provisioning CoA/starter data warning:', provisionErr)
        }

        const response = NextResponse.json(
            {
                success: true,
                starterSeeded,
                tenant: serializeTenantPublic(result.tenant),
                user: {
                    id: result.adminUser.id,
                    username: result.adminUser.username,
                    fullName: result.adminUser.fullName,
                    role: result.adminUser.role,
                    branchId: result.firstBranch.id
                },
                branches: result.createdBranches
            },
            { status: 201 }
        )

        response.cookies.set('session_token', sessionToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            expires: sessionExpiresAt,
            sameSite: 'lax'
        })

        response.cookies.set('active_branch_id', String(result.firstBranch.id), {
            httpOnly: false,
            path: '/',
            expires: sessionExpiresAt,
            sameSite: 'lax'
        })

        response.cookies.delete('saas_active_tenant_id')
        return response
    } catch (error: any) {
        console.error('SaaS registration error:', error)
        return NextResponse.json(
            { error: error?.message || 'حدث خطأ أثناء إنشاء حساب المنشأة' },
            { status: 500 }
        )
    }
}
