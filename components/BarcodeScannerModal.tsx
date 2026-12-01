'use client'

import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import Button from '@/components/ui/Button'
import {
    QrCode,
    Camera,
    Upload,
    Search,
    X,
    Loader2,
    AlertCircle,
    CheckCircle2,
    VideoOff,
    ScanLine
} from 'lucide-react'

interface BarcodeScannerModalProps {
    isOpen: boolean
    onClose: () => void
    onInvoiceFound: (payload: {
        sale: any
        branches: any[]
        stockByItem: Record<number, Record<number, number>>
    }) => void
}

/**
 * Decodes a QR code from an HTMLImageElement across multiple resolutions so high-res phone
 * photos (3000x4000+) and WhatsApp screenshots both decode cleanly and reliably.
 */
function decodeQrFromImage(img: HTMLImageElement): string | null {
    const widths = [1200, 800, 1600, img.naturalWidth || img.width]
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null

    for (const targetW of widths) {
        if (!targetW || targetW <= 0) continue
        const srcW = img.naturalWidth || img.width
        const srcH = img.naturalHeight || img.height
        if (!srcW || !srcH) continue

        const scale = Math.min(1, targetW / srcW)
        const w = Math.max(1, Math.round(srcW * scale))
        const h = Math.max(1, Math.round(srcH * scale))
        canvas.width = w
        canvas.height = h
        ctx.drawImage(img, 0, 0, w, h)
        const imageData = ctx.getImageData(0, 0, w, h)
        const result = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' })
        if (result?.data) return result.data
    }

    // Also try native BarcodeDetector API if available on Chrome/Android (supports 1D Code128 too!)
    return null
}

