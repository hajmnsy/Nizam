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
import ZatcaQrBadge from '@/components/ZatcaQrBadge'
import { useTenant } from '@/components/TenantProvider'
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

export default function InvoiceDetails() {
    const params = useParams()
    const router = useRouter()
    const { tenant } = useTenant()
    const [sale, setSale] = useState<Sale | null>(null)
    const [settings, setSettings] = useState<any>(null)
    const [showZatcaQr, setShowZatcaQr] = useState(true)
    const [loading, setLoading] = useState(true)
    const [converting, setConverting] = useState(false)
    const [showPaymentModal, setShowPaymentModal] = useState(false)
    const [paymentAmount, setPaymentAmount] = useState('')
    const [paying, setPaying] = useState(false)
    const [viewMode, setViewMode] = useState<InvoiceViewMode>('INVOICE')
    const [deleting, setDeleting] = useState(false)
    const [showDeliveryModal, setShowDeliveryModal] = useState(false)
    const [deliveryBranchFilter, setDeliveryBranchFilter] = useState<string>('ALL')
    const componentRef = useRef<HTMLDivElement>(null)

    const handlePrint = () => {
        window.print()
    }

    useEffect(() => {
        Promise.all([
            fetch(`/api/sales/${params.id}`, { cache: 'no-store' }).then(res => res.json()),
            fetch('/api/settings', { cache: 'no-store' }).then(res => res.json())
        ])
            .then(([saleData, settingsData]) => {
                setSale(saleData)
                setSettings(settingsData)
                if (saleData?.status === 'QUOTATION') {
                    setViewMode('QUOTATION')
                } else {
                    const urlParams = new URLSearchParams(window.location.search)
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

    const remainingSDG = sale.status === 'QUOTATION'
        ? 0
        : sale.status === 'CREDIT' && sale.liveValuation?.isFloating
        ? sale.liveValuation.liveRemainingSDG
        : Math.max(0, finalTotalSDG - paidSDG)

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

    const invoiceBrandName = tenant?.name || settings?.companyName || 'نظام إدارة الأعمال'
    const invoiceLogoUrl = tenant?.logoUrl || settings?.logoUrl || null
    const invoiceTaxNumber = tenant?.taxNumber || ''
    const vatRatePct = Number(settings?.vatRate || 0)
    const vatAmountCalc = vatRatePct > 0 ? Math.round(((sale.total * vatRatePct) / (100 + vatRatePct)) * 100) / 100 : 0
    const hasZatcaConfig = Boolean(invoiceTaxNumber || vatRatePct > 0)
    const invoiceUrl = typeof window !== 'undefined' ? `${window.location.origin}/sales/${sale.id}` : `https://nizam-saas.vercel.app/sales/${sale.id}`;
    const customerPhone = sale.customerRel?.phone ? sale.customerRel.phone.replace(/[^0-9]/g, '') : '';
    const whatsappPhone = customerPhone ? (customerPhone.startsWith('0') ? `249${customerPhone.substring(1)}` : customerPhone) : '';

    const itemsPickupSummaryLines = (sale.items || [])
        .map(it => `• ${it.product?.name} (${it.quantity}) ⬅️ الاستلام: *${getItemPickupBranchName(it)}*`)
        .join('\n')

    const whatsappMessage = `*${invoiceBrandName}*${invoiceTaxNumber ? `\nالرقم الضريبي: ${invoiceTaxNumber}` : ''}
*${viewMode === 'DELIVERY' ? 'إذن استلام مخزن' : viewMode === 'QUOTATION' ? 'عرض سعر' : 'فاتورة مبيعات'}* رقم #${sale.invoiceNumber || sale.id}
الفرع: ${branchDisplayName}
العميل: ${sale.customer || 'عميل نقدي'}
التاريخ: ${new Date(sale.createdAt).toLocaleDateString('ar-SD')}
*الأصناف ومواقع الاستلام:*
${itemsPickupSummaryLines}
${totalWeightKg > 0 ? `وزن البضاعة: ${totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن ` : ''}(${totalWeightKg.toLocaleString()} كجم)\n` : ''}الإجمالي: ${sale.total.toLocaleString()} ${currencySymbol}${vatAmountCalc > 0 ? `\nضريبة القيمة المضافة (${vatRatePct}%): ${vatAmountCalc.toLocaleString()} ${currencySymbol}` : ''}
${paidSDG > 0 ? `المدفوع: ${paidSDG.toLocaleString()} ${currencySymbol}\n` : ''}${remainingSDG > 0 ? `المتبقي: ${remainingSDG.toLocaleString()} ${currencySymbol}\n` : ''}رابط الفاتورة:
${invoiceUrl}
${tenant?.invoiceFooter || 'شكراً لتعاملكم معنا.'}`;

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

                        {viewMode === 'INVOICE' && sale.status !== 'QUOTATION' && (
                            <button
                                type="button"
                                onClick={() => setShowZatcaQr(prev => !prev)}
                                className={`px-2.5 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                    showZatcaQr
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                                }`}
                                title="إظهار أو إخفاء رمز الفوترة الإلكترونية ZATCA Phase 1 TLV"
                            >
                                <ShieldCheck size={14} />
                                <span>ZATCA QR</span>
                            </button>
                        )}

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

                        <Button
                            onClick={handlePrint}
                            className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                        >
                            <Printer size={15} />
                            طباعة ({viewMode === 'INVOICE' ? 'فاتورة' : viewMode === 'DELIVERY' ? 'إذن مخزن' : 'عرض سعر'})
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

                {/* Print Guidance Alert (Screen only) */}
                <div className="mb-4 bg-blue-50 border-r-4 border-blue-600 text-blue-900 p-2.5 rounded-lg flex items-center justify-between print:hidden shadow-xs text-xs">
                    <div className="flex items-center gap-2">
                        <span className="text-base"></span>
                        <div>
                            <span className="font-bold block">ملاحظة لطباعة ألوان كاملة وواضحة:</span>
                            <span>في نافذة الطباعة (Ctrl+P)، انقر على «المزيد من الإعدادات / More settings» وتأكد من تفعيل خيار <strong>«رسومات الخلفية / Background graphics»</strong> لتظهر كافة الخلفيات والألوان المميزة.</span>
                        </div>
                    </div>
                </div>

                {/* Print Layout Styles - Strictly Single A4 Sheet Guarantee */}
                <style type="text/css" media="print">
                    {`
                        @page {
                            size: A4 portrait;
                            margin: 5mm 6mm 4mm 6mm;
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
                                height: 100% !important;
                                max-height: 100% !important;
                                margin: 0 !important;
                                padding: 0 !important;
                                background-color: #ffffff !important;
                                overflow: hidden !important;
                            }
                            .no-print {
                                display: none !important;
                            }
                            .invoice-a4-sheet {
                                width: 100% !important;
                                max-width: 100% !important;
                                min-height: 0 !important;
                                height: auto !important;
                                max-height: 100% !important;
                                margin: 0 !important;
                                padding: 0 !important;
                                border: none !important;
                                box-shadow: none !important;
                                overflow: hidden !important;
                                page-break-inside: avoid !important;
                                break-inside: avoid !important;
                                page-break-after: avoid !important;
                                break-after: avoid !important;
                            }
                            table {
                                width: 100% !important;
                                border-collapse: collapse !important;
                                page-break-inside: avoid !important;
                                break-inside: avoid !important;
                            }
                            tr, td, th {
                                page-break-inside: avoid !important;
                                break-inside: avoid !important;
                            }
                        }
                    `}
                </style>

                {/* INVOICE PAPER (A4 Dimension Optimized) */}
                <div
                    ref={componentRef}
                    className="invoice-a4-sheet bg-white p-8 sm:p-10 rounded-2xl shadow-xl print:shadow-none print:p-0 relative overflow-hidden mx-auto max-w-[210mm] print:max-w-none print:w-full min-h-[297mm] print:min-h-0 print:m-0 ring-1 ring-slate-200 print:ring-0 text-slate-900"
                    dir="rtl"
                >
                    {/* Watermark for Quotation */}
                    {viewMode === 'QUOTATION' && (
                        <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none z-0 select-none">
                            <span className="text-[130px] font-black -rotate-45 text-slate-950 px-12 py-6 border-8 border-slate-950 rounded-[3rem]">
                                عرض سعر
                            </span>
                        </div>
                    )}

                    {/* Watermark for Delivery Note */}
                    {viewMode === 'DELIVERY' && (
                        <div className="absolute inset-0 flex items-center justify-center opacity-[0.025] pointer-events-none z-0 select-none">
                            <span className="text-[110px] font-black -rotate-45 text-amber-950 px-10 py-4 border-8 border-amber-950 rounded-[3rem]">
                                إذن استلام
                            </span>
                        </div>
                    )}

                    {/* 1. Basmala Header */}
                    <div className="relative z-10 text-center text-xs font-serif font-bold text-slate-500 mb-2 print:mb-0.5 tracking-widest border-b border-slate-100 pb-1 print:pb-0.5 print:text-[10px]">
                        بِسْمِ اللَّـهِ الرَّحْمَـٰنِ الرَّحِيمِ
                    </div>

                    {/* 2. Official Header */}
                    <div className="relative z-10 grid grid-cols-3 items-center pb-3 mb-3 border-b-2 border-slate-900 gap-2 print:pb-1.5 print:mb-1.5 print:gap-1.5">
                        {/* Right: Company and Individual Branch Info */}
                        <div className="text-right space-y-1 print:space-y-0.5">
                            <h1 className="text-xl sm:text-2xl font-black text-slate-950 tracking-tight leading-tight print:text-base">
                                {invoiceBrandName}
                            </h1>
                            <div className="flex items-center gap-1.5 pt-0.5 print:gap-1 print:pt-0">
                                <span className="inline-block bg-slate-900 text-white text-[11px] font-black px-2.5 py-0.5 rounded shadow-sm print:text-[9px] print:px-1.5 print:py-0 print:bg-slate-900">
                                    {branchDisplayName}
                                </span>
                            </div>
                            <div className="text-[11px] text-slate-700 font-bold space-y-0.5 pt-1 print:text-[9px] print:space-y-0 print:pt-0.5">
                                <div className="flex items-center gap-1 text-slate-900 print:gap-0.5">
                                    <Phone size={12} className="text-slate-600 print:w-2.5 print:h-2.5" />
                                    <span className="font-black">هاتف الفرع:</span>
                                    <span dir="ltr" className="font-mono font-black">{sale.branch?.phone || settings?.phone || '-'}</span>
                                </div>
                                <div className="flex items-center gap-1 text-slate-700 text-[10.5px] print:text-[8.5px] print:gap-0.5">
                                    <MapPin size={12} className="text-slate-500 print:w-2.5 print:h-2.5" />
                                    <span className="font-bold">الموقع: {sale.branch?.address || branchDisplayName}</span>
                                </div>
                                {settings?.vatRate > 0 && (
                                    <div className="text-[10px] text-emerald-800 font-extrabold flex items-center gap-1 print:text-[8.5px] print:gap-0.5">
                                        <ShieldCheck size={12} className="print:w-2.5 print:h-2.5" />
                                        <span>الرقم الضريبي معتمد ({settings.vatRate}%)</span>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Center: Dynamic Tenant Logo */}
                        <div className="flex flex-col justify-center items-center text-center">
                            <div className="flex flex-col items-center justify-center select-none mx-auto py-1">
                                {invoiceLogoUrl ? (
                                    <img
                                        src={invoiceLogoUrl}
                                        alt={`شعار ${invoiceBrandName}`}
                                        className="h-20 sm:h-24 w-auto object-contain print:h-16 drop-shadow-md transition-transform"
                                    />
                                ) : (
                                    <div className="h-16 w-16 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-black text-2xl print:h-12 print:w-12 print:text-xl">
                                        {invoiceBrandName.trim()[0] || 'ن'}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Left: Document Badge Card */}
                        <div className="flex justify-end text-left">
                            <div className="w-full max-w-[220px] bg-slate-50 border-2 border-slate-300 rounded-xl p-2.5 text-right shadow-sm space-y-1 print:p-1.5 print:space-y-0.5 print:rounded-lg print:border-slate-400">
                                <div className="flex items-center justify-between border-b border-slate-200 pb-1 print:pb-0.5">
                                    <span className="text-xs font-bold text-slate-500 print:text-[9px]">المستند:</span>
                                    <span className={`text-[11px] font-black px-2 py-0.5 rounded print:text-[9px] print:px-1.5 print:py-0 ${
                                        viewMode === 'INVOICE'
                                            ? 'bg-blue-600 text-white print:bg-blue-600 print:text-white'
                                            : viewMode === 'DELIVERY'
                                            ? 'bg-amber-600 text-white print:bg-amber-600 print:text-white'
                                            : 'bg-purple-600 text-white print:bg-purple-600 print:text-white'
                                    }`}>
                                        {viewMode === 'INVOICE' ? 'فاتورة مبيعات' : viewMode === 'DELIVERY' ? 'إذن استلام مخزن' : 'عرض سعر'}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-xs pt-0.5 print:text-[9px] print:pt-0">
                                    <span className="font-bold text-slate-600 print:text-[9px]">
                                        {viewMode === 'DELIVERY' ? 'رقم الإذن:' : 'الرقم:'}
                                    </span>
                                    <span className="font-mono text-sm sm:text-base font-black text-slate-950 print:text-xs">
                                        #{sale.invoiceNumber || sale.id}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-[11px] pt-0.5 print:text-[8.5px] print:pt-0">
                                    <span className="font-bold text-slate-600">التاريخ:</span>
                                    <span className="font-bold text-slate-800 font-mono">
                                        {new Date(sale.createdAt).toLocaleDateString('en-GB')}
                                    </span>
                                </div>

                                <div className="flex items-center justify-between text-[11px] print:text-[8.5px]">
                                    <span className="font-bold text-slate-600">الوقت:</span>
                                    <span className="font-bold text-slate-700 font-mono" dir="ltr">
                                        {new Date(sale.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </div>

                                {viewMode === 'DELIVERY' ? (
                                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 print:text-[8.5px] print:pt-0.5">
                                        <span className="font-bold text-slate-600">حالة الاستلام:</span>
                                        <span className={`font-black text-[10px] px-1.5 py-0.5 rounded print:text-[8px] print:px-1 print:py-0 ${
                                            sale.deliveryStatus === 'DELIVERED'
                                                ? 'text-emerald-700 bg-emerald-100 border border-emerald-300 print:bg-emerald-600 print:text-white'
                                                : 'text-amber-800 bg-amber-100 border border-amber-300 print:bg-amber-600 print:text-white'
                                        }`}>
                                            {sale.deliveryStatus === 'DELIVERED' ? 'تم الاستلام والصرف' : 'بانتظار الاستلام'}
                                        </span>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 print:text-[8.5px] print:pt-0.5">
                                            <span className="font-bold text-slate-600">الحالة المالية:</span>
                                            <span className={`font-black text-[10px] px-1.5 py-0.5 rounded print:text-[8px] print:px-1 print:py-0 ${
                                                sale.status === 'QUOTATION'
                                                    ? 'text-amber-700 bg-amber-100 border border-amber-300 print:bg-amber-600 print:text-white'
                                                    : remainingSDG <= 0 && sale.status === 'PAID'
                                                    ? 'text-emerald-700 bg-emerald-100 border border-emerald-300 print:bg-emerald-600 print:text-white'
                                                    : 'text-red-700 bg-red-100 border border-red-300 print:bg-red-600 print:text-white'
                                            }`}>
                                                {sale.status === 'QUOTATION' ? 'مسودة' : remainingSDG <= 0 && sale.status === 'PAID' ? 'خالص السداد' : 'آجل / غير خالص'}
                                            </span>
                                        </div>
                                        {sale.status !== 'QUOTATION' && (
                                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 print:text-[8.5px] print:pt-0.5">
                                                <span className="font-bold text-slate-600">الاستلام:</span>
                                                <span className={`font-black text-[10px] px-1.5 py-0.5 rounded print:text-[8px] print:px-1 print:py-0 ${
                                                    sale.deliveryStatus === 'DELIVERED'
                                                        ? 'text-emerald-700 bg-emerald-100 border border-emerald-300 print:bg-emerald-600 print:text-white'
                                                        : 'text-amber-800 bg-amber-100 border border-amber-300 print:bg-amber-600 print:text-white'
                                                }`}>
                                                    {sale.deliveryStatus === 'DELIVERED' ? 'تم الاستلام' : 'لم يستلم بعد'}
                                                </span>
                                            </div>
                                        )}
                                    </>
                                )}

                                {totalWeightKg > 0 && (
                                    <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 print:text-[8.5px] print:pt-0.5">
                                        <span className="font-bold text-slate-600">وزن البضاعة:</span>
                                        <span className="font-black text-slate-900 font-mono text-[10px]">
                                            {totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن` : `${totalWeightKg.toLocaleString()} كجم`}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* 3. Client, Branch & Unique Delivery Verification Barcode Grid */}
                    <div className="relative z-10 flex flex-col sm:flex-row items-stretch justify-between gap-2.5 mb-4 text-xs print:flex-row print:gap-1.5 print:mb-1.5 print:text-[10px]">
                        <div className={`flex-1 grid grid-cols-1 ${isForeignCurrency ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2.5 print:grid-cols-2 print:gap-1.5`}>
                            {/* Box 1: Customer */}
                            <div className="bg-slate-50 border border-slate-200 p-2.5 rounded-lg print:p-1.5 print:rounded-md flex flex-col justify-center">
                                <span className="text-[10px] text-slate-500 font-bold block mb-0.5 print:text-[8.5px] print:mb-0">العميل المكرم:</span>
                                <span className="font-black text-slate-950 text-sm block truncate print:text-xs">
                                    {sale.customer || 'عميل نقدي'}
                                </span>
                            </div>

                            {/* Box 2: Issuing & Payment Branch */}
                            <div className="bg-slate-50 border border-slate-200 p-2.5 rounded-lg print:p-1.5 print:rounded-md flex flex-col justify-center">
                                <span className="text-[10px] text-slate-500 font-bold block mb-0.5 print:text-[8.5px] print:mb-0">
                                    فرع إصدار وسداد الفاتورة:
                                </span>
                                <span className="font-black text-slate-950 text-sm block truncate print:text-xs">
                                    {branchDisplayName}
                                </span>
                            </div>

                            {/* Box 3: Currency & Rate - ONLY SHOWN IF NOT SDG */}
                            {isForeignCurrency && (
                                <div className="bg-slate-50 border border-slate-200 p-2.5 rounded-lg print:p-1.5 print:rounded-md flex flex-col justify-center">
                                    <span className="text-[10px] text-slate-500 font-bold block mb-0.5 print:text-[8.5px] print:mb-0">العملة وسعر الصرف:</span>
                                    <span className="font-black text-slate-800 block print:text-xs">
                                        {sale.currency === 'USD' ? 'دولار ($ USD)' : 'درهم (AED د.إ)'}
                                    </span>
                                    <span className="text-[10px] text-indigo-700 font-bold block mt-0.5 print:text-[8px] print:mt-0">
                                        الصرف: {sale.currencyRate?.toLocaleString()} ج.س
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Unique Scannable Delivery Barcode + ZATCA Phase-1 E-Invoice QR */}
                        {sale.status !== 'QUOTATION' && (
                            <div className="shrink-0 flex flex-wrap items-center justify-center sm:justify-end gap-2">
                                {viewMode === 'INVOICE' && showZatcaQr && (hasZatcaConfig || true) && (
                                    <ZatcaQrBadge
                                        sellerName={invoiceBrandName}
                                        vatNumber={invoiceTaxNumber || '300000000000003'}
                                        timestamp={sale.createdAt}
                                        invoiceTotal={sale.total}
                                        vatTotal={vatAmountCalc}
                                        compact
                                    />
                                )}
                                <InvoiceBarcode
                                    code={sale.deliveryCode || `MZ-B${sale.branchId || 1}-I${sale.invoiceNumber || sale.id}`}
                                    saleId={sale.id}
                                    compact
                                />
                            </div>
                        )}
                    </div>

                    {/* 4. Products Table */}
                    <div className="relative z-10 mb-4 print:mb-1.5">
                        {/* Mode A: FINANCIAL INVOICE & QUOTATION (Includes Explicit Pickup Branch per Item!) */}
                        {(viewMode === 'INVOICE' || viewMode === 'QUOTATION') && (
                            <table className="w-full text-right border-collapse border border-slate-800">
                                <thead>
                                    <tr className="bg-slate-900 text-white text-xs print:text-[10px] print:bg-slate-900">
                                        <th className="py-2 px-1 w-[4%] text-center font-black border border-slate-700 print:py-1 print:px-0.5">#</th>
                                        <th className="py-2 px-2 w-[31%] text-right font-black border border-slate-700 print:py-1 print:px-1.5">بيان الصنف والمنتج</th>
                                        <th className="py-2 px-1 w-[9%] text-center font-black border border-slate-700 print:py-1 print:px-1">السماكة</th>
                                        <th className="py-2 px-1 w-[8%] text-center font-black border border-slate-700 print:py-1 print:px-1">الكمية</th>
                                        <th className="py-2 px-1.5 w-[16%] text-center font-black border border-slate-700 print:py-1 print:px-1 bg-slate-800">
                                            فرع الاستلام
                                        </th>
                                        <th className="py-2 px-1.5 w-[16%] text-center font-black border border-slate-700 print:py-1 print:px-1">
                                            السعر الإفرادي (ج.س)
                                        </th>
                                        <th className="py-2 px-1.5 w-[16%] text-center font-black border border-slate-700 print:py-1 print:px-1">
                                            سعر الكمية (ج.س)
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs divide-y divide-slate-300 print:text-[10px]">
                                    {sale.items.map((item, index) => {
                                        const itemUnitPriceCurrency = isForeignCurrency ? item.price / currencyRate : item.price
                                        const itemTotalPriceCurrency = isForeignCurrency ? (item.price * item.quantity) / currencyRate : item.price * item.quantity
                                        const itemPickupName = getItemPickupBranchName(item)
                                        const isItemExt = getItemPickupBranchId(item) !== sale.branchId

                                        return (
                                            <tr key={item.id} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                                <td className="py-1.5 px-1.5 text-center font-bold text-slate-600 border border-slate-300 print:py-0.5 print:px-1">
                                                    {index + 1}
                                                </td>
                                                <td className="py-1.5 px-2.5 font-black text-slate-900 border border-slate-300 text-sm leading-tight print:py-0.5 print:px-1.5 print:text-xs">
                                                    <span>{item.product.name}</span>
                                                    {item.product.type && (
                                                        <span className="text-[10px] text-slate-500 font-bold mr-1 print:text-[8.5px]">({item.product.type})</span>
                                                    )}
                                                </td>
                                                <td className="py-1.5 px-1.5 text-center font-bold font-mono text-slate-800 border border-slate-300 print:py-0.5 print:px-1">
                                                    {item.product.thickness ? `${item.product.thickness} مم` : '-'}
                                                </td>
                                                <td className="py-1.5 px-1.5 text-center font-black font-mono text-slate-950 text-sm border border-slate-300 print:py-0.5 print:px-1 print:text-xs">
                                                    {item.quantity}
                                                </td>
                                                <td className="py-1.5 px-1.5 text-center border border-slate-300 print:py-0.5 print:px-1">
                                                    <span className={`inline-block px-2 py-0.5 rounded font-black text-[11px] print:text-[9px] print:px-1 print:py-0 ${
                                                        isItemExt
                                                            ? 'bg-amber-100 text-amber-950 border border-amber-400 print:bg-amber-100'
                                                            : 'bg-slate-100 text-slate-800 border border-slate-300'
                                                    }`}>
                                                        {isItemExt ? `${itemPickupName}` : itemPickupName}
                                                    </span>
                                                </td>
                                                <td className="py-1.5 px-2 text-center border border-slate-300 print:py-0.5 print:px-1">
                                                    <span className="font-mono font-bold text-slate-900 text-xs print:text-[10px]">
                                                        {item.price.toLocaleString()}
                                                    </span>
                                                    {isForeignCurrency && (
                                                        <span className="text-[10px] text-slate-500 block font-mono print:text-[8px]">
                                                            ({itemUnitPriceCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shortCurrencySymbol})
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="py-1.5 px-2 text-center border border-slate-300 print:py-0.5 print:px-1">
                                                    <span className="font-mono font-black text-slate-950 text-xs print:text-[10px]">
                                                        {(item.price * item.quantity).toLocaleString()}
                                                    </span>
                                                    {isForeignCurrency && (
                                                        <span className="text-[10px] text-slate-500 block font-mono print:text-[8px]">
                                                            ({itemTotalPriceCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shortCurrencySymbol})
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        )}

                        {/* Mode B: WAREHOUSE DELIVERY NOTE (Includes Explicit Pickup Branch per Item!) */}
                        {viewMode === 'DELIVERY' && (
                            <table className="w-full text-right border-collapse border-2 border-slate-900">
                                <thead>
                                    <tr className="bg-white text-slate-950 border-b-2 border-slate-900 text-sm font-black print:bg-white print:text-black print:text-xs">
                                        <th className="py-2.5 px-2 w-[11%] text-center font-black border border-slate-800 print:py-1.5 print:px-1">العدد بالأرقام</th>
                                        <th className="py-2.5 px-2 w-[19%] text-center font-black border border-slate-800 print:py-1.5 print:px-1">العدد بالحروف</th>
                                        <th className="py-2.5 px-3 w-[32%] text-right font-black border border-slate-800 print:py-1.5 print:px-1.5">الصنف</th>
                                        <th className="py-2.5 px-2 w-[12%] text-center font-black border border-slate-800 print:py-1.5 print:px-1">السماكة</th>
                                        <th className="py-2.5 px-2 w-[10%] text-center font-black border border-slate-800 print:py-1.5 print:px-1">النوع</th>
                                        <th className="py-2.5 px-2 w-[16%] text-center font-black border border-slate-800 print:py-1.5 print:px-1">فرع الاستلام</th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs divide-y divide-slate-300 print:text-[10px]">
                                    {displayedItems.map((item, index) => {
                                        const itemPickupName = getItemPickupBranchName(item)
                                        const isItemExt = getItemPickupBranchId(item) !== sale.branchId
                                        return (
                                            <tr key={item.id} className={index % 2 === 0 ? 'bg-white' : 'bg-slate-50/70 print:bg-white'}>
                                                <td className="py-2 px-2 text-center font-black font-mono text-slate-950 text-base border border-slate-300 print:py-0.5 print:px-1 print:text-sm">
                                                    <div>{item.quantity}</div>
                                                    {Boolean(item.deliveredQuantity && item.deliveredQuantity > 0 && item.deliveredQuantity < item.quantity) && (
                                                        <div className="text-[10px] text-blue-700 font-sans font-bold print:text-[8px] leading-tight mt-0.5">
                                                            (مستلم {item.deliveredQuantity} / باقي {item.quantity - (item.deliveredQuantity || 0)})
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2 text-center font-black text-slate-900 border border-slate-300 text-xs leading-snug print:py-0.5 print:px-1 print:text-[9.5px]">
                                                    {numberToArabicWords(item.quantity)}
                                                </td>
                                                <td className="py-2 px-3 font-black text-slate-900 border border-slate-300 text-sm leading-tight print:py-0.5 print:px-1.5 print:text-xs">
                                                    {item.product.name}
                                                </td>
                                                <td className="py-2 px-2 text-center font-bold text-slate-900 border border-slate-300 text-xs print:py-0.5 print:px-1 print:text-[9.5px]">
                                                    {item.product.thickness ? (
                                                        <span className="font-mono font-bold">{item.product.thickness} مم</span>
                                                    ) : (
                                                        <span className="text-slate-400">-</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2 text-center font-bold text-slate-900 border border-slate-300 text-xs print:py-0.5 print:px-1 print:text-[9.5px]">
                                                    {item.product.type ? (
                                                        <span>{item.product.type}</span>
                                                    ) : (
                                                        <span className="text-slate-400">-</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-2 text-center font-black border border-slate-300 text-xs print:py-0.5 print:px-1 print:text-[9.5px]">
                                                    <span className={isItemExt ? 'bg-amber-100 text-amber-950 px-1.5 py-0.5 rounded border border-amber-400' : 'text-slate-900'}>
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

                    {/* 4.5. Payment Details & Bank Transfer Notifications (أسفل جدول بيانات الأصناف مباشرة) */}
                    {(viewMode === 'INVOICE' || viewMode === 'QUOTATION') && (
                        <div className="relative z-10 mb-4 bg-slate-50 border-2 border-slate-300 rounded-xl p-3 shadow-xs print:mb-1.5 print:p-1.5 print:border print:rounded-lg">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200 print:pb-1 print:mb-1 print:gap-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-base"></span>
                                    <span className="text-xs font-black text-slate-800">بيانات وطريقة السداد:</span>
                                    <span className={`text-xs font-black px-2.5 py-0.5 rounded ${
                                        sale.paymentMethod === 'CASH'
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                            : sale.paymentMethod === 'CUSTOMER_BALANCE'
                                            ? 'bg-teal-100 text-teal-900 border border-teal-300'
                                            : sale.paymentMethod === 'BANK'
                                            ? 'bg-blue-100 text-blue-800 border border-blue-300'
                                            : sale.paymentMethod === 'CHEQUE'
                                            ? 'bg-purple-100 text-purple-800 border border-purple-300'
                                            : 'bg-amber-100 text-amber-800 border border-amber-300'
                                    }`}>
                                        {sale.paymentMethod === 'CASH' && 'نقداً (كاش)'}
                                        {sale.paymentMethod === 'CUSTOMER_BALANCE' && 'خصم من رصيد العميل'}
                                        {sale.paymentMethod === 'BANK' && (bankTransfersList.length > 1 ? `تحويلات بنكية (${bankTransfersList.length} إشعارات)` : 'تحويل بنكي')}
                                        {sale.paymentMethod === 'CHEQUE' && 'شيك مصرفي'}
                                        {sale.paymentMethod === 'CREDIT' && 'بيع آجل'}
                                        {sale.paymentMethod === 'MULTIPLE' && 'سداد مجزأ (نقداً / بنك / رصيد / شيك)'}
                                    </span>
                                </div>
                                <div className="text-[11px] font-bold text-slate-600">
                                    حالة الفاتورة: <strong className={remainingSDG <= 0 && sale.status === 'PAID' ? 'text-emerald-700 font-black' : sale.status === 'QUOTATION' ? 'text-purple-700 font-black' : 'text-red-700 font-black'}>
                                        {sale.status === 'QUOTATION'
                                            ? 'عرض سعر (مسودة)'
                                            : remainingSDG <= 0 && sale.status === 'PAID'
                                            ? 'خالص السداد بالكامل'
                                            : `متبقي آجل: ${remainingSDG.toLocaleString()} ج.س`}
                                    </strong>
                                </div>
                            </div>

                            {/* Detailed Payment Display in Table Form */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-right border-collapse border border-slate-300 bg-white">
                                    <thead>
                                        <tr className="bg-slate-800 text-white text-[11px] print:text-[9px] print:bg-slate-800">
                                            <th className="py-1.5 px-1 text-center font-black border border-slate-500 w-[4%] print:py-0.5 print:px-0.5">#</th>
                                            <th className="py-1.5 px-2 text-right font-black border border-slate-500 w-[22%] print:py-0.5 print:px-1.5">طريقة السداد / البنك</th>
                                            <th className="py-1.5 px-1.5 text-center font-black border border-slate-500 w-[16%] print:py-0.5 print:px-1">رقم الإشعار / الشيك</th>
                                            <th className="py-1.5 px-1.5 text-center font-black border border-slate-500 w-[18%] print:py-0.5 print:px-1">المحول منه (المرسل / الساحب)</th>
                                            <th className="py-1.5 px-1.5 text-center font-black border border-slate-500 w-[18%] print:py-0.5 print:px-1">المحول لحسابه (المستلم / المستفيد)</th>
                                            <th className="py-1.5 px-2 text-center font-black border border-slate-500 w-[22%] print:py-0.5 print:px-1.5">المبلغ المدفوع</th>
                                        </tr>
                                    </thead>
                                    <tbody className="text-xs divide-y divide-slate-200">
                                        {paymentRows.length > 0 ? (
                                            paymentRows.map((row, rIdx) => (
                                                <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                                                    <td className="py-1.5 px-2 text-center font-bold text-slate-600 border border-slate-300 print:py-0.5 print:px-1">
                                                        {rIdx + 1}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 font-black text-slate-900 border border-slate-300 print:py-0.5 print:px-1.5 print:text-[9.5px]">
                                                        {row.type}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center font-mono font-bold text-slate-800 border border-slate-300 text-xs print:py-0.5 print:px-1 print:text-[9px]">
                                                        {row.refNumber !== '-' ? (
                                                            <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200 tracking-wider print:px-1 print:py-0">
                                                                {row.refNumber}
                                                            </span>
                                                        ) : <span className="text-slate-400">-</span>}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center font-bold text-slate-700 border border-slate-300 print:py-0.5 print:px-1 print:text-[9px]">
                                                        {row.sender !== '-' ? (
                                                            <span className="text-slate-900 font-bold">{row.sender}</span>
                                                        ) : <span className="text-slate-400">-</span>}
                                                    </td>
                                                    <td className="py-1.5 px-2 text-center font-bold border border-slate-300 print:py-0.5 print:px-1">
                                                        {row.recipient !== '-' ? (
                                                            <span className="text-blue-950 font-black bg-blue-50 px-2 py-0.5 rounded border border-blue-200 inline-block print:px-1 print:py-0 print:text-[9px]">
                                                                {row.recipient}
                                                            </span>
                                                        ) : <span className="text-slate-400">-</span>}
                                                    </td>
                                                    <td className="py-1.5 px-2.5 text-center font-mono font-black text-slate-950 border border-slate-300 print:py-0.5 print:px-1.5 print:text-[9.5px]">
                                                        <div>{row.amount.toLocaleString()} ج.س</div>
                                                        {isForeignCurrency && (
                                                            <div className="text-[9px] text-slate-500 font-normal print:text-[8px]">
                                                                ({(row.amount / currencyRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shortCurrencySymbol})
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={6} className="py-3 px-3 text-center text-slate-500 font-bold border border-slate-300">
                                                    {sale.status === 'QUOTATION' ? 'عرض سعر (يتم تحديد طريقة السداد عند اعتماد الفاتورة)' : 'آجل بالكامل (لم يتم تسجيل دفعات)'}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                    <tfoot>
                                        {paymentRows.length > 1 && (
                                            <tr className="bg-slate-100 font-black text-xs">
                                                <td colSpan={5} className="py-1.5 px-3 text-left font-black text-slate-800 border border-slate-300">
                                                    إجمالي المبالغ المسددة:
                                                </td>
                                                <td className="py-1.5 px-2.5 text-center font-mono font-black text-blue-950 border border-slate-300">
                                                    <div>{paymentRows.reduce((sum, r) => sum + r.amount, 0).toLocaleString()} ج.س</div>
                                                    {isForeignCurrency && (
                                                        <div className="text-[9px] text-slate-500 font-normal">
                                                            ({(paymentRows.reduce((sum, r) => sum + r.amount, 0) / currencyRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shortCurrencySymbol})
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                        {sale.status !== 'QUOTATION' && remainingSDG > 0 && (
                                            <tr className="bg-amber-50/80 font-black text-xs text-red-700">
                                                <td colSpan={5} className="py-1.5 px-3 text-left font-black border border-slate-300">
                                                    المتبقي آجل (غير مسدد):
                                                </td>
                                                <td className="py-1.5 px-2.5 text-center font-mono font-black text-red-700 border border-slate-300">
                                                    <div>{remainingSDG.toLocaleString()} ج.س</div>
                                                    {isForeignCurrency && (
                                                        <div className="text-[9px] text-red-600/80 font-normal">
                                                            ({(remainingSDG / currencyRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {shortCurrencySymbol})
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    </tfoot>
                                </table>
                            </div>

                            {/* Floating Credit Pricing Clause & Installment History (Print & Screen) */}
                            {sale.creditPricingMode && sale.creditPricingMode !== 'FIXED' && (
                                <div className={`mt-2.5 p-2.5 border rounded-lg text-[11px] space-y-1 print:mt-1 print:p-1.5 print:text-[8.5px] ${
                                    sale.creditPricingMode === 'FLOATING_AED'
                                        ? 'bg-teal-50/80 border-teal-300 text-teal-950'
                                        : 'bg-indigo-50/80 border-indigo-300 text-indigo-950'
                                }`}>
                                    <div className="font-black flex flex-wrap items-center justify-between gap-1">
                                        <span>
                                            {sale.creditPricingMode === 'FLOATING_USD'
                                                ? 'شرط السداد الآجل (سعر متحرك — بالدولار يوم السداد): تُحتسب كل دفعة بسعر صرف الدولار يوم سدادها.'
                                                : sale.creditPricingMode === 'FLOATING_AED'
                                                ? 'شرط السداد الآجل (سعر متحرك — بالدرهم الإماراتي يوم السداد): تُحتسب كل دفعة بسعر صرف الدرهم يوم سدادها.'
                                                : 'شرط السداد الآجل (سعر متحرك — بسعر الصنف يوم السداد): يُعاد تسعير المتبقي من الأصناف بسعر البيع الساري يوم السداد.'}
                                        </span>
                                        {sale.status === 'CREDIT' && sale.creditPricingMode === 'FLOATING_USD' && (
                                            <span className="font-mono font-black bg-indigo-700 text-white px-2 py-0.5 rounded">
                                                المتبقي: ${Number((sale.liveValuation?.remainingUSD ?? sale.remainingUSD ?? 0).toFixed(2)).toLocaleString()}
                                            </span>
                                        )}
                                        {sale.status === 'CREDIT' && sale.creditPricingMode === 'FLOATING_AED' && (
                                            <span className="font-mono font-black bg-teal-700 text-white px-2 py-0.5 rounded">
                                                المتبقي: {Number((sale.liveValuation?.remainingAED ?? sale.remainingAED ?? 0).toFixed(2)).toLocaleString()} د.إ
                                            </span>
                                        )}
                                    </div>
                                    {sale.creditPricingMode === 'FLOATING_USD' && (sale.saleExchangeRate || 0) > 0 && (
                                        <div className="text-[10px] font-bold text-indigo-900 flex flex-wrap gap-3">
                                            <span>سعر الدولار يوم البيع: <strong className="font-mono">{sale.saleExchangeRate?.toLocaleString()} ج.س</strong></span>
                                            {sale.status === 'CREDIT' && sale.liveValuation?.currentExchangeRate && (
                                                <span>سعر الدولار اليوم: <strong className="font-mono">{sale.liveValuation.currentExchangeRate.toLocaleString()} ج.س</strong></span>
                                            )}
                                            {sale.status === 'CREDIT' && (
                                                <span>المستحق اليوم: <strong className="font-mono text-rose-700">{remainingSDG.toLocaleString()} ج.س</strong></span>
                                            )}
                                        </div>
                                    )}
                                    {sale.creditPricingMode === 'FLOATING_AED' && (sale.saleAedRate || 0) > 0 && (
                                        <div className="text-[10px] font-bold text-teal-900 flex flex-wrap gap-3">
                                            <span>سعر الدرهم يوم البيع: <strong className="font-mono">{sale.saleAedRate?.toLocaleString()} ج.س</strong></span>
                                            {sale.status === 'CREDIT' && sale.liveValuation?.currentAedRate && (
                                                <span>سعر الدرهم اليوم: <strong className="font-mono">{sale.liveValuation.currentAedRate.toLocaleString()} ج.س</strong></span>
                                            )}
                                            {sale.status === 'CREDIT' && (
                                                <span>المستحق اليوم: <strong className="font-mono text-rose-700">{remainingSDG.toLocaleString()} ج.س</strong></span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {sale.payments && sale.payments.length > 1 && (
                                <div className="mt-2.5 border-t border-slate-200 pt-2 print:mt-1 print:pt-1">
                                    <span className="text-[11px] font-black text-slate-700 block mb-1 print:text-[9px]">
                                        سجل دفعات التحصيل والأقساط ({sale.payments.length} دفعات):
                                    </span>
                                    <table className="w-full text-right border-collapse border border-slate-300 bg-white text-[10px] print:text-[8px]">
                                        <thead>
                                            <tr className="bg-slate-100 text-slate-700 font-black">
                                                <th className="p-1 border border-slate-300 text-center w-6">#</th>
                                                <th className="p-1 border border-slate-300">التاريخ</th>
                                                <th className="p-1 border border-slate-300 text-center">الوسيلة</th>
                                                <th className="p-1 border border-slate-300 text-center">المبلغ (ج.س)</th>
                                                <th className="p-1 border border-slate-300 text-center">
                                                    {sale.creditPricingMode === 'FLOATING_AED' ? 'سعر الصرف / الدرهم' : 'سعر الصرف / الدولار'}
                                                </th>
                                                <th className="p-1 border border-slate-300">ملاحظة التسعير</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sale.payments.map((p, pIdx) => (
                                                <tr key={p.id}>
                                                    <td className="p-1 border border-slate-300 text-center font-mono">{pIdx + 1}</td>
                                                    <td className="p-1 border border-slate-300 font-mono">{new Date(p.createdAt).toLocaleDateString('ar-SD')}</td>
                                                    <td className="p-1 border border-slate-300 text-center font-bold">
                                                        {p.paymentMethod === 'BANK'
                                                            ? `${p.destinationType === 'SUPPLIER' ? `لمورد (${p.supplierName || 'مورد'}) — ` : ''}بنكك ${p.bankRef ? `#${p.bankRef}` : ''}`
                                                            : p.paymentMethod === 'CUSTOMER_BALANCE'
                                                            ? 'خصم من رصيد العميل'
                                                            : 'كاش'}
                                                    </td>
                                                    <td className="p-1 border border-slate-300 text-center font-mono font-black">{p.amount.toLocaleString()}</td>
                                                    <td className="p-1 border border-slate-300 text-center font-mono">
                                                        {sale.creditPricingMode === 'FLOATING_AED' && p.amountAED
                                                            ? `${Number(p.amountAED).toLocaleString(undefined, { maximumFractionDigits: 2 })} د.إ`
                                                            : p.amountUSD
                                                            ? `$${Number(p.amountUSD).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
                                                            : '-'}
                                                        {p.exchangeRateUsed ? ` @ ${Number(p.exchangeRateUsed).toLocaleString()}` : ''}
                                                    </td>
                                                    <td className="p-1 border border-slate-300 text-slate-600">{p.notes || '-'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {/* 5. Financial Totals & Tafqeet Section (Shown for INVOICE & QUOTATION) */}
                    {(viewMode === 'INVOICE' || viewMode === 'QUOTATION') && (
                        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 print:gap-2 print:mb-1.5">
                            {/* Right: Payment Status Card (المدفوع والمتبقي وله) */}
                            <div className="bg-slate-50 border border-slate-300 rounded-xl p-3 flex flex-col justify-between print:p-1.5 print:rounded-lg">
                                <div>
                                    <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2 print:pb-1 print:mb-1">
                                        <div className="flex items-center gap-1.5">
                                            <CreditCard className="w-4 h-4 text-slate-700 print:w-3 print:h-3" />
                                            <span className="text-xs font-black text-slate-800 print:text-[10px]">حالة السداد والمستحقات:</span>
                                        </div>
                                        {remainingSDG === 0 && overpaidSDG === 0 && sale.status === 'PAID' ? (
                                            <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 print:text-[8px] print:px-1.5">
                                                خالص السداد بالكامل
                                            </span>
                                        ) : remainingSDG > 0 ? (
                                            <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-red-100 text-red-800 border border-red-300 print:text-[8px] print:px-1.5">
                                                آجل / غير خالص
                                            </span>
                                        ) : overpaidSDG > 0 ? (
                                            <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-blue-100 text-blue-800 border border-blue-300 print:text-[8px] print:px-1.5">
                                                فائض سداد (له رصيد)
                                            </span>
                                        ) : (
                                            <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-amber-100 text-amber-800 border border-amber-300 print:text-[8px] print:px-1.5">
                                                عرض سعر
                                            </span>
                                        )}
                                    </div>

                                    {/* 3 Metric Cards: المدفوع | المتبقي | وله */}
                                    <div className="grid grid-cols-3 gap-2 my-2 print:gap-1.5 print:my-1">
                                        {/* 1. المدفوع */}
                                        <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-2 text-center flex flex-col justify-between print:p-1 print:rounded-md">
                                            <span className="text-[11px] font-black text-emerald-800 block mb-1 print:text-[8.5px] print:mb-0">
                                                المدفوع
                                            </span>
                                            <div className="font-mono font-black text-xs sm:text-sm text-emerald-950 print:text-[10px]">
                                                {isForeignCurrency ? (
                                                    <div>
                                                        <div>
                                                            {paidCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-[10px] font-sans font-bold text-emerald-700">{shortCurrencySymbol}</span>
                                                        </div>
                                                        <div className="text-[9px] text-emerald-700/80 font-sans font-normal print:text-[7.5px]">
                                                            ({paidSDG.toLocaleString()} ج.س)
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        {paidSDG.toLocaleString()} <span className="text-[10px] font-sans font-bold text-emerald-700">ج.س</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* 2. المتبقي */}
                                        <div className={`rounded-lg p-2 text-center flex flex-col justify-between print:p-1 print:rounded-md ${
                                            remainingSDG > 0 
                                                ? 'bg-red-50/80 border border-red-300' 
                                                : 'bg-white border border-slate-200'
                                        }`}>
                                            <span className={`text-[11px] font-black block mb-1 print:text-[8.5px] print:mb-0 ${
                                                remainingSDG > 0 ? 'text-red-800' : 'text-slate-600'
                                            }`}>
                                                المتبقي
                                            </span>
                                            <div className={`font-mono font-black text-xs sm:text-sm print:text-[10px] ${
                                                remainingSDG > 0 ? 'text-red-700' : 'text-slate-500'
                                            }`}>
                                                {remainingSDG > 0 ? (
                                                    isForeignCurrency ? (
                                                        <div>
                                                            <div>
                                                                {remainingCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-[10px] font-sans font-bold">{shortCurrencySymbol}</span>
                                                            </div>
                                                            <div className="text-[9px] text-red-600/80 font-sans font-normal print:text-[7.5px]">
                                                                ({remainingSDG.toLocaleString()} ج.س)
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            {remainingSDG.toLocaleString()} <span className="text-[10px] font-sans font-bold">ج.س</span>
                                                        </div>
                                                    )
                                                ) : (
                                                    <div>
                                                        0 <span className="text-[10px] font-sans font-bold">ج.س</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* 3. وله (فائض سداد دائن) */}
                                        <div className={`rounded-lg p-2 text-center flex flex-col justify-between print:p-1 print:rounded-md ${
                                            overpaidSDG > 0 
                                                ? 'bg-blue-50/80 border border-blue-300' 
                                                : 'bg-white border border-slate-200'
                                        }`}>
                                            <span className={`text-[11px] font-black block mb-1 print:text-[8.5px] print:mb-0 ${
                                                overpaidSDG > 0 ? 'text-blue-800' : 'text-slate-600'
                                            }`}>
                                                ولـه
                                            </span>
                                            <div className={`font-mono font-black text-xs sm:text-sm print:text-[10px] ${
                                                overpaidSDG > 0 ? 'text-blue-700' : 'text-slate-500'
                                            }`}>
                                                {overpaidSDG > 0 ? (
                                                    isForeignCurrency ? (
                                                        <div>
                                                            <div>
                                                                +{overpaidCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-[10px] font-sans font-bold">{shortCurrencySymbol}</span>
                                                            </div>
                                                            <div className="text-[9px] text-blue-600/80 font-sans font-normal print:text-[7.5px]">
                                                                (+{overpaidSDG.toLocaleString()} ج.س)
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            +{overpaidSDG.toLocaleString()} <span className="text-[10px] font-sans font-bold">ج.س</span>
                                                        </div>
                                                    )
                                                ) : (
                                                    <div>
                                                        0 <span className="text-[10px] font-sans font-bold">ج.س</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Bottom Status / Foreign Currency Alert */}
                                <div className="mt-2 space-y-1 print:mt-1">
                                    {isForeignCurrency && (
                                        <div className="text-[10px] font-bold text-indigo-900 bg-indigo-50 border border-indigo-200 px-2 py-1 rounded flex justify-between items-center print:text-[8px] print:px-1 print:py-0.5">
                                            <span>الصافي المطلوب بعملة الفاتورة ({currencyCode}):</span>
                                            <span className="font-mono font-black">
                                                {finalTotalCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-[10px] font-sans font-bold">{shortCurrencySymbol}</span>
                                            </span>
                                        </div>
                                    )}

                                    {remainingSDG > 0 ? (
                                        <div className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1 print:text-[8px] print:px-1 print:py-0.5">
                                            تنبيه: متبقي آجل على العميل بقيمة ({remainingSDG.toLocaleString()} ج.س) مقيد لحين السداد.
                                        </div>
                                    ) : overpaidSDG > 0 ? (
                                        <div className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded px-2 py-1 print:text-[8px] print:px-1 print:py-0.5">
                                            ملاحظة: قام العميل بسداد مبلغ إضافي، والمتبقي له كـ رصيد دائن هو (+{overpaidSDG.toLocaleString()} ج.س).
                                        </div>
                                    ) : sale.status === 'PAID' ? (
                                        <div className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1 print:text-[8px] print:px-1 print:py-0.5">
                                            تم سداد كامل قيمة الفاتورة بنجاح ولا يوجد أي متبقي آجل على العميل.
                                        </div>
                                    ) : (
                                        <div className="text-[10px] font-bold text-slate-700 bg-slate-100 border border-slate-200 rounded px-2 py-1 print:text-[8px] print:px-1 print:py-0.5">
                                            عرض سعر مبدئي غير معتمد مالياً حتى يتم اعتماد الفاتورة وتسجيل السداد.
                                        </div>
                                    )}

                                    {customerAccountBalance !== null && (
                                        <div className="text-[9.5px] font-bold text-slate-600 bg-white border border-slate-200 rounded px-2 py-0.5 flex justify-between items-center print:text-[7.5px] print:px-1">
                                            <span>رصيد الحساب العام للعميل:</span>
                                            <span className={`font-mono font-black ${customerAccountBalance > 0 ? 'text-blue-700' : customerAccountBalance < 0 ? 'text-red-600' : 'text-slate-700'}`}>
                                                {customerAccountBalance > 0 
                                                    ? `له: +${customerAccountBalance.toLocaleString()} ج.س` 
                                                    : customerAccountBalance < 0 
                                                    ? `عليه: ${Math.abs(customerAccountBalance).toLocaleString()} ج.س` 
                                                    : '0 ج.س (متوازن)'}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Left: Summary Table */}
                            <div className="bg-slate-50 border border-slate-300 rounded-xl p-3.5 print:p-1.5 print:rounded-lg">
                                <table className="w-full text-xs print:text-[10px]">
                                    <tbody className="divide-y divide-slate-200">
                                        <tr>
                                            <td className="py-1.5 text-slate-600 font-bold">إجمالي الأصناف (المجموع الفرعي):</td>
                                            <td className="py-1.5 text-left font-mono font-bold text-slate-800 text-sm">
                                                {isForeignCurrency ? (
                                                    <div>
                                                        <span className="text-indigo-950 font-black">{subtotalCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> <span className="text-xs font-sans font-bold text-indigo-700">{shortCurrencySymbol}</span>
                                                        <span className="text-[10px] text-slate-500 font-sans block">
                                                            (يعادل: {subtotalSDG.toLocaleString()} ج.س)
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        {subtotalSDG.toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>

                                        {sale.discount > 0 && (
                                            <tr>
                                                <td className="py-1.5 text-red-600 font-bold">الخصم الممنوح:</td>
                                                <td className="py-1.5 text-left font-mono font-bold text-red-600 text-sm">
                                                    {isForeignCurrency ? (
                                                        <div>
                                                            <span>- {discountCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> <span className="text-xs font-sans font-bold">{shortCurrencySymbol}</span>
                                                            <span className="text-[10px] text-red-400 font-sans block">
                                                                (-{discountSDG.toLocaleString()} ج.س)
                                                            </span>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            -{discountSDG.toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )}

                                        {settings?.vatRate > 0 && (
                                            <tr>
                                                <td className="py-1.5 text-slate-600 font-bold">ضريبة القيمة المضافة ({settings.vatRate}%):</td>
                                                <td className="py-1.5 text-left font-mono font-bold text-slate-800">
                                                    {isForeignCurrency ? (
                                                        <div>
                                                            <span>+ {vatAmountCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> <span className="text-xs font-sans">{shortCurrencySymbol}</span>
                                                        </div>
                                                    ) : (
                                                        <div>
                                                            +{vatAmountSDG.toLocaleString()} <span className="text-[10px] font-sans">ج.س</span>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        )}

                                        {totalWeightKg > 0 && (
                                            <tr>
                                                <td className="py-1.5 text-slate-600 font-bold">وزن البضاعة الإجمالي:</td>
                                                <td className="py-1.5 text-left font-mono font-bold text-slate-900 text-xs sm:text-sm">
                                                    <span>{totalWeightTons >= 1 ? `${totalWeightTons.toFixed(2)} طن ` : ''}</span>
                                                    <span className="text-[10px] text-slate-500 font-normal">({totalWeightKg.toLocaleString()} كجم)</span>
                                                </td>
                                            </tr>
                                        )}

                                        <tr className="border-t-2 border-slate-900 bg-slate-900 text-white rounded-lg print:bg-slate-900 print:text-white">
                                            <td className="py-2 px-2.5 text-white font-black text-sm sm:text-base print:py-1 print:px-2 print:text-xs">
                                                الصافي النهائي المطلوب {isForeignCurrency ? `(${currencyCode})` : ''}:
                                            </td>
                                            <td className="py-2 px-2.5 text-left font-mono font-black text-white text-base sm:text-xl print:py-1 print:px-2 print:text-sm">
                                                {isForeignCurrency ? (
                                                    <div className="space-y-0.5">
                                                        <div className="text-indigo-950">
                                                            <span>{finalTotalCurrency.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> <span className="text-sm font-sans font-black text-indigo-700">{currencySymbol}</span>
                                                        </div>
                                                        <div className="text-[11px] font-sans font-bold text-slate-600">
                                                            ما يعادل: <strong className="font-mono text-slate-900">{finalTotalSDG.toLocaleString()} ج.س</strong>
                                                        </div>
                                                        <div className="text-[10px] font-sans font-medium text-slate-500">
                                                            سعر الصرف المعتمد: 1 {currencyCode} = {currencyRate.toLocaleString()} ج.س
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        {finalTotalSDG.toLocaleString()} <span className="text-xs font-sans text-slate-600">ج.س</span>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* 6. Signatures and Approval Section */}
                    {/* Variant A: For Invoice & Quotation */}
                    {(viewMode === 'INVOICE' || viewMode === 'QUOTATION') && (
                        <div className="relative z-10 pt-4 border-t-2 border-slate-800 print:pt-1 print:border-t">
                            <div className="grid grid-cols-4 gap-2 text-center text-xs print:gap-1.5 print:text-[9px]">
                                <div className="border border-slate-300 rounded-xl p-2.5 bg-slate-50/50 flex flex-col justify-between h-24 print:h-11 print:p-1 print:rounded-md">
                                    <span className="font-bold text-slate-700 print:text-[9px]">توقيع المستلم / العميل</span>
                                    <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto mb-1 print:mb-0"></div>
                                </div>

                                <div className="border border-slate-300 rounded-xl p-2.5 bg-slate-50/50 flex flex-col justify-between h-24 print:h-11 print:p-1 print:rounded-md">
                                    <span className="font-bold text-slate-700 print:text-[9px]">أمين المستودع / الصرف</span>
                                    <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto mb-1 print:mb-0"></div>
                                </div>

                                <div className="border border-slate-300 rounded-xl p-2.5 bg-slate-50/50 flex flex-col justify-between h-24 print:h-11 print:p-1 print:rounded-md">
                                    <span className="font-bold text-slate-700 print:text-[9px]">المحاسب / المبيعات</span>
                                    <div className="border-b border-dashed border-slate-400 w-3/4 mx-auto mb-1 print:mb-0"></div>
                                </div>

                                <div className="border-2 border-dashed border-slate-400 rounded-xl p-2.5 flex flex-col items-center justify-center h-24 bg-slate-50/30 print:h-11 print:p-1 print:rounded-md">
                                    <span className="text-[10px] font-bold text-slate-400 print:text-[8px]">مكان الختم الرسمي</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* 7. Footer Note */}
                    <div className="relative z-10 mt-4 pt-2 border-t border-slate-300 text-center text-[10px] text-slate-600 font-bold space-y-0.5 print:mt-1 print:pt-0.5 print:text-[8px] print:space-y-0">
                        <p>
                            {viewMode === 'DELIVERY'
                                ? 'يجب إبراز هذا الإذن المعتمد لأمن البوابة عند الخروج من حرم المصنع.'
                                : viewMode === 'QUOTATION'
                                ? 'هذا العرض مبدئي وسعره ساري لمدة محددة تبعاً لتقلبات أسعار الصرف وخامات الحديد في السوق.'
                                : 'البضاعة التي تخرج من حرم المصنع لا ترد ولا تستبدل إلا بموافقة الإدارة ووفقاً لللوائح المعتمدة.'}
                        </p>
                        <p className="text-slate-500 font-bold">
                            {`${invoiceBrandName} | ${branchDisplayName}${sale.branch?.address ? ` | الموقع: ${sale.branch.address}` : ''}${sale.branch?.phone || settings?.phone ? ` | هاتف: ${sale.branch?.phone || settings?.phone}` : ''}`}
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
