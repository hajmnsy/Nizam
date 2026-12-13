export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'تنزيل النسخة الاحتياطية متاح لمدير النظام فقط' }, { status: 403 })
        }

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
            prisma.branch.findMany({ orderBy: { id: 'asc' } }),
            prisma.setting.findMany(),
            prisma.category.findMany(),
            prisma.product.findMany(),
            prisma.customer.findMany(),
            prisma.customerDeposit.findMany(),
            prisma.supplier.findMany(),
            prisma.supplierDeposit.findMany(),
            prisma.sale.findMany({ include: { items: true, payments: true } }),
            prisma.purchase.findMany({ include: { items: true } }),
            prisma.goodsReceipt.findMany({ include: { items: true } }),
            prisma.stockTransfer.findMany({ include: { items: true } }),
            prisma.truckTrip.findMany({ include: { payments: true } }),
            prisma.cheque.findMany(),
            prisma.expense.findMany(),
            prisma.employee.findMany(),
            prisma.shiftClose.findMany(),
            prisma.stocktakeSession.findMany({ include: { items: true } }),
            prisma.bankReceiptRegistry.findMany()
        ])

        const payload = {
            meta: {
                system: 'المصنع السوداني الماليزي — Nizam v2',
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
            summary: `تنزيل نسخة احتياطية كاملة لقاعدة البيانات بواسطة (${auth.displayName})`,
            details: payload.meta.counts,
            auth
        })

        const dateTag = new Date().toISOString().slice(0, 10)
        return new NextResponse(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="nizam-v2-backup-${dateTag}.json"`
            }
        })
    } catch (error) {
        console.error('Error generating full backup:', error)
        return NextResponse.json({ error: 'فشل إنشاء النسخة الاحتياطية' }, { status: 500 })
    }
}
