'use client'

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'

interface InvoiceBarcodeProps {
    code: string
    saleId?: number
    compact?: boolean
    showLinear?: boolean
    className?: string
}

export default function InvoiceBarcode({
    code,
    compact = false,
    className = ''
}: InvoiceBarcodeProps) {
    const [qrDataUrl, setQrDataUrl] = useState<string>('')

    const qrPayload = useMemo(() => {
        if (typeof window !== 'undefined' && window.location?.origin) {
            return `${window.location.origin}/warehouse?scan=${encodeURIComponent(code)}`
        }
        return `https://nizam-v2.vercel.app/warehouse?scan=${encodeURIComponent(code)}`
    }, [code])

    useEffect(() => {
        if (!code) return
        let cancelled = false
        QRCode.toDataURL(qrPayload, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: compact ? 144 : 180,
            color: { dark: '#0f172a', light: '#ffffff' }
        })
            .then(url => {
                if (!cancelled) setQrDataUrl(url)
            })
            .catch(console.error)
        return () => {
            cancelled = true
        }
    }, [code, qrPayload, compact])

    if (!code) return null

    return (
        <div
            className={`inline-flex items-center justify-center bg-white border border-gray-200 rounded-lg ${
                compact ? 'p-1.5 print:p-1' : 'p-2 print:p-1.5'
            } ${className}`}
            title={code}
        >
            {qrDataUrl ? (
                <img
                    src={qrDataUrl}
                    alt="QR"
                    className={`${
                        compact ? 'w-14 h-14 print:w-12 print:h-12' : 'w-20 h-20 print:w-14 print:h-14'
                    } shrink-0 block`}
                />
            ) : (
                <div
                    className={`${
                        compact ? 'w-14 h-14' : 'w-20 h-20'
                    } bg-slate-100 rounded animate-pulse shrink-0`}
                />
            )}
        </div>
    )
}
