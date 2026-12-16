export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { recordAuditLog } from '@/lib/audit'
import { getDepositAmountSDG, getReceiptAmountSDG } from '@/lib/customerBalance'
import { COMPANY_BANKS, matchCompanyBankKey } from '@/lib/companyBanks'

function normalizeBankMatch(bankKey?: string | null, bankName?: string | null): string {
    const companyKey = matchCompanyBankKey(bankKey) || matchCompanyBankKey(bankName)
    if (companyKey) return companyKey
    const raw = `${bankKey || ''} ${bankName || ''}`.toLowerCase()
    if (raw.includes('bok') || raw.includes('بنكك') || raw.includes('الخرطوم')) return 'BOK'
    if (raw.includes('faisal') || raw.includes('فوري') || raw.includes('فيصل')) return 'FAISAL'
    if (raw.includes('omdurman') || raw.includes('أوكاش') || raw.includes('ام درمان') || raw.includes('أم درمان')) return 'OMDURMAN'
    return (bankKey || bankName || 'OTHER').trim().toUpperCase()
}

export async function ensureDefaultAccounts(branchId: number) {
    const [allBranches, existingAccounts] = await Promise.all([
        prisma.branch.findMany({ orderBy: { id: 'asc' } }),
        prisma.financialAccount.findMany({ select: { id: true, type: true, bankKey: true, branchId: true } })
    ])

    // 1. Ensure a CASH drawer account for the active branch
    const activeBranch = allBranches.find(b => b.id === branchId)
    const hasBranchCash = existingAccounts.some(a => a.type === 'CASH' && a.branchId === branchId)
    if (!hasBranchCash && activeBranch) {
        await prisma.financialAccount.create({
            data: {
                name: `خزنة الكاش — ${activeBranch.name}`,
                type: 'CASH',
                currency: 'SDG',
                openingBalance: 0,
                branchId
            }
        })
    }

    // 2. Ensure all 5 authoritative factory bank accounts exist (non-destructive, additive only!)
    const existingKeys = new Set(existingAccounts.map(a => (a.bankKey || '').toUpperCase()))
    const missingBanks = COMPANY_BANKS.filter(b => !existingKeys.has(b.key))
    if (missingBanks.length > 0) {
        for (const bank of missingBanks) {
            const matchedBranch = bank.branchCode
                ? allBranches.find(
                      br =>
                          br.code?.toLowerCase() === bank.branchCode ||
                          (bank.branchMatchKeywords || []).some(k =>
                              br.name.toLowerCase().includes(k.toLowerCase())
                          )
                  )
                : null
            await prisma.financialAccount.create({
                data: {
                    name: bank.name,
                    type: 'BANK',
                    bankKey: bank.key,
                    currency: 'SDG',
                    openingBalance: 0,
                    branchId: matchedBranch ? matchedBranch.id : null
                }
            })
        }
    }
}

