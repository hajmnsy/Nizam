export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(
    request: Request,
    { params }: { params: { token: string } }
) {
    try {
        const token = String(params.token || '').trim()
        if (!/^[a-f0-9]{16,64}$/i.test(token)) {
            return NextResponse.json({ error: 'رابط بوابة المورد غير صالح' }, { status: 404 })
        }

        const supplier = await prisma.supplier.findUnique({
            where: { portalToken: token },
            include: {
                branch: {
                    include: {
                        tenant: {
                            select: {
                                id: true,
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
                purchases: {
                    orderBy: { createdAt: 'desc' },
                    take: 100,
                    select: {
                        id: true,
                        invoiceNumber: true,
                        total: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        depositDeducted: true,
                        status: true,
                        receiptStatus: true,
                        createdAt: true,
                        branch: { select: { name: true } },
                        items: {
                            select: {
                                id: true,
                                quantity: true,
                                price: true,
                                purchasePriceCurrency: true,
                                product: { select: { name: true } }
                            }
                        }
                    }
                },
                deposits: {
                    orderBy: { date: 'desc' },
                    take: 120,
                    select: {
                        id: true,
                        amount: true,
                        currency: true,
                        currencyRate: true,
                        paymentMethod: true,
                        sourceType: true,
                        customerName: true,
                        bankName: true,
                        bankRef: true,
                        chequeNumber: true,
                        chequeBank: true,
                        description: true,
                        date: true
                    }
                },
                expenses: {
                    orderBy: { date: 'desc' },
                    take: 100,
                    select: {
                        id: true,
                        amount: true,
                        category: true,
                        description: true,
                        date: true
                    }
                },
                goodsReceipts: {
                    orderBy: { receivedAt: 'desc' },
                    take: 100,
                    select: {
                        id: true,
                        receiptNumber: true,
                        truckPlate: true,
                        driverName: true,
                        receivedBy: true,
                        receivedAt: true,
                        calculatedWeightTons: true,
                        weighbridgeTons: true,
                        status: true,
                        warehouseBranch: { select: { name: true } },
                        items: {
                            select: {
                                id: true,
                                productName: true,
                                orderedQuantity: true,
                                receivedQuantity: true,
                                scrapQuantity: true,
                                variance: true
                            }
                        }
                    }
                }
            }
        })

        if (!supplier || !supplier.branch?.tenant) {
            return NextResponse.json({ error: 'رابط بوابة المورد غير موجود أو تم إلغاؤه' }, { status: 404 })
        }

        const tenantId = supplier.branch.tenant.id

        const [rfqs, setting] = await Promise.all([
            prisma.supplierRfq.findMany({
                where: {
                    tenantId,
                    status: { in: ['OPEN', 'AWARDED'] }
                },
                include: {
                    branch: { select: { name: true } },
                    // Strictly return ONLY this supplier's own bids (SAP Ariba confidentiality)
                    quotes: {
                        where: { supplierId: supplier.id },
                        orderBy: { createdAt: 'desc' }
                    }
                },
                orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
                take: 40
            }),
            prisma.setting.findFirst({
                where: { branchId: supplier.branchId },
                select: { exchangeRate: true, aedExchangeRate: true }
            })
        ])

        const totalPurchases = Math.round(supplier.purchases.reduce((sum, p) => sum + (p.total || 0), 0))
        const expensePayments = Math.round(supplier.expenses.reduce((sum, e) => sum + (e.amount || 0), 0))
        const directTransfers = supplier.deposits.filter(d => d.sourceType === 'CUSTOMER_DIRECT_TRANSFER')
        const directCustomerTransfersSDG = Math.round(
            directTransfers.reduce((sum, d) => sum + (d.currency === 'SDG' ? d.amount : d.amount * (d.currencyRate || 1)), 0)
        )
        const totalPayments = Math.round(expensePayments + directCustomerTransfersSDG)
        const remainingBalance = Math.round(totalPurchases - totalPayments) // > 0 we owe supplier; < 0 supplier owes us

        const depositsByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
        supplier.deposits
            .filter(d => d.sourceType !== 'CUSTOMER_DIRECT_TRANSFER')
            .forEach(d => {
                const curr = d.currency || 'USD'
                depositsByCurrency[curr] = (depositsByCurrency[curr] || 0) + (d.amount || 0)
            })

        const deductedByCurrency: Record<string, number> = { USD: 0, AED: 0, SDG: 0 }
        supplier.purchases.forEach(p => {
            if (p.depositDeducted && p.depositDeducted > 0) {
                const curr = p.currency || 'USD'
                deductedByCurrency[curr] = (deductedByCurrency[curr] || 0) + p.depositDeducted
            }
        })

        const advanceBalanceByCurrency: Record<string, number> = {
            USD: Math.round(((depositsByCurrency.USD || 0) - (deductedByCurrency.USD || 0)) * 100) / 100,
            AED: Math.round(((depositsByCurrency.AED || 0) - (deductedByCurrency.AED || 0)) * 100) / 100,
            SDG: Math.round((depositsByCurrency.SDG || 0) - (deductedByCurrency.SDG || 0))
        }

        const totalScrapQty = supplier.goodsReceipts.reduce(
            (acc, gr) => acc + gr.items.reduce((s, it) => s + (it.scrapQuantity || 0), 0),
            0
        )

        const openRfqsCount = rfqs.filter(r => r.status === 'OPEN').length
        const submittedQuotesCount = rfqs.filter(r => r.quotes.length > 0).length

        return NextResponse.json({
            tenant: {
                name: supplier.branch.tenant.name,
                tagline: supplier.branch.tenant.tagline,
                logoUrl: supplier.branch.tenant.logoUrl,
                primaryColor: supplier.branch.tenant.primaryColor,
                phone: supplier.branch.tenant.phone,
                address: supplier.branch.tenant.address,
                taxNumber: supplier.branch.tenant.taxNumber,
                baseCurrency: supplier.branch.tenant.baseCurrency,
                baseCurrencySymbol: supplier.branch.tenant.baseCurrencySymbol,
                invoiceFooter: supplier.branch.tenant.invoiceFooter
            },
            branch: {
                name: supplier.branch.name,
                phone: supplier.branch.phone,
                address: supplier.branch.address
            },
            supplier: {
                id: supplier.id,
                name: supplier.name,
                company: supplier.company,
                phone: supplier.phone,
                address: supplier.address
            },
            rates: {
                usd: setting?.exchangeRate || 1,
                aed: setting?.aedExchangeRate || 1
            },
            summary: {
                totalPurchases,
                expensePayments,
                directCustomerTransfersSDG,
                totalPayments,
                remainingBalance,
                advanceBalanceByCurrency,
                purchasesCount: supplier.purchases.length,
                depositsCount: supplier.deposits.length,
                goodsReceiptsCount: supplier.goodsReceipts.length,
                totalScrapQty,
                openRfqsCount,
                submittedQuotesCount
            },
            purchases: supplier.purchases,
            deposits: supplier.deposits,
            expenses: supplier.expenses,
            goodsReceipts: supplier.goodsReceipts,
            rfqs
        })
    } catch (error) {
        console.error('GET /api/supplier-portal/[token] error:', error)
        return NextResponse.json({ error: 'تعذر تحميل بيانات بوابة المورد' }, { status: 500 })
    }
}
