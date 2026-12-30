export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isAdmin) {
            return NextResponse.json({ error: 'تنزيل النسخة الاحتياطية متاح لمدير المنشأة فقط' }, { status: 403 })
        }

        const tId = auth.tenantId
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
            bankReceipts,
            glAccounts,
            journalEntries,
            fiscalPeriods,
            fixedAssets,
            budgetItems,
            crmLeads,
            supplierRfqs,
            projectContracts,
            qualityInspections,
            maintenanceOrders,
            bankStatementLines,
            companyDocuments,
            priceLists,
            salesTargets,
            employeeLoans
        ] = await Promise.all([
            prisma.branch.findMany({ where: { tenantId: tId }, orderBy: { id: 'asc' } }),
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
            prisma.bankReceiptRegistry.findMany({ where: { tenantId: tId } }),
            prisma.glAccount.findMany({ where: { tenantId: tId }, orderBy: { code: 'asc' } }),
            prisma.journalEntry.findMany({ where: { tenantId: tId }, include: { lines: true }, orderBy: { entryNumber: 'asc' } }),
            prisma.fiscalPeriod.findMany({ where: { tenantId: tId } }),
            prisma.fixedAsset.findMany({ where: { tenantId: tId } }),
            prisma.budgetItem.findMany({ where: { tenantId: tId } }),
            prisma.crmLead.findMany({ where: { tenantId: tId } }),
            prisma.supplierRfq.findMany({ where: { tenantId: tId }, include: { quotes: true } }),
            prisma.projectContract.findMany({ where: { tenantId: tId }, include: { milestones: true } }),
            prisma.qualityInspection.findMany({ where: { tenantId: tId } }),
            prisma.maintenanceOrder.findMany({ where: { tenantId: tId } }),
            prisma.bankStatementLine.findMany({ where: { tenantId: tId } }),
            prisma.companyDocument.findMany({ where: { tenantId: tId } }),
            prisma.priceList.findMany({ where: { tenantId: tId }, include: { items: true } }),
            prisma.salesTarget.findMany({ where: { tenantId: tId } }),
            prisma.employeeLoan.findMany({ where: { tenantId: tId }, include: { repayments: true } })
        ])

        const dataBlock = {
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
            bankReceipts,
            glAccounts,
            journalEntries,
            fiscalPeriods,
            fixedAssets,
            budgetItems,
            crmLeads,
            supplierRfqs,
            projectContracts,
            qualityInspections,
            maintenanceOrders,
            bankStatementLines,
            companyDocuments,
            priceLists,
            salesTargets,
            employeeLoans
        }

        const sha256Checksum = crypto.createHash('sha256').update(JSON.stringify(dataBlock)).digest('hex')

        const counts = {
            tablesExported: Object.keys(dataBlock).length,
            branches: branches.length,
            products: products.length,
            customers: customers.length,
            suppliers: suppliers.length,
            sales: sales.length,
            purchases: purchases.length,
            glAccounts: glAccounts.length,
            journalEntries: journalEntries.length,
            fixedAssets: fixedAssets.length,
            projectContracts: projectContracts.length,
            companyDocuments: companyDocuments.length,
            priceLists: priceLists.length,
            salesTargets: salesTargets.length
        }

        const payload = {
            meta: {
                system: `${auth.tenant.name} — Mizan ERP Enterprise Sovereign Backup`,
                schemaVersion: 'MIZAN-ERP-26.0',
                tenantSlug: auth.tenant.slug,
                exportedAt: new Date().toISOString(),
                exportedBy: auth.displayName,
                sha256Checksum,
                counts
            },
            data: dataBlock
        }

        await recordAuditLog({
            action: 'BACKUP_DOWNLOAD',
            severity: 'INFO',
            entityType: 'SYSTEM',
            entityId: 'FULL_BACKUP',
            summary: `تنزيل نسخة احتياطية سيادية شاملة (${counts.tablesExported} جدولاً • SHA-256: ${sha256Checksum.slice(0, 12)}) لبيانات (${auth.tenant.name})`,
            details: counts,
            auth
        })

        const dateTag = new Date().toISOString().slice(0, 10)
        return new NextResponse(JSON.stringify(payload, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="${auth.tenant.slug}-sovereign-backup-${dateTag}.json"`
            }
        })
    } catch (error) {
        console.error('Error generating full backup:', error)
        return NextResponse.json({ error: 'فشل إنشاء النسخة الاحتياطية السيادية' }, { status: 500 })
    }
}
