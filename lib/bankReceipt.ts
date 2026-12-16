/**
 * Smart Bank Receipt Normalization & Same-Day Last-5-Digits Duplicate Detection (Nizam v2)
 *
 * Business Rule:
 * - Cashiers rely on the LAST 5 DIGITS of the bank transfer notification for speed.
 * - A receipt number is ONLY considered a duplicate if those 5 digits were already used on the SAME DAY (receiptDate).
 * - If the same 5 digits appear on a DIFFERENT day, it is NOT a duplicate.
 */

import { matchCompanyBankKey } from './companyBanks'

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

export function toAsciiDigits(input: string): string {
    let out = input
    for (let i = 0; i < 10; i++) {
        out = out.replace(new RegExp(ARABIC_INDIC_DIGITS[i], 'g'), String(i))
        out = out.replace(new RegExp(EASTERN_ARABIC_DIGITS[i], 'g'), String(i))
    }
    return out
}

/**
 * Returns YYYY-MM-DD in Sudan local time (UTC+2) for consistent same-day receipt scoping.
 */
export function getSudanDateStr(dateInput?: string | Date | null): string {
    if (typeof dateInput === 'string') {
        const trimmed = dateInput.trim()
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            return trimmed
        }
        const parsed = new Date(trimmed)
        if (!isNaN(parsed.getTime())) {
            return new Date(parsed.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
        }
    } else if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
        return new Date(dateInput.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
    }

    const now = new Date()
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().split('T')[0]
}

/**
 * Extracts the canonical LAST 5 DIGITS of any bank receipt reference.
 * Examples:
 * - "2026112804821" -> "04821"
 * - "٠٤٨٢١" -> "04821"
 * - "99-88721" -> "88721"
 * - "88721" -> "88721"
 */
