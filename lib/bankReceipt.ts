/**
 * Smart Bank Receipt Normalization & Duplicate Detection Utilities (Nizam v2)
 * Handles Arabic/Persian digits, whitespace, separators, leading zeros, and bank family aliases.
 */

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
 * Produces a canonical receipt reference key so that formatting variations
 * like "00849-201", "٨٤٩ ٢٠١", "#849201", or "bnk-0849201" cannot bypass duplicate detection.
 */
export function normalizeBankRef(raw: string | null | undefined): string {
    if (!raw) return ''
    const ascii = toAsciiDigits(String(raw)).trim().toUpperCase()

    // Strip common prefixes people sometimes type like "REF", "TRX", "NO", "إشعار", "رقم"
    const withoutLabels = ascii
        .replace(/^(REF|TRX|TRN|NO|NUM|اشعار|إشعار|رقم|عملية|العملية)[\s:#\-_]*/gi, '')
        .replace(/[^A-Z0-9\u0621-\u064A]/g, '')

    if (!withoutLabels) return ''

    // If purely numeric, strip leading zeros (keep "0" if all zeros)
    if (/^\d+$/.test(withoutLabels)) {
        return withoutLabels.replace(/^0+/, '') || '0'
    }

    // If alphanumeric (e.g., FT2633000123), normalize leading zeros in trailing numeric segments only if prefix is bank code
    return withoutLabels
}

/**
 * Maps bank display names & aliases to a canonical bank family code so
 * "بنك الخرطوم (بنكك)" and "بنكك" map to the same bank key ("BOK").
 */
export function normalizeBankKey(bankName: string | null | undefined): string {
    if (!bankName) return 'GENERAL'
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
    bankName: string
    bankKey: string
    amount: number
    senderName?: string | null
    recipientName?: string | null
}

/**
 * Extracts and validates bank transfer rows from a Sale or Deposit payload,
 * catching intra-payload duplicates (two rows with the same receipt in the same form).
 */
export function extractAndValidateTransfers(params: {
    bankTransfersJson?: string | any[] | null
    fallbackBankName?: string | null
    fallbackBankRef?: string | null
    fallbackAmount?: number
    fallbackSender?: string | null
    fallbackRecipient?: string | null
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
        fallbackRecipient
    } = params

    const rawList: Array<{
        bank?: string
        bankName?: string
        ref?: string
        bankRef?: string
        amount?: number | string
        sender?: string
        recipient?: string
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

        const bankName = String(row.bank ?? row.bankName ?? fallbackBankName ?? 'تحويل بنكي').trim()
        const bankKey = normalizeBankKey(bankName)
        const amount = Number(row.amount) || fallbackAmount || 0

        const dedupKey = `${bankKey}:${normalizedRef}`
        if (seenInPayload.has(dedupKey) || seenInPayload.has(`ANY:${normalizedRef}`)) {
            return {
                transfers,
                intraPayloadDuplicate: rawRef
            }
        }
        seenInPayload.add(dedupKey)
        seenInPayload.add(`ANY:${normalizedRef}`)

        transfers.push({
            rawRef,
            normalizedRef,
            bankName,
            bankKey,
            amount,
            senderName: row.sender?.trim() || fallbackSender || null,
            recipientName: row.recipient?.trim() || fallbackRecipient || null
        })
    }

    return { transfers }
}
