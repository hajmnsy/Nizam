export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { normalizePlanKey, parseTenantModules, SAAS_PLANS, serializeTenantPublic } from '@/lib/tenant'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'صلاحية Super Admin مطلوبة' }, { status: 403 })
        }

        const tenantId = parseInt(params.id, 10)
        if (isNaN(tenantId)) return NextResponse.json({ error: 'معرف الشركة غير صالح' }, { status: 400 })

        const existing = await prisma.tenant.findUnique({ where: { id: tenantId } })
        if (!existing) return NextResponse.json({ error: 'المنشأة غير موجودة' }, { status: 404 })

        const body = await request.json()
        const updateData: any = {}

        const effectivePlan = body.plan ? normalizePlanKey(body.plan) : normalizePlanKey(existing.plan)

        if (body.plan) {
            const planCfg = SAAS_PLANS[effectivePlan]
            updateData.plan = effectivePlan
            updateData.maxBranches = body.maxBranches ? parseInt(String(body.maxBranches), 10) : planCfg.maxBranches
            updateData.maxUsers = body.maxUsers ? parseInt(String(body.maxUsers), 10) : planCfg.maxUsers
            updateData.enabledModules = JSON.stringify(
                body.enabledModules && typeof body.enabledModules === 'object'
                    ? parseTenantModules(body.enabledModules, effectivePlan)
                    : planCfg.entitledModules
            )
        } else {
            if (body.maxBranches !== undefined) updateData.maxBranches = Math.max(1, parseInt(String(body.maxBranches), 10) || 1)
            if (body.maxUsers !== undefined) updateData.maxUsers = Math.max(1, parseInt(String(body.maxUsers), 10) || 1)
            if (body.enabledModules && typeof body.enabledModules === 'object') {
                updateData.enabledModules = JSON.stringify(parseTenantModules(body.enabledModules, effectivePlan))
            }
        }

        if (body.subscriptionStatus) {
            const st = String(body.subscriptionStatus).toUpperCase()
            if (['ACTIVE', 'TRIAL', 'READ_ONLY', 'SUSPENDED'].includes(st)) {
                updateData.subscriptionStatus = st
                updateData.isActive = st !== 'SUSPENDED'
            }
        }

        if (typeof body.isActive === 'boolean') {
            updateData.isActive = body.isActive
        }

        const extendDays = parseInt(String(body.extendDays || '0'), 10)
        if (!isNaN(extendDays) && extendDays !== 0) {
            const baseMs = Math.max(
                Date.now(),
                existing.subscriptionEndsAt ? existing.subscriptionEndsAt.getTime() : 0,
                existing.trialEndsAt ? existing.trialEndsAt.getTime() : 0
            )
            const nextDate = new Date(baseMs + extendDays * 24 * 60 * 60 * 1000)
            if ((updateData.plan || existing.plan) === 'TRIAL' && updateData.subscriptionStatus === 'TRIAL') {
                updateData.trialEndsAt = nextDate
            } else {
                updateData.subscriptionEndsAt = nextDate
                if (!updateData.subscriptionStatus) updateData.subscriptionStatus = 'ACTIVE'
                updateData.isActive = true
            }
        }

        if (body.subscriptionEndsAt) {
            updateData.subscriptionEndsAt = new Date(body.subscriptionEndsAt)
        }

        const updated = await prisma.tenant.update({
            where: { id: tenantId },
            data: updateData
        })

        return NextResponse.json({
            success: true,
            tenant: serializeTenantPublic(updated)
        })
    } catch (error: any) {
        console.error('Super admin update tenant error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث بيانات المنشأة' }, { status: 500 })
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth || !auth.isSuperAdmin) {
            return NextResponse.json({ error: 'صلاحية Super Admin مطلوبة' }, { status: 403 })
        }

        const tenantId = parseInt(params.id, 10)
        if (isNaN(tenantId)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const superAdminHome = await prisma.user.findUnique({
            where: { id: auth.userId },
            select: { tenantId: true }
        })
        if (superAdminHome?.tenantId === tenantId) {
            return NextResponse.json(
                { error: 'لا يمكن حذف المنشأة الرئيسية المرتبطة بحساب مدير المنصة' },
                { status: 400 }
            )
        }

        const branches = await prisma.branch.findMany({
            where: { tenantId },
            select: { id: true }
        })
        const branchIds = branches.map(b => b.id)

        await prisma.$transaction(
            async tx => {
                // Batch 1: Leaf & transactional child tables (parallelized for low-latency cloud DBs)
                await Promise.all([
                    tx.bankStatementLine.deleteMany({ where: { tenantId } }),
                    tx.companyDocument.deleteMany({ where: { tenantId } }),
                    tx.projectContract.deleteMany({ where: { tenantId } }),
                    tx.qualityInspection.deleteMany({ where: { tenantId } }),
                    tx.maintenanceOrder.deleteMany({ where: { tenantId } }),
                    tx.tenantApiKey.deleteMany({ where: { tenantId } }),
                    tx.tenantWebhook.deleteMany({ where: { tenantId } }),
                    tx.supplierRfq.deleteMany({ where: { tenantId } }),
                    tx.crmLead.deleteMany({ where: { tenantId } }),
                    tx.budgetItem.deleteMany({ where: { tenantId } }),
                    tx.assetDepreciation.deleteMany({ where: { tenantId } }),
                    tx.fixedAsset.deleteMany({ where: { tenantId } }),
                    tx.productionOrder.deleteMany({ where: { tenantId } }),
                    tx.billOfMaterials.deleteMany({ where: { tenantId } }),
                    tx.approvalRequest.deleteMany({ where: { tenantId } }),
                    tx.employeeAttendance.deleteMany({ where: { tenantId } }),
                    tx.employeeLeave.deleteMany({ where: { tenantId } }),
                    tx.employeeLoan.deleteMany({ where: { tenantId } }),
                    tx.employeeCustody.deleteMany({ where: { tenantId } }),
                    tx.journalLine.deleteMany({ where: { tenantId } }),
                    tx.monthlyPayrollRate.deleteMany({ where: { tenantId } }),
                    tx.subscriptionPayment.deleteMany({ where: { tenantId } }),
                    tx.bankReceiptRegistry.deleteMany({ where: { tenantId } }),
                    ...(branchIds.length > 0
                        ? [
                              tx.saleReturn.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.goodsReceipt.deleteMany({
                                  where: { OR: [{ branchId: { in: branchIds } }, { warehouseBranchId: { in: branchIds } }] }
                              }),
                              tx.stockTransfer.deleteMany({
                                  where: { OR: [{ fromBranchId: { in: branchIds } }, { toBranchId: { in: branchIds } }] }
                              }),
                              tx.truckTrip.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.stocktakeSession.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.cheque.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.shiftClose.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.auditLog.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.duplicateReceiptAttempt.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.expense.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.customerDeposit.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.supplierDeposit.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.setting.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.notification.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.exchangeRateHistory.deleteMany({ where: { branchId: { in: branchIds } } })
                          ]
                        : [])
                ])

                // Batch 2: Journals, CoA, Periods, Employees, Sales, Purchases
                await Promise.all([
                    tx.journalEntry.deleteMany({ where: { tenantId } }),
                    tx.glAccount.deleteMany({ where: { tenantId } }),
                    tx.fiscalPeriod.deleteMany({ where: { tenantId } }),
                    ...(branchIds.length > 0
                        ? [
                              tx.employee.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.sale.deleteMany({ where: { branchId: { in: branchIds } } }),
                              tx.purchase.deleteMany({ where: { branchId: { in: branchIds } } })
                          ]
                        : [])
                ])

                // Batch 3: Customers, Suppliers, Products
                if (branchIds.length > 0) {
                    await Promise.all([
                        tx.customer.deleteMany({ where: { branchId: { in: branchIds } } }),
                        tx.supplier.deleteMany({ where: { branchId: { in: branchIds } } }),
                        tx.product.deleteMany({ where: { branchId: { in: branchIds } } })
                    ])
                    await tx.category.deleteMany({ where: { branchId: { in: branchIds } } })
                }

                await tx.user.deleteMany({ where: { tenantId, role: { not: 'SUPER_ADMIN' } } })
                await tx.tenant.delete({ where: { id: tenantId } })
            },
            { maxWait: 15000, timeout: 30000 }
        )

        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('Super admin delete tenant error:', error)
        return NextResponse.json({ error: error?.message || 'فشل حذف المنشأة' }, { status: 500 })
    }
}
