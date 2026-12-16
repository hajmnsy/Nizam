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
            width: compact ? 140 : 180,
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
            className={`inline-flex items-center justify-between gap-2.5 bg-slate-50/80 border border-gray-200 rounded-lg ${
                compact ? 'px-3 py-1.5 print:px-2 print:py-1' : 'p-2.5 print:p-1.5'
            } ${className}`}
            dir="rtl"
        >
            <div className="flex flex-col justify-center text-right min-w-0">
                <span className="text-[10px] font-semibold text-slate-500 print:text-[8.5px]">
                    رمز الاستلام المخزني
                </span>
                <span
                    dir="ltr"
                    className="font-mono font-bold text-[11px] text-slate-900 tracking-wide mt-0.5 truncate print:text-[9px]"
                >
                    {code}
                </span>
            </div>

            {qrDataUrl ? (
                <img
                    src={qrDataUrl}
                    alt={`QR ${code}`}
                    className={`${
                        compact ? 'w-14 h-14 print:w-12 print:h-12' : 'w-20 h-20 print:w-14 print:h-14'
                    } shrink-0 rounded-md border border-gray-200 bg-white p-0.5`}
                />
            ) : (
                <div
                    className={`${
                        compact ? 'w-14 h-14' : 'w-20 h-20'
                    } bg-slate-100 rounded-md animate-pulse shrink-0`}
                />
            )}
        </div>
    )
}
