export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { getSudanDateStr, normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'
import { getReceiptAmountSDG } from '@/lib/customerBalance'

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const rawRef = searchParams.get('ref') || ''
        const bankName = searchParams.get('bank') || ''
        const dateParam = searchParams.get('date')
        const receiptDate = getSudanDateStr(dateParam)
        const excludeSaleIdParam = searchParams.get('excludeSaleId')
        const excludeSaleId = excludeSaleIdParam ? parseInt(excludeSaleIdParam, 10) : null

        const normalizedRef = normalizeBankRef(rawRef)
        if (!normalizedRef || normalizedRef.length < 3) {
            return NextResponse.json({
                validFormat: false,
                isDuplicate: false,
                normalizedRef,
                receiptDate
            })
        }

        const bankKey = normalizeBankKey(bankName)

        // Fetch any historical occurrences of these last 5 digits strictly within this Tenant
        const matches = await prisma.bankReceiptRegistry.findMany({
            where: {
                tenantId: auth.tenantId,
                normalizedRef,
                ...(excludeSaleId && !isNaN(excludeSaleId) ? { NOT: { saleId: excludeSaleId } } : {})
            },
            include: {
                branch: { select: { id: true, name: true, code: true } },
                createdBy: { select: { id: true, username: true, fullName: true } }
            },
            orderBy: { createdAt: 'desc' }
        })

        // Same-day matches ONLY are duplicates!
        const sameDayMatches = matches.filter(m => m.receiptDate === receiptDate)

        if (sameDayMatches.length === 0) {
            const olderMatch = matches[0] || null
            return NextResponse.json({
                validFormat: true,
                isDuplicate: false,
                usedOnDifferentDay: Boolean(olderMatch),
                previousDayReceipt: olderMatch
                    ? {
                          receiptDate: olderMatch.receiptDate,
                          invoiceNumber: olderMatch.invoiceNumber,
                          customerName: olderMatch.customerName,
                          amount: olderMatch.amount,
                          branchName: olderMatch.branch?.name || 'فرع الشركة'
                      }
                    : null,
                normalizedRef,
                receiptDate,
                bankKey
            })
        }

        const sameBankMatch = sameDayMatches.find(m => m.bankKey === bankKey)
        const primary = sameBankMatch || sameDayMatches[0]

        return NextResponse.json({
            validFormat: true,
            isDuplicate: true,
            matchType: sameBankMatch ? 'SAME_BANK' : 'CROSS_BANK',
            normalizedRef,
            receiptDate,
            bankKey,
            existingReceipt: {
                id: primary.id,
                rawRef: primary.rawRef,
                normalizedRef: primary.normalizedRef,
                receiptDate: primary.receiptDate,
                bankName: primary.bankName,
                amount: getReceiptAmountSDG(primary),
                rawAmount: primary.amount,
                currency: primary.currency,
                exchangeRate: primary.exchangeRate,
                sourceType: primary.sourceType,
                saleId: primary.saleId,
                invoiceNumber: primary.invoiceNumber,
                customerName: primary.customerName || 'عميل نقدي',
                senderName: primary.senderName,
                recipientName: primary.recipientName,
                branchName: primary.branch?.name || 'الفرع',
                cashierName: primary.createdBy?.fullName || primary.createdBy?.username || 'النظام',
                createdAt: primary.createdAt
            }
        })
    } catch (error) {
        console.error('Error checking bank receipt:', error)
        return NextResponse.json({ error: 'فشل فحص رقم الإشعار' }, { status: 500 })
    }
}
