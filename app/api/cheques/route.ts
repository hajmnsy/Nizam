export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const branchParam = searchParams.get('branchId') || 'ALL'
        const statusParam = searchParams.get('status') || 'ALL'
        const directionParam = searchParams.get('direction') || 'ALL'

        const whereClause: any = { branchId: { in: auth.tenantBranchIds } }
        if (!auth.isAdmin) {
            whereClause.branchId = auth.activeBranchId
        } else if (branchParam && branchParam !== 'ALL') {
            const bId = parseInt(branchParam, 10)
            if (!isNaN(bId) && auth.tenantBranchIds.includes(bId)) whereClause.branchId = bId
        }
        if (statusParam !== 'ALL') whereClause.status = statusParam
        if (directionParam !== 'ALL') whereClause.direction = directionParam

        const [cheques, branches, customers, suppliers] = await Promise.all([
            prisma.cheque.findMany({
                where: whereClause,
                include: {
                    branch: { select: { id: true, name: true } },
                    sale: { select: { id: true, invoiceNumber: true } },
                    purchase: { select: { id: true, invoiceNumber: true } },
                    customer: { select: { id: true, name: true } },
                    supplier: { select: { id: true, name: true } }
                },
                orderBy: [{ status: 'asc' }, { dueDate: 'asc' }]
            }),
            prisma.branch.findMany({ where: { tenantId: auth.tenantId }, orderBy: { id: 'asc' } }),
            prisma.customer.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true },
                orderBy: { name: 'asc' }
            }),
            prisma.supplier.findMany({
                where: { branchId: { in: auth.tenantBranchIds } },
                select: { id: true, name: true },
                orderBy: { name: 'asc' }
            })
        ])

        const todayStart = new Date()
        todayStart.setHours(0, 0, 0, 0)
        const nowMs = todayStart.getTime()

        const enriched = cheques.map(c => {
            const dueMs = new Date(c.dueDate).setHours(0, 0, 0, 0)
            const daysUntilDue = Math.round((dueMs - nowMs) / (1000 * 60 * 60 * 24))
            const isOverdue = c.status === 'PENDING' && daysUntilDue < 0
            const isDueSoon = c.status === 'PENDING' && daysUntilDue >= 0 && daysUntilDue <= 7
            const amountSDG =
                c.currency && c.currency !== 'SDG'
                    ? Math.round(c.amount * (c.currencyRate > 0 ? c.currencyRate : 1))
                    : Math.round(c.amount)
            return {
                ...c,
                daysUntilDue,
                isOverdue,
                isDueSoon,
                amountSDG
            }
        })

        const summary = {
            totalCount: enriched.length,
            pendingCount: enriched.filter(c => c.status === 'PENDING').length,
            pendingIncomingSDG: enriched
                .filter(c => c.status === 'PENDING' && c.direction === 'INCOMING')
                .reduce((s, c) => s + c.amountSDG, 0),
            pendingOutgoingSDG: enriched
                .filter(c => c.status === 'PENDING' && c.direction === 'OUTGOING')
                .reduce((s, c) => s + c.amountSDG, 0),
            overdueCount: enriched.filter(c => c.isOverdue).length,
            dueSoonCount: enriched.filter(c => c.isDueSoon).length,
            collectedSDG: enriched
                .filter(c => c.status === 'COLLECTED')
                .reduce((s, c) => s + c.amountSDG, 0),
            bouncedCount: enriched.filter(c => c.status === 'BOUNCED').length
        }

        return NextResponse.json({
            cheques: enriched,
            branches,
            customers,
            suppliers,
            summary
        })
    } catch (error) {
        console.error('Error fetching cheques:', error)
        return NextResponse.json({ error: 'فشل تحميل سجل الشيكات' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const body = await request.json()
        const chequeNumber = String(body.chequeNumber || '').trim()
        const bankName = String(body.bankName || '').trim()
        const partyName = String(body.partyName || '').trim()
        const amount = parseFloat(String(body.amount || '0'))
        const direction = body.direction === 'OUTGOING' ? 'OUTGOING' : 'INCOMING'
        const currency = String(body.currency || 'SDG').toUpperCase()
        const currencyRate = currency === 'SDG' ? 1 : parseFloat(String(body.currencyRate || '1')) || 1
        const dueDate = body.dueDate ? new Date(`${String(body.dueDate).slice(0, 10)}T12:00:00.000+02:00`) : null
        const issueDate = body.issueDate ? new Date(`${String(body.issueDate).slice(0, 10)}T12:00:00.000+02:00`) : new Date()

        if (!chequeNumber || !bankName || !partyName || !amount || amount <= 0 || !dueDate || isNaN(dueDate.getTime())) {
            return NextResponse.json(
                { error: 'يرجى إدخال رقم الشيك، البنك، الجهة، المبلغ، وتاريخ الاستحقاق بشكل صحيح' },
                { status: 400 }
            )
        }

        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const parsedB = body.branchId ? parseInt(String(body.branchId), 10) : NaN
        const branchId =
            auth.isAdmin && !isNaN(parsedB) && auth.tenantBranchIds.includes(parsedB)
                ? parsedB
                : auth.activeBranchId

        const cheque = await prisma.cheque.create({
            data: {
                chequeNumber,
                bankName,
                direction,
                partyName,
                amount,
                currency,
                currencyRate,
                issueDate,
                dueDate,
                status: 'PENDING',
                notes: body.notes?.trim() || null,
                customerId: body.customerId ? parseInt(String(body.customerId), 10) : null,
                supplierId: body.supplierId ? parseInt(String(body.supplierId), 10) : null,
                saleId: body.saleId ? parseInt(String(body.saleId), 10) : null,
                purchaseId: body.purchaseId ? parseInt(String(body.purchaseId), 10) : null,
                branchId,
                createdById: auth.userId,
                createdByName: auth.displayName
            },
            include: {
                branch: { select: { id: true, name: true } }
            }
        })

        await recordAuditLog({
            action: 'CHEQUE_CREATE',
            severity: 'INFO',
            entityType: 'CHEQUE',
            entityId: cheque.id,
            summary: `تسجيل شيك ${direction === 'INCOMING' ? 'وارد' : 'صادر'} #${chequeNumber} (${bankName}) بمبلغ ${amount.toLocaleString()} ${currency} — استحقاق ${dueDate.toISOString().slice(0, 10)}`,
            auth,
            branchId
        })

        return NextResponse.json(cheque, { status: 201 })
    } catch (error) {
        console.error('Error creating cheque:', error)
        return NextResponse.json({ error: 'فشل تسجيل الشيك' }, { status: 500 })
    }
}
