const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
    const users = await prisma.user.findMany({ select: { id: true, username: true, role: true, branchId: true } });
    console.log('USERS:', JSON.stringify(users, null, 2));
    const branches = await prisma.branch.findMany({
        include: {
            _count: {
                select: {
                    products: true,
                    categories: true,
                    sales: true,
                    users: true,
                    settings: true
                }
            }
        }
    });
    console.log('BRANCHES:', JSON.stringify(branches, null, 2));
}
main().finally(() => prisma.$disconnect());
