import crypto from 'crypto'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/**
 * Generates a unique, human-readable, scannable delivery barcode for every invoice:
 * Format: SMF-B{branchId}-I{invoiceNumber}-{6-char-random}
 * Example: SMF-B4-I12-7K9P2M
 */
export function generateDeliveryCode(branchId: number, invoiceOrSaleNumber: number): string {
    const bytes = crypto.randomBytes(6)
    let token = ''
    for (let i = 0; i < 6; i++) {
        token += ALPHABET[bytes[i] % ALPHABET.length]
    }
    return `SMF-B${branchId}-I${invoiceOrSaleNumber}-${token}`
}

/**
 * Parses a raw scanned QR URL, Code128 barcode string, or manually entered invoice number
 * into a clean lookup descriptor.
 */
export function parseScannedDeliveryInput(rawInput: string): {
    deliveryCode: string | null
    numericId: number | null
    cleaned: string
} {
    const raw = String(rawInput || '').trim()
    if (!raw) return { deliveryCode: null, numericId: null, cleaned: '' }

    // Convert Arabic/Eastern numerals to ASCII digits
    const arabic = '٠١٢٣٤٥٦٧٨٩'
    const eastern = '۰۱۲۳۴۵۶۷۸۹'
    let ascii = raw
    for (let i = 0; i < 10; i++) {
        ascii = ascii.replace(new RegExp(arabic[i], 'g'), String(i)).replace(new RegExp(eastern[i], 'g'), String(i))
    }

    // 1. Check if URL contains ?scan=SMF-... or /sales/123 or /warehouse/123
    try {
        if (/^https?:\/\//i.test(ascii)) {
            const u = new URL(ascii)
            const scanParam = u.searchParams.get('scan') || u.searchParams.get('code')
            if (scanParam) {
                const upper = scanParam.trim().toUpperCase()
                if (/^SMF-[A-Z0-9-]+$/.test(upper)) {
                    return { deliveryCode: upper, numericId: null, cleaned: upper }
                }
            }
            const pathMatch = u.pathname.match(/\/(?:sales|warehouse)\/(\d+)/i)
            if (pathMatch) {
                return { deliveryCode: null, numericId: parseInt(pathMatch[1], 10), cleaned: pathMatch[1] }
            }
        }
    } catch {
        // Not a URL, fall through
    }

    // 2. Match canonical SMF-... code anywhere in string
    const upper = ascii.toUpperCase()
    const smfMatch = upper.match(/SMF-B\d+-I\d+-[A-Z0-9]{4,10}/)
    if (smfMatch) {
        return { deliveryCode: smfMatch[0], numericId: null, cleaned: smfMatch[0] }
    }

    // 3. Fallback: purely numeric invoice number or sale ID (e.g. "#12" or "12")
    const digitsOnly = upper.replace(/^#/, '').trim()
    if (/^\d+$/.test(digitsOnly)) {
        return { deliveryCode: null, numericId: parseInt(digitsOnly, 10), cleaned: digitsOnly }
    }

    return { deliveryCode: upper, numericId: null, cleaned: upper }
}
