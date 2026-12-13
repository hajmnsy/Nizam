export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'تنزيل النسخة الاحتياطية متاح لمدير المنشأة فقط' }, { status: 403 })
        }

        const bFilter = { in: auth.tenantBranchIds }

        const [
            branches,
            settings,
            categories,
            products,
            customers,
            customerDeposits,
            suppliers,
            supplierDeposits,
            sales,
            purchases,
            goodsReceipts,
            stockTransfers,
            truckTrips,
            cheques,
            expenses,
            employees,
            shiftCloses,
            stocktakeSessions,
            bankReceipts
        ] = await Promise.all([
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.setting.findMany({ where: { branchId: bFilter } }),
            prisma.category.findMany({ where: { branchId: bFilter } }),
            prisma.product.findMany({ where: { branchId: bFilter } }),
            prisma.customer.findMany({ where: { branchId: bFilter } }),
            prisma.customerDeposit.findMany({ where: { branchId: bFilter } }),
            prisma.supplier.findMany({ where: { branchId: bFilter } }),
            prisma.supplierDeposit.findMany({ where: { branchId: bFilter } }),
            prisma.sale.findMany({ where: { branchId: bFilter }, include: { items: true, payments: true } }),
            prisma.purchase.findMany({ where: { branchId: bFilter }, include: { items: true } }),
            prisma.goodsReceipt.findMany({ where: { branchId: bFilter }, include: { items: true } }),
            prisma.stockTransfer.findMany({ where: { fromBranchId: bFilter }, include: { items: true } }),
            prisma.truckTrip.findMany({ where: { branchId: bFilter }, include: { payments: true } }),
            prisma.cheque.findMany({ where: { branchId: bFilter } }),
            prisma.expense.findMany({ where: { branchId: bFilter } }),
            prisma.employee.findMany({ where: { branchId: bFilter } }),
            prisma.shiftClose.findMany({ where: { branchId: bFilter } }),
            prisma.stocktakeSession.findMany({ where: { branchId: bFilter }, include: { items: true } }),
            prisma.bankReceiptRegistry.findMany({ where: { tenantId: auth.tenantId } })
        ])

        const payload = {
            meta: {
                system: `${auth.tenant.name} — Nizam Cloud ERP`,
                tenantSlug: auth.tenant.slug,
                exportedAt: new Date().toISOString(),
                exportedBy: auth.displayName,
                counts: {
                    branches: branches.length,
                    products: products.length,
                    customers: customers.length,
                    suppliers: suppliers.length,
                    sales: sales.length,
                    purchases: purchases.length,
                    goodsReceipts: goodsReceipts.length,
                    stockTransfers: stockTransfers.length,
                    truckTrips: truckTrips.length,
                    cheques: cheques.length,
                    expenses: expenses.length,
                    employees: employees.length,
                    shiftCloses: shiftCloses.length,
                    stocktakeSessions: stocktakeSessions.length
                }
            },
            data: {
                branches,
                settings,
                categories,
                products,
                customers,
                customerDeposits,
                suppliers,
                supplierDeposits,
                sales,
                purchases,
                goodsReceipts,
                stockTransfers,
                truckTrips,
                cheques,
                expenses,
                employees,
                shiftCloses,
                stocktakeSessions,
                bankReceipts
            }
        }

        await recordAuditLog({
            action: 'BACKUP_DOWNLOAD',
            severity: 'INFO',
            entityType: 'SYSTEM',
            entityId: 'FULL_BACKUP',
            summary: `تنزيل نسخة احتياطية كاملة لبيانات (${auth.tenant.name}) بواسطة (${auth.displayName})`,
            details: payload.meta.counts,
            auth
        })

        const dateTag = new Date().toISOString().slice(0, 10)
        return new NextResponse(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="${auth.tenant.slug}-backup-${dateTag}.json"`
            }
        })
    } catch (error) {
        console.error('Error generating full backup:', error)
        return NextResponse.json({ error: 'فشل إنشاء النسخة الاحتياطية' }, { status: 500 })
    }
}
