export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { checkFiscalPeriodLocked, reverseJournalEntry } from '@/lib/accounting'
import { recordAuditLog } from '@/lib/audit'

export async function DELETE(
    request: Request,
    { params }: { params: { id: string; depositId: string } }
) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const supplierId = parseInt(params.id, 10)
        const depositId = parseInt(params.depositId, 10)
        if (isNaN(supplierId) || isNaN(depositId)) {
            return NextResponse.json({ error: 'معرّف غير صالح' }, { status: 400 })
        }

        const deposit = await prisma.supplierDeposit.findUnique({
            where: { id: depositId },
            include: { supplier: { select: { id: true, name: true, branchId: true } } }
        })

        if (!deposit || deposit.supplierId !== supplierId || !auth!.tenantBranchIds.includes(deposit.branchId)) {
            return NextResponse.json({ error: 'الدفعة غير موجودة' }, { status: 404 })
        }

        if (deposit.sourceType === 'CUSTOMER_DIRECT_TRANSFER') {
            return NextResponse.json(
                {
                    error: 'هذه الحوالة مرتبطة بفاتورة أو توريدة عميل مباشرة ولا يمكن حذفها من هنا؛ يرجى تعديلها من الفاتورة أو حساب العميل.'
                },
                { status: 400 }
            )
        }

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, deposit.date)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        // Reverse any linked posted GL journal entry to keep Trial Balance 100% immutable & balanced
        let reversedJournalNumber: number | null = null
        const linkedJournal = deposit.expenseId
            ? await prisma.journalEntry.findFirst({
                  where: {
                      tenantId: auth!.tenantId,
                      sourceType: 'EXPENSE',
                      sourceId: deposit.expenseId,
                      status: 'POSTED'
                  }
              })
            : await prisma.journalEntry.findFirst({
                  where: {
                      tenantId: auth!.tenantId,
                      sourceType: 'SUPPLIER_DEPOSIT',
                      sourceId: deposit.id,
                      status: 'POSTED'
                  }
              })

        if (linkedJournal) {
            try {
                await reverseJournalEntry(
                    auth!.tenantId,
                    linkedJournal.id,
                    auth,
                    `حذف دفعة المورد (${deposit.supplier.name}) — ${deposit.amount.toLocaleString('en-US')} ${deposit.currency}`
                )
                reversedJournalNumber = linkedJournal.entryNumber
            } catch (revErr) {
                console.error('Failed to reverse GL entry on supplier deposit delete:', revErr)
                return NextResponse.json({ error: 'تعذر عكس القيد المحاسبي المرتبط بهذه الدفعة' }, { status: 500 })
            }
        }

        const amountSDG =
            deposit.currency === 'SDG'
                ? Math.round(deposit.amount)
                : Math.round(deposit.amount * (deposit.currencyRate || 1))

        await prisma.$transaction(async tx => {
            await tx.supplierDeposit.delete({ where: { id: deposit.id } })

            if (deposit.expenseId) {
                await tx.expense.deleteMany({
                    where: { id: deposit.expenseId, branchId: { in: auth!.tenantBranchIds } }
                })
            }

            if (deposit.paymentMethod === 'CHEQUE' && deposit.chequeNumber) {
                await tx.cheque.deleteMany({
                    where: {
                        supplierId,
                        direction: 'OUTGOING',
                        chequeNumber: deposit.chequeNumber,
                        status: 'PENDING',
                        branchId: { in: auth!.tenantBranchIds }
                    }
                })
            }
        })

        await recordAuditLog({
            action: 'SUPPLIER_DEPOSIT_DELETE',
            severity: 'WARNING',
            entityType: 'SUPPLIER_DEPOSIT',
            entityId: deposit.id,
            summary: `حذف دفعة مورد (${deposit.supplier.name}) بمبلغ ${deposit.amount.toLocaleString('en-US')} ${deposit.currency} (معادل ${amountSDG.toLocaleString('en-US')} ج.س)${reversedJournalNumber ? ` — وعكس القيد #JV-${String(reversedJournalNumber).padStart(5, '0')}` : ''}`,
            details: {
                supplierId,
                depositId: deposit.id,
                amount: deposit.amount,
                currency: deposit.currency,
                currencyRate: deposit.currencyRate,
                amountSDG,
                paymentMethod: deposit.paymentMethod,
                bankName: deposit.bankName,
                bankRef: deposit.bankRef,
                deletedExpenseId: deposit.expenseId,
                reversedJournalNumber
            },
            auth,
            branchId: deposit.branchId
        })

        return NextResponse.json({
            success: true,
            deletedDepositId: deposit.id,
            reversedJournalNumber
        })
    } catch (error) {
        console.error('Error deleting supplier deposit:', error)
        return NextResponse.json({ error: 'فشل حذف دفعة المورد' }, { status: 500 })
    }
}
