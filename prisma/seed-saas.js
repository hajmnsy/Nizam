const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')

const prisma = new PrismaClient()

const ALL_MODULES = JSON.stringify({
    logistics: true,
    goodsReceipts: true,
    transfers: true,
    payroll: true,
    cheques: true,
    stocktake: true,
    multiCurrency: true,
    scrap: true,
    weighbridge: true,
    bankReceipts: true,
    accounting: true,
    approvals: true
})

async function main() {
    console.log('🌱 Seeding Nizam SaaS Platform (schema=saas)...')

    const oneYearFromNow = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)

    // 1. Demo / Flagship Tenant #1
    const tenant = await prisma.tenant.upsert({
        where: { slug: 'nile-steel-demo' },
        create: {
            slug: 'nile-steel-demo',
            name: 'شركة النيل للحديد ومواد البناء',
            tagline: 'تجارة الجملة، المصانع، والمستودعات متعددة الفروع',
            primaryColor: '#0f172a',
            phone: '0912345678',
            address: 'الخرطوم — المنطقة الصناعية',
            invoiceFooter: 'شكراً لتعاملكم معنا — البضاعة المباعة ترد وتستبدل خلال 7 أيام وفق الشروط',
            industryType: 'STEEL_FACTORY',
            baseCurrency: 'SDG',
            baseCurrencySymbol: 'ج.س',
            enabledCurrencies: JSON.stringify(['SDG', 'USD', 'AED']),
            enabledModules: ALL_MODULES,
            plan: 'ENTERPRISE',
            subscriptionStatus: 'ACTIVE',
            subscriptionEndsAt: oneYearFromNow,
            maxBranches: 10,
            maxUsers: 50,
            ownerName: 'الإدارة العامة',
            ownerPhone: '0912345678',
            ownerEmail: 'admin@nizam-erp.com'
        },
        update: {}
    })

    // 2. Demo Branches
    const branch1 = await prisma.branch.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: 'MAIN' } },
        create: {
            tenantId: tenant.id,
            name: 'الفرع الرئيسي — السوق',
            code: 'MAIN',
            address: 'المنطقة الصناعية — الفرع الرئيسي',
            phone: '0912345678'
        },
        update: {}
    })

    const branch2 = await prisma.branch.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: 'WH2' } },
        create: {
            tenantId: tenant.id,
            name: 'مستودع التوزيع الثاني',
            code: 'WH2',
            address: 'المستودعات الشرقية',
            phone: '0912345679'
        },
        update: {}
    })

    // 3. Branch Settings
    for (const b of [branch1, branch2]) {
        await prisma.setting.upsert({
            where: { branchId: b.id },
            create: {
                id: `branch_${b.id}`,
                branchId: b.id,
                companyName: tenant.name,
                phone: tenant.phone,
                address: b.address,
                exchangeRate: 3000,
                aedExchangeRate: 815
            },
            update: {}
        })
    }

    // 4. Super Admin Account (Platform Owner)
    const superPass = await bcrypt.hash(process.env.SUPER_ADMIN_PASSWORD || 'Mnsy@199511', 10)
    await prisma.user.upsert({
        where: { username: 'Mnsy' },
        create: {
            username: 'Mnsy',
            fullName: 'مدير المنصة (Super Admin)',
            password: superPass,
            role: 'SUPER_ADMIN',
            tenantId: tenant.id,
            branchId: branch1.id
        },
        update: {
            role: 'SUPER_ADMIN'
        }
    })

    // 5. Public Demo Account (for visitors trying the live demo from Landing Page)
    const demoPass = await bcrypt.hash('123456', 10)
    await prisma.user.upsert({
        where: { username: 'demo' },
        create: {
            username: 'demo',
            fullName: 'مدير الحساب التجريبي',
            password: demoPass,
            role: 'ADMIN',
            tenantId: tenant.id,
            branchId: branch1.id
        },
        update: {}
    })

    // 6. Seed starter categories & products for demo tenant if empty
    const existingCats = await prisma.category.count({ where: { branchId: branch1.id } })
    if (existingCats === 0) {
        for (const b of [branch1, branch2]) {
            const cSteel = await prisma.category.create({
                data: { name: 'سيخ وحديد تسليح', sellingPricePerTonUSD: 820, branchId: b.id }
            })
            const cAngles = await prisma.category.create({
                data: { name: 'زوايا ومواسير حديد', sellingPricePerTonUSD: 950, branchId: b.id }
            })
            await prisma.product.createMany({
                data: [
                    {
                        sku: 'STL-12MM',
                        name: 'سيخ تسليح 12 مم — 12 متر',
                        type: 'سيخ',
                        thickness: 12,
                        length: 12,
                        weightPerUnit: 10.66,
                        quantity: b.id === branch1.id ? 450 : 280,
                        minStock: 50,
                        price: 29500,
                        purchasePriceUSD: 8.5,
                        transportCostUSD: 0.4,
                        categoryId: cSteel.id,
                        branchId: b.id
                    },
                    {
                        sku: 'ANG-5X5',
                        name: 'زاوية حديد 5×5 سم — 5 مم',
                        type: 'زاوية',
                        thickness: 5,
                        length: 6,
                        weightPerUnit: 22.6,
                        quantity: b.id === branch1.id ? 180 : 120,
                        minStock: 30,
                        price: 68000,
                        purchasePriceUSD: 19.5,
                        transportCostUSD: 0.8,
                        categoryId: cAngles.id,
                        branchId: b.id
                    },
                    {
                        sku: 'PIP-2IN',
                        name: 'ماسورة حديد 2 بوصة — 2 مم',
                        type: 'ماسورة',
                        thickness: 2,
                        length: 6,
                        weightPerUnit: 16.5,
                        quantity: b.id === branch1.id ? 210 : 95,
                        minStock: 40,
                        price: 51000,
                        purchasePriceUSD: 14.2,
                        transportCostUSD: 0.6,
                        categoryId: cAngles.id,
                        branchId: b.id
                    }
                ]
            })
        }
    }

    // 7. Sample Customer & Supplier for Demo Tenant
    const existingCust = await prisma.customer.count({ where: { branchId: branch1.id } })
    if (existingCust === 0) {
        await prisma.customer.create({
            data: {
                name: 'مقاولات البناء الحديث',
                phone: '0911122233',
                company: 'شركة البناء الحديث',
                creditLimit: 15000000,
                branchId: branch1.id
            }
        })
        await prisma.supplier.create({
            data: {
                name: 'مصنع الدرفلة للحديد',
                phone: '0999888777',
                company: 'مجموعة الدرفلة الصناعية',
                branchId: branch1.id
            }
        })
    }

    console.log('✅ Seeded Nizam SaaS cleanly! Tenant #1:', tenant.name, '| Branches:', branch1.id, branch2.id)
}

main()
    .catch(e => {
        console.error('❌ Seed failed:', e)
        process.exit(1)
    })
    .finally(() => prisma.$disconnect())
