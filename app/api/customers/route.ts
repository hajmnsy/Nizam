export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { resolveBranchId } from '@/lib/branch'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { recordAuditLog } from '@/lib/audit'

export async function GET() {
    try {
        const branchId = await resolveBranchId()
        const customers = await prisma.customer.findMany({
            where: { branchId },
            include: {
                sales: {
                    select: {
                        id: true,
                        total: true,
                        paidAmount: true,
                        remainingAmount: true,
                        surplusAmount: true,
                        createdAt: true,
                        invoiceNumber: true,
                        status: true,
                        paymentMethod: true
                    }
                },
                deposits: {
                    select: {
                        id: true,
                        amount: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        bankName: true,
                        bankRef: true,
                        chequeNumber: true,
                        chequeBank: true,
                        description: true,
                        date: true
                    }
                }
            },
            orderBy: { createdAt: 'desc' }
        })

        const customersWithBalances = customers.map(c => {
            const totalSales = c.sales.reduce((sum, s) => sum + s.total, 0)
            const totalDeposits = c.deposits.reduce((sum, d) => sum + d.amount, 0)
            const remainingBalance = totalDeposits - totalSales

            const depositsByCurrency: Record<string, number> = { SDG: 0, USD: 0, AED: 0 }
            c.deposits.forEach(d => {
                const curr = d.currency || 'SDG'
                depositsByCurrency[curr] = (depositsByCurrency[curr] || 0) + d.amount
            })

            return {
                ...c,
                totalSales,
                totalDeposits,
                remainingBalance,
                depositsByCurrency,
                salesCount: c.sales.length,
                depositsCount: c.deposits.length
            }
        })

        return NextResponse.json(customersWithBalances)
    } catch (error) {
        console.error('Error fetching customers:', error)
        return NextResponse.json({ error: 'Failed to fetch customers' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const branchId = auth ? auth.activeBranchId : await resolveBranchId()
        const body = await request.json()
        const {
            name,
            phone,
            company,
            address,
            notes,
            creditLimit = 0,
            initialDeposit,
            depositCurrency = 'SDG',
            depositPaymentMethod = 'CASH',
            depositBankName,
            depositBankRef,
            depositChequeNumber,
            depositChequeBank
        } = body

        if (!name || name.trim() === '') {
            return NextResponse.json({ error: 'اسم العميل مطلوب' }, { status: 400 })
        }

        const depositVal = parseFloat(initialDeposit || '0')
        const rawRef = depositBankRef?.trim() || ''
        const normalizedRef = rawRef ? normalizeBankRef(rawRef) : ''
        const receiptDate = getSudanDateStr()

        if (depositVal > 0 && depositPaymentMethod === 'BANK' && normalizedRef.length >= 3) {
            const existingReceipt = await prisma.bankReceiptRegistry.findFirst({
                where: { receiptDate, normalizedRef },
                include: { branch: { select: { name: true } } }
            })

            if (existingReceipt) {
                return NextResponse.json(
                    {
                        code: 'DUPLICATE_BANK_RECEIPT',
                        error: `آخر 5 أرقام (${normalizedRef}) مسجلة مسبقاً اليوم (${receiptDate}) باسم (${existingReceipt.customerName || 'عميل'}) بمبلغ ${existingReceipt.amount.toLocaleString()} ج.س!`,
                        duplicateDetails: existingReceipt
                    },
                    { status: 409 }
                )
            }
        }

        const customer = await prisma.$transaction(async tx => {
            const createdCustomer = await tx.customer.create({
                data: {
                    name: name.trim(),
                    phone: phone?.trim() || null,
                    company: company?.trim() || null,
                    address: address?.trim() || null,
                    notes: notes?.trim() || null,
                    creditLimit: parseFloat(String(creditLimit)) || 0,
                    branchId
                }
            })

            if (depositVal > 0) {
                const dep = await tx.customerDeposit.create({
                    data: {
                        customerId: createdCustomer.id,
                        amount: depositVal,
                        currency: depositCurrency || 'SDG',
                        paymentMethod: depositPaymentMethod || 'CASH',
                        bankName: depositBankName?.trim() || null,
                        bankRef: rawRef || null,
                        chequeNumber: depositChequeNumber?.trim() || null,
                        chequeBank: depositChequeBank?.trim() || null,
                        description: 'إيداع رصيد افتتاحي عند التسجيل',
                        date: new Date(),
                        branchId
                    }
                })

                if (depositPaymentMethod === 'BANK' && normalizedRef.length >= 3) {
                    const bName = depositBankName?.trim() || 'تحويل بنكي'
                    await tx.bankReceiptRegistry.create({
                        data: {
                            receiptDate,
                            normalizedRef,
                            rawRef,
                            bankName: bName,
                            bankKey: normalizeBankKey(bName),
                            amount: depositVal,
                            currency: depositCurrency || 'SDG',
                            sourceType: 'CUSTOMER_DEPOSIT',
                            customerDepositId: dep.id,
                            customerName: createdCustomer.name,
                            branchId,
                            createdById: auth?.userId ?? null
                        }
                    })
                }
            }

            return createdCustomer
        })

        await recordAuditLog({
            action: 'CREATE_CUSTOMER',
            severity: 'INFO',
            entityType: 'CUSTOMER',
            entityId: customer.id,
            summary: `تسجيل عميل جديد (${customer.name})`,
            auth,
            branchId
        })

        return NextResponse.json(customer, { status: 201 })
    } catch (error) {
        console.error('Error creating customer:', error)
        return NextResponse.json({ error: 'Failed to create customer' }, { status: 500 })
    }
}
