/**
 * Authoritative Multi-Currency Customer Account & Balance Accounting (Nizam v2)
 *
 * Rules:
 * 1. Every CustomerDeposit in a foreign currency (USD, AED, etc.) is converted to SDG
 *    using its recorded `currencyRate` (e.g., 1,000 USD * 11,000 = 11,000,000 SDG).
 * 2. Customer account balance (`remainingBalance`) in SDG equals:
 *      totalDepositsSDG - totalBalanceUsedSDG - totalUnpaidCreditSDG
 *    - Invoices paid via `CUSTOMER_BALANCE` (or the `balanceAmount` slice of `MULTIPLE`)
 *      deduct ONLY `balanceAmount` from the customer's deposited balance.
 *    - Invoices paid directly in CASH / BANK / CHEQUE do NOT consume the customer's deposit.
 *    - Open CREDIT invoices reduce net balance by their unpaid `remainingAmount`.
 *    - Draft `QUOTATION` records NEVER affect balances.
 */

export interface DepositLike {
    amount?: number | null
    currency?: string | null
    currencyRate?: number | null
}

export interface ReceiptLike {
    amount?: number | null
    currency?: string | null
    exchangeRate?: number | null
}

export interface CustomerSaleLike {
    status?: string | null
    paymentMethod?: string | null
    total?: number | null
    paidAmount?: number | null
    remainingAmount?: number | null
    balanceAmount?: number | null
    cashAmount?: number | null
    bankAmount?: number | null
    chequeAmount?: number | null
}

export function getDepositAmountSDG(d: DepositLike): number {
    const amt = Number(d?.amount || 0)
    if (!Number.isFinite(amt) || amt <= 0) return 0
    const curr = String(d?.currency || 'SDG').trim().toUpperCase()
    if (curr === 'SDG') return Math.round(amt)
    const rate = Number(d?.currencyRate || 0)
    return Math.round(amt * (rate > 0 ? rate : 1))
}

export function getReceiptAmountSDG(r: ReceiptLike): number {
    const amt = Number(r?.amount || 0)
    if (!Number.isFinite(amt) || amt <= 0) return 0
    const curr = String(r?.currency || 'SDG').trim().toUpperCase()
    if (curr === 'SDG') return Math.round(amt)
    const rate = Number(r?.exchangeRate || 0)
    return Math.round(amt * (rate > 0 ? rate : 1))
}

export function getSaleBalanceDeductedSDG(s: CustomerSaleLike): number {
    if (!s || s.status === 'QUOTATION') return 0
    const explicit = Number(s.balanceAmount || 0)
    if (explicit > 0) return Math.round(explicit)
    if (s.paymentMethod === 'CUSTOMER_BALANCE') {
        return Math.round(Number(s.paidAmount ?? s.total ?? 0))
    }
    return 0
}

export function getSaleUnpaidCreditSDG(s: CustomerSaleLike): number {
    if (!s || s.status !== 'CREDIT') return 0
    return Math.max(0, Math.round(Number(s.remainingAmount || 0)))
}

export interface CustomerAccountSummary {
    totalDeposits: number // Total deposits converted to SDG
    totalSales: number // Total non-quotation invoice volume in SDG
    totalBalanceUsed: number // Total SDG actually deducted from customer balance
    totalUnpaidCredit: number // Total unpaid SDG on open CREDIT invoices
    totalAccountDebits: number // totalBalanceUsed + totalUnpaidCredit
    remainingBalance: number // totalDeposits - totalBalanceUsed - totalUnpaidCredit (> 0 credit for customer, < 0 customer owes)
    depositsByCurrency: { SDG: number; USD: number; AED: number; [key: string]: number }
    depositsSDGByCurrency: { SDG: number; USD: number; AED: number; [key: string]: number }
}

export function computeCustomerAccountSummary(params: {
    deposits?: DepositLike[] | null
    sales?: CustomerSaleLike[] | null
}): CustomerAccountSummary {
    const deposits = params.deposits || []
    const sales = (params.sales || []).filter(s => s && s.status !== 'QUOTATION')

    const depositsByCurrency: Record<string, number> = { SDG: 0, USD: 0, AED: 0 }
    const depositsSDGByCurrency: Record<string, number> = { SDG: 0, USD: 0, AED: 0 }
    let totalDeposits = 0

    for (const d of deposits) {
        const curr = String(d?.currency || 'SDG').trim().toUpperCase()
        const rawAmt = Number(d?.amount || 0)
        const sdgAmt = getDepositAmountSDG(d)
        depositsByCurrency[curr] = (depositsByCurrency[curr] || 0) + rawAmt
        depositsSDGByCurrency[curr] = (depositsSDGByCurrency[curr] || 0) + sdgAmt
        totalDeposits += sdgAmt
    }

    let totalSales = 0
    let totalBalanceUsed = 0
    let totalUnpaidCredit = 0

    for (const s of sales) {
        totalSales += Math.round(Number(s.total || 0))
        totalBalanceUsed += getSaleBalanceDeductedSDG(s)
        totalUnpaidCredit += getSaleUnpaidCreditSDG(s)
    }

    const totalAccountDebits = totalBalanceUsed + totalUnpaidCredit
    const remainingBalance = Math.round(totalDeposits - totalAccountDebits)

    return {
        totalDeposits: Math.round(totalDeposits),
        totalSales: Math.round(totalSales),
        totalBalanceUsed: Math.round(totalBalanceUsed),
        totalUnpaidCredit: Math.round(totalUnpaidCredit),
        totalAccountDebits: Math.round(totalAccountDebits),
        remainingBalance,
        depositsByCurrency: depositsByCurrency as CustomerAccountSummary['depositsByCurrency'],
        depositsSDGByCurrency: depositsSDGByCurrency as CustomerAccountSummary['depositsSDGByCurrency']
    }
}
