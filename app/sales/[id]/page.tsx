'use client'

import Navbar from '@/components/Navbar'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import {
    ArrowLeft, Clock, Printer, Edit, CheckCircle, Phone,
    AlertCircle, X, Trash2, FileText, PackageCheck, FileSpreadsheet,
    MapPin, Building2, Calendar, User, CreditCard, ShieldCheck, Layers
} from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import DeliveryCorrectionModal from '@/components/DeliveryCorrectionModal'
import CreditPaymentModal from '@/components/CreditPaymentModal'
import InvoiceBarcode from '@/components/InvoiceBarcode'
import { computeCustomerAccountSummary } from '@/lib/customerBalance'

function numberToArabicWords(number: number): string {
    if (number === 0) return 'صفر';
    const units = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
    const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
    const tens = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
    const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

    function convertGroup(num: number): string {
        let str = '';
        const h = Math.floor(num / 100);
        const t = Math.floor((num % 100) / 10);
        const o = num % 10;
        if (h > 0) str += hundreds[h];
        if (t === 1) {
            if (str) str += ' و';
            str += teens[o];
        } else {
            if (o > 0) {
                if (str) str += ' و';
                str += units[o];
            }
            if (t > 1) {
                if (str) str += ' و';
                str += tens[t];
            }
        }
        return str;
    }

    const n = Math.abs(Math.floor(number));
    const billions = Math.floor(n / 1000000000);
    const millions = Math.floor((n % 1000000000) / 1000000);
    const thousands = Math.floor((n % 1000000) / 1000);
    const remainder = Math.floor(n % 1000);

    const parts: string[] = [];
    if (billions > 0) {
        if (billions === 1) parts.push('مليار');
        else if (billions === 2) parts.push('ملياران');
        else if (billions >= 3 && billions <= 10) parts.push(convertGroup(billions) + ' مليارات');
        else parts.push(convertGroup(billions) + ' مليار');
    }
    if (millions > 0) {
        if (millions === 1) parts.push('مليون');
        else if (millions === 2) parts.push('مليونان');
        else if (millions >= 3 && millions <= 10) parts.push(convertGroup(millions) + ' ملايين');
        else parts.push(convertGroup(millions) + ' مليون');
    }
    if (thousands > 0) {
        if (thousands === 1) parts.push('ألف');
        else if (thousands === 2) parts.push('ألفان');
        else if (thousands >= 3 && thousands <= 10) parts.push(convertGroup(thousands) + ' آلاف');
        else parts.push(convertGroup(thousands) + ' ألف');
    }
    if (remainder > 0) {
        parts.push(convertGroup(remainder));
    }
    return parts.join(' و') || 'صفر';
}

function tafqeetCurrency(amount: number, currency: string = 'SDG'): string {
    if (!amount || amount === 0) return 'صفر';
    const integerPart = Math.floor(amount);
    const decimalPart = Math.round((amount - integerPart) * 100);
    const words = numberToArabicWords(integerPart);
    let currText = 'جنيه سوداني';
    let subText = 'قرش';
    if (currency === 'USD') {
        currText = 'دولار أمريكي';
        subText = 'سنت';
    } else if (currency === 'AED') {
        currText = 'درهم إماراتي';
        subText = 'فلس';
    }

    if (decimalPart > 0) {
        const decWords = numberToArabicWords(decimalPart);
        return `فقط وقدره ${words} ${currText} و${decWords} ${subText} لا غير`;
    }
    return `فقط وقدره ${words} ${currText} لا غير`;
}

interface SaleItem {
    id: number
    quantity: number
    deliveredQuantity?: number | null
    deliveredByUserName?: string | null
    price: number
    dispatchBranchId?: number | null
    dispatchBranch?: {
        id: number
        name: string
        code: string
        phone?: string | null
        address?: string | null
    } | null
    product: {
        name: string
        type?: string
        thickness?: number
        price?: number
        unit?: string
        weightPerUnit?: number
    }
}

interface Sale {
    id: number
    invoiceNumber?: number | null
    deliveryCode?: string | null
    customer: string
    customerId?: number | null
    customerRel?: {
        id: number
        name: string
        phone?: string | null
        sales?: Array<{ id: number; total: number; paidAmount?: number; remainingAmount?: number; balanceAmount?: number; paymentMethod?: string; status: string }>
        deposits?: Array<{ id: number; amount: number; currency: string; currencyRate?: number }>
    } | null
    total: number
    originalTotal?: number | null
    discount: number
    paidAmount?: number
    remainingAmount?: number
    creditPricingMode?: string
    saleExchangeRate?: number
    totalUSD?: number
    paidUSD?: number
    remainingUSD?: number
    saleAedRate?: number
    totalAED?: number
    paidAED?: number
    remainingAED?: number
    remainingRatio?: number
    liveValuation?: {
        mode: string
        isFloating: boolean
        currentExchangeRate: number
        saleExchangeRate: number
        currentAedRate?: number
        saleAedRate?: number
        remainingUSD: number
        remainingAED?: number
        remainingRatio: number
        liveRemainingSDG: number
        revaluationDiffSDG: number
        liveTotalSDG: number
    }
    payments?: Array<{
        id: number
        amount: number
        amountUSD?: number | null
        amountAED?: number | null
        exchangeRateUsed?: number | null
        settledFraction?: number | null
        paymentMethod: string
        destinationType?: string
        supplierId?: number | null
        supplierName?: string | null
        bankName?: string | null
        bankRef?: string | null
        notes?: string | null
        createdAt: string
    }>
    currency?: string
    currencyRate?: number
    paymentMethod?: string
    bankName?: string | null
    bankRef?: string | null
    bankTransfers?: string | null
    bankSender?: string | null
    bankRecipient?: string | null
    chequeNumber?: string | null
    chequeBank?: string | null
    chequeSender?: string | null
    chequeRecipient?: string | null
    cashAmount?: number
    bankAmount?: number
    chequeAmount?: number
    balanceAmount?: number
    createdAt: string
    status: string
    deliveryStatus?: string | null
    deliveredAt?: string | null
    deliveredBy?: string | null
    deliveryNotes?: string | null
    branchId?: number
    branch?: {
        id: number
        name: string
        code: string
        phone?: string | null
        address?: string | null
    }
    dispatchBranchId?: number | null
    dispatchBranch?: {
        id: number
        name: string
        code: string
        phone?: string | null
        address?: string | null
    } | null
    createdBy?: {
        id: number
        username: string
        fullName?: string | null
        role?: string
    } | null
    updatedByName?: string | null
    editHistory?: Array<{
        id: number
        action: string
        summary: string
        username?: string | null
        userRole?: string | null
        createdAt: string
    }>
    items: SaleItem[]
}

interface BankTransferEntry {
    bank: string
    ref: string
    amount?: number | string
    sender?: string | null
    recipient?: string | null
    destinationType?: string
    supplierId?: number | null
    supplierName?: string | null
}

function getBankTransfersList(sale: Sale): BankTransferEntry[] {
    if (sale.bankTransfers) {
        try {
            const parsed = JSON.parse(sale.bankTransfers)
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.map((t: any, idx: number) => ({
                    ...t,
                    sender: t.sender || (idx === 0 ? sale.bankSender : null),
                    recipient: t.recipient || (idx === 0 ? sale.bankRecipient : null)
                }))
            }
        } catch (e) {}
    }
    if (sale.bankRef && sale.bankRef.trim().startsWith('[')) {
        try {
            const parsed = JSON.parse(sale.bankRef)
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.map((t: any, idx: number) => ({
                    ...t,
                    sender: t.sender || (idx === 0 ? sale.bankSender : null),
                    recipient: t.recipient || (idx === 0 ? sale.bankRecipient : null)
                }))
            }
        } catch (e) {}
    }
    if (sale.bankRef || sale.bankName || sale.bankSender || sale.bankRecipient) {
        return [{
            bank: sale.bankName || 'تحويل بنكي',
            ref: sale.bankRef || '',
            amount: sale.bankAmount || 0,
            sender: sale.bankSender || null,
            recipient: sale.bankRecipient || null
        }]
    }
    return []
}

type InvoiceViewMode = 'INVOICE' | 'DELIVERY' | 'QUOTATION'
type PaperSizeMode = 'AUTO' | 'A4' | 'HALF_A4'

