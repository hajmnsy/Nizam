'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import Navbar from '@/components/Navbar'
import Button from '@/components/ui/Button'
import {
    Printer,
    ArrowRight,
    Truck,
    PackageCheck,
    FileText,
    QrCode,
    Clock,
    CheckCircle2
} from 'lucide-react'

export default function GatePassPrintPage() {
    const params = useParams()
    const dispatchId = params?.dispatchId as string
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState<any>(null)

    useEffect(() => {
        if (!dispatchId) return
        setLoading(true)
        fetch(`/api/dispatches/${dispatchId}`, { cache: 'no-store' })
            .then(async res => {
                const json = await res.json()
                if (!res.ok) throw new Error(json.error || 'فشل تحميل إذن الخروج')
                setData(json)
            })
            .catch(err => setError(err.message || 'تعذر تحميل إذن الخروج'))
            .finally(() => setLoading(false))
    }, [dispatchId])

    const dispatch = data?.dispatch
    const sale = dispatch?.sale
    const company = data?.company || { name: 'المصنع السوداني الماليزي', phone: '', address: '' }
    const remainingItems: any[] = data?.remainingInvoiceItems || []

    return (
        <main className="min-h-screen bg-[#f6f8fa] pb-12 print:bg-white print:pb-0">
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="max-w-3xl mx-auto px-4 py-6 print:p-0 print:max-w-none space-y-4">
                {/* Screen Action Bar */}
                <div className="print:hidden flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-2xs">
                    <div className="flex items-center gap-2">
                        <Link href="/warehouse">
                            <Button variant="secondary" size="sm">
                                <ArrowRight size={14} />
                                <span>المخزن</span>
                            </Button>
                        </Link>
                        {sale?.id && (
                            <Link href={`/sales/${sale.id}`}>
                                <Button variant="secondary" size="sm">
                                    <FileText size={14} />
                                    <span>الفاتورة #{sale.invoiceNumber || sale.id}</span>
                                </Button>
                            </Link>
                        )}
                    </div>

                    <Button
                        variant="primary"
                        size="sm"
                        onClick={() => window.print()}
                        disabled={loading || !dispatch}
                    >
                        <Printer size={14} />
                        <span>طباعة إذن خروج البوابة</span>
                    </Button>
                </div>

                {loading ? (
                    <div className="bg-white border border-gray-200 rounded-xl p-12 text-center text-sm text-slate-500">
                        جاري تحميل إذن خروج البوابة...
                    </div>
                ) : error || !dispatch ? (
                    <div className="bg-white border border-rose-200 rounded-xl p-10 text-center text-sm font-semibold text-rose-700">
                        {error || 'إذن الخروج غير موجود'}
                    </div>
                ) : (
                    <article
                        dir="rtl"
                        className="bg-white border border-gray-200 border-t-4 border-t-blue-700 rounded-xl p-6 sm:p-8 shadow-xs print:shadow-none print:border print:border-slate-300 print:rounded-none space-y-6"
                    >
                        {/* Official Letterhead */}
                        <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-5">
                            <div className="flex items-center gap-3.5">
                                <div className="w-14 h-14 rounded-xl border border-gray-200 p-1.5 bg-white shrink-0">
                                    <img
                                        src="/malaysi_logo_square.png"
                                        alt={company.name}
                                        className="w-full h-full object-contain"
                                    />
                                </div>
                                <div>
                                    <h1 className="text-lg sm:text-xl font-bold text-slate-900">{company.name}</h1>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {dispatch.branch?.name || sale?.branch?.name || 'المخزن الرئيسي'}
                                        {company.phone ? ` · ${company.phone}` : ''}
                                    </p>
                                    {company.address && (
                                        <p className="text-[11px] text-slate-400 mt-0.5">{company.address}</p>
                                    )}
                                </div>
                            </div>

                            <div className="text-left space-y-1">
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold">
                                    <PackageCheck size={14} />
                                    <span>إذن خروج بوابة رسمي</span>
                                </div>
                                <div className="font-mono text-base font-bold text-slate-900" dir="ltr">
                                    GP-{String(dispatch.dispatchNumber).padStart(4, '0')}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                                    {new Date(dispatch.dispatchedAt).toLocaleString('en-GB', {
                                        year: 'numeric',
                                        month: '2-digit',
                                        day: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* Shipment & Invoice Metadata Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3">
                                <span className="text-[11px] text-slate-500 block">العميل / الجهة</span>
                                <strong className="text-slate-900 font-bold mt-0.5 block">
                                    {sale?.customer || 'عميل نقدي'}
                                </strong>
                                {sale?.customerRel?.phone && (
                                    <span className="text-[11px] text-slate-500 font-mono block" dir="ltr">
                                        {sale.customerRel.phone}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3">
                                <span className="text-[11px] text-slate-500 block">مرجع الفاتورة</span>
                                <strong className="text-blue-700 font-mono font-bold mt-0.5 block">
                                    #{sale?.invoiceNumber || sale?.id}
                                </strong>
                                {sale?.deliveryCode && (
                                    <span
                                        className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-600 mt-0.5"
                                        dir="ltr"
                                    >
                                        <QrCode size={10} />
                                        {sale.deliveryCode}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3">
                                <span className="text-[11px] text-slate-500 block">العربة / الشاحنة</span>
                                <strong className="text-slate-900 font-bold mt-0.5 block">
                                    {dispatch.vehicleNumber || 'غير محدد'}
                                </strong>
                                <span className="text-[11px] text-slate-500 block">
                                    السائق: {dispatch.driverName || '—'}
                                </span>
                            </div>

                            <div className="bg-slate-50 border border-gray-200 rounded-lg p-3">
                                <span className="text-[11px] text-slate-500 block">المستلم الفعلي</span>
                                <strong className="text-slate-900 font-bold mt-0.5 block">
                                    {dispatch.receiverName || sale?.customer || '—'}
                                </strong>
                                {dispatch.driverPhone && (
                                    <span className="text-[11px] text-slate-500 font-mono block" dir="ltr">
                                        {dispatch.driverPhone}
                                    </span>
                                )}
                            </div>
                        </div>

                        {/* Dispatched Items in THIS Gate Pass */}
                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <h2 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                    <Truck size={14} className="text-blue-700" />
                                    <span>الأصناف المصرّح بخروجها في هذه الدفعة</span>
                                </h2>
                                <div className="text-xs font-mono text-slate-600 flex items-center gap-3">
                                    <span>
                                        إجمالي القطع: <strong className="text-slate-900">{dispatch.totalDispatchedPieces}</strong>
                                    </span>
                                    {dispatch.totalDispatchedTons > 0 && (
                                        <span>
                                            الوزن التقديري:{' '}
                                            <strong className="text-slate-900">{dispatch.totalDispatchedTons} طن</strong>
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="border border-gray-200 rounded-lg overflow-hidden">
                                <table className="w-full text-right border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-gray-200 text-slate-600 font-semibold">
                                            <th className="py-2.5 px-3 w-10 text-center">#</th>
                                            <th className="py-2.5 px-3">اسم الصنف والمواصفات</th>
                                            <th className="py-2.5 px-3 text-center w-28">الكمية المصرّحة</th>
                                            <th className="py-2.5 px-3 text-center w-28">الوزن (كجم)</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {dispatch.items.map((item: any, idx: number) => (
                                            <tr key={item.id}>
                                                <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                                                    {idx + 1}
                                                </td>
                                                <td className="py-2.5 px-3 font-semibold text-slate-900">
                                                    {item.productName}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono font-bold text-blue-700 text-sm">
                                                    {item.quantity}
                                                </td>
                                                <td className="py-2.5 px-3 text-center font-mono text-slate-600">
                                                    {item.lineWeightKg > 0 ? item.lineWeightKg.toLocaleString('en-US') : '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Remaining Balance on Invoice */}
                        {remainingItems.length > 0 ? (
                            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5 space-y-2">
                                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                                    <Clock size={14} className="text-amber-700" />
                                    <span>المتبقي للعميل بالمخزن من أصل الفاتورة #{sale?.invoiceNumber || sale?.id}</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                                    {remainingItems.map((rem: any) => (
                                        <div
                                            key={rem.id}
                                            className="flex items-center justify-between bg-white border border-amber-200/80 rounded-md px-2.5 py-1.5"
                                        >
                                            <span className="font-medium text-slate-800 truncate">{rem.productName}</span>
                                            <span className="font-mono font-bold text-amber-800 shrink-0 mr-2">
                                                متبقي {rem.remaining} من {rem.ordered}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                                <span>تم استلام كامل أصناف الفاتورة #{sale?.invoiceNumber || sale?.id} بالكامل ولا توجد كميات متبقية.</span>
                            </div>
                        )}

                        {dispatch.notes && (
                            <div className="text-xs text-slate-600 bg-slate-50 border border-gray-200 rounded-lg px-3.5 py-2.5">
                                <span className="font-bold text-slate-800">ملاحظات الصرف: </span>
                                {dispatch.notes}
                            </div>
                        )}

                        {/* Official Three-Party Sign-off */}
                        <div className="grid grid-cols-3 gap-4 pt-6 border-t border-gray-200 text-center text-xs">
                            <div className="space-y-8">
                                <div>
                                    <div className="font-bold text-slate-800">أمين المخزن</div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">{dispatch.dispatchedBy || '—'}</div>
                                </div>
                                <div className="border-t border-dashed border-slate-300 pt-1 text-[10px] text-slate-400">
                                    التوقيع والختم
                                </div>
                            </div>

                            <div className="space-y-8">
                                <div>
                                    <div className="font-bold text-slate-800">السائق / المستلم</div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                        {dispatch.driverName || dispatch.receiverName || '—'}
                                    </div>
                                </div>
                                <div className="border-t border-dashed border-slate-300 pt-1 text-[10px] text-slate-400">
                                    أقر باستلام الكميات أعلاه كاملة وسليمة
                                </div>
                            </div>

                            <div className="space-y-8">
                                <div>
                                    <div className="font-bold text-slate-800">أمن البوابة</div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">مطابقة الحمولة قبل الخروج</div>
                                </div>
                                <div className="border-t border-dashed border-slate-300 pt-1 text-[10px] text-slate-400">
                                    توقيع ووقت الخروج
                                </div>
                            </div>
                        </div>
                    </article>
                )}
            </div>
        </main>
    )
}
