'use client'

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'

// Standard Code128 bar-width patterns (values 0..106)
const CODE128_PATTERNS: string[] = [
    '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
    '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
    '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
    '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
    '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
    '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
    '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
    '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
    '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
    '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
    '114131','311141','411131','211412','211214','211232','2331112'
]

function encodeCode128B(text: string): { bars: Array<{ x: number; w: number }>; totalWidth: number } {
    const clean = text.replace(/[^\x20-\x7E]/g, '')
    if (!clean) return { bars: [], totalWidth: 0 }

    const codes: number[] = [104] // Start Code B
    let checksum = 104
    for (let i = 0; i < clean.length; i++) {
        const val = clean.charCodeAt(i) - 32
        codes.push(val)
        checksum += val * (i + 1)
    }
    codes.push(checksum % 103)
    codes.push(106) // Stop

    const quietZone = 8
    let x = quietZone
    const bars: Array<{ x: number; w: number }> = []

    for (const c of codes) {
        const pat = CODE128_PATTERNS[c] || ''
        for (let i = 0; i < pat.length; i++) {
            const width = parseInt(pat[i], 10)
            if (i % 2 === 0) {
                bars.push({ x, w: width })
            }
            x += width
        }
    }

    return { bars, totalWidth: x + quietZone }
}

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
    showLinear = true,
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
            width: compact ? 130 : 180,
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

    const linear = useMemo(() => encodeCode128B(code), [code])

    if (!code) return null

    return (
        <div
            className={`inline-flex items-center justify-center gap-2 bg-white border border-gray-200 rounded-lg ${
                compact ? 'px-2.5 py-1.5 print:p-1' : 'p-2.5 print:p-1.5'
            } ${className}`}
            dir="ltr"
        >
            {qrDataUrl ? (
                <img
                    src={qrDataUrl}
                    alt={`QR ${code}`}
                    className={`${
                        compact ? 'w-14 h-14 print:w-12 print:h-12' : 'w-20 h-20 print:w-14 print:h-14'
                    } shrink-0 rounded border border-slate-200 bg-white`}
                />
            ) : (
                <div className={`${compact ? 'w-14 h-14' : 'w-20 h-20'} bg-slate-100 rounded animate-pulse shrink-0`} />
            )}

            <div className="flex flex-col items-center justify-center min-w-0">
                <span className="text-[9px] font-black text-slate-500 mb-0.5 print:text-[7.5px]" dir="rtl">
                    باركود الاستلام المخزني
                </span>
                {showLinear && linear.totalWidth > 0 && (
                    <svg
                        viewBox={`0 0 ${linear.totalWidth} 32`}
                        className={`${
                            compact ? 'h-6 w-28 sm:w-32 print:h-5 print:w-28' : 'h-8 w-36 sm:w-44 print:h-6 print:w-32'
                        }`}
                        preserveAspectRatio="none"
                        aria-label={`Barcode ${code}`}
                    >
                        <rect x="0" y="0" width={linear.totalWidth} height="32" fill="#ffffff" />
                        {linear.bars.map((b, idx) => (
                            <rect key={idx} x={b.x} y="0" width={b.w} height="32" fill="#0f172a" />
                        ))}
                    </svg>
                )}
                <span className="font-mono font-black text-[10px] text-slate-900 tracking-wider mt-0.5 print:text-[8px]">
                    {code}
                </span>
            </div>
        </div>
    )
}