export async function computeAccountBalances(activeBranchId: number, includeAllBranches: boolean) {
    await ensureDefaultAccounts(activeBranchId)

    const todayStr = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
    const todayStart = new Date(`${todayStr}T00:00:00.000+02:00`)
    const todayEnd = new Date(`${todayStr}T23:59:59.999+02:00`)

    const accountWhere = includeAllBranches
        ? {}
        : { OR: [{ branchId: null }, { branchId: activeBranchId }] }

    const [
        accounts,
        transfers,
        allSales,
        allDeposits,
        allExpenses,
        allPurchases,
        allBankReceipts,
        allScrapSales
    ] = await Promise.all([
        prisma.financialAccount.findMany({
            where: accountWhere,
            include: { branch: { select: { id: true, name: true } } },
            orderBy: [{ type: 'asc' }, { id: 'asc' }]
        }),
        prisma.treasuryTransfer.findMany({
            include: {
                fromAccount: { select: { id: true, name: true, type: true } },
                toAccount: { select: { id: true, name: true, type: true } }
            },
            orderBy: { transferDate: 'desc' },
            take: 100
        }),
        prisma.sale.findMany({
            where: { status: { not: 'QUOTATION' } },
            select: { branchId: true, cashAmount: true, createdAt: true }
        }),
        prisma.customerDeposit.findMany({
            where: { paymentMethod: 'CASH' },
            select: { branchId: true, amount: true, currency: true, currencyRate: true, date: true }
        }),
        prisma.expense.findMany({
            where: { category: { not: 'سعر الصرف' } },
            select: { id: true, branchId: true, amount: true, paymentMethod: true, bankName: true, date: true }
        }),
        prisma.purchase.findMany({
            select: { branchId: true, total: true, depositDeducted: true, paymentMethod: true, bankName: true, expenseId: true, createdAt: true }
        }),
        prisma.bankReceiptRegistry.findMany({
            where: { destinationType: { not: 'SUPPLIER' } },
            select: { branchId: true, bankKey: true, bankName: true, amount: true, currency: true, exchangeRate: true, createdAt: true }
        }),
        prisma.scrapMovement.findMany({
            where: { type: 'SALE' },
            select: { branchId: true, totalAmount: true, paymentMethod: true, bankName: true, date: true }
        })
    ])

    const allTransfersFull = await prisma.treasuryTransfer.findMany({
        select: { fromAccountId: true, toAccountId: true, amount: true, transferDate: true }
    })

    // Avoid double-subtracting expenses that were auto-created by direct-paid Purchases (already tracked via allPurchases)
    const linkedPurchaseExpenseIds = new Set(
        allPurchases.map(p => p.expenseId).filter((eid): eid is number => Boolean(eid))
    )

    const enriched = accounts.map(acc => {
        let operationalIn = 0
        let operationalOut = 0
        let todayIn = 0
        let todayOut = 0
        let transfersIn = 0
        let transfersOut = 0
        let todayTransfersIn = 0
        let todayTransfersOut = 0

        for (const tr of allTransfersFull) {
            const isToday = tr.transferDate >= todayStart && tr.transferDate <= todayEnd
            if (tr.toAccountId === acc.id) {
                transfersIn += tr.amount || 0
                if (isToday) todayTransfersIn += tr.amount || 0
            }
            if (tr.fromAccountId === acc.id) {
                transfersOut += tr.amount || 0
                if (isToday) todayTransfersOut += tr.amount || 0
            }
        }

        if (acc.type === 'CASH') {
            const targetBranch = acc.branchId
            for (const s of allSales) {
                if (targetBranch && s.branchId !== targetBranch) continue
                const amt = s.cashAmount || 0
                operationalIn += amt
                if (s.createdAt >= todayStart && s.createdAt <= todayEnd) todayIn += amt
            }
            for (const d of allDeposits) {
                if (targetBranch && d.branchId !== targetBranch) continue
                const amt = getDepositAmountSDG(d)
                operationalIn += amt
                if (d.date >= todayStart && d.date <= todayEnd) todayIn += amt
            }
            for (const sc of allScrapSales) {
                if (sc.paymentMethod !== 'CASH') continue
                if (targetBranch && sc.branchId !== targetBranch) continue
                operationalIn += sc.totalAmount || 0
                if (sc.date >= todayStart && sc.date <= todayEnd) todayIn += sc.totalAmount || 0
            }
            for (const e of allExpenses) {
                if (linkedPurchaseExpenseIds.has(e.id)) continue
                if (e.paymentMethod !== 'CASH') continue
                if (targetBranch && e.branchId !== targetBranch) continue
                operationalOut += e.amount || 0
                if (e.date >= todayStart && e.date <= todayEnd) todayOut += e.amount || 0
            }
            for (const p of allPurchases) {
                if (p.paymentMethod !== 'CASH') continue
                if (targetBranch && p.branchId !== targetBranch) continue
                const netCash = Math.max(0, (p.total || 0) - (p.depositDeducted || 0))
                operationalOut += netCash
                if (p.createdAt >= todayStart && p.createdAt <= todayEnd) todayOut += netCash
            }
        } else {
            const accKey = normalizeBankMatch(acc.bankKey, acc.name)
            for (const r of allBankReceipts) {
                if (acc.branchId && r.branchId !== acc.branchId) continue
                if (normalizeBankMatch(r.bankKey, r.bankName) !== accKey) continue
                const amt = getReceiptAmountSDG(r)
                operationalIn += amt
                if (r.createdAt >= todayStart && r.createdAt <= todayEnd) todayIn += amt
            }
            for (const sc of allScrapSales) {
                if (sc.paymentMethod !== 'BANK') continue
                if (acc.branchId && sc.branchId !== acc.branchId) continue
                if (normalizeBankMatch(null, sc.bankName) !== accKey) continue
                operationalIn += sc.totalAmount || 0
                if (sc.date >= todayStart && sc.date <= todayEnd) todayIn += sc.totalAmount || 0
            }
            for (const p of allPurchases) {
                if (p.paymentMethod !== 'BANK') continue
                if (acc.branchId && p.branchId !== acc.branchId) continue
                if (normalizeBankMatch(null, p.bankName) !== accKey) continue
                const netPaid = Math.max(0, (p.total || 0) - (p.depositDeducted || 0))
                operationalOut += netPaid
                if (p.createdAt >= todayStart && p.createdAt <= todayEnd) todayOut += netPaid
            }
            // Route each BANK expense to its exact company bank (legacy expenses without bankName attribute to BOK)
            for (const e of allExpenses) {
                if (linkedPurchaseExpenseIds.has(e.id)) continue
                if (e.paymentMethod !== 'BANK') continue
                if (acc.branchId && e.branchId !== acc.branchId) continue
                const expBankKey = e.bankName ? normalizeBankMatch(null, e.bankName) : 'BOK'
                if (expBankKey !== accKey) continue
                operationalOut += e.amount || 0
                if (e.date >= todayStart && e.date <= todayEnd) todayOut += e.amount || 0
            }
        }

        const currentBalance = Math.round(
            (acc.openingBalance || 0) + operationalIn - operationalOut + transfersIn - transfersOut
        )
        const todayNet = Math.round(todayIn - todayOut + todayTransfersIn - todayTransfersOut)

        return {
            ...acc,
            operationalIn: Math.round(operationalIn),
            operationalOut: Math.round(operationalOut),
            transfersIn: Math.round(transfersIn),
            transfersOut: Math.round(transfersOut),
            todayIn: Math.round(todayIn + todayTransfersIn),
            todayOut: Math.round(todayOut + todayTransfersOut),
            todayNet,
            todayTransfersNet: Math.round(todayTransfersIn - todayTransfersOut),
            currentBalance
        }
    })

    const totalCashBalance = enriched
        .filter(a => a.type === 'CASH' && a.isActive)
        .reduce((s, a) => s + a.currentBalance, 0)
    const totalBankBalance = enriched
        .filter(a => a.type === 'BANK' && a.isActive)
        .reduce((s, a) => s + a.currentBalance, 0)

    return {
        accounts: enriched,
        transfers,
        totals: {
            totalCashBalance,
            totalBankBalance,
            grandTotalLiquidity: totalCashBalance + totalBankBalance
        }
    }
}

