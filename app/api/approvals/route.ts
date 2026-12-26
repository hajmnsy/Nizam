export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const isAdmin = auth?.role === 'ADMIN'

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId')
        const statusParam = searchParams.get('status')

        const reqWhere: any = {}
        if (!isAdmin) {
            reqWhere.branchId = activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const b = parseInt(branchParam, 10)
            if (!isNaN(b)) reqWhere.branchId = b
        }
        if (statusParam && statusParam !== 'ALL') {
            reqWhere.status = statusParam
        }

        const branchFilter =
            !isAdmin
                ? { branchId: activeBranchId }
                : branchParam && branchParam !== 'ALL' && !isNaN(parseInt(branchParam, 10))
                ? { branchId: parseInt(branchParam, 10) }
                : {}

        const [requests, pendingLeaves, customers, purchases, branches] = await Promise.all([
            prisma.approvalRequest.findMany({
                where: reqWhere,
                include: {
                    branch: { select: { id: true, name: true, code: true } }
                },
                orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
                take: 150
            }),
            prisma.employeeLeave.findMany({
                where: { status: 'PENDING', ...branchFilter },
                include: {
                    employee: { select: { id: true, employeeCode: true, name: true, jobTitle: true, annualLeaveQuota: true } },
                    branch: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 50
            }),
            prisma.customer.findMany({
                where: branchFilter,
                include: {
                    branch: { select: { id: true, name: true } },
                    sales: {
                        where: { status: 'CREDIT', remainingAmount: { gt: 0 } },
                        select: { id: true, invoiceNumber: true, remainingAmount: true, createdAt: true }
                    }
                },
                orderBy: [{ creditLimit: 'desc' }, { name: 'asc' }]
            }),
            prisma.purchase.findMany({
                where: {
                    ...branchFilter,
                    receiptStatus: { in: ['PENDING', 'PARTIAL', 'VARIANCE'] }
                },
                include: {
                    branch: { select: { id: true, name: true } },
                    items: { select: { quantity: true } },
                    goodsReceipts: {
                        include: {
                            items: { select: { receivedQuantity: true, scrapQuantity: true } },
                            truckTrip: { select: { tripNumber: true, plateNumber: true } }
                        }
                    }
                },
                orderBy: { createdAt: 'desc' },
                take: 60
            }),
            prisma.branch.findMany({ orderBy: { id: 'asc' }, select: { id: true, name: true, code: true } })
        ])

        const creditControl = customers.map(c => {
            const currentDebtSDG = Math.round(
                c.sales.reduce((sum, s) => sum + Math.max(0, Number(s.remainingAmount || 0)), 0)
            )
            const creditLimit = Math.round(Number(c.creditLimit || 0))
            const availableCreditSDG = creditLimit > 0 ? Math.round(creditLimit - currentDebtSDG) : null
            const utilizationPct =
                creditLimit > 0 ? Number(((currentDebtSDG / creditLimit) * 100).toFixed(1)) : 0
            const riskStatus: 'EXCEEDED' | 'WARNING' | 'OK' | 'UNLIMITED' =
                creditLimit <= 0
                    ? 'UNLIMITED'
                    : currentDebtSDG > creditLimit
                    ? 'EXCEEDED'
                    : utilizationPct >= 80
                    ? 'WARNING'
                    : 'OK'

            return {
                id: c.id,
                name: c.name,
                phone: c.phone,
                company: c.company,
                branchId: c.branchId,
                branchName: c.branch?.name || '',
                creditLimit,
                currentDebtSDG,
                availableCreditSDG,
                utilizationPct,
                openInvoicesCount: c.sales.length,
                riskStatus
            }
        })

        // Sort highest credit risk first
        const riskRank = { EXCEEDED: 0, WARNING: 1, OK: 2, UNLIMITED: 3 }
        creditControl.sort((a, b) => riskRank[a.riskStatus] - riskRank[b.riskStatus] || b.currentDebtSDG - a.currentDebtSDG)

        const mm3WayMatch = purchases.map(p => {
            const orderedQty = p.items.reduce((s, it) => s + (it.quantity || 0), 0)
            const receivedQty = p.goodsReceipts.reduce(
                (s, gr) => s + gr.items.reduce((gs, gi) => gs + (gi.receivedQuantity || 0), 0),
                0
            )
            const scrapQty = p.goodsReceipts.reduce(
                (s, gr) => s + gr.items.reduce((gs, gi) => gs + (gi.scrapQuantity || 0), 0),
                0
            )
            return {
                id: p.id,
                invoiceNumber: p.invoiceNumber || String(p.id),
                supplier: p.supplier || 'مورد',
                total: p.total,
                currency: p.currency,
                receiptStatus: p.receiptStatus,
                branchName: p.branch?.name || '',
                orderedQty,
                receivedQty,
                scrapQty,
                varianceQty: receivedQty - orderedQty,
                receiptsCount: p.goodsReceipts.length,
                createdAt: p.createdAt
            }
        })

        const pendingApprovalsCount = requests.filter(r => r.status === 'PENDING').length
        const counts = {
            pendingApprovals: pendingApprovalsCount,
            pendingLeaves: pendingLeaves.length,
            exceededCreditCount: creditControl.filter(c => c.riskStatus === 'EXCEEDED' || c.riskStatus === 'WARNING').length,
            mmVarianceCount: mm3WayMatch.length,
            totalActionItems: pendingApprovalsCount + pendingLeaves.length
        }

        return NextResponse.json({
            isAdmin,
            requests,
            pendingLeaves,
            creditControl,
            mm3WayMatch,
            branches,
            counts
        })
    } catch (error) {
        console.error('Failed to fetch approvals center:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات مركز الاعتمادات والائتمان' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const activeBranchId = auth ? auth.activeBranchId : await resolveBranchId()
        const json = await request.json()

        const allowedTypes = [
            'CREDIT_LIMIT_OVERRIDE',
            'BELOW_MIN_MARGIN_SALE',
            'PURCHASE_ORDER',
            'LARGE_EXPENSE',
            'GENERAL'
        ]
        const type = allowedTypes.includes(json.type) ? json.type : 'GENERAL'
        const title = String(json.title || '').trim()
        if (!title) {
            return NextResponse.json({ error: 'عنوان طلب الاعتماد مطلوب' }, { status: 400 })
        }

        const maxReq = await prisma.approvalRequest.aggregate({ _max: { requestNumber: true } })
        const nextNum = (maxReq._max.requestNumber || 0) + 1

        const targetBranchId =
            json.branchId && !isNaN(parseInt(String(json.branchId), 10))
                ? parseInt(String(json.branchId), 10)
                : activeBranchId

        const created = await prisma.approvalRequest.create({
            data: {
                requestNumber: nextNum,
                type,
                status: 'PENDING',
                priority: ['NORMAL', 'HIGH', 'URGENT'].includes(json.priority) ? json.priority : 'HIGH',
                title,
                summary: json.summary ? String(json.summary).trim() : null,
                amount: Math.max(0, parseFloat(String(json.amount || '0')) || 0),
                currency: json.currency || 'SDG',
                customerId: json.customerId ? parseInt(String(json.customerId), 10) : null,
                customerName: json.customerName ? String(json.customerName).trim() : null,
                requesterNotes: json.requesterNotes ? String(json.requesterNotes).trim() : null,
                payloadJson:
                    json.payload !== undefined
                        ? typeof json.payload === 'string'
                            ? json.payload
                            : JSON.stringify(json.payload)
                        : null,
                branchId: targetBranchId,
                requestedById: auth?.userId ?? null,
                requestedByName: auth?.displayName ?? 'موظف الفرع'
            },
            include: {
                branch: { select: { id: true, name: true } }
            }
        })

        // Notify management immediately
        await prisma.notification.create({
            data: {
                title: `🔔 طلب اعتماد جديد #APR-${String(created.requestNumber).padStart(4, '0')}`,
                message: `${title} — مرسل بواسطة (${created.requestedByName}) من (${created.branch?.name || 'الفرع'})${created.requesterNotes ? ` — ملاحظة: ${created.requesterNotes}` : ''}`,
                type: 'WARNING',
                branchId: targetBranchId
            }
        })

        await recordAuditLog({
            action: 'APPROVAL_REQUEST_CREATE',
            severity: 'WARNING',
            entityType: 'APPROVAL_REQUEST',
            entityId: created.id,
            summary: `إرسال طلب اعتماد #APR-${String(created.requestNumber).padStart(4, '0')} (${type}): ${title}`,
            details: { type, amount: created.amount, customerName: created.customerName },
            auth,
            branchId: targetBranchId
        })

        return NextResponse.json({ success: true, request: created }, { status: 201 })
    } catch (error) {
        console.error('Failed to create approval request:', error)
        return NextResponse.json({ error: 'تعذر إرسال طلب الاعتماد' }, { status: 500 })
    }
}