export default function BarcodeScannerModal({
    isOpen,
    onClose,
    onInvoiceFound
}: BarcodeScannerModalProps) {
    const [mode, setMode] = useState<'CAMERA' | 'PHOTO' | 'MANUAL'>('CAMERA')
    const [manualCode, setManualCode] = useState('')
    const [lookingUp, setLookingUp] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [cameraActive, setCameraActive] = useState(false)
    const [cameraStarting, setCameraStarting] = useState(false)
    const [decodedBadge, setDecodedBadge] = useState<string | null>(null)

    const videoRef = useRef<HTMLVideoElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const streamRef = useRef<MediaStream | null>(null)
    const scanTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
    const fileInputRef = useRef<HTMLInputElement | null>(null)
    const busyRef = useRef(false)

    const stopCamera = () => {
        if (scanTimerRef.current) {
            clearInterval(scanTimerRef.current)
            scanTimerRef.current = null
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop())
            streamRef.current = null
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null
        }
        setCameraActive(false)
        setCameraStarting(false)
    }

    const performLookup = async (rawCode: string) => {
        const cleaned = rawCode.trim()
        if (!cleaned || busyRef.current) return
        busyRef.current = true
        setLookingUp(true)
        setError(null)
        setDecodedBadge(cleaned)

        try {
            const res = await fetch(`/api/sales/lookup?code=${encodeURIComponent(cleaned)}`, {
                cache: 'no-store'
            })
            const data = await res.json()
            if (res.ok && data.sale) {
                stopCamera()
                onInvoiceFound({
                    sale: data.sale,
                    branches: data.branches || [],
                    stockByItem: data.stockByItem || {}
                })
                onClose()
            } else {
                setError(data.error || 'لم يتم العثور على فاتورة بهذا الكود')
            }
        } catch {
            setError('تعذر الاتصال بالخادم أثناء البحث عن الفاتورة')
        } finally {
            setLookingUp(false)
            busyRef.current = false
        }
    }

    const startCamera = async () => {
        stopCamera()
        setError(null)
        setDecodedBadge(null)
        setCameraStarting(true)

        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                setError('الكاميرا المباشرة غير مدعومة في هذا المتصفح — يمكنك التقاط صورة للفاتورة من خيار "التقاط صورة" بالأسفل.')
                setMode('PHOTO')
                setCameraStarting(false)
                return
            }

            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            })
            streamRef.current = stream

            if (videoRef.current) {
                videoRef.current.srcObject = stream
                await videoRef.current.play()
            }
            setCameraActive(true)
            setCameraStarting(false)

            // Optional native BarcodeDetector (supports 1D Code128 + QR on Android Chrome!)
            const NativeDetector = (window as any).BarcodeDetector
                ? new (window as any).BarcodeDetector({ formats: ['qr_code', 'code_128'] })
                : null

            scanTimerRef.current = setInterval(async () => {
                if (busyRef.current) return
                const video = videoRef.current
                const canvas = canvasRef.current
                if (!video || !canvas || video.readyState < 2) return

                const w = video.videoWidth
                const h = video.videoHeight
                if (!w || !h) return

                canvas.width = w
                canvas.height = h
                const ctx = canvas.getContext('2d', { willReadFrequently: true })
                if (!ctx) return
                ctx.drawImage(video, 0, 0, w, h)

                // 1. Try jsQR first (universal across iOS/Android/Desktop)
                const imgData = ctx.getImageData(0, 0, w, h)
                const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' })
                if (qr?.data) {
                    performLookup(qr.data)
                    return
                }

                // 2. Fallback to native BarcodeDetector (handles 1D Code128 linear barcode too!)
                if (NativeDetector) {
                    try {
                        const detected = await NativeDetector.detect(canvas)
                        if (detected && detected.length > 0 && detected[0].rawValue) {
                            performLookup(detected[0].rawValue)
                        }
                    } catch {
                        // ignore
                    }
                }
            }, 220)
        } catch (err: any) {
            console.error('Camera start failed:', err)
            setCameraStarting(false)
            setError(
                'تعذر تشغيل الكاميرا المباشرة (تأكد من منح إذن الكاميرا) — يمكنك استخدام زر "التقاط صورة للفاتورة" بالأسفل مباشرة!'
            )
            setMode('PHOTO')
        }
    }

    useEffect(() => {
        if (!isOpen) {
            stopCamera()
            setError(null)
            setManualCode('')
            setDecodedBadge(null)
            return
        }
        if (mode === 'CAMERA') {
            startCamera()
        } else {
            stopCamera()
        }
        return () => stopCamera()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, mode])

    const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return
        setError(null)
        setLookingUp(true)

        try {
            const objectUrl = URL.createObjectURL(file)
            const img = new Image()
            img.onload = async () => {
                try {
                    let foundCode = decodeQrFromImage(img)

                    // Also attempt native BarcodeDetector (handles Code128 linear barcodes on Android/Chrome!)
                    if (!foundCode && typeof window !== 'undefined' && (window as any).BarcodeDetector) {
                        try {
                            const det = new (window as any).BarcodeDetector({ formats: ['qr_code', 'code_128'] })
                            const res = await det.detect(img)
                            if (res && res.length > 0 && res[0].rawValue) {
                                foundCode = res[0].rawValue
                            }
                        } catch {}
                    }

                    URL.revokeObjectURL(objectUrl)
                    setLookingUp(false)

                    if (foundCode) {
                        performLookup(foundCode)
                    } else {
                        setError(
                            'لم يتم العثور على باركود واضح في الصورة. جرّب تقريب الكاميرا من مربع QR بالزاوية العلوية للفاتورة أو أدخل الكود يدوياً.'
                        )
                    }
                } catch {
                    URL.revokeObjectURL(objectUrl)
                    setLookingUp(false)
                    setError('حدث خطأ أثناء قراءة الصورة')
                }
            }
            img.onerror = () => {
                URL.revokeObjectURL(objectUrl)
                setLookingUp(false)
                setError('تعذر فتح ملف الصورة')
            }
            img.src = objectUrl
        } catch {
            setLookingUp(false)
            setError('تعذر معالجة الصورة')
        } finally {
            e.target.value = ''
        }
    }

    if (!isOpen) return null

    return (
        <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 animate-fade-in print:hidden"
            onClick={() => { stopCamera(); onClose() }}
        >
            <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-blue-500">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-blue-500/20 border border-blue-400/40 rounded-xl text-blue-300">
                            <QrCode size={19} />
                        </div>
                        <div>
                            <h3 className="font-black text-sm sm:text-base">مسح باركود فاتورة الاستلام</h3>
                            <p className="text-[11px] text-slate-300 font-bold">
                                التقط صورة أو وجّه الكاميرا لباركود العميل لفتح الفاتورة وتأكيد الاستلام فوراً
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => { stopCamera(); onClose() }}
                        className="text-slate-300 hover:text-white p-1.5 rounded-lg hover:bg-white/10"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Mode Switcher */}
                <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-3 gap-1.5 text-xs">
                    <button
                        type="button"
                        onClick={() => setMode('CAMERA')}
                        className={`py-2 px-2 rounded-xl font-black flex items-center justify-center gap-1.5 border transition-all ${
                            mode === 'CAMERA'
                                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        <Camera size={15} />
                        <span>كاميرا مباشرة</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('PHOTO')}
                        className={`py-2 px-2 rounded-xl font-black flex items-center justify-center gap-1.5 border transition-all ${
                            mode === 'PHOTO'
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        <Upload size={15} />
                        <span>التقاط / رفع صورة</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('MANUAL')}
                        className={`py-2 px-2 rounded-xl font-black flex items-center justify-center gap-1.5 border transition-all ${
                            mode === 'MANUAL'
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                    >
                        <Search size={15} />
                        <span>إدخال يدوي</span>
                    </button>
                </div>

                {/* Body */}
                <div className="p-4 sm:p-5 space-y-4">
                    {mode === 'CAMERA' && (
                        <div className="space-y-3">
                            <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center border-2 border-slate-800">
                                <video
                                    ref={videoRef}
                                    playsInline
                                    muted
                                    className="w-full h-full object-cover"
                                />
                                <canvas ref={canvasRef} className="hidden" />

                                {/* Targeting Frame */}
                                {cameraActive && (
                                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                        <div className="w-52 h-52 border-2 border-emerald-400 rounded-2xl shadow-[0_0_0_999px_rgba(15,23,42,0.45)] flex items-center justify-center">
                                            <ScanLine size={28} className="text-emerald-400 animate-pulse" />
                                        </div>
                                    </div>
                                )}

                                {cameraStarting && (
                                    <div className="absolute inset-0 bg-slate-950/80 text-white flex flex-col items-center justify-center gap-2 text-xs font-bold">
                                        <Loader2 size={28} className="animate-spin text-blue-400" />
                                        <span>جاري تشغيل الكاميرا الخلفية...</span>
                                    </div>
                                )}

                                {!cameraActive && !cameraStarting && (
                                    <div className="absolute inset-0 bg-slate-950/85 text-slate-300 flex flex-col items-center justify-center gap-2 text-xs font-bold p-4 text-center">
                                        <VideoOff size={28} className="text-slate-400" />
                                        <span>الكاميرا غير نشطة</span>
                                        <Button type="button" size="sm" onClick={startCamera} className="bg-blue-600 text-white text-xs mt-1">
                                            إعادة محاولة فتح الكاميرا
                                        </Button>
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-[11px] font-bold text-blue-900">
                                <span>💡 وجّه الكاميرا نحو مربع الباركود (QR) على فاتورة العميل</span>
                                <button
                                    type="button"
                                    onClick={() => setMode('PHOTO')}
                                    className="text-indigo-700 underline font-black shrink-0"
                                >
                                    أو التقط صورة
                                </button>
                            </div>
                        </div>
                    )}

                    {mode === 'PHOTO' && (
                        <div className="space-y-3">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={handlePhotoCapture}
                                className="hidden"
                            />
                            <button
                                type="button"
                                disabled={lookingUp}
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full py-10 px-4 border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/60 hover:bg-indigo-50 rounded-2xl flex flex-col items-center justify-center gap-2.5 transition-all"
                            >
                                <div className="p-3.5 bg-indigo-600 text-white rounded-2xl shadow-md">
                                    <Camera size={28} />
                                </div>
                                <div className="font-black text-sm text-indigo-950">
                                    اضغط هنا لالتقاط صورة للفاتورة أو اختيار صورة من المعرض
                                </div>
                                <div className="text-[11px] font-bold text-slate-500">
                                    يقرأ باركود الفاتورة الورقية أو صورة الواتساب تلقائياً ويفتح شاشة الاستلام فوراً
                                </div>
                            </button>
                        </div>
                    )}

                    {mode === 'MANUAL' && (
                        <form
                            onSubmit={e => {
                                e.preventDefault()
                                performLookup(manualCode)
                            }}
                            className="space-y-3"
                        >
                            <div>
                                <label className="text-xs font-black text-slate-700 block mb-1.5">
                                    كود الباركود (أو امسح بقارئ الباركود اليدوي USB) أو رقم الفاتورة:
                                </label>
                                <input
                                    type="text"
                                    autoFocus
                                    value={manualCode}
                                    onChange={e => setManualCode(e.target.value)}
                                    placeholder="مثال: SMF-B4-I1-7K9P2M أو رقم الفاتورة 1"
                                    className="w-full h-12 px-4 border-2 border-slate-300 focus:border-blue-600 rounded-xl font-mono font-black text-base outline-none"
                                    dir="ltr"
                                />
                            </div>
                            <Button
                                type="submit"
                                disabled={lookingUp || !manualCode.trim()}
                                className="w-full h-11 bg-slate-900 hover:bg-blue-600 text-white font-black text-sm"
                            >
                                {lookingUp ? 'جاري البحث...' : '🔍 فتح الفاتورة وتصحيح الاستلام'}
                            </Button>
                        </form>
                    )}

                    {lookingUp && (
                        <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl p-3 flex items-center gap-2 text-xs font-black">
                            <Loader2 size={16} className="animate-spin text-blue-600 shrink-0" />
                            <span>جاري التحقق من باركود الفاتورة ({decodedBadge || '...'})...</span>
                        </div>
                    )}

                    {error && (
                        <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-xl p-3 flex items-start gap-2 text-xs font-bold">
                            <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
                            <span>{error}</span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
