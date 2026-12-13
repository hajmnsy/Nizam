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
        const finalBranchNames = rawBranches.length > 0 ? rawBranches : ['الفرع الرئيسي']

        const hashedPassword = await hashPasswordSecure(password)
        const trialPlan = SAAS_PLANS.TRIAL
        const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
        const slug = sanitizeSlug(body.slug || companyName)
        const sessionToken = crypto.randomBytes(32).toString('hex')
        const sessionExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

        const enabledCurrencies = Array.from(new Set([currencyPreset.code, 'USD', 'AED']))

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
                        exchangeRate: currencyPreset.code === 'SDG' ? 3000 : 1,
                        aedExchangeRate: currencyPreset.code === 'SDG' ? 815 : 1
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
                    message: `تم تفعيل الفترة التجريبية المجانية لمدة 14 يوماً مع كامل المزايا. يمكنك تخصيص الشعار والألوان والوحدات من صفحة الإعدادات في أي وقت.`,
                    type: 'SUCCESS',
                    branchId: firstBranch.id
                }
            })

            return { tenant, firstBranch, adminUser, createdBranches }
        })

        const response = NextResponse.json(
            {
                success: true,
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