export default function InvoiceDetails() {
    const params = useParams()
    const router = useRouter()
    const [sale, setSale] = useState<Sale | null>(null)
    const [settings, setSettings] = useState<any>(null)
    const [loading, setLoading] = useState(true)
    const [converting, setConverting] = useState(false)
    const [showPaymentModal, setShowPaymentModal] = useState(false)
    const [paymentAmount, setPaymentAmount] = useState('')
    const [paying, setPaying] = useState(false)
    const [viewMode, setViewMode] = useState<InvoiceViewMode>('INVOICE')
    const [paperSizeMode, setPaperSizeMode] = useState<PaperSizeMode>('AUTO')
    const [deleting, setDeleting] = useState(false)
    const [showDeliveryModal, setShowDeliveryModal] = useState(false)
    const [deliveryBranchFilter, setDeliveryBranchFilter] = useState<string>('ALL')
    const componentRef = useRef<HTMLDivElement>(null)

    const handlePrint = () => {
        window.print()
    }

    const autoPrintedRef = useRef(false)
    useEffect(() => {
        if (!loading && sale && !autoPrintedRef.current && typeof window !== 'undefined') {
            if (window.location.search.includes('print=1')) {
                autoPrintedRef.current = true
                const t = setTimeout(() => {
                    window.print()
                }, 450)
                return () => clearTimeout(t)
            }
        }
    }, [loading, sale])

    useEffect(() => {
        Promise.all([
            fetch(`/api/sales/${params.id}`, { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/settings', { cache: 'no-store' }).then(res => res.json())
        ])
            .then(([saleData, settingsData]) => {
                setSale(saleData)
                setSettings(settingsData)
                const urlParams = new URLSearchParams(window.location.search)
                const sizeParam = (urlParams.get('size') || '').toLowerCase()
                if (sizeParam === 'a4') setPaperSizeMode('A4')
                else if (sizeParam === 'a5' || sizeParam === 'half' || sizeParam === 'half_a4') setPaperSizeMode('HALF_A4')
                else setPaperSizeMode('AUTO')

                const branchParam = urlParams.get('branch')
                if (branchParam) setDeliveryBranchFilter(branchParam)

                if (saleData?.status === 'QUOTATION') {
                    setViewMode('QUOTATION')
                } else {
                    const mode = urlParams.get('mode')
                    if (mode === 'delivery') setViewMode('DELIVERY')
                    else if (mode === 'quotation') setViewMode('QUOTATION')
                    else setViewMode('INVOICE')
                }
                setLoading(false)
            })
            .catch(err => {
                console.error(err)
                setLoading(false)
            })
    }, [params.id])

    useEffect(() => {
        if (!loading && sale && settings) {
            const urlParams = new URLSearchParams(window.location.search)
            if (urlParams.get('print') === 'true') {
                const timer = setTimeout(() => {
                    window.print()
                }, 500)
                return () => clearTimeout(timer)
            }
        }
    }, [loading, sale, settings])

    const handleConvertToSale = async () => {
        if (!confirm('هل أنت متأكد من تحويل عرض السعر إلى فاتورة بيع؟ سيتم خصم الكميات من المخزون.')) return

        setConverting(true)
        try {
            const res = await fetch(`/api/sales/${params.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'PAID' })
            })

            if (res.ok) {
                alert('تم التحويل بنجاح!')
                window.location.reload()
            } else {
                alert('فشل التحويل. تحقق من توفر المخزون.')
            }
        } catch (error) {
            alert('حدث خطأ أثناء التحويل')
        } finally {
            setConverting(false)
        }
    }

    const handlePayment = async () => {
        const amount = parseFloat(paymentAmount)
        if (isNaN(amount) || amount <= 0) return alert('الرجاء إدخال مبلغ صحيح')
        if (sale && sale.remainingAmount !== undefined && amount > sale.remainingAmount) {
            return alert('المبلغ أكبر من المتبقي!')
        }

        setPaying(true)
        try {
            const res = await fetch(`/api/sales/${sale!.id}/pay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount })
            })
            if (res.ok) {
                alert('تم تسجيل الدفعة بنجاح')
                setShowPaymentModal(false)
                setPaymentAmount('')
                window.location.reload()
            } else {
                const data = await res.json()
                alert(`خطأ: ${data.error}`)
            }
        } catch (error) {
            alert('حدث خطأ في الاتصال')
        } finally {
            setPaying(false)
        }
    }

    const handleDelete = async () => {
        if (!confirm('هل أنت متأكد من حذف هذه الفاتورة نهائياً؟ سيتم استرجاع الكميات المباعة إلى المخزون. هذا الإجراء لا يمكن التراجع عنه.')) return

        setDeleting(true)
        try {
            const res = await fetch(`/api/sales/${sale!.id}`, {
                method: 'DELETE'
            })
            if (res.ok) {
                alert('تم حذف الفاتورة بنجاح واسترجاع الكميات للمخزون.')
                router.push('/sales')
            } else {
                const data = await res.json()
                alert(`خطأ: ${data.error}`)
            }
        } catch (error) {
            alert('حدث خطأ أثناء الاتصال بالخادم')
        } finally {
            setDeleting(false)
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 font-bold">
                <Clock className="animate-spin ml-2" size={20} />
                جاري تحميل بيانات الفاتورة...
            </div>
        )
    }

    if (!sale) {
        return (
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center text-red-500 font-bold gap-4">
                <AlertCircle size={48} />
                <span>عذراً، الفاتورة المطلوبة غير موجودة</span>
                <Link href="/sales">
                    <Button variant="outline">العودة لسجل المبيعات</Button>
                </Link>
            </div>
        )
    }

    const isActualQuotation = sale.status === 'QUOTATION'
    const vatAmount = settings?.vatRate ? (sale.total * settings.vatRate) / 100 : 0
    const finalTotalWithVat = sale.total + vatAmount
    const branchDisplayName = sale.branch?.name || 'فرع الشركة'
    const isForeignCurrency = Boolean(sale.currency && sale.currency !== 'SDG')
    const currencyRate = sale.currencyRate && sale.currencyRate > 0 ? sale.currencyRate : 1
    const currencyCode = sale.currency || 'SDG'
    const currencySymbol = currencyCode === 'USD' ? '$ USD' : currencyCode === 'AED' ? 'د.إ (AED)' : 'ج.س'
    const shortCurrencySymbol = currencyCode === 'USD' ? '$' : currencyCode === 'AED' ? 'د.إ' : 'ج.س'

    // Amounts in invoice currency vs SDG
    const subtotalSDG = sale.items.reduce((sum, item) => sum + (item.price * item.quantity), 0)
    const discountSDG = sale.discount || 0
    const vatAmountSDG = vatAmount
    const finalTotalSDG = finalTotalWithVat

    const subtotalCurrency = isForeignCurrency ? subtotalSDG / currencyRate : subtotalSDG
    const discountCurrency = isForeignCurrency ? discountSDG / currencyRate : discountSDG
    const vatAmountCurrency = isForeignCurrency ? vatAmountSDG / currencyRate : vatAmountSDG
    const finalTotalCurrency = isForeignCurrency ? finalTotalSDG / currencyRate : finalTotalSDG

    const bankTransfersList = getBankTransfersList(sale)

    interface PaymentRow {
        type: string
        refNumber: string
        sender: string
        recipient: string
        amount: number
    }

    const paymentRows: PaymentRow[] = []

    if (sale.paymentMethod === 'CASH') {
        paymentRows.push({
            type: 'نقداً (كاش - الخزينة)',
            refNumber: '-',
            sender: sale.customer || 'العميل',
            recipient: 'خزينة الفرع',
            amount: Number(sale.cashAmount || sale.paidAmount || (sale.status === 'PAID' ? sale.total : 0))
        })
    } else if (sale.paymentMethod === 'BANK') {
        if (bankTransfersList.length > 0) {
            bankTransfersList.forEach((t) => {
                const isSupplierDirect = t.destinationType === 'SUPPLIER'
                paymentRows.push({
                    type: isSupplierDirect
                        ? `تحويل مباشر لحساب مورد (${t.bank})`
                        : `تحويل بنكي (${t.bank})`,
                    refNumber: t.ref || 'بدون إشعار',
                    sender: t.sender || '-',
                    recipient: isSupplierDirect
                        ? `المورد: ${t.supplierName || t.recipient || 'مورد'}`
                        : t.recipient || '-',
                    amount: Number(t.amount || (bankTransfersList.length === 1 ? (sale.bankAmount || sale.paidAmount || sale.total) : 0))
                })
            })
        } else {
            paymentRows.push({
                type: `تحويل بنكي (${sale.bankName || 'بنك الخرطوم (بنكك)'})`,
                refNumber: sale.bankRef || '-',
                sender: sale.bankSender || '-',
                recipient: sale.bankRecipient || '-',
                amount: Number(sale.bankAmount || sale.paidAmount || sale.total || 0)
            })
        }
    } else if (sale.paymentMethod === 'CHEQUE') {
        paymentRows.push({
            type: `شيك مصرفي (${sale.chequeBank || 'البنك'})`,
            refNumber: sale.chequeNumber || '-',
            sender: sale.chequeSender || '-',
            recipient: sale.chequeRecipient || '-',
            amount: Number(sale.chequeAmount || sale.paidAmount || sale.total || 0)
        })
    } else if (sale.paymentMethod === 'CUSTOMER_BALANCE') {
        paymentRows.push({
            type: 'خصم من رصيد العميل (أمانات)',
            refNumber: '-',
            sender: sale.customer || 'العميل',
            recipient: 'حساب أمانات العميل',
            amount: Number(sale.balanceAmount || sale.paidAmount || (sale.status === 'PAID' ? sale.total : 0))
        })
    } else if (sale.paymentMethod === 'CREDIT') {
        if ((sale.paidAmount || 0) > 0) {
            paymentRows.push({
                type: 'دفعة مقدمة (كاش)',
                refNumber: '-',
                sender: sale.customer || 'العميل',
                recipient: `خزينة ${branchDisplayName}`,
                amount: Number(sale.paidAmount)
            })
        }
    } else if (sale.paymentMethod === 'MULTIPLE') {
        if ((sale.balanceAmount || 0) > 0) {
            paymentRows.push({
                type: 'خصم من رصيد العميل (أمانات)',
                refNumber: '-',
                sender: sale.customer || 'العميل',
                recipient: 'حساب أمانات العميل',
                amount: Number(sale.balanceAmount)
            })
        }
        if ((sale.cashAmount || 0) > 0) {
            paymentRows.push({
                type: 'نقداً (كاش)',
                refNumber: '-',
                sender: sale.customer || 'العميل',
                recipient: `خزينة ${branchDisplayName}`,
                amount: Number(sale.cashAmount)
            })
        }
        if ((sale.chequeAmount || 0) > 0) {
            paymentRows.push({
                type: `شيك مصرفي (${sale.chequeBank || 'البنك'})`,
                refNumber: sale.chequeNumber || '-',
                sender: sale.chequeSender || '-',
                recipient: sale.chequeRecipient || '-',
                amount: Number(sale.chequeAmount)
            })
        }
        if (bankTransfersList.length > 0) {
            bankTransfersList.forEach((t) => {
                const isSupplierDirect = t.destinationType === 'SUPPLIER'
                paymentRows.push({
                    type: isSupplierDirect
                        ? `تحويل مباشر لحساب مورد (${t.bank})`
                        : `تحويل بنكي (${t.bank})`,
                    refNumber: t.ref || 'بدون إشعار',
                    sender: t.sender || '-',
                    recipient: isSupplierDirect
                        ? `المورد: ${t.supplierName || t.recipient || 'مورد'}`
                        : t.recipient || '-',
                    amount: Number(t.amount || 0)
                })
            })
        } else if ((sale.bankAmount || 0) > 0) {
            paymentRows.push({
                type: `تحويل بنكي (${sale.bankName || 'بنك الخرطوم (بنكك)'})`,
                refNumber: sale.bankRef || '-',
                sender: sale.bankSender || '-',
                recipient: sale.bankRecipient || '-',
                amount: Number(sale.bankAmount)
            })
        }
    }

    const paymentRowsTotal = paymentRows.reduce((sum, r) => sum + (r.amount || 0), 0)

    // Accurate financial settlement calculations
    const paidSDG = sale.status === 'QUOTATION'
        ? 0
        : paymentRowsTotal > 0
        ? paymentRowsTotal
        : (sale.paidAmount || 0)

    const baseRemainingSDG = sale.status === 'QUOTATION'
        ? 0
        : Math.max(0, finalTotalSDG - paidSDG)

    const revaluationDiffSDG =
        sale.status === 'CREDIT' && sale.liveValuation?.isFloating
            ? Math.round(sale.liveValuation.revaluationDiffSDG || 0)
            : 0

    const remainingSDG = sale.status === 'QUOTATION'
        ? 0
        : sale.status === 'CREDIT' && sale.liveValuation?.isFloating && revaluationDiffSDG !== 0
        ? sale.liveValuation.liveRemainingSDG
        : baseRemainingSDG

    const baseRemainingCurrency = isForeignCurrency && currencyRate > 0 ? (baseRemainingSDG / currencyRate) : 0

    const overpaidSDG = sale.status === 'QUOTATION'
        ? 0
        : Math.max(0, paidSDG - finalTotalSDG)

    const paidCurrency = isForeignCurrency && currencyRate > 0 ? (paidSDG / currencyRate) : 0
    const remainingCurrency = isForeignCurrency && currencyRate > 0 ? (remainingSDG / currencyRate) : 0
    const overpaidCurrency = isForeignCurrency && currencyRate > 0 ? (overpaidSDG / currencyRate) : 0

    const customerAccountBalance = sale.customerRel
        ? computeCustomerAccountSummary({
              deposits: sale.customerRel.deposits || [],
              sales: sale.customerRel.sales || []
          }).remainingBalance
        : null

    // Calculate total rows to dynamically optimize print density for a single A4 sheet
    const totalPrintRows = (sale?.items?.length || 0) + (paymentRows?.length || 1);

    const totalWeightKg = (sale?.items || []).reduce((sum, item) => sum + ((item.product?.weightPerUnit || 0) * item.quantity), 0);
    const totalWeightTons = totalWeightKg > 0 ? (totalWeightKg / 1000) : 0;

    // Resolve per-item pickup branch clearly for receipt, delivery note, and WhatsApp
    const getItemPickupBranchName = (item: SaleItem) => {
        return item.dispatchBranch?.name || sale.dispatchBranch?.name || sale.branch?.name || 'الفرع الحالي'
    }
    const getItemPickupBranchId = (item: SaleItem) => {
        return item.dispatchBranchId || sale.dispatchBranchId || sale.branchId || 1
    }
    const pickupGroups = (() => {
        const map = new Map<number, { branchId: number; branchName: string; isExternal: boolean; items: SaleItem[] }>()
        for (const it of sale.items || []) {
            const bId = getItemPickupBranchId(it)
            const bName = getItemPickupBranchName(it)
            const existing = map.get(bId)
            if (existing) {
                existing.items.push(it)
            } else {
                map.set(bId, {
                    branchId: bId,
                    branchName: bName,
                    isExternal: bId !== sale.branchId,
                    items: [it]
                })
            }
        }
        return Array.from(map.values())
    })()
    const hasAnyExternalOrMultiBranchPickup = pickupGroups.length > 1 || pickupGroups.some(g => g.isExternal)
    const displayedItems =
        viewMode === 'DELIVERY' && deliveryBranchFilter !== 'ALL'
            ? sale.items.filter(it => String(getItemPickupBranchId(it)) === deliveryBranchFilter)
            : sale.items

    // Smart Paper Size: AUTO picks Half-A4 for compact invoices (<= 5 items & <= 3 payment rows), Full A4 for larger invoices!
    const isHalfA4 =
        paperSizeMode === 'HALF_A4' ||
        (paperSizeMode === 'AUTO' && displayedItems.length <= 5 && paymentRows.length <= 3 && (!sale.payments || sale.payments.length <= 2))

    const invoiceUrl = typeof window !== 'undefined' ? `${window.location.origin}/sales/${sale.id}` : `https://nizam-v2.vercel.app/sales/${sale.id}`;
    const customerPhone = sale.customerRel?.phone ? sale.customerRel.phone.replace(/[^0-9]/g, '') : '';
    const whatsappPhone = customerPhone ? (customerPhone.startsWith('0') ? `249${customerPhone.substring(1)}` : customerPhone) : '';

    const itemsPickupSummaryLines = (sale.items || [])
        .map(it => `• ${it.product?.name} (${it.quantity}) ⬅️ الاستلام: *${getItemPickupBranchName(it)}*`)
        .join('\n')

    const formatForeign = (val: number) => {
        const formatted = val.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })
        return currencyCode === 'USD' ? `$${formatted}` : `${formatted} ${shortCurrencySymbol}`
    }

    const formatPaymentMethodSummary = () => {
        if (sale.paymentMethod === 'CASH') return 'نقداً (كاش)'
        if (sale.paymentMethod === 'CUSTOMER_BALANCE') return 'خصم من رصيد العميل'
        if (sale.paymentMethod === 'BANK') return 'تحويل بنكي'
        if (sale.paymentMethod === 'CHEQUE') return 'شيك مصرفي'
        if (sale.paymentMethod === 'CREDIT') return 'آجل'
        if (sale.paymentMethod === 'MULTIPLE') {
            const channels: string[] = []
            if ((sale.balanceAmount || 0) > 0) channels.push('خصم من رصيد العميل')
            if ((sale.cashAmount || 0) > 0) channels.push('نقداً (كاش)')
            if ((sale.bankAmount || 0) > 0 || bankTransfersList.length > 0) channels.push('تحويل بنكي')
            if ((sale.chequeAmount || 0) > 0) channels.push('شيك')
            if (channels.length === 1) return channels[0]
            if (channels.length > 1) return `سداد مجزأ (${channels.join(' + ')})`
            return 'سداد مجزأ'
        }
        return 'نقداً (كاش)'
    }

    const whatsappTotalStr = isForeignCurrency
        ? `${formatForeign(finalTotalCurrency)} (${finalTotalSDG.toLocaleString('en-US')} ج.س)`
        : `${finalTotalSDG.toLocaleString('en-US')} ج.س`
    const whatsappPaidStr = isForeignCurrency
        ? `${formatForeign(paidCurrency)} (${paidSDG.toLocaleString('en-US')} ج.س)`
        : `${paidSDG.toLocaleString('en-US')} ج.س`
    const whatsappRemainingStr = isForeignCurrency
        ? `${formatForeign(remainingCurrency)} (${remainingSDG.toLocaleString('en-US')} ج.س)`
        : `${remainingSDG.toLocaleString('en-US')} ج.س`

    const whatsappMessage = `*المصنع السوداني الماليزي*
*${viewMode === 'DELIVERY' ? 'إذن استلام مخزن' : viewMode === 'QUOTATION' ? 'عرض سعر' : 'فاتورة مبيعات'}* رقم #${sale.invoiceNumber || sale.id}
الفرع: ${branchDisplayName}
العميل: ${sale.customer || 'عميل نقدي'}
التاريخ: ${new Date(sale.createdAt).toLocaleDateString('ar-SD')}
*الأصناف ومواقع الاستلام:*
${itemsPickupSummaryLines}
${totalWeightKg > 0 ? `وزن البضاعة: ${totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن ` : ''}(${totalWeightKg.toLocaleString()} كجم)\n` : ''}الإجمالي: ${whatsappTotalStr}
${paidSDG > 0 ? `المدفوع: ${whatsappPaidStr}\n` : ''}${remainingSDG > 0 ? `المتبقي: ${whatsappRemainingStr}\n` : ''}رابط الفاتورة:
${invoiceUrl}
شكراً لتعاملكم معنا.`;

    const whatsappHref = whatsappPhone 
        ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(whatsappMessage)}`
        : `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

    return (
        <main className="min-h-screen bg-slate-100 print:bg-white print:min-h-0 print:m-0 print:p-0 pb-16 print:pb-0 font-sans">
            {/* Top Navigation Bar */}
            <div className="print:hidden">
                <Navbar />
            </div>

            <div className="container mx-auto p-4 max-w-5xl print:max-w-none print:w-full print:p-0">
                {/* Control Action Bar */}
                <div className="bg-white p-3 sm:p-4 rounded-xl shadow-sm border border-slate-200 mb-6 print:hidden flex flex-wrap justify-between items-center gap-3">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <Link href="/sales" className="text-slate-500 hover:text-blue-600 flex items-center gap-1 font-bold text-xs sm:text-sm bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition-colors">
                            <ArrowLeft size={15} />
                            رجوع
                        </Link>

                        {/* View / Print Mode Selector */}
                        <div className="flex items-center bg-slate-100 p-0.5 sm:p-1 rounded-xl border border-slate-200 gap-1">
                            <button
                                type="button"
                                onClick={() => setViewMode('INVOICE')}
                                className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                    viewMode === 'INVOICE'
                                        ? 'bg-blue-600 text-white shadow-md'
                                        : 'text-slate-700 hover:bg-white/80'
                                }`}
                            >
                                <FileText size={14} />
                                فاتورة مبيعات
                            </button>

                            <button
                                type="button"
                                onClick={() => setViewMode('DELIVERY')}
                                className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                    viewMode === 'DELIVERY'
                                        ? 'bg-amber-600 text-white shadow-md'
                                        : 'text-slate-700 hover:bg-white/80'
                                }`}
                            >
                                <PackageCheck size={14} />
                                إذن استلام مخزن
                            </button>

                            <button
                                type="button"
                                onClick={() => setViewMode('QUOTATION')}
                                className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                                    viewMode === 'QUOTATION'
                                        ? 'bg-purple-600 text-white shadow-md'
                                        : 'text-slate-700 hover:bg-white/80'
                                }`}
                            >
                                <FileSpreadsheet size={14} />
                                عرض سعر
                            </button>
                        </div>

                        {/* Current Branch Badge */}
                        <div className="flex items-center bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200 gap-1.5 text-xs font-black text-slate-800">
                            <Building2 size={14} className="text-blue-700" />
                            <span>{branchDisplayName}</span>
                        </div>

                        {/* Screen-only Delivery Branch Print Filter (when DELIVERY mode has multiple pickup branches) */}
                        {viewMode === 'DELIVERY' && pickupGroups.length > 1 && (
                            <div className="flex items-center bg-amber-50 p-1 rounded-xl border border-amber-300 gap-1">
                                <span className="text-[10px] font-black text-amber-900 px-1.5">تخصيص إذن:</span>
                                <button
                                    type="button"
                                    onClick={() => setDeliveryBranchFilter('ALL')}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${deliveryBranchFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-amber-200'}`}
                                >
                                    كل الفروع
                                </button>
                                {pickupGroups.map(g => (
                                    <button
                                        key={g.branchId}
                                        type="button"
                                        onClick={() => setDeliveryBranchFilter(String(g.branchId))}
                                        className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${deliveryBranchFilter === String(g.branchId) ? 'bg-amber-700 text-white' : 'bg-white text-slate-700 border border-amber-200'}`}
                                    >
                                        {g.branchName} فقط
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 flex-wrap">
                        {isActualQuotation && (
                            <Button
                                onClick={handleConvertToSale}
                                disabled={converting}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm font-bold text-xs"
                            >
                                {converting ? 'جاري التحويل...' : 'اعتماد وتحويل لفاتورة بيع'}
                            </Button>
                        )}

                        {sale.status === 'CREDIT' && (
                            <Button
                                onClick={() => setShowPaymentModal(true)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm font-bold text-xs"
                            >
                                تسجيل دفعة (تحصيل)
                            </Button>
                        )}

                        {/* Delivery Status Correction Button */}
                        {sale.status !== 'QUOTATION' && (
                            <Button
                                onClick={() => setShowDeliveryModal(true)}
                                className={`text-xs font-black flex items-center gap-1.5 shadow-sm transition-all ${
                                    sale.deliveryStatus === 'DELIVERED'
                                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                        : 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-black ring-2 ring-amber-400/60'
                                }`}
                                title="تصحيح أو تأكيد استلام البضاعة من المخزن"
                            >
                                <PackageCheck size={15} />
                                <span>{sale.deliveryStatus === 'DELIVERED' ? 'تم الاستلام (تصحيح)' : 'تصحيح / تأكيد الاستلام'}</span>
                            </Button>
                        )}

                        <Link href={`/sales/${sale.id}/edit`}>
                            <Button variant="outline" className="flex items-center gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-50 font-bold text-xs">
                                <Edit size={15} />
                                تعديل
                            </Button>
                        </Link>

                        <Button
                            onClick={handleDelete}
                            disabled={deleting}
                            variant="outline"
                            className="flex items-center gap-1.5 border-red-200 text-red-600 hover:bg-red-50 font-bold text-xs"
                        >
                            <Trash2 size={15} />
                            {deleting ? 'جاري الحذف...' : 'حذف'}
                        </Button>

                        <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 px-3 py-2 rounded-lg shadow-sm transition-all"
                            title="إرسال الفاتورة للعميل عبر واتساب"
                        >
                            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                                <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                            </svg>
                            <span>واتساب</span>
                        </a>

                        {/* Paper Size Switcher: Auto / Full A4 / Half A4 */}
                        <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-bold">
                            <button
                                type="button"
                                onClick={() => setPaperSizeMode('AUTO')}
                                className={`px-2 py-1 rounded-md transition-all ${
                                    paperSizeMode === 'AUTO'
                                        ? 'bg-blue-700 text-white shadow-2xs'
                                        : 'text-slate-700 hover:bg-white'
                                }`}
                                title="اختيار تلقائي بين نصف A4 و A4 كاملة حسب عدد الأصناف"
                            >
                                تلقائي ({isHalfA4 ? 'نصف A4' : 'A4'})
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaperSizeMode('HALF_A4')}
                                className={`px-2 py-1 rounded-md transition-all ${
                                    paperSizeMode === 'HALF_A4'
                                        ? 'bg-blue-700 text-white shadow-2xs'
                                        : 'text-slate-700 hover:bg-white'
                                }`}
                            >
                                نصف A4
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaperSizeMode('A4')}
                                className={`px-2 py-1 rounded-md transition-all ${
                                    paperSizeMode === 'A4'
                                        ? 'bg-blue-700 text-white shadow-2xs'
                                        : 'text-slate-700 hover:bg-white'
                                }`}
                            >
                                A4 كاملة
                            </button>
                        </div>

                        <Button
                            onClick={handlePrint}
                            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                        >
                            <Printer size={15} />
                            طباعة ({isHalfA4 ? 'نصف A4' : 'A4 كاملة'})
                        </Button>
                    </div>
                </div>

                {/* Delivery Tracking & Correction Banner (Screen Only) */}
                {sale.status !== 'QUOTATION' && (
                    <div className={`mb-4 p-3.5 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:hidden shadow-xs transition-all ${
                        sale.deliveryStatus === 'DELIVERED'
                            ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                            : sale.deliveryStatus === 'PARTIAL'
                            ? 'bg-blue-50/90 border-blue-300 text-blue-950'
                            : 'bg-amber-50/90 border-amber-300 text-amber-950'
                    }`}>
                        <div className="flex items-center gap-3">
                            <div className={`p-2.5 rounded-xl shadow-xs ${
                                sale.deliveryStatus === 'DELIVERED'
                                    ? 'bg-emerald-600 text-white'
                                    : sale.deliveryStatus === 'PARTIAL'
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-amber-500 text-slate-950'
                            }`}>
                                {sale.deliveryStatus === 'DELIVERED' ? (
                                    <PackageCheck size={22} />
                                ) : sale.deliveryStatus === 'PARTIAL' ? (
                                    <Layers size={22} />
                                ) : (
                                    <Clock size={22} className="animate-pulse" />
                                )}
                            </div>
                            <div>
                                <div className="font-black text-sm flex items-center gap-2 flex-wrap">
                                    <span>حالة استلام وصرف البضاعة:</span>
                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-black border ${
                                        sale.deliveryStatus === 'DELIVERED'
                                            ? 'bg-emerald-200 text-emerald-900 border-emerald-300'
                                            : sale.deliveryStatus === 'PARTIAL'
                                            ? 'bg-blue-200 text-blue-900 border-blue-300'
                                            : 'bg-amber-200 text-amber-950 border-amber-300'
                                    }`}>
                                        {sale.deliveryStatus === 'DELIVERED'
                                            ? 'تم الاستلام والصرف بالكامل من المخزن'
                                            : sale.deliveryStatus === 'PARTIAL'
                                            ? 'استلام جزئي (تم استلام جزء وباقي جزء بالمخزن)'
                                            : 'لم يأتِ صاحب البضاعة بعد للاستلام (بانتظار الصرف)'}
                                    </span>
                                </div>
                                <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                                    {sale.deliveryStatus === 'DELIVERED' || sale.deliveryStatus === 'PARTIAL' ? (
                                        <>
                                            {sale.deliveredAt && (
                                                <span className="font-mono">
                                                    آخر تسليم: {new Date(sale.deliveredAt).toLocaleDateString('ar-SD')} {new Date(sale.deliveredAt).toLocaleTimeString('ar-SD', { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            )}
                                            {sale.deliveredBy && (
                                                <span>المستلم/السائق: <strong>{sale.deliveredBy}</strong></span>
                                            )}
                                            {sale.deliveryNotes && (
                                                <span>ملاحظات: {sale.deliveryNotes}</span>
                                            )}
                                        </>
                                    ) : (
                                        <span>البضاعة محجوزة ومجهزة بالمخزن بانتظار حضور العميل أو ممثله لاستلامها.</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <Button
                            size="sm"
                            onClick={() => setShowDeliveryModal(true)}
                            className={`text-xs font-black shrink-0 px-4 py-2 rounded-xl shadow-xs ${
                                sale.deliveryStatus === 'DELIVERED'
                                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    : sale.deliveryStatus === 'PARTIAL'
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                        >
                            <PackageCheck size={15} className="ml-1" />
                            <span>
                                {sale.deliveryStatus === 'DELIVERED'
                                    ? 'تصحيح / تعديل بيانات الاستلام'
                                    : sale.deliveryStatus === 'PARTIAL'
                                    ? 'صرف باقي البضاعة / تصحيح'
                                    : 'تأكيد وصرف الاستلام الآن'}
                            </span>
                        </Button>
                    </div>
                )}

                {/* Status Notice Banners (Screen Only) */}
                {sale.status === 'CREDIT' && (
                    <div className="mb-4 bg-red-50 border-r-4 border-red-500 text-red-800 p-3 rounded-lg flex flex-wrap items-center justify-between gap-2 print:hidden shadow-sm">
                        <div className="flex items-center gap-2">
                            <AlertCircle size={20} className="text-red-600 flex-shrink-0" />
                            <div className="text-xs space-y-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-black text-sm">فاتورة غير مسددة بالكامل (آجلة)</span>
                                    {sale.creditPricingMode === 'FLOATING_USD' && (
                                        <span className="bg-blue-600 text-white px-2 py-0.5 rounded-md text-[10px] font-black">
                                            سعر متحرك — بالدولار يوم السداد
                                        </span>
                                    )}
                                    {sale.creditPricingMode === 'FLOATING_ITEM_PRICE' && (
                                        <span className="bg-purple-600 text-white px-2 py-0.5 rounded-md text-[10px] font-black">
                                            سعر متحرك — بسعر الصنف يوم السداد
                                        </span>
                                    )}
                                </div>
                                <div>
                                    المدفوع حتى الآن: <strong>{paidSDG.toLocaleString()} ج.س</strong> | {sale.liveValuation?.isFloating ? 'المستحق اليوم بسعر السداد' : 'المتبقي'}: <strong className="font-mono text-red-900">{remainingSDG.toLocaleString()} ج.س</strong>
                                    {sale.creditPricingMode === 'FLOATING_USD' && (sale.liveValuation?.remainingUSD || sale.remainingUSD || 0) > 0 && (
                                        <span className="font-mono font-black text-blue-800 mr-1.5">
                                            (${Number((sale.liveValuation?.remainingUSD ?? sale.remainingUSD ?? 0).toFixed(2)).toLocaleString()} × {sale.liveValuation?.currentExchangeRate?.toLocaleString()})
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <Button size="sm" onClick={() => setShowPaymentModal(true)} className="bg-red-600 hover:bg-red-700 text-white text-xs font-black">
                            {sale.liveValuation?.isFloating ? 'تسجيل دفعة بسعر اليوم' : 'تسجيل دفعة الآن'}
                        </Button>
                    </div>
                )}

                {isActualQuotation && (
                    <div className="mb-4 bg-purple-50 border-r-4 border-purple-500 text-purple-900 p-3 rounded-lg flex items-center justify-between print:hidden shadow-sm text-xs">
                        <div className="flex items-center gap-2">
                            <Clock size={20} className="text-purple-600 flex-shrink-0" />
                            <div>
                                <span className="font-black text-sm block">عرض سعر مسودة (غير معتمد بعد)</span>
                                <span>لم يتم خصم كميات هذه الأصناف من المخزون بعد. يمكنك تحويله إلى فاتورة بيع معتمدة عند تأكيد العميل.</span>
                            </div>
                        </div>
                    </div>
                )}

                {/* Print Layout Styles - Supports both Full A4 and Compact Half-A4 (top 140mm of A4 / A5 landscape) */}
                <style type="text/css" media="print">
                    {`
                        @page {
                            size: A4 portrait;
                            margin: ${isHalfA4 ? '5mm 8mm 5mm 8mm' : '8mm 10mm 8mm 10mm'};
                        }
                        @media print {
                            *, *::before, *::after {
                                -webkit-print-color-adjust: exact !important;
                                print-color-adjust: exact !important;
                                color-adjust: exact !important;
                                box-sizing: border-box !important;
                            }
                            html, body {
                                width: 100% !important;
                                margin: 0 !important;
                                padding: 0 !important;
                                background-color: #ffffff !important;
                            }
                            .no-print {
                                display: none !important;
                            }
                            .invoice-a4-sheet {
                                width: 100% !important;
                                max-width: 100% !important;
                                min-height: 0 !important;
                                height: auto !important;
                                margin: 0 !important;
                                padding: 0 !important;
                                border: none !important;
                                box-shadow: none !important;
                                page-break-inside: avoid !important;
                                break-inside: avoid !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 {
                                max-height: 138mm !important;
                                font-size: 9.5px !important;
                                line-height: 1.25 !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 img {
                                max-height: 36px !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 h1 {
                                font-size: 13px !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 td,
                            .invoice-a4-sheet.paper-half-a4 th {
                                padding-top: 2px !important;
                                padding-bottom: 2px !important;
                                font-size: 9.5px !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 .mb-6,
                            .invoice-a4-sheet.paper-half-a4 .mb-5,
                            .invoice-a4-sheet.paper-half-a4 .mb-4 {
                                margin-bottom: 5px !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 .pb-3\\.5,
                            .invoice-a4-sheet.paper-half-a4 .pb-4 {
                                padding-bottom: 4px !important;
                            }
                            .invoice-a4-sheet.paper-half-a4 .pt-6,
                            .invoice-a4-sheet.paper-half-a4 .pt-4 {
                                padding-top: 6px !important;
                            }
                            table {
                                width: 100% !important;
                                border-collapse: collapse !important;
                            }
                            tr, td, th {
                                page-break-inside: avoid !important;
                                break-inside: avoid !important;
                            }
                        }
                    `}
                </style>

                {/* CLEAN EXECUTIVE A4 / HALF-A4 PAPER (Invoice | Delivery Order | Quotation) */}
                <div
                    ref={componentRef}
                    className={`invoice-a4-sheet ${isHalfA4 ? 'paper-half-a4' : ''} bg-white px-7 py-6 sm:px-9 sm:py-8 rounded-xl shadow-sm border border-gray-200 border-t-4 border-t-blue-700 print:border-0 print:border-t-0 print:shadow-none print:p-0 relative mx-auto max-w-[210mm] print:max-w-none print:w-full text-slate-900`}
                    dir="rtl"
                >
                    {/* 1. Basmala Line */}
                    <div className="text-center text-[11px] font-serif text-slate-400 mb-2.5 pb-1.5 border-b border-gray-100 tracking-widest print:mb-1.5 print:pb-1 print:text-[9.5px]">
                        بِسْمِ اللَّـهِ الرَّحْمَـٰنِ الرَّحِيمِ
                    </div>

                    {/* 2. Clean 3-Part Official Letterhead */}
                    <div className="grid grid-cols-3 items-center pb-3.5 mb-3.5 border-b-2 border-slate-900 gap-3 print:pb-2 print:mb-2.5">
                        {/* Right: Company & Branch */}
                        <div className="text-right space-y-1">
                            <h1 className="text-lg sm:text-xl font-bold text-slate-950 leading-tight print:text-base">
                                المصنع السوداني الماليزي
                            </h1>
                            <div className="text-xs font-semibold text-blue-800 print:text-[10px]">
                                {branchDisplayName}
                            </div>
                            <div className="text-[11px] text-slate-500 space-y-0.5 pt-0.5 print:text-[9px]">
                                <div className="flex items-center gap-1">
                                    <Phone size={11} className="text-slate-400 shrink-0" />
                                    <span dir="ltr" className="font-mono font-semibold text-slate-700">
                                        {sale.branch?.phone || settings?.phone || '0120021085'}
                                    </span>
                                </div>
                                {(sale.branch?.address || settings?.address) && (
                                    <div className="flex items-center gap-1">
                                        <MapPin size={11} className="text-slate-400 shrink-0" />
                                        <span className="truncate">{sale.branch?.address || settings?.address}</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Center: Official Factory Logo */}
                        <div className="flex justify-center items-center">
                            <img
                                src="/malaysi_logo_square.png"
                                alt="شعار المصنع السوداني الماليزي"
                                className="h-16 sm:h-20 w-auto object-contain print:h-14"
                            />
                        </div>

                        {/* Left: Minimalist Document Metadata */}
                        <div className="text-left flex flex-col items-end justify-center space-y-1">
                            <span
                                className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-md border print:text-[10px] ${
                                    viewMode === 'DELIVERY'
                                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                                        : viewMode === 'QUOTATION'
                                        ? 'bg-slate-100 text-slate-800 border-slate-300'
                                        : 'bg-blue-50 text-blue-800 border-blue-200'
                                }`}
                            >
                                {viewMode === 'DELIVERY'
                                    ? 'إذن استلام مخزن'
                                    : viewMode === 'QUOTATION'
                                    ? 'عرض سعر'
                                    : 'فاتورة مبيعات'}
                            </span>

                            <div className="font-mono text-base sm:text-lg font-bold text-slate-950 leading-none print:text-sm" dir="ltr">
                                #{sale.invoiceNumber || sale.id}
                            </div>

                            <div className="text-[11px] text-slate-600 font-mono print:text-[9px]" dir="ltr">
                                {new Date(sale.createdAt).toLocaleDateString('en-GB')} ·{' '}
                                {new Date(sale.createdAt).toLocaleTimeString('en-GB', {
                                    hour: '2-digit',
                                    minute: '2-digit'
                                })}
                            </div>

                            {viewMode === 'DELIVERY' ? (
                                <span
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border print:text-[8.5px] ${
                                        sale.deliveryStatus === 'DELIVERED'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                >
                                    {sale.deliveryStatus === 'DELIVERED'
                                        ? 'تم الاستلام'
                                        : sale.deliveryStatus === 'PARTIAL'
                                        ? 'استلام جزئي'
                                        : 'بانتظار الاستلام'}
                                </span>
                            ) : viewMode === 'INVOICE' ? (
                                <span
                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border print:text-[8.5px] ${
                                        remainingSDG <= 0 && sale.status === 'PAID'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                    }`}
                                >
                                    {remainingSDG <= 0 && sale.status === 'PAID' ? 'خالص السداد' : 'آجل / متبقي'}
                                </span>
                            ) : null}
                        </div>
                    </div>

                    {/* 3. Single-Row Party, Branch & Barcode Strip (Exact Requested Layout!) */}
                    {viewMode === 'DELIVERY' ? (
                        /* DELIVERY ORDER: NO Currency/Exchange box; QR square strictly in ONE row with Customer & Issuing Branch! */
                        <div className="grid grid-cols-[1fr_1fr_auto] gap-2.5 items-stretch mb-4 text-xs print:gap-2 print:mb-2.5 print:text-[10px]">
                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3 py-2 flex flex-col justify-center print:p-1.5">
                                <span className="text-[10px] text-slate-500 font-semibold print:text-[8.5px]">
                                    العميل المكرم
                                </span>
                                <span className="font-bold text-slate-950 text-sm truncate mt-0.5 print:text-xs">
                                    {sale.customer || 'عميل نقدي'}
                                </span>
                                {sale.customerRel?.phone && (
                                    <span className="text-[10px] font-mono text-slate-500 mt-0.5" dir="ltr">
                                        {sale.customerRel.phone}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3 py-2 flex flex-col justify-center print:p-1.5">
                                <span className="text-[10px] text-slate-500 font-semibold print:text-[8.5px]">
                                    فرع الإصدار
                                </span>
                                <span className="font-bold text-slate-950 text-sm truncate mt-0.5 print:text-xs">
                                    {branchDisplayName}
                                </span>
                                {totalWeightKg > 0 && (
                                    <span className="text-[10px] font-mono text-slate-500 mt-0.5">
                                        الوزن: {totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن` : `${totalWeightKg.toLocaleString()} كجم`}
                                    </span>
                                )}
                            </div>

                            <div className="flex items-stretch">
                                <InvoiceBarcode
                                    code={sale.deliveryCode || `SMF-B${sale.branchId || 4}-I${sale.invoiceNumber || sale.id}`}
                                    saleId={sale.id}
                                    compact
                                    className="h-full"
                                />
                            </div>
                        </div>
                    ) : viewMode === 'INVOICE' ? (
                        /* SALES INVOICE: Single clean row (Customer | Branch + optional FX | Snug QR Square) */
                        <div className={`grid ${sale.status !== 'QUOTATION' ? 'grid-cols-[1fr_1fr_auto]' : 'grid-cols-2'} gap-2.5 items-stretch mb-4 text-xs print:gap-2 print:mb-2.5 print:text-[10px]`}>
                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3 py-2 flex flex-col justify-center print:p-1.5">
                                <span className="text-[10px] text-slate-500 font-semibold print:text-[8.5px]">
                                    العميل المكرم
                                </span>
                                <span className="font-bold text-slate-950 text-sm truncate mt-0.5 print:text-xs">
                                    {sale.customer || 'عميل نقدي'}
                                </span>
                                {sale.customerRel?.phone && (
                                    <span className="text-[10px] font-mono text-slate-500 mt-0.5" dir="ltr">
                                        {sale.customerRel.phone}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3 py-2 flex flex-col justify-center print:p-1.5">
                                <span className="text-[10px] text-slate-500 font-semibold print:text-[8.5px]">
                                    فرع الإصدار
                                </span>
                                <span className="font-bold text-slate-950 text-sm truncate mt-0.5 print:text-xs">
                                    {branchDisplayName}
                                </span>
                                {isForeignCurrency && (
                                    <span className="text-[10px] font-mono text-blue-700 font-semibold mt-0.5" dir="ltr">
                                        1 {currencyCode} = {currencyRate.toLocaleString('en-US')} SDG
                                    </span>
                                )}
                            </div>

                            {sale.status !== 'QUOTATION' && (
                                <div className="flex items-stretch">
                                    <InvoiceBarcode
                                        code={sale.deliveryCode || `SMF-B${sale.branchId || 4}-I${sale.invoiceNumber || sale.id}`}
                                        saleId={sale.id}
                                        compact
                                        className="h-full"
                                    />
                                </div>
                            )}
                        </div>
                    ) : (
                        /* QUOTATION: Clean minimal 2-column strip (NO Barcode, NO Payment noise!) */
                        <div className="grid grid-cols-2 gap-3 mb-4 text-xs print:gap-2 print:mb-2.5 print:text-[10px]">
                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3.5 py-2.5 print:p-2">
                                <span className="text-[10px] text-slate-500 font-semibold block">السادة / العميل</span>
                                <span className="font-bold text-slate-950 text-sm block mt-0.5 print:text-xs">
                                    {sale.customer || 'عميل'}
                                </span>
                                {sale.customerRel?.phone && (
                                    <span className="text-[10px] font-mono text-slate-500 block mt-0.5" dir="ltr">
                                        {sale.customerRel.phone}
                                    </span>
                                )}
                            </div>

                            <div className="bg-slate-50/80 border border-gray-200 rounded-lg px-3.5 py-2.5 print:p-2">
                                <span className="text-[10px] text-slate-500 font-semibold block">الفرع والعملة</span>
                                <span className="font-bold text-slate-950 text-sm block mt-0.5 print:text-xs">
                                    {branchDisplayName}
                                </span>
                                <span className="text-[10px] text-slate-500 block mt-0.5">
                                    العملة:{' '}
                                    {isForeignCurrency
                                        ? `${currencyCode} (الصرف: ${currencyRate.toLocaleString('en-US')} ج.س)`
                                        : 'جنيه سوداني (ج.س)'}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* 4. Clean Items Table */}
                    <div className="mb-4 print:mb-3">
                        {/* Mode A: SALES INVOICE & QUOTATION (Clean light-header architectural table) */}
                        {(viewMode === 'INVOICE' || viewMode === 'QUOTATION') && (
                            <table className="w-full text-right border-collapse border border-gray-300">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-800 border-y-2 border-slate-800 text-xs font-bold print:text-[10px]">
                                        <th className="py-2 px-2 w-10 text-center border-x border-gray-300 print:py-1">#</th>
                                        <th className="py-2 px-3 text-right border-x border-gray-300 print:py-1">الصنف والمواصفات</th>
                                        <th className="py-2 px-2 w-16 text-center border-x border-gray-300 print:py-1">الكمية</th>
                                        {viewMode === 'INVOICE' && (
                                            <th className="py-2 px-2 w-28 text-center border-x border-gray-300 print:py-1">مخزن الاستلام</th>
                                        )}
                                        <th className="py-2 px-2 w-28 text-center border-x border-gray-300 print:py-1">
                                            {isForeignCurrency ? `سعر الوحدة (${currencyCode})` : 'سعر الوحدة (ج.س)'}
                                        </th>
                                        <th className="py-2 px-3 w-36 text-left border-x border-gray-300 print:py-1">
                                            {isForeignCurrency ? `الإجمالي (${currencyCode} / ج.س)` : 'الإجمالي (ج.س)'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs divide-y divide-gray-200 print:text-[10px]">
                                    {sale.items.map((item, index) => {
                                        const itemUnitPriceCurrency = isForeignCurrency ? item.price / currencyRate : item.price
                                        const itemTotalPriceCurrency = isForeignCurrency ? (item.price * item.quantity) / currencyRate : item.price * item.quantity
                                        const itemPickupName = getItemPickupBranchName(item)
                                        const isItemExt = getItemPickupBranchId(item) !== sale.branchId

                                        return (
                                            <tr key={item.id} className={index % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                                                <td className="py-2 px-2 text-center font-mono text-slate-500 border-x border-gray-200 print:py-1">
                                                    {index + 1}
                                                </td>
                                                <td className="py-2 px-3 font-semibold text-slate-900 border-x border-gray-200 print:py-1">
                                                    <span>{item.product.name}</span>
                                                    {item.product.thickness && !String(item.product.name).includes(String(item.product.thickness)) && (
                                                        <span className="text-[10.5px] font-mono text-slate-500 mr-1.5">
                                                            ({item.product.thickness} مم)
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono font-bold text-slate-900 tabular-nums border-x border-gray-200 print:py-1">
                                                    {item.quantity}
                                                </td>
                                                {viewMode === 'INVOICE' && (
                                                    <td className="py-2 px-2 text-center border-x border-gray-200 print:py-1">
                                                        <span
                                                            className={`text-[11px] font-semibold print:text-[9.5px] ${
                                                                isItemExt
                                                                    ? 'text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded'
                                                                    : 'text-slate-700'
                                                            }`}
                                                        >
                                                            {itemPickupName}
                                                        </span>
                                                    </td>
                                                )}
                                                <td className="py-2 px-2 text-center font-mono tabular-nums border-x border-gray-200 print:py-1">
                                                    {isForeignCurrency ? (
                                                        <>
                                                            <div dir="ltr" className="font-bold text-slate-900">
                                                                {formatForeign(itemUnitPriceCurrency)}
                                                            </div>
                                                            <div className="text-[9.5px] text-slate-500 font-normal">
                                                                {item.price.toLocaleString('en-US')} ج.س
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="font-semibold text-slate-800">
                                                            {item.price.toLocaleString('en-US')}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3 text-left font-mono tabular-nums border-x border-gray-200 print:py-1">
                                                    {isForeignCurrency ? (
                                                        <>
                                                            <div dir="ltr" className="font-bold text-slate-950">
                                                                {formatForeign(itemTotalPriceCurrency)}
                                                            </div>
                                                            <div className="text-[9.5px] text-slate-500 font-normal">
                                                                {(item.price * item.quantity).toLocaleString('en-US')} ج.س
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <div className="font-bold text-slate-950">
                                                            {(item.price * item.quantity).toLocaleString('en-US')}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}

                        {/* Mode B: WAREHOUSE DELIVERY ORDER TABLE */}
                        {viewMode === 'DELIVERY' && (
                            <table className="w-full text-right border-collapse border border-slate-800">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-900 border-y-2 border-slate-900 text-xs font-bold print:text-[10.5px]">
                                        <th className="py-2 px-2 w-[11%] text-center border border-slate-400 print:py-1">العدد بالأرقام</th>
                                        <th className="py-2 px-2 w-[20%] text-center border border-slate-400 print:py-1">العدد بالحروف</th>
                                        <th className="py-2 px-3 w-[33%] text-right border border-slate-400 print:py-1">الصنف</th>
                                        <th className="py-2 px-2 w-[11%] text-center border border-slate-400 print:py-1">السماكة</th>
                                        <th className="py-2 px-2 w-[10%] text-center border border-slate-400 print:py-1">النوع</th>
                                        <th className="py-2 px-2 w-[15%] text-center border border-slate-400 print:py-1">فرع الاستلام</th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs divide-y divide-gray-300 print:text-[10px]">
                                    {displayedItems.map((item, index) => {
                                        const itemPickupName = getItemPickupBranchName(item)
                                        const isItemExt = getItemPickupBranchId(item) !== sale.branchId
                                        return (
                                            <tr key={item.id} className={index % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}>
                                                <td className="py-2 px-2 text-center font-bold font-mono text-slate-950 text-sm border border-gray-300 print:py-1 print:text-xs">
                                                    <div>{item.quantity}</div>
                                                    {Boolean(item.deliveredQuantity && item.deliveredQuantity > 0 && item.deliveredQuantity < item.quantity) && (
                                                        <div className="text-[9.5px] text-blue-700 font-sans font-semibold leading-tight mt-0.5">
                                                            مستلم {item.deliveredQuantity} / باقي {item.quantity - (item.deliveredQuantity || 0)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2 text-center font-semibold text-slate-800 border border-gray-300 print:py-1">
                                                    {numberToArabicWords(item.quantity)}
                                                </td>
                                                <td className="py-2 px-3 font-bold text-slate-900 border border-gray-300 print:py-1">
                                                    {item.product.name}
                                                </td>
                                                <td className="py-2 px-2 text-center font-mono text-slate-800 border border-gray-300 print:py-1">
                                                    {item.product.thickness ? `${item.product.thickness} مم` : '—'}
                                                </td>
                                                <td className="py-2 px-2 text-center text-slate-700 border border-gray-300 print:py-1">
                                                    {item.product.type || '—'}
                                                </td>
                                                <td className="py-2 px-2 text-center font-semibold border border-gray-300 print:py-1">
                                                    <span className={isItemExt ? 'bg-amber-50 text-amber-900 px-1.5 py-0.5 rounded border border-amber-300' : 'text-slate-800'}>
                                                        {itemPickupName}
                                                    </span>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>

                    {/* 5. Streamlined Financial Footer (Clean, Zero Repetition!) */}
                    {viewMode === 'INVOICE' && (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start mb-6 print:grid-cols-12 print:gap-3 print:mb-4">
                            {/* Right: Concise Payment Details + Tafqeet */}
                            <div className="md:col-span-7 print:col-span-7 space-y-2.5 text-xs">
                                <div className="bg-slate-50/70 border border-gray-200 rounded-lg p-3 space-y-2 print:p-2">
                                    <div className="flex items-center justify-between border-b border-gray-200 pb-1.5">
                                        <span className="font-bold text-slate-700">طريقة السداد</span>
                                        <span className="font-bold text-slate-900">
                                            {formatPaymentMethodSummary()}
                                        </span>
                                    </div>

                                    {/* Concise 1-line-per-channel payment breakdown */}
                                    {paymentRows.length > 0 && (
                                        <div className="space-y-1.5 text-[11px] print:text-[9.5px]">
                                            {paymentRows.map((row, idx) => (
                                                <div key={idx} className="flex items-center justify-between gap-2 text-slate-700">
                                                    <span className="truncate">
                                                        {row.type}
                                                        {row.refNumber && row.refNumber !== '-' ? (
                                                            <span className="font-mono text-slate-900 font-semibold mr-1.5" dir="ltr">
                                                                #{row.refNumber}
                                                            </span>
                                                        ) : null}
                                                        {row.recipient && row.recipient.startsWith('المورد:') ? (
                                                            <span className="text-blue-700 font-semibold mr-1">
                                                                ({row.recipient})
                                                            </span>
                                                        ) : null}
                                                    </span>
                                                    {isForeignCurrency ? (
                                                        <div className="text-left shrink-0 leading-tight font-mono tabular-nums">
                                                            <div dir="ltr" className="font-bold text-slate-900">
                                                                {formatForeign(row.amount / currencyRate)}
                                                            </div>
                                                            <div className="text-[9.5px] text-slate-500">
                                                                {row.amount.toLocaleString('en-US')} ج.س
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                                                            {row.amount.toLocaleString('en-US')} ج.س
                                                        </span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* Floating Credit Clause (only when applicable) */}
                                    {sale.creditPricingMode && sale.creditPricingMode !== 'FIXED' && (
                                        <div className="pt-1.5 border-t border-gray-200 text-[10.5px] text-blue-900 font-semibold print:text-[9px]">
                                            {sale.creditPricingMode === 'FLOATING_USD'
                                                ? `شرط السداد الآجل: متحرك بسعر صرف الدولار يوم السداد${sale.saleExchangeRate ? ` (سعر يوم البيع: ${sale.saleExchangeRate.toLocaleString('en-US')} ج.س)` : ''}.`
                                                : sale.creditPricingMode === 'FLOATING_AED'
                                                ? `شرط السداد الآجل: متحرك بسعر صرف الدرهم يوم السداد${sale.saleAedRate ? ` (سعر يوم البيع: ${sale.saleAedRate.toLocaleString('en-US')} ج.س)` : ''}.`
                                                : 'شرط السداد الآجل: يُعاد تسعير المتبقي بسعر الصنف الساري يوم السداد.'}
                                        </div>
                                    )}

                                    {/* Subsequent Installments (only when > 1 payment recorded) */}
                                    {sale.payments && sale.payments.length > 1 && (
                                        <div className="pt-1.5 border-t border-gray-200 space-y-1 text-[10.5px] print:text-[8.5px]">
                                            <span className="font-bold text-slate-600 block">دفعات التحصيل ({sale.payments.length}):</span>
                                            {sale.payments.map((p, pIdx) => (
                                                <div key={p.id} className="flex items-center justify-between text-slate-600">
                                                    <span>
                                                        {pIdx + 1}. {new Date(p.createdAt).toLocaleDateString('en-GB')} ·{' '}
                                                        {p.paymentMethod === 'BANK'
                                                            ? `بنكك${p.bankRef ? ` #${p.bankRef}` : ''}`
                                                            : p.paymentMethod === 'CUSTOMER_BALANCE'
                                                            ? 'من الرصيد'
                                                            : 'كاش'}
                                                    </span>
                                                    <span className="font-mono font-bold text-slate-800">
                                                        {p.amount.toLocaleString('en-US')} ج.س
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* Tafqeet */}
                                <div className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-[11px] text-slate-700 print:p-1.5 print:text-[9.5px]">
                                    <span className="text-slate-500 font-semibold">المبلغ بالحروف: </span>
                                    <strong className="text-slate-900">
                                        {isForeignCurrency
                                            ? tafqeetCurrency(finalTotalCurrency, currencyCode)
                                            : tafqeetCurrency(finalTotalSDG, 'SDG')}
                                    </strong>
                                </div>

                                {sale.deliveryNotes && (
                                    <div className="px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-[11px] text-slate-600 print:text-[9px]">
                                        <span className="font-semibold text-slate-700">ملاحظات: </span>
                                        {sale.deliveryNotes}
                                    </div>
                                )}
                            </div>

                            {/* Left: Single Clean Totals Summary Box */}
                            <div className="md:col-span-5 print:col-span-5 border border-gray-300 rounded-lg overflow-hidden text-xs print:text-[10px]">
                                <div className="divide-y divide-gray-200 bg-white">
                                    {(sale.discount > 0 || settings?.vatRate > 0) && (
                                        <div className="px-3.5 py-2 flex items-center justify-between print:py-1">
                                            <span className="text-slate-600">المجموع الفرعي</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-semibold text-slate-900">
                                                        {formatForeign(subtotalCurrency)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {subtotalSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                                    {subtotalSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {sale.discount > 0 && (
                                        <div className="px-3.5 py-2 flex items-center justify-between text-rose-700 print:py-1">
                                            <span>الخصم</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-semibold">
                                                        -{formatForeign(discountCurrency)}
                                                    </div>
                                                    <div className="text-[10px] opacity-75">
                                                        -{discountSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-semibold tabular-nums">
                                                    -{discountSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {settings?.vatRate > 0 && (
                                        <div className="px-3.5 py-2 flex items-center justify-between text-slate-600 print:py-1">
                                            <span>الضريبة ({settings.vatRate}%)</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-semibold">
                                                        +{formatForeign(vatAmountCurrency)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        +{vatAmountSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-semibold tabular-nums">
                                                    +{vatAmountSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <div className="px-3.5 py-2.5 bg-blue-50/70 border-y border-blue-200 flex items-center justify-between print:py-1.5">
                                        <span className="font-bold text-slate-900">الإجمالي المطلوب</span>
                                        <div className="text-left">
                                            {isForeignCurrency ? (
                                                <>
                                                    <div className="font-mono font-bold text-base text-blue-800 tabular-nums print:text-sm" dir="ltr">
                                                        {formatForeign(finalTotalCurrency)}{' '}
                                                        <span className="text-[10px] font-semibold text-blue-700/80">{currencyCode}</span>
                                                    </div>
                                                    <div className="text-[11px] font-mono font-semibold text-slate-600 tabular-nums mt-0.5">
                                                        {finalTotalSDG.toLocaleString('en-US')}{' '}
                                                        <span className="text-[9.5px] font-sans">ج.س</span>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="font-mono font-bold text-base text-blue-800 tabular-nums print:text-sm">
                                                    {finalTotalSDG.toLocaleString('en-US')}{' '}
                                                    <span className="text-[10px] font-sans font-semibold text-slate-500">ج.س</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="px-3.5 py-2 flex items-center justify-between print:py-1">
                                        <span className="text-slate-600 font-semibold">المدفوع</span>
                                        {isForeignCurrency ? (
                                            <div className="text-left font-mono tabular-nums leading-tight">
                                                <div dir="ltr" className="font-bold text-emerald-700">
                                                    {formatForeign(paidCurrency)}
                                                </div>
                                                <div className="text-[10px] text-slate-500">
                                                    {paidSDG.toLocaleString('en-US')} ج.س
                                                </div>
                                            </div>
                                        ) : (
                                            <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                                {paidSDG.toLocaleString('en-US')} ج.س
                                            </span>
                                        )}
                                    </div>

                                    {(baseRemainingSDG > 0 || remainingSDG > 0) && (
                                        <div className="px-3.5 py-2 bg-rose-50/70 flex items-center justify-between print:py-1">
                                            <span className="font-bold text-rose-800">المتبقي (آجل)</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-bold text-rose-700">
                                                        {formatForeign(baseRemainingCurrency)}
                                                    </div>
                                                    <div className="text-[10px] text-rose-700/80">
                                                        {baseRemainingSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-bold text-rose-700 tabular-nums">
                                                    {baseRemainingSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {revaluationDiffSDG !== 0 && remainingSDG > 0 && (
                                        <div className="px-3.5 py-2 bg-amber-50/80 border-t border-amber-200 flex items-center justify-between print:py-1">
                                            <div>
                                                <span className="font-bold text-amber-900 block">المستحق اليوم بعد التقييم</span>
                                                <span className="text-[10px] text-amber-700 font-mono">
                                                    فرق إعادة التقييم: {revaluationDiffSDG > 0 ? '+' : ''}
                                                    {revaluationDiffSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            </div>
                                            <span className="font-mono font-extrabold text-amber-950 tabular-nums">
                                                {remainingSDG.toLocaleString('en-US')} ج.س
                                            </span>
                                        </div>
                                    )}

                                    {overpaidSDG > 0 && (
                                        <div className="px-3.5 py-2 bg-blue-50/50 flex items-center justify-between print:py-1">
                                            <span className="font-semibold text-blue-800">فائض لرصيد العميل</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-bold text-blue-700">
                                                        +{formatForeign(overpaidCurrency)}
                                                    </div>
                                                    <div className="text-[10px] text-blue-700/80">
                                                        +{overpaidSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-bold text-blue-700 tabular-nums">
                                                    +{overpaidSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Mode C: QUOTATION CLEAN TOTALS (No payment boxes at all!) */}
                    {viewMode === 'QUOTATION' && (
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start mb-6 print:grid-cols-12 print:gap-3 print:mb-4">
                            <div className="md:col-span-7 print:col-span-7 space-y-2 text-xs">
                                <div className="px-3.5 py-2.5 bg-slate-50/80 border border-gray-200 rounded-lg text-[11px] text-slate-700 print:p-2 print:text-[9.5px]">
                                    <span className="text-slate-500 font-semibold">إجمالي العرض بالحروف: </span>
                                    <strong className="text-slate-900">
                                        {isForeignCurrency
                                            ? tafqeetCurrency(finalTotalCurrency, currencyCode)
                                            : tafqeetCurrency(finalTotalSDG, 'SDG')}
                                    </strong>
                                </div>
                                <p className="text-[11px] text-slate-500 px-1 print:text-[9px]">
                                    • هذا العرض مبدئي وسارٍ وفق توفر البضاعة وأسعار الصرف اليومية حتى تأكيد الطلب.
                                </p>
                            </div>

                            <div className="md:col-span-5 print:col-span-5 border border-gray-300 rounded-lg overflow-hidden text-xs print:text-[10px]">
                                <div className="divide-y divide-gray-200 bg-white">
                                    {(sale.discount > 0 || settings?.vatRate > 0) && (
                                        <div className="px-3.5 py-2 flex items-center justify-between">
                                            <span className="text-slate-600">المجموع الفرعي</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-semibold text-slate-900">
                                                        {formatForeign(subtotalCurrency)}
                                                    </div>
                                                    <div className="text-[10px] text-slate-500">
                                                        {subtotalSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                                    {subtotalSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    {sale.discount > 0 && (
                                        <div className="px-3.5 py-2 flex items-center justify-between text-rose-700">
                                            <span>الخصم</span>
                                            {isForeignCurrency ? (
                                                <div className="text-left font-mono tabular-nums leading-tight">
                                                    <div dir="ltr" className="font-semibold">
                                                        -{formatForeign(discountCurrency)}
                                                    </div>
                                                    <div className="text-[10px] opacity-75">
                                                        -{discountSDG.toLocaleString('en-US')} ج.س
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="font-mono font-semibold tabular-nums">
                                                    -{discountSDG.toLocaleString('en-US')} ج.س
                                                </span>
                                            )}
                                        </div>
                                    )}
                                    <div className="px-3.5 py-2.5 bg-slate-100 flex items-center justify-between">
                                        <span className="font-bold text-slate-900">إجمالي عرض السعر</span>
                                        <div className="text-left">
                                            {isForeignCurrency ? (
                                                <>
                                                    <div className="font-mono font-bold text-base text-slate-950 tabular-nums print:text-sm" dir="ltr">
                                                        {formatForeign(finalTotalCurrency)}{' '}
                                                        <span className="text-[10px] font-semibold text-slate-600">{currencyCode}</span>
                                                    </div>
                                                    <div className="text-[11px] font-mono font-semibold text-slate-600 tabular-nums mt-0.5">
                                                        {finalTotalSDG.toLocaleString('en-US')}{' '}
                                                        <span className="text-[9.5px] font-sans">ج.س</span>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="font-mono font-bold text-base text-slate-950 tabular-nums print:text-sm">
                                                    {finalTotalSDG.toLocaleString('en-US')}{' '}
                                                    <span className="text-[10px] font-sans font-semibold text-slate-500">ج.س</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 6. Minimalist Clean Signatures Row */}
                    {viewMode === 'DELIVERY' ? (
                        <div className="grid grid-cols-3 gap-6 pt-6 mt-4 border-t border-gray-200 text-center text-xs print:pt-4 print:mt-3 print:text-[10px]">
                            <div className="space-y-8 print:space-y-6">
                                <span className="font-bold text-slate-700 block">المستلم / السائق</span>
                                <div className="border-t border-dashed border-slate-400 mx-4 pt-1 text-[10px] text-slate-400">
                                    الاسم والتوقيع
                                </div>
                            </div>
                            <div className="space-y-8 print:space-y-6">
                                <span className="font-bold text-slate-700 block">أمين المخزن</span>
                                <div className="border-t border-dashed border-slate-400 mx-4 pt-1 text-[10px] text-slate-400">
                                    التوقيع والختم
                                </div>
                            </div>
                            <div className="space-y-8 print:space-y-6">
                                <span className="font-bold text-slate-700 block">أمن البوابة</span>
                                <div className="border-t border-dashed border-slate-400 mx-4 pt-1 text-[10px] text-slate-400">
                                    مطابقة الخروج
                                </div>
                            </div>
                        </div>
                    ) : viewMode === 'QUOTATION' ? (
                        <div className="grid grid-cols-2 gap-10 pt-6 mt-4 border-t border-gray-200 text-center text-xs print:pt-4 print:mt-3 print:text-[10px]">
                            <div className="space-y-8 print:space-y-6">
                                <span className="font-bold text-slate-700 block">إدارة المبيعات</span>
                                <div className="border-t border-dashed border-slate-400 mx-12 pt-1 text-[10px] text-slate-400">
                                    التوقيع
                                </div>
                            </div>
                            <div className="space-y-8 print:space-y-6">
                                <span className="font-bold text-slate-700 block">الختم الرسمي</span>
                                <div className="border-t border-dashed border-slate-400 mx-12 pt-1 text-[10px] text-slate-400">
                                    المصنع السوداني الماليزي
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-4 gap-4 pt-5 mt-4 border-t border-gray-200 text-center text-xs print:pt-3 print:mt-3 print:text-[9.5px]">
                            <div className="space-y-7 print:space-y-5">
                                <span className="font-bold text-slate-700 block">العميل / المستلم</span>
                                <div className="border-t border-dashed border-slate-400 mx-2"></div>
                            </div>
                            <div className="space-y-7 print:space-y-5">
                                <span className="font-bold text-slate-700 block">المحاسب / المبيعات</span>
                                <div className="border-t border-dashed border-slate-400 mx-2"></div>
                            </div>
                            <div className="space-y-7 print:space-y-5">
                                <span className="font-bold text-slate-700 block">أمين المخزن</span>
                                <div className="border-t border-dashed border-slate-400 mx-2"></div>
                            </div>
                            <div className="space-y-7 print:space-y-5">
                                <span className="font-bold text-slate-700 block">الختم الرسمي</span>
                                <div className="border-t border-dashed border-slate-400 mx-2"></div>
                            </div>
                        </div>
                    )}

                    {/* 7. Crisp Single-Line Footer */}
                    <div className="mt-5 pt-2.5 border-t border-gray-200 text-center text-[10px] text-slate-500 space-y-0.5 print:mt-3 print:pt-1.5 print:text-[8.5px]">
                        <p>
                            {viewMode === 'DELIVERY'
                                ? 'يُبرز هذا الإذن المعتمد لأمن البوابة عند استلام وخروج البضاعة من المخزن.'
                                : viewMode === 'QUOTATION'
                                ? 'الأسعار قابلة للتحديث تبعاً لأسعار الصرف وتوفر الأصناف في المخازن.'
                                : 'البضاعة المباعة والمستلمة لا تُرد ولا تُستبدل إلا بموافقة الإدارة.'}
                        </p>
                        <p className="text-slate-400">
                            {`المصنع السوداني الماليزي · ${branchDisplayName} · هاتف: ${sale.branch?.phone || settings?.phone || '0120021085'}`}
                        </p>
                    </div>
                </div>

                {/* Staff Attribution & Modification Trail (Screen Only) */}
                <div className="mt-6 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs print:hidden space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 text-xs">
                        <div className="flex items-center gap-2 font-black text-slate-800">
                            <ShieldCheck size={16} className="text-indigo-600" />
                            <span>سجل الموظفين والتعديلات على هذه الفاتورة</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600">
                            {sale.createdBy && (
                                <span>
                                    أصدرها: <strong className="text-slate-900">{sale.createdBy.fullName || sale.createdBy.username}</strong>
                                </span>
                            )}
                            {sale.updatedByName && (
                                <span>
                                    آخر تعديل/صرف بواسطة: <strong className="text-indigo-700">{sale.updatedByName}</strong>
                                </span>
                            )}
                        </div>
                    </div>

                    {(sale.editHistory || []).length === 0 ? (
                        <p className="text-xs text-slate-400 font-bold">لا توجد تعديلات إضافية مسجلة على هذه الفاتورة.</p>
                    ) : (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto">
                            {(sale.editHistory || []).map(h => (
                                <div key={h.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs bg-slate-50 border border-slate-100 rounded-xl px-3 py-2">
                                    <div className="font-bold text-slate-800">{h.summary}</div>
                                    <div className="text-[11px] text-slate-500 font-mono shrink-0">
                                        {h.username || 'النظام'} • {new Date(h.createdAt).toLocaleString('ar-SD')}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Smart Credit Payment Modal (Supports Fixed, Floating USD, and Floating Item-Price) */}
            <CreditPaymentModal
                isOpen={showPaymentModal}
                saleId={sale?.id ?? null}
                onClose={() => setShowPaymentModal(false)}
                onSuccess={() => {
                    window.location.reload()
                }}
            />

            {/* Delivery Correction Modal */}
            <DeliveryCorrectionModal
                isOpen={showDeliveryModal}
                sale={sale}
                onClose={() => setShowDeliveryModal(false)}
                onSuccess={(updated) => {
                    setSale(prev => prev ? { ...prev, ...updated } : prev)
                }}
            />
        </main>
    )
}
