export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { toPeriodKey } from '@/lib/accounting'

export interface RadarAlertItem {
    id: string
    module: 'CO-OM' | 'FI-AA' | 'FD32' | 'MRP' | 'TREASURY' | 'CRM' | 'RFQ' | 'WAREHOUSE' | 'QM' | 'PM' | 'PS' | 'FI-BL' | 'DMS'
    severity: 'CRITICAL' | 'WARNING' | 'INFO'
    title: string
    detail: string
    href: string
    count?: number
}

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const tenantId = auth.tenantId
        const branchIds = auth.tenantBranchIds
        const now = new Date()
        const periodKey = toPeriodKey(now)
        const sevenDaysAhead = new Date(now.getTime() + 7 * 86400000)

        const [
            budgets,
            glLines,
            activeAssets,
            pendingApprovals,
            lowStockProducts,
            dueCheques,
            overdueLeads,
            openRfqs,
            pendingDeliveries,
            pendingQcList,
            rejectedQcCount,
            openMaintenanceList,
            activeContracts,
            unmatchedBankLines,
            expiringDocs
        ] = await Promise.all([
            prisma.budgetItem.findMany({
                where: { tenantId, periodKey, budgetType: 'EXPENSE' },
                select: { id: true, accountCode: true, accountName: true, branchId: true, plannedAmount: true, alertPct: true }
            }),
            prisma.journalLine.findMany({
                where: { tenantId, entry: { tenantId, status: 'POSTED', periodKey } },
                select: { branchId: true, debit: true, credit: true, account: { select: { code: true } } }
            }),
            prisma.fixedAsset.findMany({
                where: { tenantId, status: 'ACTIVE' },
                select: {
                    id: true,
                    purchaseCost: true,
                    salvageValue: true,
                    accumulatedDepreciation: true,
                    depreciations: { where: { periodKey }, select: { id: true } }
                }
            }),
            prisma.approvalRequest.count({ where: { tenantId, status: 'PENDING' } }),
            prisma.product.findMany({
                where: { branchId: { in: branchIds }, minStock: { gt: 0 } },
                select: { id: true, name: true, quantity: true, minStock: true }
            }),
            prisma.cheque.count({
                where: { branchId: { in: branchIds }, status: 'PENDING', dueDate: { lte: sevenDaysAhead } }
            }),
            prisma.crmLead.count({
                where: { tenantId, stage: { notIn: ['WON', 'LOST'] }, nextFollowUp: { lt: now } }
            }),
            prisma.supplierRfq.findMany({
                where: { tenantId, status: 'OPEN' },
                select: { id: true, rfqNumber: true, title: true, _count: { select: { quotes: true } } }
            }),
            prisma.sale.count({
                where: { branchId: { in: branchIds }, status: { not: 'QUOTATION' }, deliveryStatus: { not: 'DELIVERED' } }
            }),
            prisma.qualityInspection.findMany({
                where: { tenantId, decision: 'PENDING' },
                select: { id: true, inspectionNumber: true, productName: true }
            }),
            prisma.qualityInspection.count({
                where: { tenantId, decision: 'REJECTED' }
            }),
            prisma.maintenanceOrder.findMany({
                where: { tenantId, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
                select: { id: true, orderNumber: true, assetName: true, title: true, scheduledDate: true, priority: true }
            }),
            prisma.projectContract.findMany({
                where: { tenantId, status: 'ACTIVE' },
                select: { id: true, contractNumber: true, title: true, budgetedCost: true, actualCost: true, endDate: true }
            }),
            prisma.bankStatementLine.count({
                where: { tenantId, status: 'UNMATCHED' }
            }),
            prisma.companyDocument.findMany({
                where: { tenantId, status: 'ACTIVE', expiryDate: { not: null } },
                select: { id: true, docNumber: true, title: true, expiryDate: true }
            })
        ])

        const alerts: RadarAlertItem[] = []

        // 1. CO-OM Budget Overruns & Warnings
        const actualAll = new Map<string, number>()
        const actualByBranch = new Map<string, number>()
        for (const l of glLines) {
            const net = l.debit - l.credit
            actualAll.set(l.account.code, (actualAll.get(l.account.code) || 0) + net)
            const bk = `${l.account.code}:${l.branchId}`
            actualByBranch.set(bk, (actualByBranch.get(bk) || 0) + net)
        }
        let exceededBudgets = 0
        let warningBudgets = 0
        const exceededNames: string[] = []
        for (const b of budgets) {
            const act = Math.round(b.branchId ? actualByBranch.get(`${b.accountCode}:${b.branchId}`) || 0 : actualAll.get(b.accountCode) || 0)
            const pct = b.plannedAmount > 0 ? (act / b.plannedAmount) * 100 : 0
            if (pct > 100) {
                exceededBudgets++
                exceededNames.push(`${b.accountName} (${Math.round(pct)}%)`)
            } else if (pct >= (b.alertPct || 85)) {
                warningBudgets++
            }
        }
        if (exceededBudgets > 0) {
            alerts.push({
                id: 'budget-exceeded',
                module: 'CO-OM',
                severity: 'CRITICAL',
                title: `تجاوز سقف الموازنة في ${exceededBudgets} بند`,
                detail: exceededNames.slice(0, 2).join(' • '),
                href: '/budgets',
                count: exceededBudgets
            })
        }
        if (warningBudgets > 0) {
            alerts.push({
                id: 'budget-warning',
                module: 'CO-OM',
                severity: 'WARNING',
                title: `${warningBudgets} بنود مصروفات اقتربت من سقف الموازنة (≥85%)`,
                detail: `فترة ${periodKey} — راجع الانحرافات قبل تجاوز السقف المعتمد`,
                href: '/budgets',
                count: warningBudgets
            })
        }

        // 2. FD32 Pending Manager Approvals
        if (pendingApprovals > 0) {
            alerts.push({
                id: 'approvals-pending',
                module: 'FD32',
                severity: 'CRITICAL',
                title: `${pendingApprovals} طلبات اعتماد بانتظار قرار المدير`,
                detail: 'تجاوز سقف ائتمان أو بيع بأقل من الهامش المسموح',
                href: '/approvals',
                count: pendingApprovals
            })
        }

        // 3. MRP Low Stock Alerts
        const criticalLow = lowStockProducts.filter(p => p.quantity <= p.minStock)
        if (criticalLow.length > 0) {
            alerts.push({
                id: 'mrp-low-stock',
                module: 'MRP',
                severity: criticalLow.some(p => p.quantity <= 0) ? 'CRITICAL' : 'WARNING',
                title: `${criticalLow.length} أصناف وصلت للحد الأدنى للمخزون`,
                detail: criticalLow.slice(0, 2).map(p => `${p.name} (${p.quantity})`).join(' • '),
                href: '/executive',
                count: criticalLow.length
            })
        }

        // 4. FI-AA Unposted Monthly Depreciation
        const dueDepAssets = activeAssets.filter(
            a => a.purchaseCost - a.salvageValue - a.accumulatedDepreciation > 0.5 && a.depreciations.length === 0
        )
        if (dueDepAssets.length > 0) {
            alerts.push({
                id: 'fiaa-depreciation-due',
                module: 'FI-AA',
                severity: 'WARNING',
                title: `إهلاك شهري مستحق لـ ${dueDepAssets.length} أصل ثابت (${periodKey})`,
                detail: 'اضغط لتشغيل دورة الإهلاك الشهري (AFAB) وترحيل القيود لدفتر الأستاذ',
                href: '/assets',
                count: dueDepAssets.length
            })
        }

        // 5. Treasury Due Cheques
        if (dueCheques > 0) {
            alerts.push({
                id: 'cheques-due',
                module: 'TREASURY',
                severity: 'WARNING',
                title: `${dueCheques} شيكات مستحقة خلال 7 أيام أو متأخرة`,
                detail: 'يرجى مراجعة مواعيد التحصيل والسداد في صفحة الشيكات',
                href: '/cheques',
                count: dueCheques
            })
        }

        // 6. CRM Overdue Follow-ups
        if (overdueLeads > 0) {
            alerts.push({
                id: 'crm-overdue',
                module: 'CRM',
                severity: 'WARNING',
                title: `${overdueLeads} فرص بيعية بمتابعات متأخرة`,
                detail: 'فرص مفتوحة تجاوزت موعد التواصل المحدد مع العميل',
                href: '/crm',
                count: overdueLeads
            })
        }

        // 7. RFQ Ready to Award
        const readyRfqs = openRfqs.filter(r => r._count.quotes >= 2)
        if (readyRfqs.length > 0) {
            alerts.push({
                id: 'rfq-ready',
                module: 'RFQ',
                severity: 'INFO',
                title: `${readyRfqs.length} طلبات عروض أسعار جاهزة للترسية`,
                detail: readyRfqs.slice(0, 2).map(r => `#RFQ-${String(r.rfqNumber).padStart(4, '0')}`).join(' • '),
                href: '/rfq',
                count: readyRfqs.length
            })
        }

        // 8. Warehouse Pending Deliveries
        if (pendingDeliveries > 0) {
            alerts.push({
                id: 'warehouse-pending',
                module: 'WAREHOUSE',
                severity: 'INFO',
                title: `${pendingDeliveries} فواتير مباعة بانتظار الاستلام من المخزن`,
                detail: 'جاهزة للصرف والتحقق بالباركود من شاشة المخزن',
                href: '/warehouse',
                count: pendingDeliveries
            })
        }

        // 9. SAP QM Pending / Rejected Quality Inspections
        if (pendingQcList.length > 0) {
            alerts.push({
                id: 'qm-pending',
                module: 'QM',
                severity: 'WARNING',
                title: `${pendingQcList.length} فحوصات جودة بانتظار الاعتماد والإفراج`,
                detail: pendingQcList.slice(0, 2).map(q => `#QC-${String(q.inspectionNumber).padStart(4, '0')} (${q.productName})`).join(' • '),
                href: '/operations?tab=QM',
                count: pendingQcList.length
            })
        }
        if (rejectedQcCount > 0) {
            alerts.push({
                id: 'qm-rejected',
                module: 'QM',
                severity: 'CRITICAL',
                title: `${rejectedQcCount} تشغيلات مرفوضة في فحص الجودة (إسكراب/حجز)`,
                detail: 'يرجى مراجعة أسباب الرفض والإجراء التصحيحي في شاشة الجودة',
                href: '/operations?tab=QM',
                count: rejectedQcCount
            })
        }

        // 10. SAP PM Overdue / Upcoming Asset Maintenance Orders
        const overduePm = openMaintenanceList.filter(m => new Date(m.scheduledDate).getTime() < now.getTime())
        const upcomingPm = openMaintenanceList.filter(
            m => new Date(m.scheduledDate).getTime() >= now.getTime() && new Date(m.scheduledDate).getTime() <= sevenDaysAhead.getTime()
        )
        if (overduePm.length > 0) {
            alerts.push({
                id: 'pm-overdue',
                module: 'PM',
                severity: 'CRITICAL',
                title: `${overduePm.length} أوامر صيانة متأخرة عن الموعد المحدد`,
                detail: overduePm.slice(0, 2).map(m => `#PM-${String(m.orderNumber).padStart(4, '0')} — ${m.assetName}`).join(' • '),
                href: '/operations?tab=PM',
                count: overduePm.length
            })
        } else if (upcomingPm.length > 0) {
            alerts.push({
                id: 'pm-upcoming',
                module: 'PM',
                severity: 'WARNING',
                title: `${upcomingPm.length} صيانات وقائية مجدولة خلال 7 أيام`,
                detail: upcomingPm.slice(0, 2).map(m => `${m.assetName}: ${m.title}`).join(' • '),
                href: '/operations?tab=PM',
                count: upcomingPm.length
            })
        }

        // 11. SAP PS Active Contracts Over-Budget or Approaching Deadline (14 days)
        const fourteenDaysAhead = new Date(now.getTime() + 14 * 86400000)
        const overBudgetContracts = activeContracts.filter(c => c.budgetedCost > 0 && c.actualCost > c.budgetedCost)
        const dueSoonContracts = activeContracts.filter(c => c.endDate && new Date(c.endDate).getTime() <= fourteenDaysAhead.getTime())
        if (overBudgetContracts.length > 0) {
            alerts.push({
                id: 'ps-overbudget',
                module: 'PS',
                severity: 'CRITICAL',
                title: `${overBudgetContracts.length} عقود/مشاريع تجاوزت التكلفة التقديرية`,
                detail: overBudgetContracts.slice(0, 2).map(c => `#PRJ-${String(c.contractNumber).padStart(4, '0')} — ${c.title}`).join(' • '),
                href: '/projects',
                count: overBudgetContracts.length
            })
        } else if (dueSoonContracts.length > 0) {
            alerts.push({
                id: 'ps-deadline',
                module: 'PS',
                severity: 'WARNING',
                title: `${dueSoonContracts.length} عقود توريد تقترب من موعد التسليم النهائي`,
                detail: dueSoonContracts.slice(0, 2).map(c => `#PRJ-${String(c.contractNumber).padStart(4, '0')} — ${c.title}`).join(' • '),
                href: '/projects',
                count: dueSoonContracts.length
            })
        }

        // 12. SAP FI-BL Unreconciled Bank Statement Lines
        if (unmatchedBankLines > 0) {
            alerts.push({
                id: 'fibl-unmatched',
                module: 'FI-BL',
                severity: 'WARNING',
                title: `${unmatchedBankLines} سطور في كشف البنك غير مطابقة مع دفتر الأستاذ`,
                detail: 'راجع الفروقات والعمولات البنكية لتشغيل المطابقة التلقائية (FI-BL)',
                href: '/reconciliation',
                count: unmatchedBankLines
            })
        }

        // 13. Enterprise DMS Expiring / Expired Official Documents & Licenses
        const thirtyDaysAhead = new Date(now.getTime() + 30 * 86400000)
        const expiredDocs = expiringDocs.filter(d => d.expiryDate && new Date(d.expiryDate).getTime() < now.getTime())
        const soonDocs = expiringDocs.filter(
            d => d.expiryDate && new Date(d.expiryDate).getTime() >= now.getTime() && new Date(d.expiryDate).getTime() <= thirtyDaysAhead.getTime()
        )
        if (expiredDocs.length > 0) {
            alerts.push({
                id: 'dms-expired',
                module: 'DMS',
                severity: 'CRITICAL',
                title: `${expiredDocs.length} تراخيص أو مستندات رسمية منتهية الصلاحية`,
                detail: expiredDocs.slice(0, 2).map(d => `#DOC-${String(d.docNumber).padStart(4, '0')} — ${d.title}`).join(' • '),
                href: '/documents',
                count: expiredDocs.length
            })
        } else if (soonDocs.length > 0) {
            alerts.push({
                id: 'dms-expiring-soon',
                module: 'DMS',
                severity: 'WARNING',
                title: `${soonDocs.length} مستندات وتراخيص تنتهي خلال 30 يوماً`,
                detail: soonDocs.slice(0, 2).map(d => `#DOC-${String(d.docNumber).padStart(4, '0')} — ${d.title}`).join(' • '),
                href: '/documents',
                count: soonDocs.length
            })
        }

        const sevOrder: Record<string, number> = { CRITICAL: 0, WARNING: 1, INFO: 2 }
        alerts.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity])

        return NextResponse.json({
            periodKey,
            alerts,
            counts: {
                total: alerts.length,
                critical: alerts.filter(a => a.severity === 'CRITICAL').length,
                warning: alerts.filter(a => a.severity === 'WARNING').length,
                info: alerts.filter(a => a.severity === 'INFO').length
            }
        })
    } catch (error) {
        console.error('GET /api/alerts/radar error:', error)
        return NextResponse.json({ error: 'تعذر تحميل رادار التنبيهات' }, { status: 500 })
    }
}
