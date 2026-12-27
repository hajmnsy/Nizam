'use client'

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { encodeZatcaTlvBase64 } from '@/lib/zatca'

interface ZatcaQrBadgeProps {
    sellerName: string
    vatNumber: string
    timestamp: string | Date
    invoiceTotal: number
    vatTotal: number
    compact?: boolean
}

export default function ZatcaQrBadge({
    sellerName,
    vatNumber,
    timestamp,
    invoiceTotal,
    vatTotal,
    compact = true
}: ZatcaQrBadgeProps) {
    const [qrDataUrl, setQrDataUrl] = useState('')

    const tlvBase64 = useMemo(
        () =>
            encodeZatcaTlvBase64({
                sellerName,
                vatRegistrationNumber: vatNumber,
                timestamp,
                invoiceTotal,
                vatTotal
            }),
        [sellerName, vatNumber, timestamp, invoiceTotal, vatTotal]
    )

    useEffect(() => {
        if (!tlvBase64) return
        let cancelled = false
        QRCode.toDataURL(tlvBase64, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: compact ? 130 : 168,
            color: { dark: '#0f172a', light: '#ffffff' }
        })
            .then(url => {
                if (!cancelled) setQrDataUrl(url)
            })
            .catch(console.error)
        return () => {
            cancelled = true
        }
    }, [tlvBase64, compact])

    return (
        <div
            className={`inline-flex items-center gap-2 bg-emerald-50/40 border border-emerald-300/90 rounded-xl ${
                compact ? 'p-1.5 print:p-1' : 'p-2.5 print:p-1.5'
            }`}
            dir="ltr"
            title={`ZATCA TLV Base64: ${tlvBase64}`}
        >
            {qrDataUrl ? (
                <img
                    src={qrDataUrl}
                    alt="ZATCA E-Invoice QR"
                    className={`${
                        compact ? 'w-14 h-14 print:w-12 print:h-12' : 'w-20 h-20 print:w-14 print:h-14'
                    } shrink-0 rounded border border-emerald-200 bg-white`}
                />
            ) : (
                <div className={`${compact ? 'w-14 h-14' : 'w-20 h-20'} bg-slate-100 rounded animate-pulse shrink-0`} />
            )}

            <div className="flex flex-col items-end justify-center text-right min-w-0 pr-0.5" dir="rtl">
                <span className="text-[9px] font-black text-emerald-800 print:text-[7.5px]">
                    فاتورة إلكترونية ZATCA
                </span>
                <span className="text-[8.5px] font-bold text-slate-600 print:text-[7px]">
                    الرقم الضريبي:
                </span>
                <span dir="ltr" className="font-mono font-bold text-[9.5px] text-slate-900 print:text-[7.5px]">
                    {vatNumber}
                </span>
                {vatTotal > 0 && (
                    <span className="text-[8.5px] font-mono font-bold text-emerald-700 print:text-[7px]">
                        VAT: {vatTotal.toFixed(2)}
                    </span>
                )}
            </div>
        </div>
    )
}
