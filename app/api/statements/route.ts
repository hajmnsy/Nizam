export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { getDepositAmountSDG } from '@/lib/customerBalance'

interface StatementEntry {
    id: string
    date: string
    reference: string
    type: string
    description: string
    currency: string
    originalAmount: number
    debit: number
    credit: number
    runningBalance?: number
}

export async function GET(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const { searchParams } = new URL(request.url)
        const type = (searchParams.get('type') || '').toUpperCase()
        const idParam = searchParams.get('id')
        const startDateStr = searchParams.get('startDate') || ''
        const endDateStr = searchParams.get('endDate') || ''

        const branchId = auth.activeBranchId
        const setting = await prisma.setting.findFirst({ where: { branchId } })
        const fallbackSetting =
            !setting?.exchangeRate
                ? await prisma.setting.findFirst({ where: { exchangeRate: { gt: 0 } } })
                : null
        const liveUsdRate = setting?.exchangeRate || fallbackSetting?.exchangeRate || 1
        const liveAedRate = setting?.aedExchangeRate || fallbackSetting?.aedExchangeRate || 0

        // Directory mode when no specific party id is passed
        if (!idParam || !['CUSTOMER', 'SUPPLIER'].includes(type)) {
            const [customers, suppliers] = await Promise.all([
                prisma.customer.findMany({
                    where: auth.role === 'ADMIN' ? {} : { branchId },
                    select: { id: true, name: true, phone: true, company: true },
                    orderBy: { name: 'asc' }
                }),
                prisma.supplier.findMany({
                    where: auth.role === 'ADMIN' ? {} : { branchId },
                    select: { id: true, name: true, phone: true, company: true },
                    orderBy: { name: 'asc' }
                })
            ])
            return NextResponse.json({
                customers,
                suppliers,
                companyName: setting?.companyName || 'المصنع السوداني الماليزي',
                rates: { usdRate: liveUsdRate, aedRate: liveAedRate }
            })
        }

        const id = parseInt(idParam, 10)
        if (isNaN(id)) return NextResponse.json({ error: 'معرّف غير صالح' }, { status: 400 })

        const startDate = startDateStr ? new Date(`${startDateStr}T00:00:00.000+02:00`) : null
        const endDate = endDateStr ? new Date(`${endDateStr}T23:59:59.999+02:00`) : null

        const entries: StatementEntry[] = []
        let party: any = null
        const currencyBreakdown: Record<string, { debit: number; credit: number; net: number }> = {
            SDG: { debit: 0, credit: 0, net: 0 },
            USD: { debit: 0, credit: 0, net: 0 },
            AED: { debit: 0, credit: 0, net: 0 }
        }

        const addCurrency = (cur: string, debit: number, credit: number) => {
            const k = ['USD', 'AED'].includes(cur) ? cur : 'SDG'
            currencyBreakdown[k].debit += debit
            currencyBreakdown[k].credit += credit
            currencyBreakdown[k].net = currencyBreakdown[k].debit - currencyBreakdown[k].credit
        }

        if (type === 'CUSTOMER') {
            const customer = await prisma.customer.findUnique({
                where: { id },
                include: {
                    sales: {
                        where: { status: { not: 'QUOTATION' } },
                        include: { payments: true, returns: true },
                        orderBy: { createdAt: 'asc' }
                    },
                    deposits: { orderBy: { date: 'asc' } }
                }
            })

            if (!customer) return NextResponse.json({ error: 'العميل غير موجود' }, { status: 404 })
            party = {
                id: customer.id,
                type: 'CUSTOMER',
                name: customer.name,
                phone: customer.phone,
                company: customer.company,
                address: customer.address
            }

            // 1. Sales & immediate payments + installments + returns
            for (const s of customer.sales) {
                const isFloatUsd = s.creditPricingMode === 'FLOATING_USD' && s.status === 'CREDIT'
                const isFloatAed = s.creditPricingMode === 'FLOATING_AED' && s.status === 'CREDIT'
                const liveTotalSDG = isFloatUsd
                    ? Math.round((s.paidAmount || 0) + (s.remainingUSD || 0) * liveUsdRate)
                    : isFloatAed && liveAedRate > 0
                    ? Math.round((s.paidAmount || 0) + (s.remainingAED || 0) * liveAedRate)
                    : Math.round(s.total || 0)

                const modeNote =
                    isFloatUsd
                        ? ` — آجل متحرك USD (متبقي $${(s.remainingUSD || 0).toLocaleString('en-US')})`
                        : isFloatAed
                        ? ` — آجل متحرك AED (متبقي ${(s.remainingAED || 0).toLocaleString('en-US')} د.إ)`
                        : ''

                entries.push({
                    id: `sale-${s.id}`,
                    date: s.createdAt.toISOString(),
                    reference: `فاتورة #${s.invoiceNumber || s.id}`,
                    type: 'INVOICE',
                    description: `فاتورة مبيعات (${s.status === 'CREDIT' ? 'آجل' : 'مسددة'})${modeNote}`,
                    currency: isFloatUsd ? 'USD' : isFloatAed ? 'AED' : 'SDG',
                    originalAmount: isFloatUsd ? s.totalUSD : isFloatAed ? s.totalAED : s.total,
                    debit: liveTotalSDG,
                    credit: 0
                })

                if (isFloatUsd) addCurrency('USD', s.remainingUSD || 0, 0)
                else if (isFloatAed) addCurrency('AED', s.remainingAED || 0, 0)
                else addCurrency('SDG', liveTotalSDG, 0)

                // Direct payment at sale creation (excluding balance deduction AND auto-surplus deposited separately as SALE_SURPLUS!)
                const directSalePaidGross = Math.max(
                    0,
                    Math.round((s.cashAmount || 0) + (s.bankAmount || 0) + (s.chequeAmount || 0))
                )
                const directSalePaid = Math.max(0, directSalePaidGross - Math.round(s.surplusAmount || 0))
                // If paidAmount > balanceAmount + installments, capture immediate receipt
                const installmentsSum = (s.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0)
                const immediateCashBank =
                    directSalePaid > 0
                        ? directSalePaid
                        : Math.max(0, Math.round((s.paidAmount || 0) - (s.balanceAmount || 0) - installmentsSum))

                if (immediateCashBank > 0) {
                    const methodText =
                        s.supplierTransferAmount > 0
                            ? `تحويل مباشر لمورد (${s.bankRef ? `إشعار #${s.bankRef}` : 'بنكي'})`
                            : s.paymentMethod === 'BANK'
                            ? `تحويل بنكي — ${s.bankName || 'بنكك'}${s.bankRef ? ` (#${s.bankRef})` : ''}`
                            : s.paymentMethod === 'CHEQUE'
                            ? `شيك رقم ${s.chequeNumber || ''}`
                            : 'سداد نقدي (كاش)'

                    entries.push({
                        id: `sale-pay-${s.id}`,
                        date: new Date(s.createdAt.getTime() + 1000).toISOString(),
                        reference: `سداد #${s.invoiceNumber || s.id}`,
                        type: 'PAYMENT',
                        description: `دفعة فاتورة #${s.invoiceNumber || s.id} — ${methodText}`,
                        currency: 'SDG',
                        originalAmount: immediateCashBank,
                        debit: 0,
                        credit: immediateCashBank
                    })
                    if (!isFloatUsd && !isFloatAed) addCurrency('SDG', 0, immediateCashBank)
                }

                // Subsequent installments
                for (const p of s.payments || []) {
                    const amt = Math.round(p.amount || 0)
                    if (amt <= 0) continue
                    entries.push({
                        id: `inst-${p.id}`,
                        date: p.createdAt.toISOString(),
                        reference: `دفعة #${p.id}`,
                        type: 'INSTALLMENT',
                        description: `سداد دفعة على فاتورة #${s.invoiceNumber || s.id} (${p.paymentMethod === 'BANK' ? `${p.bankName || 'بنك'} ${p.bankRef ? `#${p.bankRef}` : ''}` : 'كاش'})${p.notes ? ` — ${p.notes}` : ''}`,
                        currency: p.amountUSD ? 'USD' : p.amountAED ? 'AED' : 'SDG',
                        originalAmount: p.amountUSD || p.amountAED || amt,
                        debit: 0,
                        credit: amt
                    })
                    if (!isFloatUsd && !isFloatAed) addCurrency('SDG', 0, amt)
                }

                // Returns
                for (const ret of s.returns || []) {
                    const amt = Math.round(ret.totalRefund || 0)
                    if (amt <= 0) continue
                    entries.push({
                        id: `ret-${ret.id}`,
                        date: ret.createdAt.toISOString(),
                        reference: `راجع #${ret.returnNumber || ret.id}`,
                        type: 'RETURN',
                        description: `مرتجع بضاعة من فاتورة #${s.invoiceNumber || s.id}${ret.reason ? ` (${ret.reason})` : ''}`,
                        currency: 'SDG',
                        originalAmount: amt,
                        debit: 0,
                        credit: amt
                    })
                    addCurrency('SDG', 0, amt)
                }
            }

            // 2. Customer Deposits / Advances
            for (const dep of customer.deposits) {
                const amtSDG = Math.round(getDepositAmountSDG(dep))
                const destNote =
                    dep.destinationType === 'SUPPLIER'
                        ? ` (تحويل مباشر للمورد: ${dep.supplierName || ''})`
                        : ''
                entries.push({
                    id: `dep-${dep.id}`,
                    date: dep.date.toISOString(),
                    reference: `إيداع #${dep.id}`,
                    type: 'DEPOSIT',
                    description: `${dep.description || 'إيداع / توريدة تحت الحساب'}${destNote}${dep.bankRef ? ` — إشعار #${dep.bankRef}` : ''}`,
                    currency: dep.currency || 'SDG',
                    originalAmount: dep.amount || 0,
                    debit: 0,
                    credit: amtSDG
                })
                if (dep.currency === 'USD') addCurrency('USD', 0, dep.amount || 0)
                else if (dep.currency === 'AED') addCurrency('AED', 0, dep.amount || 0)
                else addCurrency('SDG', 0, amtSDG)
            }
        } else {
            // SUPPLIER STATEMENT: Purchases = Credit (owed to supplier), Deposits/Transfers/Scrap Claims = Debit (paid to supplier)
            const supplier = await prisma.supplier.findUnique({
                where: { id },
                include: {
                    purchases: { orderBy: { createdAt: 'asc' } },
                    deposits: { orderBy: { date: 'asc' } }
                }
            })

            if (!supplier) return NextResponse.json({ error: 'المورد غير موجود' }, { status: 404 })
            party = {
                id: supplier.id,
                type: 'SUPPLIER',
                name: supplier.name,
                phone: supplier.phone,
                company: supplier.company,
                address: supplier.address
            }

            for (const po of supplier.purchases) {
                const cur = po.currency || 'SDG'
                const rate = po.currencyRate && po.currencyRate > 0 ? po.currencyRate : cur === 'USD' ? liveUsdRate : cur === 'AED' ? liveAedRate : 1
                const amtSDG = Math.round(po.total || 0)
                const origAmt = cur === 'USD' || cur === 'AED' ? Number((amtSDG / (rate || 1)).toFixed(2)) : amtSDG
                entries.push({
                    id: `po-${po.id}`,
                    date: po.createdAt.toISOString(),
                    reference: po.invoiceNumber || `مشتريات #${po.id}`,
                    type: 'PURCHASE',
                    description: `فاتورة مشتريات بضاعة (${po.paymentMethod === 'BANK' ? 'بنكي' : po.paymentMethod === 'CHEQUE' ? 'شيك' : 'نقدي/حساب'})`,
                    currency: cur,
                    originalAmount: origAmt,
                    debit: 0,
                    credit: amtSDG
                })
                addCurrency(cur, 0, origAmt)
            }

            for (const dep of supplier.deposits) {
                const cur = dep.currency || 'SDG'
                const rate = dep.currencyRate && dep.currencyRate > 0 ? dep.currencyRate : cur === 'USD' ? liveUsdRate : cur === 'AED' ? liveAedRate : 1
                const amtSDG = Math.round(cur === 'SDG' ? dep.amount : dep.amount * rate)
                const srcLabel =
                    dep.sourceType === 'CUSTOMER_DIRECT_SALE' || dep.sourceType === 'CUSTOMER_DIRECT_DEPOSIT'
                        ? `تحويل مباشر من العميل (${dep.customerName || ''})`
                        : dep.sourceType === 'SCRAP_CLAIM'
                        ? 'خصم تسوية إسكراب / تالف'
                        : 'توريدة / سداد للمورد'
                entries.push({
                    id: `sdep-${dep.id}`,
                    date: dep.date.toISOString(),
                    reference: `توريدة #${dep.id}`,
                    type: 'SUPPLIER_DEPOSIT',
                    description: `${srcLabel}${dep.description ? ` — ${dep.description}` : ''}${dep.bankRef ? ` (#${dep.bankRef})` : ''}`,
                    currency: cur,
                    originalAmount: dep.amount || 0,
                    debit: amtSDG,
                    credit: 0
                })
                addCurrency(cur, dep.amount || 0, 0)
            }
        }

        // Sort chronologically
        entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

        // Split Opening vs Period entries
        let openingBalance = 0
        const periodEntries: StatementEntry[] = []

        for (const e of entries) {
            const dt = new Date(e.date)
            if (startDate && dt < startDate) {
                openingBalance += e.debit - e.credit
                continue
            }
            if (endDate && dt > endDate) {
                continue
            }
            periodEntries.push(e)
        }

        let running = openingBalance
        let periodDebit = 0
        let periodCredit = 0
        const withRunning = periodEntries.map(e => {
            periodDebit += e.debit
            periodCredit += e.credit
            running += e.debit - e.credit
            return { ...e, runningBalance: Math.round(running) }
        })

        const closingBalance = Math.round(running)
        const companyName = setting?.companyName || 'المصنع السوداني الماليزي'
        const partyLabel = type === 'CUSTOMER' ? 'العميل' : 'المورد'

        // Balance direction wording
        const balanceStatusText =
            type === 'CUSTOMER'
                ? closingBalance > 0
                    ? `المتبقي على العميل: ${closingBalance.toLocaleString('en-US')} ج.س`
                    : closingBalance < 0
                    ? `رصيد أمانة لصالح العميل: ${Math.abs(closingBalance).toLocaleString('en-US')} ج.س`
                    : 'الحساب خالص ومطابق (0 ج.س)'
                : closingBalance > 0
                ? `رصيد مدفوع مقدماً لدى المورد: ${closingBalance.toLocaleString('en-US')} ج.س`
                : closingBalance < 0
                ? `المتبقي للمورد بذمتنا: ${Math.abs(closingBalance).toLocaleString('en-US')} ج.س`
                : 'الحساب خالص ومطابق (0 ج.س)'

        const recentLines = withRunning
            .slice(-5)
            .map(
                e =>
                    `• ${new Date(e.date).toLocaleDateString('en-CA')} | ${e.reference}: ${
                        e.debit > 0 ? `مدين ${e.debit.toLocaleString('en-US')}` : `دائن ${e.credit.toLocaleString('en-US')}`
                    } ج.س`
            )
            .join('\n')

        const whatsappText = [
            `*كشف حساب ${partyLabel} — ${companyName}*`,
            `الاسم: ${party.name}`,
            `الفترة: ${startDateStr || 'منذ البداية'} إلى ${endDateStr || 'اليوم'}`,
            `---------------------------`,
            `الرصيد الافتتاحي: ${Math.round(openingBalance).toLocaleString('en-US')} ج.س`,
            `إجمالي المدين: ${Math.round(periodDebit).toLocaleString('en-US')} ج.س`,
            `إجمالي الدائن: ${Math.round(periodCredit).toLocaleString('en-US')} ج.س`,
            `*${balanceStatusText}*`,
            currencyBreakdown.USD.net !== 0 ? `صافي الدولار: ${currencyBreakdown.USD.net.toLocaleString('en-US')} USD` : null,
            currencyBreakdown.AED.net !== 0 ? `صافي الدرهم: ${currencyBreakdown.AED.net.toLocaleString('en-US')} AED` : null,
            recentLines ? `---------------------------\nآخر الحركات:\n${recentLines}` : null,
            `شكراً لتعاملكم مع ${companyName}`
        ]
            .filter(Boolean)
            .join('\n')

        return NextResponse.json({
            companyName,
            companyPhone: setting?.phone || '',
            companyAddress: setting?.address || '',
            party,
            period: { startDate: startDateStr || null, endDate: endDateStr || null },
            rates: { usdRate: liveUsdRate, aedRate: liveAedRate },
            summary: {
                openingBalance: Math.round(openingBalance),
                periodDebit: Math.round(periodDebit),
                periodCredit: Math.round(periodCredit),
                closingBalance,
                balanceStatusText,
                currencyBreakdown
            },
            entries: withRunning,
            whatsappText
        })
    } catch (error) {
        console.error('Statement GET error:', error)
        return NextResponse.json({ error: 'فشل توليد كشف الحساب' }, { status: 500 })
    }
}
