/**
 * WhatsApp Share & Sudanese Phone Formatter (Nizam v2 - المصنع السوداني الماليزي)
 */

export function normalizeSudanPhoneForWhatsApp(rawPhone?: string | null): string {
    if (!rawPhone) return ''
    let digits = String(rawPhone).replace(/[^\d+]/g, '')
    if (digits.startsWith('+')) digits = digits.slice(1)
    if (digits.startsWith('00')) digits = digits.slice(2)
    // Local Sudanese mobile numbers (09xxxxxxxx or 01xxxxxxxx -> 2499xxxxxxxx / 2491xxxxxxxx)
    if (digits.startsWith('0') && digits.length === 10) {
        digits = `249${digits.slice(1)}`
    } else if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('1'))) {
        digits = `249${digits}`
    }
    return digits
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
    const cleanPhone = normalizeSudanPhoneForWhatsApp(phone)
    const encodedText = encodeURIComponent(message)
    if (cleanPhone && cleanPhone.length >= 9) {
        return `https://wa.me/${cleanPhone}?text=${encodedText}`
    }
    return `https://wa.me/?text=${encodedText}`
}

export function formatInvoiceWhatsAppText(params: {
    companyName?: string
    branchName?: string
    invoiceNumber: string | number
    deliveryCode?: string | null
    customerName: string
    dateStr: string
    totalSDG: number
    paidSDG: number
    remainingSDG: number
    status: string
    items: Array<{ name: string; quantity: number; price: number }>
    totalTons?: number
}): string {
    const header = params.companyName || 'المصنع السوداني الماليزي'
    const statusLabel =
        params.status === 'PAID'
            ? 'خالص السداد ✅'
            : params.status === 'CREDIT'
            ? 'آجل / متبقي سداد ⏳'
            : params.status === 'QUOTATION'
            ? 'عرض سعر 📄'
            : params.status

    const lines: string[] = [
        `*${header}*${params.branchName ? ` — ${params.branchName}` : ''}`,
        `🧾 *فاتورة مبيعات رقم #${params.invoiceNumber}*`,
        `👤 العميل: ${params.customerName}`,
        `📅 التاريخ: ${params.dateStr}`,
        `📌 الحالة: ${statusLabel}`,
        `──────────────────`,
        `*الأصناف:*`
    ]

    for (const it of params.items.slice(0, 20)) {
        lines.push(`• ${it.name} × ${it.quantity} = ${(it.quantity * it.price).toLocaleString()} ج.س`)
    }
    if (params.items.length > 20) {
        lines.push(`... وعدد ${params.items.length - 20} أصناف أخرى`)
    }

    lines.push(`──────────────────`)
    if (params.totalTons && params.totalTons > 0) {
        lines.push(`⚖️ إجمالي الوزن: *${params.totalTons.toFixed(3)} طن*`)
    }
    lines.push(`💰 الإجمالي: *${Math.round(params.totalSDG).toLocaleString()} ج.س*`)
    lines.push(`💵 المسدد: ${Math.round(params.paidSDG).toLocaleString()} ج.س`)
    if (params.remainingSDG > 0) {
        lines.push(`⚠️ المتبقي: *${Math.round(params.remainingSDG).toLocaleString()} ج.س*`)
    }
    if (params.deliveryCode) {
        lines.push(`📦 رمز استلام المخزن: *${params.deliveryCode}*`)
    }
    lines.push(`شكراً لتعاملكم معنا!`)
    return lines.join('\n')
}

export function formatStatementWhatsAppText(params: {
    customerName: string
    totalDepositsSDG: number
    totalSalesSDG: number
    remainingBalanceSDG: number
    depositsByCurrency?: { SDG?: number; USD?: number; AED?: number }
    openCreditInvoicesCount?: number
}): string {
    const balanceLine =
        params.remainingBalanceSDG > 0
            ? `✅ رصيد دائن لصالحكم: *${Math.round(params.remainingBalanceSDG).toLocaleString()} ج.س*`
            : params.remainingBalanceSDG < 0
            ? `⚠️ رصيد مستحق عليكم: *${Math.round(Math.abs(params.remainingBalanceSDG)).toLocaleString()} ج.س*`
            : `✅ الحساب خالص (0 ج.س)`

    const lines = [
        `*المصنع السوداني الماليزي*`,
        `📊 *ملخص كشف الحساب*`,
        `👤 العميل: ${params.customerName}`,
        `📅 بتاريخ: ${new Date().toLocaleDateString('ar-SD')}`,
        `──────────────────`,
        `📥 إجمالي الإيداعات والتوريدات: ${Math.round(params.totalDepositsSDG).toLocaleString()} ج.س`,
        `🧾 إجمالي المسحوبات والفواتير: ${Math.round(params.totalSalesSDG).toLocaleString()} ج.س`,
        balanceLine
    ]

    if (params.openCreditInvoicesCount && params.openCreditInvoicesCount > 0) {
        lines.push(`📌 عدد الفواتير الآجلة المفتوحة: ${params.openCreditInvoicesCount}`)
    }
    lines.push(`──────────────────`)
    lines.push(`نشكركم على ثقتكم وتعاونكم الدائم.`)
    return lines.join('\n')
}

export function formatOverdueReminderText(params: {
    customerName: string
    invoiceNumber: string | number
    daysOverdue: number
    currentDueSDG: number
    currency?: string
    remainingForeign?: number
}): string {
    const lines = [
        `*المصنع السوداني الماليزي*`,
        `السلام عليكم أستاذ/ ${params.customerName}،`,
        `نود تذكيركم بلطف بمستحق الفاتورة الآجلة رقم *#${params.invoiceNumber}* (مضى عليها ${params.daysOverdue} يوماً):`,
        `💰 المبلغ المستحق حالياً: *${Math.round(params.currentDueSDG).toLocaleString()} ج.س*`
    ]
    if (params.currency && params.currency !== 'SDG' && params.remainingForeign && params.remainingForeign > 0) {
        lines.push(`💱 يعادل بالعملة: ${params.remainingForeign.toLocaleString()} ${params.currency} (بحسب سعر الصرف اليومي)`)
    }
    lines.push(`نرجو التكرم بالترتيب للسداد أو إرسال رقم الإشعار البنكي، ولكم جزيل الشكر والتقدير.`)
    return lines.join('\n')
}
