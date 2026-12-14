/* eslint-disable no-console */
// Rich, idempotent demo data seeder strictly scoped to Tenant #1 (slug: 'nile-steel-demo')
// Run from nizam-saas/: node --env-file=.env prisma/seed-demo-rich.js

const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

function daysAgo(days, hour = 11, minute = 15) {
    const d = new Date()
    d.setDate(d.getDate() - days)
    d.setHours(hour, minute, 0, 0)
    return d
}

function toDateStr(d) {
    return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Khartoum' })
}

async function main() {
    console.log('=== Seeding Rich 14-Day Demo Data for Tenant #1 (nile-steel-demo) ===')

    const tenant = await prisma.tenant.findFirst({
        where: { OR: [{ slug: 'nile-steel-demo' }, { id: 1 }] },
        orderBy: { id: 'asc' }
    })

    if (!tenant) {
        throw new Error('Demo tenant (nile-steel-demo / id=1) not found!')
    }

    const USD_RATE = 2650
    const AED_RATE = 720
    const now = new Date()
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const subEnd = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000)

    // 1. Restore clean flagship identity for Demo Tenant
    await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
            name: 'شركة النيل للحديد ومواد البناء',
            tagline: 'استيراد وتوزيع حديد التسليح، القطاعات المعدنية، والأسمنت',
            primaryColor: '#1d4ed8',
            phone: '0912345678',
            address: 'الخرطوم بحري — المنطقة الصناعية، مربع 4',
            taxNumber: 'TIN-300481920',
            invoiceFooter: 'البضاعة المباعة تُسلم بموجب الباركود المعتمد — شكراً لثقتكم بنا',
            industryType: 'STEEL_FACTORY',
            baseCurrency: 'SDG',
            baseCurrencySymbol: 'ج.س',
            enabledCurrencies: JSON.stringify(['SDG', 'USD', 'AED']),
            plan: 'BUSINESS',
            subscriptionStatus: 'ACTIVE',
            subscriptionEndsAt: subEnd,
            maxBranches: 5,
            maxUsers: 25,
            isActive: true
        }
    })

    // 2. Ensure 2 clean branches for Tenant #1
    const existingBranches = await prisma.branch.findMany({
        where: { tenantId: tenant.id },
        orderBy: { id: 'asc' }
    })

    let mainBranch = existingBranches[0]
    if (!mainBranch) {
        mainBranch = await prisma.branch.create({
            data: {
                tenantId: tenant.id,
                name: 'الفرع الرئيسي — السوق',
                code: 'MAIN',
                address: 'المنطقة الصناعية — المقر الرئيسي',
                phone: '0912345678'
            }
        })
    } else {
        mainBranch = await prisma.branch.update({
            where: { id: mainBranch.id },
            data: {
                name: 'الفرع الرئيسي — السوق',
                address: 'المنطقة الصناعية — المقر الرئيسي',
                phone: '0912345678'
            }
        })
    }

    let bahriBranch = existingBranches[1]
    if (!bahriBranch) {
        bahriBranch = await prisma.branch.create({
            data: {
                tenantId: tenant.id,
                name: 'مستودع بحري المركزي',
                code: 'BAHRI',
                address: 'بحري — شارع المعونة',
                phone: '0912345679'
            }
        })
    } else {
        bahriBranch = await prisma.branch.update({
            where: { id: bahriBranch.id },
            data: {
                name: 'مستودع بحري المركزي',
                address: 'بحري — شارع المعونة',
                phone: '0912345679'
            }
        })
    }

    const demoUser = await prisma.user.findFirst({
        where: { tenantId: tenant.id, username: 'demo' }
    })
    if (demoUser) {
        await prisma.user.update({
            where: { id: demoUser.id },
            data: { branchId: mainBranch.id, fullName: 'أحمد المنصوري (مدير النظام)' }
        })
    }

    const branchIds = [mainBranch.id, bahriBranch.id]
    console.log(`Tenant #${tenant.id} | Branches: main=${mainBranch.id}, bahri=${bahriBranch.id}`)

    // 3. Clean existing demo transactional records ONLY for Tenant #1's branches
    await prisma.bankReceiptRegistry.deleteMany({ where: { tenantId: tenant.id } })
    await prisma.duplicateReceiptAttempt.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.saleReturn.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.cheque.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.sale.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.stockTransfer.deleteMany({ where: { fromBranchId: { in: branchIds } } })
    await prisma.goodsReceipt.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.truckTrip.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.purchase.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.supplierDeposit.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.customerDeposit.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.expense.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.employee.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.customer.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.supplier.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.stocktakeSession.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.product.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.category.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.notification.deleteMany({ where: { branchId: { in: branchIds } } })
    await prisma.exchangeRateHistory.deleteMany({ where: { branchId: { in: branchIds } } })

    // 4. Branch Settings & Exchange Rates
    for (const bId of branchIds) {
        await prisma.setting.upsert({
            where: { branchId: bId },
            update: {
                companyName: 'شركة النيل للحديد ومواد البناء',
                phone: '0912345678',
                address: bId === mainBranch.id ? 'المنطقة الصناعية — المقر الرئيسي' : 'بحري — شارع المعونة',
                exchangeRate: USD_RATE,
                aedExchangeRate: AED_RATE,
                fixedMonthlyExpenses: 8500000,
                expectedMonthlySupplyTons: 250,
                targetNetProfitMargin: 12
            },
            create: {
                id: `branch_${bId}`,
                branchId: bId,
                companyName: 'شركة النيل للحديد ومواد البناء',
                phone: '0912345678',
                address: bId === mainBranch.id ? 'المنطقة الصناعية — المقر الرئيسي' : 'بحري — شارع المعونة',
                exchangeRate: USD_RATE,
                aedExchangeRate: AED_RATE,
                fixedMonthlyExpenses: 8500000,
                expectedMonthlySupplyTons: 250,
                targetNetProfitMargin: 12
            }
        })

        await prisma.exchangeRateHistory.createMany({
            data: [
                { branchId: bId, currency: 'USD', rate: 2580, updatedBy: 'demo', createdAt: daysAgo(12, 9) },
                { branchId: bId, currency: 'USD', rate: 2620, updatedBy: 'demo', createdAt: daysAgo(6, 9) },
                { branchId: bId, currency: 'USD', rate: USD_RATE, updatedBy: 'demo', createdAt: daysAgo(0, 8) },
                { branchId: bId, currency: 'AED', rate: 705, updatedBy: 'demo', createdAt: daysAgo(10, 9) },
                { branchId: bId, currency: 'AED', rate: AED_RATE, updatedBy: 'demo', createdAt: daysAgo(0, 8) }
            ]
        })
    }

    // Lock monthly payroll rate
    await prisma.monthlyPayrollRate.upsert({
        where: { tenantId_monthKey: { tenantId: tenant.id, monthKey } },
        update: { rate: 2600, source: 'FIRST_DAY_LOCKED', effectiveDate: `${monthKey}-01`, setByName: 'أحمد المنصوري' },
        create: {
            tenantId: tenant.id,
            monthKey,
            rate: 2600,
            source: 'FIRST_DAY_LOCKED',
            effectiveDate: `${monthKey}-01`,
            notes: 'سعر صرف أول الشهر للمرتبات',
            setById: demoUser?.id || null,
            setByName: 'أحمد المنصوري'
        }
    })

    // 5. Categories & Products (both Main & Bahri branches)
    const catDefs = [
        { name: 'حديد تسليح (سيخ)', sellingPricePerTonUSD: 760 },
        { name: 'مواسير وعلب حديد', sellingPricePerTonUSD: 840 },
        { name: 'صاج وألواح معدنية', sellingPricePerTonUSD: 890 },
        { name: 'أسمنت ومواد بناء', sellingPricePerTonUSD: 145 }
    ]

    const productDefs = [
        { sku: 'STL-12', name: 'سيخ تسليح 12 ملم (4 لينية) — طن', catIdx: 0, weight: 1000, qtyMain: 42, qtyBahri: 28, minStock: 10, price: 2050000, costUSD: 615, transUSD: 18 },
        { sku: 'STL-16', name: 'سيخ تسليح 16 ملم (5 لينية) — طن', catIdx: 0, weight: 1000, qtyMain: 35, qtyBahri: 22, minStock: 10, price: 2020000, costUSD: 605, transUSD: 18 },
        { sku: 'STL-10', name: 'سيخ تسليح 10 ملم (3 لينية) — طن', catIdx: 0, weight: 1000, qtyMain: 6, qtyBahri: 14, minStock: 10, price: 2080000, costUSD: 625, transUSD: 18 },
        { sku: 'PIP-40', name: 'مواسير حديد مربعة 4×4 سم (سماكة 2 ملم)', catIdx: 1, weight: 18, qtyMain: 240, qtyBahri: 150, minStock: 30, price: 42500, costUSD: 12.2, transUSD: 0.5 },
        { sku: 'PIP-60', name: 'مواسير حديد مستطيلة 6×3 سم (سماكة 2 ملم)', catIdx: 1, weight: 22, qtyMain: 185, qtyBahri: 90, minStock: 25, price: 52000, costUSD: 15.1, transUSD: 0.6 },
        { sku: 'SHT-15', name: 'صاج أسود قياس 1.5 ملم (1.22×2.44م)', catIdx: 2, weight: 35, qtyMain: 7, qtyBahri: 40, minStock: 15, price: 89000, costUSD: 25.8, transUSD: 0.8 },
        { sku: 'SHT-20', name: 'صاج مجلفن مقاوم للصدأ 2 ملم', catIdx: 2, weight: 46, qtyMain: 94, qtyBahri: 55, minStock: 20, price: 118000, costUSD: 34.5, transUSD: 1.0 },
        { sku: 'CEM-AT', name: 'أسمنت عطبرة بورتلاندي مقاوم (طن)', catIdx: 3, weight: 1000, qtyMain: 65, qtyBahri: 48, minStock: 15, price: 395000, costUSD: 112, transUSD: 10 }
    ]

    const mainProducts = []
    const bahriProducts = []

    for (const bId of branchIds) {
        const cats = []
        for (const c of catDefs) {
            cats.push(await prisma.category.create({ data: { ...c, branchId: bId } }))
        }
        for (const p of productDefs) {
            const prod = await prisma.product.create({
                data: {
                    sku: p.sku,
                    name: p.name,
                    weightPerUnit: p.weight,
                    quantity: bId === mainBranch.id ? p.qtyMain : p.qtyBahri,
                    minStock: p.minStock,
                    price: p.price,
                    purchasePriceUSD: p.costUSD,
                    transportCostUSD: p.transUSD,
                    categoryId: cats[p.catIdx].id,
                    branchId: bId
                }
            })
            if (bId === mainBranch.id) mainProducts.push(prod)
            else bahriProducts.push(prod)
        }
    }

    // 6. Suppliers & Supplier Deposits
    const sup1 = await prisma.supplier.create({
        data: {
            name: 'مصنع أسد للحديد والصلب',
            company: 'مجموعة أسد الصناعية',
            phone: '0911200300',
            address: 'منطقة قري الصناعية',
            notes: 'مورد رئيسي لسيخ التسليح',
            branchId: mainBranch.id
        }
    })
    const sup2 = await prisma.supplier.create({
        data: {
            name: 'مصنع الخليج للقطاعات المعدنية',
            company: 'الخليج للصلب والمواسير',
            phone: '0911200400',
            address: 'بورتسودان — المنطقة الحرة',
            notes: 'مورد مواسير وصاج مجلفن',
            branchId: mainBranch.id
        }
    })
    const sup3 = await prisma.supplier.create({
        data: {
            name: 'شركة عطبرة للأسمنت',
            company: 'مصنع أسمنت عطبرة',
            phone: '0911200500',
            address: 'ولاية نهر النيل — عطبرة',
            branchId: mainBranch.id
        }
    })

    await prisma.supplierDeposit.createMany({
        data: [
            {
                supplierId: sup1.id,
                amount: 25000,
                currency: 'USD',
                currencyRate: USD_RATE,
                paymentMethod: 'BANK',
                bankName: 'بنك الخرطوم (بنكك)',
                bankRef: '88412',
                description: 'توريدة مقدمة لشحنة سيخ تسليح 12 و 16 ملم',
                date: daysAgo(11, 10),
                branchId: mainBranch.id
            },
            {
                supplierId: sup2.id,
                amount: 45000,
                currency: 'AED',
                currencyRate: AED_RATE,
                paymentMethod: 'BANK',
                bankName: 'تحويل دبي التجاري',
                bankRef: '77109',
                description: 'دفعة مقدمة لشحنة صاج مجلفن ومواسير',
                date: daysAgo(7, 13),
                branchId: mainBranch.id
            }
        ]
    })

    // 7. Customers & Customer Deposits
    const customers = []
    const customerDefs = [
        { name: 'شركة الرواد للمقاولات العامة', phone: '0912111222', company: 'الرواد الهندسية', address: 'الخرطوم — الرياض', creditLimit: 25000000 },
        { name: 'مؤسسة الشرق لتجارة مواد البناء', phone: '0912333444', company: 'مؤسسة الشرق', address: 'أم درمان — سوق ليبيا', creditLimit: 18000000 },
        { name: 'مجموعة المدار للتطوير العقاري', phone: '0912555666', company: 'المدار العقارية', address: 'بحري — كافوري', creditLimit: 30000000 },
        { name: 'شركة البناء الحديث للتشييد', phone: '0912777888', company: 'البناء الحديث', address: 'بورتسودان', creditLimit: 15000000 },
        { name: 'مقاولات النيل الأزرق', phone: '0912999000', company: 'النيل الأزرق', address: 'مدني — السوق الكبير', creditLimit: 12000000 }
    ]
    for (const c of customerDefs) {
        customers.push(await prisma.customer.create({ data: { ...c, branchId: mainBranch.id } }))
    }

    await prisma.customerDeposit.create({
        data: {
            customerId: customers[0].id,
            amount: 5500000,
            currency: 'SDG',
            currencyRate: 1,
            paymentMethod: 'BANK',
            bankName: 'بنك الخرطوم (بنكك)',
            bankRef: '49102',
            senderName: 'شركة الرواد للمقاولات',
            description: 'رصيد أمانة وتوريدة تحت الحساب لمشروع أبراج كافوري',
            date: daysAgo(9, 11),
            branchId: mainBranch.id
        }
    })

    // 8. Purchases + Logistics Truck Trips + Goods Receipts (with Scrap) + Inter-Warehouse Transfer
    const purchase1 = await prisma.purchase.create({
        data: {
            invoiceNumber: 'PO-2026-101',
            supplier: sup1.name,
            supplierId: sup1.id,
            total: 42 * 615 * USD_RATE,
            currency: 'USD',
            currencyRate: USD_RATE,
            paymentMethod: 'BANK',
            bankName: 'بنك الخرطوم (بنكك)',
            bankRef: '88412',
            status: 'COMPLETED',
            receiptStatus: 'COMPLETED',
            stockApplied: true,
            branchId: mainBranch.id,
            createdAt: daysAgo(10, 10),
            items: {
                create: [
                    { productId: mainProducts[0].id, quantity: 30, price: 615 * USD_RATE, purchasePriceCurrency: 615, sellingPrice: 2050000 },
                    { productId: mainProducts[1].id, quantity: 20, price: 605 * USD_RATE, purchasePriceCurrency: 605, sellingPrice: 2020000 }
                ]
            }
        }
    })

    const purchase2 = await prisma.purchase.create({
        data: {
            invoiceNumber: 'PO-2026-102',
            supplier: sup2.name,
            supplierId: sup2.id,
            total: 120 * 25.8 * USD_RATE,
            currency: 'USD',
            currencyRate: USD_RATE,
            paymentMethod: 'BANK',
            status: 'COMPLETED',
            receiptStatus: 'PARTIAL',
            stockApplied: false,
            branchId: mainBranch.id,
            createdAt: daysAgo(4, 12),
            items: {
                create: [
                    { productId: mainProducts[5].id, quantity: 60, price: 25.8 * USD_RATE, purchasePriceCurrency: 25.8, sellingPrice: 89000 },
                    { productId: mainProducts[6].id, quantity: 60, price: 34.5 * USD_RATE, purchasePriceCurrency: 34.5, sellingPrice: 118000 }
                ]
            }
        }
    })

    // Truck Trip 1: SETTLED
    const expTrip1a = await prisma.expense.create({
        data: {
            description: 'دفعة أولى نولون عربة #101 (خ ح 4821) — السائق عثمان إبراهيم',
            amount: 1400000,
            category: 'عتالة وترحيل',
            paymentMethod: 'BANK',
            date: daysAgo(9, 14),
            branchId: mainBranch.id
        }
    })
    const expTrip1b = await prisma.expense.create({
        data: {
            description: 'وقود وميزان عربة #101 (خ ح 4821)',
            amount: 450000,
            category: 'عتالة وترحيل',
            paymentMethod: 'CASH',
            date: daysAgo(8, 16),
            branchId: mainBranch.id
        }
    })
    const expTrip1c = await prisma.expense.create({
        data: {
            description: 'نثرية وإكرامية طريق سائق عربة #101 (عثمان إبراهيم)',
            amount: 120000,
            category: 'النثريات',
            paymentMethod: 'CASH',
            date: daysAgo(8, 17),
            branchId: mainBranch.id
        }
    })

    const trip1 = await prisma.truckTrip.create({
        data: {
            tripNumber: 101,
            plateNumber: 'خ ح 4821',
            truckType: 'تريلة 40 طن',
            driverName: 'عثمان إبراهيم حسن',
            driverPhone: '0918445511',
            origin: 'مصنع أسد للحديد — قري',
            destinationBranchId: mainBranch.id,
            cargoDetails: '30 طن سيخ 12 ملم + 20 طن سيخ 16 ملم',
            weightTons: 50,
            agreedFreightCost: 1850000,
            status: 'SETTLED',
            departedAt: daysAgo(9, 7),
            arrivedAt: daysAgo(8, 13),
            unloadedAt: daysAgo(8, 17),
            branchId: mainBranch.id,
            createdById: demoUser?.id || null,
            createdByName: 'أحمد المنصوري',
            payments: {
                create: [
                    { category: 'FREIGHT', amount: 1400000, paymentMethod: 'BANK', bankName: 'بنك الخرطوم (بنكك)', bankRef: '61204', paidAt: daysAgo(9, 14), expenseId: expTrip1a.id, branchId: mainBranch.id },
                    { category: 'FUEL', amount: 450000, paymentMethod: 'CASH', paidAt: daysAgo(8, 16), expenseId: expTrip1b.id, branchId: mainBranch.id },
                    { category: 'ALLOWANCE', amount: 120000, paymentMethod: 'CASH', notes: 'نثرية طريق خارج النولون', paidAt: daysAgo(8, 17), expenseId: expTrip1c.id, branchId: mainBranch.id }
                ]
            }
        }
    })

    // Truck Trip 2: ARRIVED
    const expTrip2 = await prisma.expense.create({
        data: {
            description: 'دفعة أولى ترحيل عربة #102 (ب س 7730) — السائق معاوية بابكر',
            amount: 950000,
            category: 'عتالة وترحيل',
            paymentMethod: 'CASH',
            date: daysAgo(2, 10),
            branchId: mainBranch.id
        }
    })
    await prisma.truckTrip.create({
        data: {
            tripNumber: 102,
            plateNumber: 'ب س 7730',
            truckType: 'تريلة مسطحة',
            driverName: 'معاوية بابكر آدم',
            driverPhone: '0917223344',
            origin: 'بورتسودان — المنطقة الحرة',
            destinationBranchId: bahriBranch.id,
            cargoDetails: 'ألواح صاج مجلفن ومواسير مربعة (32 طن)',
            weightTons: 32,
            agreedFreightCost: 2200000,
            status: 'ARRIVED',
            departedAt: daysAgo(3, 6),
            arrivedAt: daysAgo(0, 9),
            branchId: mainBranch.id,
            createdById: demoUser?.id || null,
            createdByName: 'أحمد المنصوري',
            payments: {
                create: [
                    { category: 'FREIGHT', amount: 950000, paymentMethod: 'CASH', paidAt: daysAgo(2, 10), expenseId: expTrip2.id, branchId: mainBranch.id }
                ]
            }
        }
    })

    // Truck Trip 3: IN_TRANSIT
    const expTrip3 = await prisma.expense.create({
        data: {
            description: 'إذن دخول وميزان عربة #103 (ن ن 9104)',
            amount: 320000,
            category: 'عتالة وترحيل',
            paymentMethod: 'CASH',
            date: daysAgo(0, 8),
            branchId: mainBranch.id
        }
    })
    await prisma.truckTrip.create({
        data: {
            tripNumber: 103,
            plateNumber: 'ن ن 9104',
            truckType: 'شاحنة قلاب 35 طن',
            driverName: 'خالد الصادق النور',
            driverPhone: '0915667788',
            origin: 'مصنع أسمنت عطبرة',
            destinationBranchId: mainBranch.id,
            cargoDetails: '35 طن أسمنت عطبرة بورتلاندي',
            weightTons: 35,
            agreedFreightCost: 1600000,
            status: 'IN_TRANSIT',
            departedAt: daysAgo(0, 7),
            branchId: mainBranch.id,
            createdById: demoUser?.id || null,
            createdByName: 'أحمد المنصوري',
            payments: {
                create: [
                    { category: 'ENTRY_PERMIT', amount: 320000, paymentMethod: 'CASH', paidAt: daysAgo(0, 8), expenseId: expTrip3.id, branchId: mainBranch.id }
                ]
            }
        }
    })

    // Goods Receipt linked to Purchase 1 + Trip 1 (with realistic Scrap)
    await prisma.goodsReceipt.create({
        data: {
            receiptNumber: 501,
            purchaseId: purchase1.id,
            truckTripId: trip1.id,
            supplierId: sup1.id,
            supplierName: sup1.name,
            warehouseBranchId: mainBranch.id,
            branchId: mainBranch.id,
            truckPlate: 'خ ح 4821',
            driverName: 'عثمان إبراهيم حسن',
            receivedBy: 'أمين المخزن الرئيسي',
            receivedAt: daysAgo(8, 17),
            calculatedWeightTons: 50,
            weighbridgeTons: 49.85,
            logisticsCostSDG: 1850000,
            landedCostPerTonSDG: 37111,
            notes: 'استلام كامل مع رصد 1 طن إسكراب سيخ 12 ملم',
            status: 'CONFIRMED',
            createdById: demoUser?.id || null,
            createdByName: 'أحمد المنصوري',
            items: {
                create: [
                    { productId: mainProducts[0].id, productName: mainProducts[0].name, orderedQuantity: 30, receivedQuantity: 29, scrapQuantity: 1, variance: -1 },
                    { productId: mainProducts[1].id, productName: mainProducts[1].name, orderedQuantity: 20, receivedQuantity: 20, scrapQuantity: 0, variance: 0 }
                ]
            }
        }
    })

    // Stock Transfer (Main -> Bahri)
    const expTransfer = await prisma.expense.create({
        data: {
            description: 'أجرة ترحيل وعتالة تحويل مخزني #301 (الفرع الرئيسي -> مستودع بحري)',
            amount: 280000,
            category: 'عتالة وترحيل',
            paymentMethod: 'CASH',
            date: daysAgo(3, 15),
            branchId: mainBranch.id
        }
    })
    await prisma.stockTransfer.create({
        data: {
            transferNumber: 301,
            fromBranchId: mainBranch.id,
            toBranchId: bahriBranch.id,
            status: 'COMPLETED',
            vehicleNumber: 'خ ط 3319',
            driverName: 'طارق الطيب',
            transportCost: 280000,
            paymentMethod: 'CASH',
            recordAsExpense: true,
            expenseId: expTransfer.id,
            transferDate: daysAgo(3, 14),
            receivedAt: daysAgo(3, 16),
            receivedBy: 'مشرف مستودع بحري',
            notes: 'تعزيز رصيد مواسير وصاج في مستودع بحري',
            createdById: demoUser?.id || null,
            createdByName: 'أحمد المنصوري',
            items: {
                create: [
                    { sourceProductId: mainProducts[3].id, targetProductId: bahriProducts[3].id, productName: mainProducts[3].name, quantity: 30 },
                    { sourceProductId: mainProducts[6].id, targetProductId: bahriProducts[6].id, productName: mainProducts[6].name, quantity: 15 }
                ]
            }
        }
    })

    // 9. Employees (USD salaries) & Operating Expenses spread across the last 14 days
    const employees = []
    const empDefs = [
        { name: 'أحمد المنصوري', jobTitle: 'مدير عام', phone: '0912340001', monthlySalaryUSD: 850 },
        { name: 'سارة عبد الرحمن', jobTitle: 'محاسبة أولى', phone: '0912340002', monthlySalaryUSD: 520 },
        { name: 'وليد محمد الأمين', jobTitle: 'مسؤول مبيعات', phone: '0912340003', monthlySalaryUSD: 420 },
        { name: 'حسام الدين صالح', jobTitle: 'أمين مخزن رئيسي', phone: '0912340004', monthlySalaryUSD: 380 }
    ]
    for (const e of empDefs) {
        employees.push(
            await prisma.employee.create({
                data: { ...e, monthlySalary: e.monthlySalaryUSD * 2600, branchId: mainBranch.id }
            })
        )
    }

    await prisma.expense.createMany({
        data: [
            { description: 'إيجار المستودع والمعرض — الدفعة الشهرية', amount: 1650000, category: 'إيجار', paymentMethod: 'BANK', date: daysAgo(12, 11), branchId: mainBranch.id },
            { description: 'كهرباء وتشغيل الونش والميزان', amount: 420000, category: 'كهرباء ومياه', paymentMethod: 'CASH', date: daysAgo(10, 14), branchId: mainBranch.id },
            { description: 'سلفة راتب منتصف الشهر — وليد محمد الأمين', amount: 520000, amountUSD: 200, exchangeRateUsed: 2600, payrollMonth: monthKey, category: 'مرتبات وأجور', paymentMethod: 'CASH', employeeId: employees[2].id, date: daysAgo(6, 13), branchId: mainBranch.id },
            { description: 'حوافز أوفرتايم تفريغ مسائي — طاقم المخزن', amount: 185000, category: 'النثريات', paymentMethod: 'CASH', employeeId: employees[3].id, date: daysAgo(5, 18), branchId: mainBranch.id },
            { description: 'عتالة وترحيل طلبية موقع كافوري', amount: 340000, category: 'عتالة وترحيل', paymentMethod: 'CASH', date: daysAgo(4, 15), branchId: mainBranch.id },
            { description: 'ضيافة، قرطاسية، وتغليف فواتير', amount: 145000, category: 'تشغيلية', paymentMethod: 'CASH', date: daysAgo(1, 12), branchId: mainBranch.id }
        ]
    })

    // 10. Rich 14-Day Sales Mix (22 Invoices: PAID Cash, PAID Bankk, CREDIT FLOATING_USD, CREDIT FLOATING_AED)
    // Spread smoothly across days 13 -> 0 (with 3 invoices TODAY!) so the 14-day SVG curve looks crisp & realistic.
    const salesPlan = [
        { day: 13, hr: 10, custIdx: 0, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '31042', items: [[0, 2], [7, 4]] },
        { day: 12, hr: 14, custIdx: 1, status: 'PAID', method: 'CASH', mode: 'FIXED', items: [[3, 45], [4, 20]] },
        { day: 11, hr: 11, custIdx: 2, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '31189', items: [[1, 3], [6, 12]] },
        { day: 10, hr: 15, custIdx: 3, status: 'CREDIT', method: 'CREDIT', mode: 'FLOATING_USD', paidFrac: 0.4, rateUsd: 2590, items: [[0, 3], [1, 2]] },
        { day: 9, hr: 12, custIdx: 4, status: 'PAID', method: 'CASH', mode: 'FIXED', items: [[7, 8], [3, 30]] },
        { day: 8, hr: 10, custIdx: 0, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '31405', items: [[0, 4], [5, 10]] },
        { day: 7, hr: 16, custIdx: 1, status: 'CREDIT', method: 'CREDIT', mode: 'FLOATING_AED', paidFrac: 0.3, rateAed: 705, items: [[1, 3], [6, 15]] },
        { day: 6, hr: 11, custIdx: 2, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '31722', items: [[0, 3], [3, 50], [7, 5]] },
        { day: 5, hr: 13, custIdx: 3, status: 'PAID', method: 'CASH', mode: 'FIXED', items: [[4, 40], [5, 14]] },
        { day: 4, hr: 10, custIdx: 0, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '32018', items: [[1, 4], [0, 2]] },
        { day: 3, hr: 14, custIdx: 4, status: 'CREDIT', method: 'CREDIT', mode: 'FLOATING_USD', paidFrac: 0.25, rateUsd: 2620, items: [[0, 3], [7, 6]] },
        { day: 2, hr: 11, custIdx: 2, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '32491', items: [[0, 4], [1, 2], [6, 10]] },
        { day: 2, hr: 16, custIdx: 1, status: 'PAID', method: 'CASH', mode: 'FIXED', items: [[3, 60], [4, 25]] },
        { day: 1, hr: 10, custIdx: 3, status: 'CREDIT', method: 'CREDIT', mode: 'FLOATING_AED', paidFrac: 0.2, rateAed: 715, items: [[1, 2], [6, 18]] },
        { day: 1, hr: 15, custIdx: 0, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '32814', items: [[0, 3], [7, 10]] },
        // TODAY (3 Invoices -> lights up Daily Sales & Recent Sales table!)
        { day: 0, hr: 9, custIdx: 2, status: 'PAID', method: 'BANK', mode: 'FIXED', bankRef: '48291', items: [[0, 3], [6, 12]] },
        { day: 0, hr: 11, custIdx: 0, status: 'CREDIT', method: 'CREDIT', mode: 'FLOATING_USD', paidFrac: 0.35, rateUsd: USD_RATE, items: [[1, 3], [3, 40]] },
        { day: 0, hr: 13, custIdx: 1, status: 'PAID', method: 'CASH', mode: 'FIXED', items: [[7, 6], [4, 30]] }
    ]

    let invNo = 1001
    let firstCreditSale = null
    for (const s of salesPlan) {
        const cust = customers[s.custIdx]
        const createdAt = daysAgo(s.day, s.hr, 20)
        const saleUsdRate = s.rateUsd || (s.day > 6 ? 2600 : USD_RATE)
        const saleAedRate = s.rateAed || (s.day > 6 ? 705 : AED_RATE)

        let total = 0
        const itemsCreate = s.items.map(([pIdx, qty]) => {
            const p = mainProducts[pIdx]
            total += p.price * qty
            return {
                productId: p.id,
                quantity: qty,
                deliveredQuantity: s.day > 0 ? qty : 0,
                price: p.price,
                unitCostUSD: p.purchasePriceUSD,
                transportCostUSD: p.transportCostUSD,
                exchangeRateAtSale: saleUsdRate,
                dispatchBranchId: mainBranch.id
            }
        })

        const isCredit = s.status === 'CREDIT'
        const paidFrac = isCredit ? (s.paidFrac || 0) : 1
        const paidAmount = Math.round(total * paidFrac)
        const remainingAmount = Math.max(0, total - paidAmount)
        const remainingRatio = total > 0 ? remainingAmount / total : 0

        const totalUSD = Number((total / saleUsdRate).toFixed(2))
        const paidUSD = Number((paidAmount / saleUsdRate).toFixed(2))
        const remainingUSD = s.mode === 'FLOATING_USD' ? Number((remainingAmount / saleUsdRate).toFixed(2)) : 0

        const totalAED = Number((total / saleAedRate).toFixed(2))
        const paidAED = Number((paidAmount / saleAedRate).toFixed(2))
        const remainingAED = s.mode === 'FLOATING_AED' ? Number((remainingAmount / saleAedRate).toFixed(2)) : 0

        const sale = await prisma.sale.create({
            data: {
                invoiceNumber: invNo,
                deliveryCode: `NZ-${mainBranch.id}-${invNo}`,
                customer: cust.name,
                customerId: cust.id,
                total,
                originalTotal: total,
                paidAmount,
                remainingAmount,
                creditPricingMode: s.mode,
                saleExchangeRate: saleUsdRate,
                totalUSD,
                paidUSD,
                remainingUSD,
                saleAedRate,
                totalAED,
                paidAED,
                remainingAED,
                remainingRatio,
                status: s.status,
                paymentMethod: s.method,
                cashAmount: s.method === 'CASH' ? paidAmount : 0,
                bankAmount: s.method === 'BANK' ? paidAmount : 0,
                bankName: s.method === 'BANK' ? 'بنك الخرطوم (بنكك)' : null,
                bankRef: s.bankRef || null,
                deliveryStatus: s.day > 0 ? 'DELIVERED' : 'PENDING',
                deliveredAt: s.day > 0 ? new Date(createdAt.getTime() + 90 * 60 * 1000) : null,
                deliveredBy: s.day > 0 ? 'حسام الدين صالح' : null,
                createdById: demoUser?.id || null,
                branchId: mainBranch.id,
                dispatchBranchId: mainBranch.id,
                createdAt,
                items: { create: itemsCreate }
            }
        })

        if (isCredit && !firstCreditSale) firstCreditSale = sale

        if (s.method === 'BANK' && s.bankRef) {
            await prisma.bankReceiptRegistry.create({
                data: {
                    tenantId: tenant.id,
                    branchId: mainBranch.id,
                    receiptDate: toDateStr(createdAt),
                    normalizedRef: s.bankRef.slice(-5),
                    rawRef: `BOK-${s.bankRef}`,
                    bankName: 'بنك الخرطوم (بنكك)',
                    bankKey: 'BOK',
                    amount: paidAmount,
                    currency: 'SDG',
                    exchangeRate: 1,
                    senderName: cust.name,
                    sourceType: 'SALE',
                    destinationType: 'COMPANY',
                    saleId: sale.id,
                    invoiceNumber: invNo,
                    customerName: cust.name,
                    createdById: demoUser?.id || null,
                    createdAt
                }
            })
        }

        invNo++
    }

    // 11. Cheques & Notifications
    await prisma.cheque.createMany({
        data: [
            {
                chequeNumber: 'CHQ-90412',
                bankName: 'بنك فيصل الإسلامي',
                direction: 'INCOMING',
                partyName: customers[0].name,
                customerId: customers[0].id,
                saleId: firstCreditSale?.id || null,
                amount: 4500000,
                issueDate: daysAgo(5),
                dueDate: daysAgo(-7),
                status: 'PENDING',
                notes: 'شيك ضمان سداد فاتورة آجلة',
                branchId: mainBranch.id,
                createdById: demoUser?.id || null,
                createdByName: 'أحمد المنصوري'
            },
            {
                chequeNumber: 'CHQ-90488',
                bankName: 'بنك أم درمان الوطني',
                direction: 'INCOMING',
                partyName: customers[2].name,
                customerId: customers[2].id,
                amount: 3200000,
                issueDate: daysAgo(12),
                dueDate: daysAgo(2),
                status: 'COLLECTED',
                collectedAt: daysAgo(2),
                branchId: mainBranch.id,
                createdById: demoUser?.id || null,
                createdByName: 'أحمد المنصوري'
            },
            {
                chequeNumber: 'CHQ-77105',
                bankName: 'بنك الخرطوم',
                direction: 'OUTGOING',
                partyName: sup3.name,
                supplierId: sup3.id,
                amount: 2900000,
                issueDate: daysAgo(4),
                dueDate: daysAgo(-10),
                status: 'PENDING',
                notes: 'دفعة أسمنت عطبرة',
                branchId: mainBranch.id,
                createdById: demoUser?.id || null,
                createdByName: 'أحمد المنصوري'
            }
        ]
    })

    await prisma.notification.createMany({
        data: [
            {
                title: 'تنبيه انخفاض المخزون',
                message: 'رصيد سيخ تسليح 10 ملم وصل إلى 6 طن (أقل من الحد الأدنى 10 طن).',
                type: 'WARNING',
                isRead: false,
                branchId: mainBranch.id
            },
            {
                title: 'وصول عربة للمستودع',
                message: 'العربة #102 (ب س 7730) وصلت إلى مستودع بحري وبانتظار التفريغ وإصدار سند الوارد.',
                type: 'INFO',
                isRead: false,
                branchId: mainBranch.id
            },
            {
                title: 'اعتماد فحص إشعارات بنكك',
                message: 'جميع إشعارات اليوم تم التحقق منها بنجاح بدون أي تكرار.',
                type: 'SUCCESS',
                isRead: true,
                branchId: mainBranch.id
            }
        ]
    })

    console.log(`Seed complete! Created ${salesPlan.length} sales across 14 days, 8 products x 2 branches, 5 customers, 3 suppliers, 3 truck trips, 1 goods receipt, 1 stock transfer, 4 employees, 3 cheques.`)
}

main()
    .catch(err => {
        console.error('SEED ERROR:', err)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