export async function GET() {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const result = await computeAccountBalances(auth.activeBranchId, auth.role === 'ADMIN')
        const branches = await prisma.branch.findMany({
            select: { id: true, name: true, code: true },
            orderBy: { id: 'asc' }
        })

        return NextResponse.json({ ...result, branches })
    } catch (error) {
        console.error('Treasury accounts GET error:', error)
        return NextResponse.json({ error: 'فشل تحميل الحسابات المالية' }, { status: 500 })
    }
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير مطلوبة لإضافة حسابات الخزنة والبنوك' }, { status: 403 })
        }

        const body = await request.json()
        const name = String(body.name || '').trim()
        const type = String(body.type || 'BANK').toUpperCase() === 'CASH' ? 'CASH' : 'BANK'
        const bankKey = body.bankKey ? String(body.bankKey).trim().toUpperCase() : type === 'BANK' ? normalizeBankMatch(null, name) : null
        const accountNumber = body.accountNumber ? String(body.accountNumber).trim() : null
        const currency = ['SDG', 'USD', 'AED'].includes(String(body.currency || 'SDG')) ? String(body.currency) : 'SDG'
        const openingBalance = parseFloat(String(body.openingBalance || '0')) || 0
        const notes = body.notes ? String(body.notes).trim() : null
        const branchId = body.branchId ? parseInt(String(body.branchId), 10) : type === 'CASH' ? auth.activeBranchId : null

        if (!name) {
            return NextResponse.json({ error: 'يرجى إدخال اسم الحساب أو الخزنة' }, { status: 400 })
        }

        const created = await prisma.financialAccount.create({
            data: {
                name,
                type,
                bankKey,
                accountNumber,
                currency,
                openingBalance,
                notes,
                branchId: branchId && !isNaN(branchId) ? branchId : null
            }
        })

        await recordAuditLog({
            action: 'TREASURY_ACCOUNT_CREATE',
            severity: 'INFO',
            entityType: 'FINANCIAL_ACCOUNT',
            entityId: created.id,
            summary: `إضافة حساب مالي جديد: ${created.name} (${created.type === 'CASH' ? 'خزنة كاش' : 'حساب بنكي'}) برصيد افتتاحي ${openingBalance.toLocaleString()}`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json(created, { status: 201 })
    } catch (error) {
        console.error('Treasury accounts POST error:', error)
        return NextResponse.json({ error: 'فشل إنشاء الحساب المالي' }, { status: 500 })
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth || auth.role !== 'ADMIN') {
            return NextResponse.json({ error: 'صلاحية المدير مطلوبة لتعديل الحسابات' }, { status: 403 })
        }

        const body = await request.json()
        const id = parseInt(String(body.id || ''), 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرّف الحساب غير صالح' }, { status: 400 })

        const data: any = {}
        if (body.name !== undefined) data.name = String(body.name).trim()
        if (body.accountNumber !== undefined) data.accountNumber = String(body.accountNumber || '').trim() || null
        if (body.openingBalance !== undefined) data.openingBalance = parseFloat(String(body.openingBalance)) || 0
        if (body.notes !== undefined) data.notes = String(body.notes || '').trim() || null
        if (body.isActive !== undefined) data.isActive = Boolean(body.isActive)

        const updated = await prisma.financialAccount.update({ where: { id }, data })

        await recordAuditLog({
            action: 'TREASURY_ACCOUNT_UPDATE',
            severity: 'INFO',
            entityType: 'FINANCIAL_ACCOUNT',
            entityId: updated.id,
            summary: `تعديل الحساب المالي: ${updated.name} (الرصيد الافتتاحي: ${updated.openingBalance.toLocaleString()})`,
            auth,
            branchId: auth.activeBranchId
        })

        return NextResponse.json(updated)
    } catch (error) {
        console.error('Treasury accounts PUT error:', error)
        return NextResponse.json({ error: 'فشل تعديل الحساب المالي' }, { status: 500 })
    }
}
