export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { normalizeBankRef } from '@/lib/bankReceipt'
import { getReceiptAmountSDG } from '@/lib/customerBalance'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) {
            return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
        }

        const { searchParams } = new URL(request.url)
        const q = (searchParams.get('q') || '').trim()
        const bankFilter = searchParams.get('bank') || 'ALL'
        const dateFilter = (searchParams.get('date') || '').trim()
        const scope = searchParams.get('scope') || 'ALL'

        // Cashiers & Admins can inspect bank receipts strictly within their own Tenant's branches
        const branchWhere =
            scope === 'ALL'
                ? { branchId: { in: auth.tenantBranchIds } }
                : { branchId: auth.activeBranchId }

        const normalizedSearch = q ? normalizeBankRef(q) : ''

        const whereClause: any = {
            ...branchWhere,
            ...(bankFilter !== 'ALL' ? { bankKey: bankFilter } : {}),
            ...(dateFilter ? { receiptDate: dateFilter } : {})
        }

        if (q) {
            whereClause.OR = [
                ...(normalizedSearch ? [{ normalizedRef: { contains: normalizedSearch } }] : []),
                { rawRef: { contains: q, mode: 'insensitive' } },
                { customerName: { contains: q, mode: 'insensitive' } },
                { senderName: { contains: q, mode: 'insensitive' } },
                { supplierName: { contains: q, mode: 'insensitive' } },
                { bankName: { contains: q, mode: 'insensitive' } }
            ]
        }

        const [receipts, attempts, allReceiptsForSummary] = await Promise.all([
            prisma.bankReceiptRegistry.findMany({
                where: whereClause,
                include: {
                    branch: { select: { id: true, name: true, code: true } },
                    createdBy: { select: { id: true, username: true, fullName: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 150
            }),
            prisma.duplicateReceiptAttempt.findMany({
                where: branchWhere,
                include: {
                    branch: { select: { id: true, name: true, code: true } }
                },
                orderBy: { createdAt: 'desc' },
                take: 50
            }),
            prisma.bankReceiptRegistry.findMany({
                where: branchWhere,
                select: {
                    bankKey: true,
                    bankName: true,
                    amount: true,
                    currency: true,
                    exchangeRate: true,
                    destinationType: true,
                    supplierName: true,
                    receiptDate: true
                }
            })
        ])

        const byBankMap = new Map<string, { bankKey: string; bankName: string; totalAmount: number; count: number }>()
        let totalAmountSDG = 0
        let companyAmountSDG = 0
        let supplierDirectAmountSDG = 0
        let supplierDirectCount = 0

        for (const r of allReceiptsForSummary) {
            const amtSDG = getReceiptAmountSDG(r)
            totalAmountSDG += amtSDG
            if (r.destinationType === 'SUPPLIER') {
                supplierDirectAmountSDG += amtSDG
                supplierDirectCount += 1
            } else {
                companyAmountSDG += amtSDG
            }
            const existing = byBankMap.get(r.bankKey)
            if (existing) {
                existing.totalAmount += amtSDG
                existing.count += 1
            } else {
                byBankMap.set(r.bankKey, {
                    bankKey: r.bankKey,
                    bankName: r.bankName,
                    totalAmount: amtSDG,
                    count: 1
                })
            }
        }

        return NextResponse.json({
            summary: {
                totalReceiptsCount: allReceiptsForSummary.length,
                totalAmountSDG,
                companyAmountSDG,
                supplierDirectAmountSDG,
                supplierDirectCount,
                blockedDuplicatesCount: attempts.length,
                banksBreakdown: Array.from(byBankMap.values()).sort((a, b) => b.totalAmount - a.totalAmount)
            },
            receipts,
            attempts
        })
    } catch (error) {
        console.error('Error fetching bank receipts registry:', error)
        return NextResponse.json({ error: 'فشل جلب سجل الإشعارات البنكية' }, { status: 500 })
    }
}
