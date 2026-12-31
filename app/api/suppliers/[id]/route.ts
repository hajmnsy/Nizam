export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertTenantWritable, getAuthContext } from '@/lib/auth'

export async function GET(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const supplier = await prisma.supplier.findUnique({
            where: { id },
            include: {
                purchases: {
                    include: { items: { include: { product: true } } },
                    orderBy: { createdAt: 'desc' }
                },
                expenses: {
                    orderBy: { date: 'desc' }
                },
                deposits: {
                    include: {
                        sale: { select: { id: true, invoiceNumber: true, customer: true } }
                    },
                    orderBy: { date: 'desc' }
                }
            }
        })

        if (!supplier || !auth.tenantBranchIds.includes(supplier.branchId)) {
            return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
        }

        const totalPurchases = supplier.purchases.reduce((sum, p) => sum + p.total, 0)
        const expensePayments = supplier.expenses.reduce((sum, e) => sum + e.amount, 0)

        const directTransfers = supplier.deposits.filter(d => d.sourceType === 'CUSTOMER_DIRECT_TRANSFER')
        const directCustomerTransfersSDG = Math.round(
            directTransfers.reduce((sum, d) => sum + (d.currency === 'SDG' ? d.amount : d.amount * (d.currencyRate || 1)), 0)
        )

        const totalPayments = Math.round(expensePayments + directCustomerTransfersSDG)
        const remainingBalance = Math.round(totalPurchases - totalPayments)

        const depositsByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
        supplier.deposits
            .filter(d => d.sourceType !== 'CUSTOMER_DIRECT_TRANSFER')
            .forEach(d => {
                const curr = d.currency || 'USD'
                depositsByCurrency[curr] = (depositsByCurrency[curr] || 0) + d.amount
            })

        const deductedByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
        supplier.purchases.forEach(p => {
            if (p.depositDeducted && p.depositDeducted > 0) {
                const curr = p.currency || 'USD'
                deductedByCurrency[curr] = (deductedByCurrency[curr] || 0) + p.depositDeducted
            }
        })

        const expenseAmountById = new Map<number, number>()
        supplier.expenses.forEach(e => {
            expenseAmountById.set(e.id, Math.round(e.amount || 0))
        })

        const depositsWithExactSDG = supplier.deposits.map(d => ({
            ...d,
            amountSDG:
                d.currency === 'SDG'
                    ? Math.round(d.amount || 0)
                    : d.expenseId && expenseAmountById.has(d.expenseId)
                    ? expenseAmountById.get(d.expenseId)!
                    : Math.round((d.amount || 0) * (d.currencyRate || 1))
        }))

        const advanceBalanceByCurrency: Record<string, number> = {}
        Object.keys(depositsByCurrency).forEach(curr => {
            advanceBalanceByCurrency[curr] =
                Math.round(((depositsByCurrency[curr] || 0) - (deductedByCurrency[curr] || 0)) * 100) / 100
        })

        return NextResponse.json({
            ...supplier,
            deposits: depositsWithExactSDG,
            totalPurchases,
            expensePayments,
            directCustomerTransfersSDG,
            directTransfersCount: directTransfers.length,
            totalPayments,
            remainingBalance,
            depositsByCurrency,
            advanceBalanceByCurrency
        })
    } catch (error) {
        console.error('Error fetching supplier details:', error)
        return NextResponse.json({ error: 'Failed to fetch supplier' }, { status: 500 })
    }
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.supplier.findUnique({ where: { id }, select: { branchId: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
        }

        const body = await request.json()
        const { name, phone, company, address, notes } = body

        const supplier = await prisma.supplier.update({
            where: { id },
            data: {
                name: name?.trim(),
                phone: phone?.trim() || null,
                company: company?.trim() || null,
                address: address?.trim() || null,
                notes: notes?.trim() || null
            }
        })

        return NextResponse.json(supplier)
    } catch (error) {
        console.error('Error updating supplier:', error)
        return NextResponse.json({ error: 'Failed to update supplier' }, { status: 500 })
    }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
    try {
        const auth = await getAuthContext()
        const writeErr = assertTenantWritable(auth)
        if (writeErr) return writeErr

        const id = parseInt(params.id)
        if (isNaN(id)) return NextResponse.json({ error: 'Invalid ID' }, { status: 400 })

        const existing = await prisma.supplier.findUnique({ where: { id }, select: { branchId: true } })
        if (!existing || !auth!.tenantBranchIds.includes(existing.branchId)) {
            return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
        }

        const linkedPurchasesCount = await prisma.purchase.count({ where: { supplierId: id } })
        if (linkedPurchasesCount > 0) {
            return NextResponse.json(
                { error: 'لا يمكن حذف المورد لوجود فواتير مشتريات مرتبطة به. احذف فواتير المشتريات أولاً.' },
                { status: 400 }
            )
        }
        await prisma.$transaction(async tx => {
            await tx.cheque.deleteMany({ where: { supplierId: id } })
            await tx.expense.deleteMany({ where: { supplierId: id } })
            await tx.supplier.delete({ where: { id } })
        })
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting supplier:', error)
        return NextResponse.json({ error: 'فشل حذف المورد (قد يكون مرتبطاً بمشتريات أو مصروفات)' }, { status: 500 })
    }
}
