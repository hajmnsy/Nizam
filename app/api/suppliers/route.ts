export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const branchOnly = searchParams.get('branchOnly') === 'true'
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        const branchId = auth.activeBranchId

        // Suppliers are shared strictly across THIS Tenant's branches
        const suppliers = await prisma.supplier.findMany({
            where: branchOnly ? { branchId } : { branchId: { in: auth.tenantBranchIds } },
            include: {
                purchases: {
                    select: {
                        id: true,
                        total: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        depositDeducted: true,
                        createdAt: true,
                        invoiceNumber: true
                    }
                },
                expenses: {
                    select: {
                        id: true,
                        amount: true,
                        description: true,
                        date: true,
                        category: true
                    }
                },
                deposits: {
                    select: {
                        id: true,
                        amount: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        sourceType: true,
                        saleId: true,
                        customerName: true,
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

        const suppliersWithBalances = suppliers.map(s => {
            const totalPurchases = s.purchases.reduce((sum, p) => sum + p.total, 0)
            const expensePayments = s.expenses.reduce((sum, e) => sum + e.amount, 0)

            // Separate direct customer-to-supplier transfers from manual advance deposits
            const directTransfers = s.deposits.filter(d => d.sourceType === 'CUSTOMER_DIRECT_TRANSFER')
            const directCustomerTransfersSDG = Math.round(
                directTransfers.reduce((sum, d) => sum + (d.currency === 'SDG' ? d.amount : d.amount * (d.currencyRate || 1)), 0)
            )
            const totalPayments = Math.round(expensePayments + directCustomerTransfersSDG)
            const remainingBalance = Math.round(totalPurchases - totalPayments) // > 0 we owe supplier; < 0 supplier owes us

            // Multi-currency manual advance deposits with factory (excludes direct customer settlements to prevent double-counting)
            const depositsByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
            s.deposits
                .filter(d => d.sourceType !== 'CUSTOMER_DIRECT_TRANSFER')
                .forEach(d => {
                    const curr = d.currency || 'USD'
                    depositsByCurrency[curr] = (depositsByCurrency[curr] || 0) + d.amount
                })

            // Total deposits deducted in purchases
            const deductedByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
            s.purchases.forEach(p => {
                if (p.depositDeducted && p.depositDeducted > 0) {
                    const curr = p.currency || 'USD'
                    deductedByCurrency[curr] = (deductedByCurrency[curr] || 0) + p.depositDeducted
                }
            })

            const advanceBalanceByCurrency: Record<string, number> = {}
            Object.keys(depositsByCurrency).forEach(curr => {
                advanceBalanceByCurrency[curr] =
                    Math.round(((depositsByCurrency[curr] || 0) - (deductedByCurrency[curr] || 0)) * 100) / 100
            })

            return {
                ...s,
                totalPurchases,
                expensePayments,
                directCustomerTransfersSDG,
                directTransfersCount: directTransfers.length,
                totalPayments,
                remainingBalance,
                depositsByCurrency,
                advanceBalanceByCurrency
            }
        })

        return NextResponse.json(suppliersWithBalances)
    } catch (error) {
        console.error('Error fetching suppliers:', error)
        return NextResponse.json({ error: 'Failed to fetch suppliers' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr
        const branchId = auth!.activeBranchId
        const body = await request.json()
        const { name, phone, company, address, notes } = body

        if (!name || name.trim() === '') {
            return NextResponse.json({ error: 'اسم المورد مطلوب' }, { status: 400 })
        }

        const supplier = await prisma.supplier.create({
            data: {
                name: name.trim(),
                phone: phone?.trim() || null,
                company: company?.trim() || null,
                address: address?.trim() || null,
                notes: notes?.trim() || null,
                branchId
            }
        })

        return NextResponse.json(supplier, { status: 201 })
    } catch (error) {
        console.error('Error creating supplier:', error)
        return NextResponse.json({ error: 'Failed to create supplier' }, { status: 500 })
    }
}
