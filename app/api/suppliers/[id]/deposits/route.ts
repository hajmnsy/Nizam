export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postExpenseJournal, postSupplierDepositJournal } from '@/lib/accounting'

export async function POST(request: Request, { params }: { params: { id: string } }) {
    try {
        const supplierId = parseInt(params.id, 10)
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const body = await request.json()
        const {
            amount,
            currency = 'USD',
            currencyRate = 1,
            paymentMethod = 'BANK',
            bankName,
            bankRef,
            chequeNumber,
            chequeBank,
            chequeDueDate,
            description,
            date
        } = body

        const depositVal = parseFloat(String(amount || '0'))
        if (!depositVal || depositVal <= 0) {
            return NextResponse.json({ error: 'مبلغ الإيداع للمصنع يجب أن يكون أكبر من صفر' }, { status: 400 })
        }

        const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } })
        if (!supplier || !auth!.tenantBranchIds.includes(supplier.branchId)) {
            return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
        }

        const normalizedCurrency = String(currency || 'USD').trim().toUpperCase()
        const rate = normalizedCurrency === 'SDG' ? 1 : parseFloat(String(currencyRate || '1')) || 1
        const amountSDG = Math.round(depositVal * rate)
        const normalizedMethod = String(paymentMethod || 'BANK').trim().toUpperCase()
        const depositDate = date ? new Date(`${String(date).slice(0, 10)}T12:00:00.000+02:00`) : new Date()

        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, depositDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const refLabel =
            normalizedMethod === 'BANK' && bankRef?.trim()
                ? ` [إشعار ${bankName?.trim() || 'بنك'} #${bankRef.trim()}]`
                : normalizedMethod === 'CHEQUE' && chequeNumber?.trim()
                ? ` [شيك ${chequeBank?.trim() || ''} #${chequeNumber.trim()}]`
                : ''
        const currLabel =
            normalizedCurrency !== 'SDG'
                ? ` (${depositVal.toLocaleString()} ${normalizedCurrency} × ${rate.toLocaleString()})`
                : ''

        const deposit = await prisma.$transaction(async tx => {
            // Post automatic Expense under 'سداد موردين' so /expenses & supplier balance stay 100% synchronized!
            const exp = await tx.expense.create({
                data: {
                    description: `توريد / إيداع للمورد (${supplier.name})${currLabel}${refLabel}${description?.trim() ? ` — ${description.trim()}` : ''}`,
                    amount: amountSDG,
                    amountUSD: normalizedCurrency === 'USD' ? depositVal : null,
                    exchangeRateUsed: normalizedCurrency !== 'SDG' ? rate : null,
                    paymentMethod: normalizedMethod,
                    category: 'سداد موردين',
                    date: depositDate,
                    supplierId,
                    createdById: auth?.userId ?? null,
                    branchId
                }
            })

            // If paid by CHEQUE, also register an OUTGOING cheque in /cheques tracker
            if (normalizedMethod === 'CHEQUE' && chequeNumber?.trim()) {
                const defaultDue = new Date(depositDate)
                defaultDue.setDate(defaultDue.getDate() + 7)
                const parsedDue = chequeDueDate ? new Date(`${String(chequeDueDate).slice(0, 10)}T12:00:00.000+02:00`) : defaultDue
                await tx.cheque.create({
                    data: {
                        chequeNumber: chequeNumber.trim(),
                        bankName: chequeBank?.trim() || 'بنك الشيك',
                        direction: 'OUTGOING',
                        partyName: supplier.name,
                        amount: depositVal,
                        currency: normalizedCurrency,
                        currencyRate: rate,
                        issueDate: depositDate,
                        dueDate: isNaN(parsedDue.getTime()) ? defaultDue : parsedDue,
                        status: 'PENDING',
                        notes: `شيك صادر لتوريد المورد (${supplier.name})${description?.trim() ? ` — ${description.trim()}` : ''}`,
                        supplierId,
                        branchId,
                        createdById: auth?.userId ?? null,
                        createdByName: auth?.displayName ?? null
                    }
                })
            }

            return tx.supplierDeposit.create({
                data: {
                    supplierId,
                    amount: depositVal,
                    currency: normalizedCurrency,
                    currencyRate: rate,
                    paymentMethod: normalizedMethod,
                    bankName: bankName?.trim() || null,
                    bankRef: bankRef?.trim() || null,
                    chequeNumber: chequeNumber?.trim() || null,
                    chequeBank: chequeBank?.trim() || null,
                    description: description?.trim() || 'إيداع رصيد مسبق لدى المصنع/المورد',
                    expenseId: exp.id,
                    date: depositDate,
                    branchId
                }
            })
        })

        // SAP FI Automatic Journal Entry (via linked Expense 'سداد موردين' -> Dr 1160 / Cr Cash|Bank)
        if (deposit.expenseId) {
            await postExpenseJournal(deposit.expenseId)
        } else {
            await postSupplierDepositJournal(deposit.id)
        }

        await recordAuditLog({
            action: 'SUPPLIER_DEPOSIT',
            severity: 'INFO',
            entityType: 'SUPPLIER_DEPOSIT',
            entityId: deposit.id,
            summary: `توريد/إيداع للمورد (${supplier.name}) بمبلغ ${depositVal.toLocaleString()} ${normalizedCurrency} (معادل ${amountSDG.toLocaleString()} ج.س — ${normalizedMethod})`,
            details: { supplierId, amount: depositVal, currency: normalizedCurrency, rate, amountSDG, paymentMethod: normalizedMethod, expenseId: deposit.expenseId },
            auth,
            branchId
        })

        return NextResponse.json(deposit, { status: 201 })
    } catch (error) {
        console.error('Error recording supplier advance deposit:', error)
        return NextResponse.json({ error: 'فشل تسجيل إيداع المصنع' }, { status: 500 })
    }
}
