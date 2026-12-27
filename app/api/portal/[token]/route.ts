export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { computeCustomerAccountSummary } from '@/lib/customerBalance'

export async function GET(
    request: Request,
    { params }: { params: { token: string } }
) {
    try {
        const token = String(params.token || '').trim()
        if (!/^[a-f0-9]{16,64}$/i.test(token)) {
            return NextResponse.json({ error: 'رابط بوابة العميل غير صالح' }, { status: 404 })
        }

        const customer = await prisma.customer.findUnique({
            where: { portalToken: token },
            include: {
                branch: {
                    include: {
                        tenant: {
                            select: {
                                name: true,
                                tagline: true,
                                logoUrl: true,
                                primaryColor: true,
                                phone: true,
                                address: true,
                                taxNumber: true,
                                baseCurrency: true,
                                baseCurrencySymbol: true,
                                invoiceFooter: true
                            }
                        }
                    }
                },
                sales: {
                    where: { status: { not: 'QUOTATION' } },
                    orderBy: { createdAt: 'desc' },
                    take: 100,
                    select: {
                        id: true,
                        invoiceNumber: true,
                        deliveryCode: true,
                        total: true,
                        paidAmount: true,
                        remainingAmount: true,
                        balanceAmount: true,
                        status: true,
                        paymentMethod: true,
                        currency: true,
                        currencyRate: true,
                        deliveryStatus: true,
                        deliveredAt: true,
                        deliveredBy: true,
                        createdAt: true,
                        branch: { select: { name: true } },
                        items: {
                            select: {
                                id: true,
                                quantity: true,
                                deliveredQuantity: true,
                                price: true,
                                product: { select: { name: true } },
                                dispatchBranch: { select: { name: true } }
                            }
                        }
                    }
                },
                deposits: {
                    orderBy: { date: 'desc' },
                    take: 100,
                    select: {
                        id: true,
                        amount: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        bankName: true,
                        bankRef: true,
                        description: true,
                        date: true
                    }
                }
            }
        })

        if (!customer || !customer.branch?.tenant) {
            return NextResponse.json({ error: 'رابط البوابة غير موجود أو تم إلغاؤه' }, { status: 404 })
        }

        const summary = computeCustomerAccountSummary({
            deposits: customer.deposits,
            sales: customer.sales
        })

        const pendingDeliveriesCount = customer.sales.filter(s => s.deliveryStatus !== 'DELIVERED').length

        return NextResponse.json({
            tenant: customer.branch.tenant,
            branch: {
                name: customer.branch.name,
                phone: customer.branch.phone,
                address: customer.branch.address
            },
            customer: {
                id: customer.id,
                name: customer.name,
                company: customer.company,
                phone: customer.phone,
                address: customer.address,
                creditLimit: customer.creditLimit || 0
            },
            summary: {
                ...summary,
                salesCount: customer.sales.length,
                depositsCount: customer.deposits.length,
                pendingDeliveriesCount
            },
            sales: customer.sales,
            deposits: customer.deposits
        })
    } catch (error) {
        console.error('GET /api/portal/[token] error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات بوابة العميل' }, { status: 500 })
    }
}
