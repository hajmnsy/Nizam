const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');

const prisma = new PrismaClient();

async function main() {
    console.log('🚀 Starting creation of branch: الجودة الجديد ...');

    // 1. Check if branch already exists
    const existing = await prisma.branch.findFirst({
        where: {
            OR: [
                { name: 'الجودة الجديد' },
                { name: 'فرع الجودة الجديد' },
                { code: 'aljawda_new' },
                { code: 'jawdanew' }
            ]
        }
    });

    if (existing) {
        console.log(`⚠️ Branch already exists: ID ${existing.id}, Name: "${existing.name}", Code: "${existing.code}"`);
        return;
    }

    // 2. Fetch source branch (فرع الجودة, id: 2)
    const sourceBranch = await prisma.branch.findFirst({
        where: {
            OR: [
                { id: 2 },
                { code: 'aljawda' },
                { name: { contains: 'الجودة' } }
            ]
        },
        include: {
            settings: true,
            categories: {
                include: {
                    products: true
                }
            }
        }
    });

    if (!sourceBranch) {
        throw new Error('Source branch (فرع الجودة) not found!');
    }

    console.log(`📦 Found source branch: "${sourceBranch.name}" (ID: ${sourceBranch.id})`);
    console.log(`   - Categories count: ${sourceBranch.categories.length}`);
    const totalSourceProducts = sourceBranch.categories.reduce((acc, cat) => acc + cat.products.length, 0);
    console.log(`   - Products count: ${totalSourceProducts}`);

    // 3. Create the new branch
    const branchName = 'فرع الجودة الجديد';
    const branchCode = 'aljawda_new';

    const newBranch = await prisma.branch.create({
        data: {
            name: branchName,
            code: branchCode,
            address: 'فرع الجودة الجديد',
            phone: sourceBranch.phone || null
        }
    });

    console.log(`✅ Created branch "${newBranch.name}" with ID: ${newBranch.id} and Code: "${newBranch.code}"`);

    // 4. Create settings for the new branch
    const sourceSetting = sourceBranch.settings && sourceBranch.settings[0];
    const newSetting = await prisma.setting.create({
        data: {
            id: `branch-${newBranch.id}`,
            companyName: 'مصنع الجودة للمنتجات الحديدية - الجودة الجديد',
            vatRate: sourceSetting ? sourceSetting.vatRate : 0,
            exchangeRate: sourceSetting ? sourceSetting.exchangeRate : 0,
            address: sourceSetting ? sourceSetting.address : null,
            phone: sourceSetting ? sourceSetting.phone : null,
            fixedMonthlyExpenses: sourceSetting ? sourceSetting.fixedMonthlyExpenses : 0,
            expectedMonthlySupplyTons: sourceSetting ? sourceSetting.expectedMonthlySupplyTons : 0,
            targetNetProfitMargin: sourceSetting ? sourceSetting.targetNetProfitMargin : 0,
            branchId: newBranch.id
        }
    });
    console.log(`✅ Created settings for branch: ${newSetting.id}`);

    // 5. Clone Categories and Products
    let clonedCategoriesCount = 0;
    let clonedProductsCount = 0;

    for (const cat of sourceBranch.categories) {
        const newCat = await prisma.category.create({
            data: {
                name: cat.name,
                sellingPricePerTonUSD: cat.sellingPricePerTonUSD || 0,
                branchId: newBranch.id
            }
        });
        clonedCategoriesCount++;

        // Clone all products under this category
        if (cat.products && cat.products.length > 0) {
            for (const prod of cat.products) {
                await prisma.product.create({
                    data: {
                        name: prod.name,
                        type: prod.type,
                        thickness: prod.thickness,
                        width: prod.width,
                        length: prod.length,
                        weightPerUnit: prod.weightPerUnit,
                        quantity: 0, // Initial quantity is 0 as requested
                        price: prod.price,
                        purchasePriceUSD: prod.purchasePriceUSD || 0,
                        transportCostUSD: prod.transportCostUSD || 0,
                        categoryId: newCat.id,
                        branchId: newBranch.id
                    }
                });
                clonedProductsCount++;
            }
        }
    }

    console.log(`✅ Cloned ${clonedCategoriesCount} categories and ${clonedProductsCount} products with 0 stock.`);

    // 6. Create default cashier user for this branch
    const username = 'jawdanew';
    const rawPassword = '123456';
    const passwordHash = crypto.createHash('sha256').update(rawPassword).digest('hex');

    const existingUser = await prisma.user.findUnique({
        where: { username }
    });

    if (!existingUser) {
        const newUser = await prisma.user.create({
            data: {
                username,
                password: passwordHash,
                role: 'CASHIER',
                branchId: newBranch.id
            }
        });
        console.log(`✅ Created cashier user: "${newUser.username}" (password: ${rawPassword}) for branch ID: ${newBranch.id}`);
    } else {
        console.log(`ℹ️ User "${username}" already exists.`);
    }

    console.log('\n🎉 ALL DONE! Branch "الجودة الجديد" is fully initialized and ready for operations!');
}

main()
    .catch((err) => {
        console.error('❌ Error initializing branch:', err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
