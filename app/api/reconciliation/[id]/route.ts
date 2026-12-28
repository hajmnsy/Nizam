export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked, createBalancedJournalEntry } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function PUT(
    request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const line = await prisma.bankStatementLine.findFirst({
            where: { id, tenantId: auth.tenantId }
        })
        if (!line) return NextResponse.json({ error: 'سطر كشف البنك غير موجود' }, { status: 404 })

        const body = await request.json()
        const action = String(body.action || '').toUpperCase()

        if (action === 'MATCH') {
            const journalLineId = parseInt(String(body.journalLineId || '0'), 10)
            const glLine = await prisma.journalLine.findFirst({
                where: { id: journalLineId, tenantId: auth.tenantId },
                include: { entry: { select: { entryNumber: true } } }
            })
            if (!glLine) return NextResponse.json({ error: 'قيد دفتر الأستاذ غير موجود' }, { status: 404 })

            const updated = await prisma.bankStatementLine.update({
                where: { id: line.id },
                data: {
                    status: 'MATCHED',
                    matchedJournalLineId: glLine.id,
                    matchedEntryNumber: glLine.entry.entryNumber,
                    reconciledAt: new Date(),
                    reconciledByName: auth.fullName || auth.username
                }
            })
            return NextResponse.json({ success: true, line: updated })
        }

        if (action === 'UNMATCH') {
            if (line.status === 'ADJUSTED') {
                return NextResponse.json({ error: 'لا يمكن فك مطابقة سطر مرحّل بقيد تسوية محاسبي' }, { status: 400 })
            }
            const updated = await prisma.bankStatementLine.update({
                where: { id: line.id },
                data: {
                    status: 'UNMATCHED',
                    matchedJournalLineId: null,
                    matchedEntryNumber: null,
                    reconciledAt: null,
                    reconciledByName: null
                }
            })
            return NextResponse.json({ success: true, line: updated })
        }

        if (action === 'POST_ADJUSTMENT') {
            if (line.status !== 'UNMATCHED') {
                return NextResponse.json({ error: 'هذا السطر تمت تسويته أو مطابقته مسبقاً' }, { status: 400 })
            }

            const lock = await checkFiscalPeriodLocked(auth.tenantId, line.statementDate)
            if (lock.locked) return NextResponse.json({ error: lock.error }, { status: 400 })

            const isOutflow = line.credit > 0
            const amount = isOutflow ? line.credit : line.debit
            const contraCode = String(body.contraAccountCode || (isOutflow ? '5240' : '4200')).trim()

            const branch = await prisma.branch.findUnique({ where: { id: line.branchId || auth.activeBranchId } })

            const jv = await createBalancedJournalEntry({
                tenantId: auth.tenantId,
                entryDate: line.statementDate,
                sourceType: 'BANK_RECONCILIATION',
                sourceId: line.id,
                sourceRef: line.reference || `تسوية بنك #BS-${line.id}`,
                description: `قيد تسوية بنكية (${line.accountCode}) — ${line.description}`,
                branchId: line.branchId || auth.activeBranchId,
                createdById: auth.userId,
                createdByName: auth.fullName || auth.username,
                lines: isOutflow
                    ? [
                          { accountCode: contraCode, debit: amount, memo: `عمولة / مصروف بنكي: ${line.description}`, costCenter: branch?.name || 'الفرع الرئيسي', branchId: line.branchId },
                          { accountCode: line.accountCode, credit: amount, memo: `خصم من كشف البنك (${line.reference || line.description})`, costCenter: branch?.name || 'الفرع الرئيسي', branchId: line.branchId }
                      ]
                    : [
                          { accountCode: line.accountCode, debit: amount, memo: `إيداع كشف البنك (${line.reference || line.description})`, costCenter: branch?.name || 'الفرع الرئيسي', branchId: line.branchId },
                          { accountCode: contraCode, credit: amount, memo: `تسوية إيراد/إيداع بنكي: ${line.description}`, costCenter: branch?.name || 'الفرع الرئيسي', branchId: line.branchId }
                      ]
            })

            if (!jv) return NextResponse.json({ error: 'تعذر ترحيل قيد التسوية' }, { status: 500 })

            const updated = await prisma.bankStatementLine.update({
                where: { id: line.id },
                data: {
                    status: 'ADJUSTED',
                    adjustmentEntryId: jv.id,
                    matchedEntryNumber: jv.entryNumber,
                    reconciledAt: new Date(),
                    reconciledByName: auth.fullName || auth.username
                }
            })

            await recordAuditLog({
                action: 'BANK_ADJUSTMENT_POSTED',
                severity: 'WARNING',
                entityType: 'BANK_RECONCILIATION',
                entityId: line.id,
                summary: `ترحيل قيد تسوية بنكية #JV-${String(jv.entryNumber).padStart(5, '0')} (${line.description}) بمبلغ ${Math.round(amount).toLocaleString('en-US')}`,
                before: { status: line.status },
                after: { status: 'ADJUSTED', journalEntryNumber: jv.entryNumber, contraAccountCode: contraCode, amount },
                auth,
                branchId: line.branchId
            })

            return NextResponse.json({ success: true, line: updated, journalEntryNumber: jv.entryNumber })
        }

        return NextResponse.json({ error: 'إجراء غير مدعوم' }, { status: 400 })
    } catch (error: any) {
        console.error('PUT /api/reconciliation/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل تحديث سطر التسوية' }, { status: 500 })
    }
}

export async function DELETE(
    _request: Request,
    { params }: { params: { id: string } }
) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        const blocked = assertTenantWritable(auth)
        if (blocked) return blocked

        const id = parseInt(params.id, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح' }, { status: 400 })

        const line = await prisma.bankStatementLine.findFirst({ where: { id, tenantId: auth.tenantId } })
        if (!line) return NextResponse.json({ error: 'السطر غير موجود' }, { status: 404 })
        if (line.status === 'ADJUSTED') {
            return NextResponse.json({ error: 'لا يمكن حذف سطر مرتبط بقيد تسوية مرحّل في دفتر الأستاذ' }, { status: 400 })
        }

        await prisma.bankStatementLine.delete({ where: { id: line.id } })
        return NextResponse.json({ success: true })
    } catch (error: any) {
        console.error('DELETE /api/reconciliation/[id] error:', error)
        return NextResponse.json({ error: error?.message || 'فشل الحذف' }, { status: 500 })
    }
}
