// Official ZATCA Phase-1 E-Invoicing TLV (Tag-Length-Value) Base64 Encoder & Decoder
// Compliant with Saudi ZATCA Simplified Tax Invoice QR Specification (Tags 1..5)

export interface ZatcaInvoicePayload {
    sellerName: string
    vatRegistrationNumber: string
    timestamp: string | Date
    invoiceTotal: number
    vatTotal: number
}

function concatBytes(arrays: Uint8Array[]): Uint8Array {
    const totalLength = arrays.reduce((sum, a) => sum + a.length, 0)
    const out = new Uint8Array(totalLength)
    let offset = 0
    for (const a of arrays) {
        out.set(a, offset)
        offset += a.length
    }
    return out
}

function encodeTlvField(tag: number, value: string): Uint8Array {
    const encoder = new TextEncoder()
    const valBytes = encoder.encode(value)
    // ZATCA Phase-1 single-byte length (max 255 bytes per field)
    const clamped = valBytes.length > 255 ? valBytes.slice(0, 255) : valBytes
    const header = new Uint8Array([tag & 0xff, clamped.length & 0xff])
    return concatBytes([header, clamped])
}

function bytesToBase64(bytes: Uint8Array): string {
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(bytes).toString('base64')
    }
    let binary = ''
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
    }
    return btoa(binary)
}

function base64ToBytes(b64: string): Uint8Array {
    if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64, 'base64'))
    }
    const binary = atob(b64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
    }
    return bytes
}

export function formatZatcaTimestamp(input: string | Date): string {
    const d = input instanceof Date ? input : new Date(input)
    if (isNaN(d.getTime())) return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function encodeZatcaTlvBase64(payload: ZatcaInvoicePayload): string {
    const seller = String(payload.sellerName || 'Mizan ERP').trim()
    const vatNo = String(payload.vatRegistrationNumber || '000000000000000').trim()
    const ts = formatZatcaTimestamp(payload.timestamp)
    const totalStr = (Number(payload.invoiceTotal) || 0).toFixed(2)
    const vatStr = (Number(payload.vatTotal) || 0).toFixed(2)

    const tlv = concatBytes([
        encodeTlvField(1, seller),
        encodeTlvField(2, vatNo),
        encodeTlvField(3, ts),
        encodeTlvField(4, totalStr),
        encodeTlvField(5, vatStr)
    ])

    return bytesToBase64(tlv)
}

export function decodeZatcaTlvBase64(base64: string): Record<number, string> {
    const bytes = base64ToBytes(base64)
    const decoder = new TextDecoder()
    const result: Record<number, string> = {}
    let idx = 0
    while (idx + 2 <= bytes.length) {
        const tag = bytes[idx]
        const len = bytes[idx + 1]
        idx += 2
        if (idx + len > bytes.length) break
        result[tag] = decoder.decode(bytes.slice(idx, idx + len))
        idx += len
    }
    return result
}
