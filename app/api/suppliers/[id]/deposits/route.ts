export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { checkFiscalPeriodLocked, postExpenseJournal, postSupplierDepositJournal } from '@/lib/accounting'

interface TransferLineInput {
    paymentMethod?: string
    accountName?: string | null // Our company/branch account deducted (e.g. بنك الفرع 1, بنك الفرع 2)
    transferBank?: string | null // Commercial bank/platform used (e.g. بنك الخرطوم (بنكك), فوري)
    bankName?: string | null // Legacy fallback or pre-combined string
    bankRef?: string | null
    chequeNumber?: string | null
    chequeBank?: string | null
    chequeDueDate?: string | null
    amount?: number | string
    amountSDG?: number | string
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export async function POST(request: Request, { params }: { params: { id: string } }) {
    try {
        const supplierId = parseInt(params.id, 10)
        if (isNaN(supplierId)) {
            return NextResponse.json({ error: 'معرّف المورد غير صالح' }, { status: 400 })
        }

        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const body = await request.json()

        const {
            amount,
            currency = 'USD',
            currencyRate = 1,
            inputMode = 'DIRECT_FOREIGN', // 'SDG_TO_FOREIGN' | 'DIRECT_FOREIGN'
            paymentMethod = 'BANK',
            accountName,
            transferBank,
            bankName,
            bankRef,
            chequeNumber,
            chequeBank,
            chequeDueDate,
            description,
            date,
            transfers
        } = body

        const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } })
        if (!supplier || !auth!.tenantBranchIds.includes(supplier.branchId)) {
            return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
        }

        const normalizedCurrency = String(currency || 'USD').trim().toUpperCase()
        const rate = normalizedCurrency === 'SDG' ? 1 : parseFloat(String(currencyRate || '0'))
        if (normalizedCurrency !== 'SDG' && (!rate || rate <= 0)) {
            return NextResponse.json(
                { error: 'يرجى إدخال سعر الصرف المتفق عليه مع المورد (أكبر من صفر)' },
                { status: 400 }
            )
        }

        const depositDate = date ? new Date(`${String(date).slice(0, 10)}T12:00:00.000+02:00`) : new Date()
        const periodCheck = await checkFiscalPeriodLocked(auth!.tenantId, depositDate)
        if (periodCheck.locked) {
            return NextResponse.json({ error: periodCheck.error, code: 'FISCAL_PERIOD_CLOSED' }, { status: 423 })
        }

        const isSdgToForeign = normalizedCurrency !== 'SDG' && inputMode === 'SDG_TO_FOREIGN'

        // Normalize into 1..N transfer lines (supports both multi-receipt array and legacy single deposit)
        const rawLines: TransferLineInput[] =
            Array.isArray(transfers) && transfers.length > 0
                ? transfers
                : [
                      {
                          paymentMethod,
                          accountName,
                          transferBank,
                          bankName,
                          bankRef,
                          chequeNumber,
                          chequeBank,
                          chequeDueDate,
                          amount
                      }
                  ]

        const parsedLines = rawLines
            .map((line, idx) => {
                const rawVal = parseFloat(String(line.amountSDG ?? line.amount ?? '0'))
                if (!rawVal || rawVal <= 0) return null

                const method = String(line.paymentMethod || paymentMethod || 'BANK').trim().toUpperCase()
                let lineAmountSDG = 0
                let lineAmountForeign = 0

                if (normalizedCurrency === 'SDG') {
                    lineAmountSDG = Math.round(rawVal)
                    lineAmountForeign = lineAmountSDG
                } else if (isSdgToForeign) {
                    // User entered SDG paid + agreed supplier exchange rate -> auto-convert to USD / AED
                    lineAmountSDG = Math.round(rawVal)
                    lineAmountForeign = round2(lineAmountSDG / rate)
                } else {
                    // Direct foreign amount entered
                    lineAmountForeign = round2(rawVal)
                    lineAmountSDG = Math.round(lineAmountForeign * rate)
                }

                const cleanAccount = method === 'BANK' && line.accountName ? String(line.accountName).trim() : null
                const cleanTransferBank =
                    method === 'BANK'
                        ? line.transferBank
                            ? String(line.transferBank).trim()
                            : !cleanAccount && line.bankName
                            ? String(line.bankName).trim()
                            : null
                        : null
                const expenseBank = method === 'BANK' ? cleanAccount || cleanTransferBank || (line.bankName ? String(line.bankName).trim() : null) : null
                const displayBank =
                    method === 'BANK'
                        ? cleanAccount && cleanTransferBank && cleanAccount !== cleanTransferBank
                            ? `${cleanAccount} — عبر ${cleanTransferBank}`
                            : cleanAccount || cleanTransferBank || (line.bankName ? String(line.bankName).trim() : null)
                        : null

                return {
                    index: idx + 1,
                    method,
                    accountName: cleanAccount,
                    transferBank: cleanTransferBank,
                    expenseBank,
                    bankName: displayBank,
                    bankRef: method === 'BANK' ? (line.bankRef ? String(line.bankRef).trim() : null) : null,
                    chequeNumber: method === 'CHEQUE' ? (line.chequeNumber ? String(line.chequeNumber).trim() : null) : null,
                    chequeBank: method === 'CHEQUE' ? (line.chequeBank ? String(line.chequeBank).trim() : null) : null,
                    chequeDueDate: line.chequeDueDate || chequeDueDate || null,
                    amountSDG: lineAmountSDG,
                    amountForeign: lineAmountForeign
                }
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)

        if (parsedLines.length === 0) {
            return NextResponse.json({ error: 'مبلغ الإيداع للمصنع يجب أن يكون أكبر من صفر' }, { status: 400 })
        }

        const totalLines = parsedLines.length
        const baseDesc = description?.trim() || 'إيداع دفعة تحت حساب المشتريات والشحنات'

        const createdDeposits = await prisma.$transaction(async tx => {
            const results = []

            for (const line of parsedLines) {
                const batchTag = totalLines > 1 ? ` [دفعة ${line.index}/${totalLines}]` : ''
                const refLabel =
                    line.method === 'BANK'
                        ? (() => {
                              const parts: string[] = []
                              if (line.accountName) parts.push(`خصماً من: ${line.accountName}`)
                              if (line.transferBank) parts.push(`عبر: ${line.transferBank}`)
                              else if (!line.accountName && line.bankName) parts.push(line.bankName)
                              if (line.bankRef) parts.push(`إشعار #${line.bankRef}`)
                              return parts.length > 0 ? ` [${parts.join(' • ')}]` : ''
                          })()
                        : line.method === 'CHEQUE' && line.chequeNumber
                        ? ` [شيك ${line.chequeBank || ''} #${line.chequeNumber}]`
                        : ''
                const currLabel =
                    normalizedCurrency !== 'SDG'
                        ? ` (${line.amountForeign.toLocaleString('en-US')} ${normalizedCurrency} × ${rate.toLocaleString('en-US')})`
                        : ''

                // Create synced Expense under 'سداد موردين' with exact company accountName for accurate per-bank GL credit!
                const exp = await tx.expense.create({
                    data: {
                        description: `توريد / إيداع للمورد (${supplier.name})${currLabel}${refLabel}${batchTag}${baseDesc ? ` — ${baseDesc}` : ''}`,
                        amount: line.amountSDG,
                        amountUSD: normalizedCurrency === 'USD' ? line.amountForeign : null,
                        exchangeRateUsed: normalizedCurrency !== 'SDG' ? rate : null,
                        paymentMethod: line.method,
                        bankName: line.expenseBank,
                        category: 'سداد موردين',
                        date: depositDate,
                        supplierId,
                        createdById: auth?.userId ?? null,
                        branchId
                    }
                })

                // If paid by CHEQUE, also register an OUTGOING cheque in /cheques tracker
                if (line.method === 'CHEQUE' && line.chequeNumber) {
                    const defaultDue = new Date(depositDate)
                    defaultDue.setDate(defaultDue.getDate() + 7)
                    const parsedDue = line.chequeDueDate
                        ? new Date(`${String(line.chequeDueDate).slice(0, 10)}T12:00:00.000+02:00`)
                        : defaultDue
                    await tx.cheque.create({
                        data: {
                            chequeNumber: line.chequeNumber,
                            bankName: line.chequeBank || 'بنك الشيك',
                            direction: 'OUTGOING',
                            partyName: supplier.name,
                            amount: line.amountForeign,
                            currency: normalizedCurrency,
                            currencyRate: rate,
                            issueDate: depositDate,
                            dueDate: isNaN(parsedDue.getTime()) ? defaultDue : parsedDue,
                            status: 'PENDING',
                            notes: `شيك صادر لتوريد المورد (${supplier.name})${batchTag}${baseDesc ? ` — ${baseDesc}` : ''}`,
                            supplierId,
                            branchId,
                            createdById: auth?.userId ?? null,
                            createdByName: auth?.displayName ?? null
                        }
                    })
                }

                const dep = await tx.supplierDeposit.create({
                    data: {
                        supplierId,
                        amount: line.amountForeign,
                        currency: normalizedCurrency,
                        currencyRate: rate,
                        paymentMethod: line.method,
                        bankName: line.bankName,
                        bankRef: line.bankRef,
                        chequeNumber: line.chequeNumber,
                        chequeBank: line.chequeBank,
                        description: `${baseDesc}${batchTag}`,
                        expenseId: exp.id,
                        date: depositDate,
                        branchId
                    }
                })

                results.push(dep)
            }

            return results
        })

        // Post balanced GL entries for each created receipt line (Dr 1160 / Cr exact Bank or Cash account)
        for (const dep of createdDeposits) {
            if (dep.expenseId) {
                await postExpenseJournal(dep.expenseId)
            } else {
                await postSupplierDepositJournal(dep.id)
            }
        }

        const totalForeign = round2(parsedLines.reduce((s, l) => s + l.amountForeign, 0))
        const totalSDG = Math.round(parsedLines.reduce((s, l) => s + l.amountSDG, 0))

        await recordAuditLog({
            action: 'SUPPLIER_DEPOSIT',
            severity: 'INFO',
            entityType: 'SUPPLIER_DEPOSIT',
            entityId: createdDeposits[0]?.id,
            summary: `توريد/إيداع للمورد (${supplier.name}) بمبلغ ${totalForeign.toLocaleString('en-US')} ${normalizedCurrency} (معادل ${totalSDG.toLocaleString('en-US')} ج.س — ${totalLines} ${totalLines > 1 ? 'إشعارات/حسابات' : 'دفعة'})`,
            details: {
                supplierId,
                totalForeign,
                totalSDG,
                currency: normalizedCurrency,
                rate,
                inputMode: isSdgToForeign ? 'SDG_TO_FOREIGN' : 'DIRECT_FOREIGN',
                transfersCount: totalLines,
                depositIds: createdDeposits.map(d => d.id),
                expenseIds: createdDeposits.map(d => d.expenseId).filter(Boolean)
            },
            auth,
            branchId
        })

        return NextResponse.json(
            {
                success: true,
                count: createdDeposits.length,
                totalForeign,
                totalSDG,
                currency: normalizedCurrency,
                currencyRate: rate,
                deposits: createdDeposits,
                // Keep top-level fields backwards compatible for single callers
                id: createdDeposits[0]?.id,
                amount: totalForeign
            },
            { status: 201 }
        )
    } catch (error) {
        console.error('Error recording supplier advance deposit:', error)
        return NextResponse.json({ error: 'فشل تسجيل إيداع المصنع' }, { status: 500 })
    }
}
