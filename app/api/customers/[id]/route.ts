export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { computeCustomerAccountSummary } from '@/lib/customerBalance'

export async function GET(request: Request, { params }: { params: { id: string } }) {
    try {
        const id = parseInt(params.id)
        const customer = await prisma.customer.findUnique({
            where: { id },
            include: {
                sales: {
                    include: {
                        items: {
                            include: { product: true }
                        }
                    },
                    orderBy: { createdAt: 'desc' }
                },
                deposits: {
                    orderBy: { date: 'desc' }
                }
            }
        })

        if (!customer) {
            return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
        }

        const summary = computeCustomerAccountSummary({
            deposits: customer.deposits,
            sales: customer.sales
        })

        return NextResponse.json({
            ...customer,
            ...summary
        })
    } catch (error) {
        console.error('Error fetching customer details:', error)
        return NextResponse.json({ error: 'Failed to fetch customer' }, { status: 500 })
    }
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
    try {
        const id = parseInt(params.id)
        const body = await request.json()
        const { name, phone, company, address, notes, creditLimit } = body

        const customer = await prisma.customer.update({
            where: { id },
            data: {
                name: name?.trim(),
                phone: phone?.trim() || null,
                company: company?.trim() || null,
                address: address?.trim() || null,
                notes: notes?.trim() || null,
                ...(creditLimit !== undefined ? { creditLimit: Math.max(0, parseFloat(String(creditLimit)) || 0) } : {})
            }
        })

        return NextResponse.json(customer)
    } catch (error) {
        console.error('Error updating customer:', error)
        return NextResponse.json({ error: 'Failed to update customer' }, { status: 500 })
    }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
    try {
        const id = parseInt(params.id)
        await prisma.customer.delete({ where: { id } })
        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Error deleting customer:', error)
        return NextResponse.json({ error: 'فشل حذف العميل (قد يكون مرتبطاً بمبيعات أو إيداعات)' }, { status: 500 })
    }
}
