export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postTreasuryTransferJournal } from '@/lib/accounting'

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const transfers = await prisma.treasuryTransfer.findMany({
            where: auth.role === 'ADMIN' ? {} : { branchId: auth.activeBranchId },
            include: {
                fromAccount: { select: { id: true, name: true, type: true } },
                toAccount: { select: { id: true, name: true, type: true } },
                branch: { select: { id: true, name: true } }
            },
            orderBy: { transferDate: 'desc' },
            take: 100
        })

        return NextResponse.json(transfers)
    } catch (error) {
        console.error('Treasury transfers GET error:', error)
        return NextResponse.json({ error: 'فشل تحميل التحويلات المالية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const body = await request.json()
        const fromAccountId = parseInt(String(body.fromAccountId || ''), 10)
        const toAccountId = parseInt(String(body.toAccountId || ''), 10)
        const amount = parseFloat(String(body.amount || '0'))
        const bankRef = body.bankRef ? String(body.bankRef).trim() : null
        const notes = body.notes ? String(body.notes).trim() : null
        const transferDate = body.transferDate ? new Date(body.transferDate) : new Date()

        if (isNaN(fromAccountId) || isNaN(toAccountId) || fromAccountId === toAccountId) {
            return NextResponse.json({ error: 'يرجى اختيار حساب مصدر وحساب وجهة مختلفين' }, { status: 400 })
        }
        if (!amount || amount <= 0) {
            return NextResponse.json({ error: 'يرجى إدخال مبلغ تحويل أكبر من صفر' }, { status: 400 })
        }

        const periodLock = await checkFiscalPeriodLocked(transferDate)
        if (periodLock.locked) {
            return NextResponse.json({ error: periodLock.error, code: 'FISCAL_PERIOD_LOCKED' }, { status: 423 })
        }

        const [fromAcc, toAcc, lastTr] = await Promise.all([
            prisma.financialAccount.findUnique({ where: { id: fromAccountId } }),
            prisma.financialAccount.findUnique({ where: { id: toAccountId } }),
            prisma.treasuryTransfer.findFirst({ orderBy: { transferNumber: 'desc' }, select: { transferNumber: true } })
        ])

        if (!fromAcc || !toAcc) {
            return NextResponse.json({ error: 'أحد الحسابات المختارة غير موجود' }, { status: 404 })
        }

        const nextNumber = (lastTr?.transferNumber || 0) + 1

        const created = await prisma.treasuryTransfer.create({
            data: {
                transferNumber: nextNumber,
                fromAccountId,
                toAccountId,
                amount,
                currency: fromAcc.currency || 'SDG',
                bankRef,
                notes,
                transferDate,
                branchId: auth.activeBranchId,
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username
            },
            include: {
                fromAccount: { select: { id: true, name: true, type: true } },
                toAccount: { select: { id: true, name: true, type: true } }
            }
        })

        await recordAuditLog({
            action: 'TREASURY_TRANSFER_CREATE',
            severity: 'INFO',
            entityType: 'TREASURY_TRANSFER',
            entityId: created.id,
            summary: `تحويل مالي #${created.transferNumber}: ${amount.toLocaleString()} ج.س من (${fromAcc.name}) إلى (${toAcc.name})${bankRef ? ` — إشعار #${bankRef}` : ''}`,
            auth,
            branchId: auth.activeBranchId
        })

        await postTreasuryTransferJournal(created.id)

        return NextResponse.json(created, { status: 201 })
    } catch (error) {
        console.error('Treasury transfers POST error:', error)
        return NextResponse.json({ error: 'فشل تسجيل التحويل الداخلي' }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير مطلوبة لحذف التحويل المالي' }, { status: 403 })
        }

        const { searchParams } = new URL(request.url)
        const id = parseInt(searchParams.get('id') || '', 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرّف التحويل غير صالح' }, { status: 400 })

        const existing = await prisma.treasuryTransfer.findUnique({
            where: { id },
            include: {
                fromAccount: { select: { name: true } },
                toAccount: { select: { name: true } }
            }
        })
        if (!existing) return NextResponse.json({ error: 'التحويل غير موجود' }, { status: 404 })

        await prisma.treasuryTransfer.delete({ where: { id } })

        await recordAuditLog({
            action: 'TREASURY_TRANSFER_DELETE',
            severity: 'WARNING',
            entityType: 'TREASURY_TRANSFER',
            entityId: id,
            summary: `إلغاء وحذف التحويل المالي #${existing.transferNumber} (${existing.amount.toLocaleString()} ج.س من ${existing.fromAccount.name} إلى ${existing.toAccount.name})`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Treasury transfers DELETE error:', error)
        return NextResponse.json({ error: 'فشل حذف التحويل المالي' }, { status: 500 })
    }
}
