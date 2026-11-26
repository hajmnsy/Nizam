export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { normalizeBankKey, normalizeBankRef } from '@/lib/bankReceipt'

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url)
        const rawRef = searchParams.get('ref') || ''
        const bankName = searchParams.get('bank') || ''
        const excludeSaleIdParam = searchParams.get('excludeSaleId')
        const excludeSaleId = excludeSaleIdParam ? parseInt(excludeSaleIdParam, 10) : null

        const normalizedRef = normalizeBankRef(rawRef)
        if (!normalizedRef || normalizedRef.length < 3) {
            return NextResponse.json({
                validFormat: false,
                isDuplicate: false,
                normalizedRef
            })
        }

        const bankKey = normalizeBankKey(bankName)

        const matches = await prisma.bankReceiptRegistry.findMany({
            where: {
                normalizedRef,
                ...(excludeSaleId && !isNaN(excludeSaleId) ? { NOT: { saleId: excludeSaleId } } : {})
            },
            include: {
                branch: { select: { id: true, name: true, code: true } },
                createdBy: { select: { id: true, username: true } }
            },
            orderBy: { createdAt: 'asc' }
        })

        if (matches.length === 0) {
            return NextResponse.json({
                validFormat: true,
                isDuplicate: false,
                normalizedRef,
                bankKey
            })
        }

        const sameBankMatch = matches.find(m => m.bankKey === bankKey)
        const primary = sameBankMatch || matches[0]

        return NextResponse.json({
            validFormat: true,
            isDuplicate: true,
            matchType: sameBankMatch ? 'SAME_BANK' : 'CROSS_BANK',
            normalizedRef,
            bankKey,
            existingReceipt: {
                id: primary.id,
                rawRef: primary.rawRef,
                bankName: primary.bankName,
                amount: primary.amount,
                currency: primary.currency,
                sourceType: primary.sourceType,
                saleId: primary.saleId,
                invoiceNumber: primary.invoiceNumber,
                customerName: primary.customerName || 'عميل نقدي',
                senderName: primary.senderName,
                branchName: primary.branch?.name || 'الفرع الرئيسي',
                cashierName: primary.createdBy?.username || 'النظام',
                createdAt: primary.createdAt
            }
        })
    } catch (error) {
        console.error('Error checking bank receipt:', error)
        return NextResponse.json({ error: 'فشل فحص رقم الإشعار' }, { status: 500 })
    }
}