export function normalizeBankRef(raw: string | null | undefined): string {
    if (!raw) return ''
    const ascii = toAsciiDigits(String(raw)).trim().toUpperCase()

    // Extract digits first (standard for Bankak / Fawry / OCash last-5-digit workflow)
    const digitsOnly = ascii.replace(/\D/g, '')
    if (digitsOnly.length >= 5) {
        return digitsOnly.slice(-5)
    }
    if (digitsOnly.length >= 3) {
        return digitsOnly
    }

    // Fallback for purely alphanumeric codes with <3 digits
    const alnum = ascii
        .replace(/^(REF|TRX|TRN|NO|NUM|اشعار|إشعار|رقم|عملية|العملية)[\s:#\-_]*/gi, '')
        .replace(/[^A-Z0-9]/g, '')

    return alnum.length >= 5 ? alnum.slice(-5) : alnum
}

export function normalizeBankKey(bankName: string | null | undefined): string {
    if (!bankName) return 'GENERAL'
    const companyKey = matchCompanyBankKey(bankName)
    if (companyKey) return companyKey

    const s = toAsciiDigits(bankName).trim().toLowerCase()

    if (s.includes('خرطوم') || s.includes('بنكك') || s.includes('bankak') || s.includes('bok') || s.includes('mbok')) {
        return 'BOK'
    }
    if (s.includes('فيصل') || s.includes('فوري') || s.includes('fawry') || s.includes('fib')) {
        return 'FAISAL'
    }
    if (s.includes('درمان') || s.includes('أوكاش') || s.includes('اوكاش') || s.includes('ocash') || s.includes('onb')) {
        return 'OMDURMAN'
    }
    if (s.includes('نيل') || s.includes('nile')) {
        return 'NILE'
    }
    if (s.includes('أهلي') || s.includes('اهلي')) {
        return 'AHLI'
    }
    if (s.includes('بركة') || s.includes('baraka')) {
        return 'BARAKA'
    }
    if (s.includes('عمال')) {
        return 'WORKERS'
    }
    if (s.includes('دبي الإسلامي') || s.includes('dib')) {
        return 'DIB'
    }
    if (s.includes('أبوظبي') || s.includes('ابوظبي') || s.includes('adib')) {
        return 'ADIB'
    }
    if (s.includes('الإمارات دبي') || s.includes('enbd')) {
        return 'ENBD'
    }
    if (s.includes('شارقة') || s.includes('sib')) {
        return 'SIB'
    }

    return s.replace(/\s+/g, '_').toUpperCase().slice(0, 32) || 'GENERAL'
}

export interface ExtractedTransfer {
    rawRef: string
    normalizedRef: string
    receiptDate: string
    bankName: string
    bankKey: string
    amount: number
    senderName?: string | null
    recipientName?: string | null
    destinationType: 'COMPANY' | 'SUPPLIER'
    supplierId?: number | null
    supplierName?: string | null
}

export interface SupplierDirectTransferItem {
    supplierId: number
    supplierName: string
    amount: number
    bankName: string
    bankRef: string | null
    receiptDate: string
}

/**
 * Extracts all bank transfers routed directly to a Supplier account (even if bankRef is blank),
 * so SupplierDeposit & Sale.supplierTransferAmount are always 100% accurate.
 */
export function extractSupplierDirectTransfers(params: {
    bankTransfersJson?: string | any[] | null
    fallbackAmount?: number
    fallbackBankName?: string | null
    fallbackBankRef?: string | null
    fallbackDestinationType?: string | null
    fallbackSupplierId?: number | string | null
    fallbackSupplierName?: string | null
    defaultReceiptDate?: string | Date | null
}): SupplierDirectTransferItem[] {
    const {
        bankTransfersJson,
        fallbackAmount = 0,
        fallbackBankName,
        fallbackBankRef,
        fallbackDestinationType,
        fallbackSupplierId,
        fallbackSupplierName,
        defaultReceiptDate
    } = params

    const baseDateStr = getSudanDateStr(defaultReceiptDate)
    const rawList: any[] = []

    if (bankTransfersJson) {
        try {
            const parsed = typeof bankTransfersJson === 'string' ? JSON.parse(bankTransfersJson) : bankTransfersJson
            if (Array.isArray(parsed)) rawList.push(...parsed)
        } catch {}
    }

    if (rawList.length === 0 && fallbackDestinationType === 'SUPPLIER' && fallbackSupplierId) {
        rawList.push({
            destinationType: 'SUPPLIER',
            supplierId: fallbackSupplierId,
            supplierName: fallbackSupplierName,
            amount: fallbackAmount,
            bank: fallbackBankName || 'تحويل بنكي',
            ref: fallbackBankRef || null,
            date: baseDateStr
        })
    }

    const result: SupplierDirectTransferItem[] = []
    for (const row of rawList) {
        const dest = row.destinationType === 'SUPPLIER' ? 'SUPPLIER' : 'COMPANY'
        const sId = row.supplierId ? parseInt(String(row.supplierId), 10) : NaN
        if (dest !== 'SUPPLIER' || isNaN(sId) || sId <= 0) continue

        const amt =
            row.amount !== '' && row.amount !== undefined && row.amount !== null && !isNaN(Number(row.amount)) && Number(row.amount) > 0
                ? Number(Number(row.amount).toFixed(2))
                : rawList.length === 1
                ? Number(Number(fallbackAmount).toFixed(2))
                : 0

        if (amt <= 0) continue

        result.push({
            supplierId: sId,
            supplierName: String(row.supplierName || row.recipient || fallbackSupplierName || `مورد #${sId}`).trim(),
            amount: amt,
            bankName: String(row.bank ?? row.bankName ?? fallbackBankName ?? 'تحويل بنكي').trim(),
            bankRef: String(row.ref ?? row.bankRef ?? '').trim() || null,
            receiptDate: getSudanDateStr(row.receiptDate || row.date || baseDateStr)
        })
    }

    return result
}

/**
 * Extracts and validates bank transfer rows from a Sale or Deposit payload,
 * catching intra-payload duplicates (two rows with the same 5-digit receipt on the same day in one form).
 */
export function extractAndValidateTransfers(params: {
    bankTransfersJson?: string | any[] | null
    fallbackBankName?: string | null
    fallbackBankRef?: string | null
    fallbackAmount?: number
    fallbackSender?: string | null
    fallbackRecipient?: string | null
    defaultReceiptDate?: string | Date | null
}): {
    transfers: ExtractedTransfer[]
    intraPayloadDuplicate?: string
} {
    const {
        bankTransfersJson,
        fallbackBankName,
        fallbackBankRef,
        fallbackAmount = 0,
        fallbackSender,
        fallbackRecipient,
        defaultReceiptDate
    } = params

    const baseDateStr = getSudanDateStr(defaultReceiptDate)

    const rawList: Array<{
        bank?: string
        bankName?: string
        ref?: string
        bankRef?: string
        date?: string
        receiptDate?: string
        amount?: number | string
        sender?: string
        recipient?: string
        destinationType?: string
        supplierId?: number | string | null
        supplierName?: string | null
    }> = []

    if (bankTransfersJson) {
        try {
            const parsed = typeof bankTransfersJson === 'string' ? JSON.parse(bankTransfersJson) : bankTransfersJson
            if (Array.isArray(parsed)) {
                rawList.push(...parsed)
            }
        } catch {
            // fallback below
        }
    }

    if (rawList.length === 0 && fallbackBankRef && fallbackBankRef.trim()) {
        rawList.push({
            bank: fallbackBankName || 'تحويل بنكي',
            ref: fallbackBankRef.trim(),
            date: baseDateStr,
            amount: fallbackAmount,
            sender: fallbackSender || undefined,
            recipient: fallbackRecipient || undefined
        })
    }

    const seenInPayload = new Set<string>()
    const transfers: ExtractedTransfer[] = []

    for (const row of rawList) {
        const rawRef = String(row.ref ?? row.bankRef ?? '').trim()
        if (!rawRef || rawRef === 'بدون إشعار') continue

        const normalizedRef = normalizeBankRef(rawRef)
        if (!normalizedRef || normalizedRef.length < 3) continue

        const rowDate = getSudanDateStr(row.receiptDate || row.date || baseDateStr)
        const bankName = String(row.bank ?? row.bankName ?? fallbackBankName ?? 'تحويل بنكي').trim()
        const bankKey = normalizeBankKey(bankName)
        const amount = Number(row.amount) || fallbackAmount || 0

        const dedupKey = `${rowDate}:${normalizedRef}`
        if (seenInPayload.has(dedupKey)) {
            return {
                transfers,
                intraPayloadDuplicate: `${rawRef} (آخر 5 أرقام: ${normalizedRef})`
            }
        }
        seenInPayload.add(dedupKey)

        const destinationType: 'COMPANY' | 'SUPPLIER' =
            row.destinationType === 'SUPPLIER' && row.supplierId ? 'SUPPLIER' : 'COMPANY'
        const supplierId =
            destinationType === 'SUPPLIER' && row.supplierId
                ? parseInt(String(row.supplierId), 10) || null
                : null
        const supplierName =
            destinationType === 'SUPPLIER'
                ? String(row.supplierName || row.recipient || '').trim() || null
                : null

        transfers.push({
            rawRef,
            normalizedRef,
            receiptDate: rowDate,
            bankName,
            bankKey,
            amount,
            senderName: row.sender?.trim() || fallbackSender || null,
            recipientName: supplierName || row.recipient?.trim() || fallbackRecipient || null,
            destinationType,
            supplierId,
            supplierName
        })
    }

    return { transfers }
}
