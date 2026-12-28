export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getAuthContext } from '@/lib/auth'
import { toPeriodKey, formatArabicPeriodLabel } from '@/lib/accounting'
import type { AssistantMetric, AssistantTableRow, AssistantResponsePayload } from '@/lib/assistantTypes'

function normalizeAr(input: string): string {
    return String(input || '')
        .toLowerCase()
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/[ًٌٍَُِّْ]/g, '')
        .trim()
}

function fmt(n: number | null | undefined): string {
    return Math.round(Number(n) || 0).toLocaleString('en-US')
}

export async function POST(request: Request) {
    try {
        const auth = await getAuthContext()
        if (!auth) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })

        const body = await request.json()
        const rawQuery = String(body.query || '').trim()
        const q = normalizeAr(rawQuery)
        const tenantId = auth.tenantId
        const branchIds = auth.tenantBranchIds
        const cur = auth.tenant.baseCurrencySymbol || 'ج.س'
        const now = new Date()
        const periodKey = toPeriodKey(now)
        const periodLabel = formatArabicPeriodLabel(periodKey)

        const baseSuggestions = [
            'ملخص وضع الشركة الآن',
            'توقعات السيولة لـ 90 يوم',
            'صافي الربح والسيولة',
            'أعلى العملاء مديونية',
            'النواقص والمخزون الحرج',
            'إقرار الضريبة والزكاة',
            'حالة العقود والفرص'
        ]

        // 0. PREDICTIVE CASHFLOW & MRP REORDER (SAP IBP)
        if (/(توقع|تنبؤ|مستقبل|90 يوم|runway|ibp|اعاده طلب|إعادة طلب|كفايه نقد)/.test(q)) {
            const [cashLines, arSales, pendingMilestones, lowProducts] = await Promise.all([
                prisma.journalLine.findMany({
                    where: {
                        tenantId,
                        entry: { tenantId, status: 'POSTED' },
                        account: { code: { in: ['1110', '1121', '1122', '1123', '1124', '1129'] } }
                    },
                    select: { debit: true, credit: true }
                }),
                prisma.sale.aggregate({
                    where: { branchId: { in: branchIds }, status: 'CREDIT', remainingAmount: { gt: 0 } },
                    _sum: { remainingAmount: true }
                }),
                prisma.projectMilestone.aggregate({
                    where: { status: { in: ['PENDING', 'DELIVERED', 'BILLED'] }, contract: { tenantId, status: 'ACTIVE' } },
                    _sum: { amount: true }
                }),
                prisma.product.findMany({
                    where: { branchId: { in: branchIds } },
                    select: { name: true, quantity: true, minStock: true },
                    orderBy: { quantity: 'asc' },
                    take: 8
                })
            ])
            const openingCash = Math.round(cashLines.reduce((s, l) => s + (l.debit - l.credit), 0))
            const arTotal = Math.round(arSales._sum.remainingAmount || 0)
            const psTotal = Math.round(pendingMilestones._sum.amount || 0)
            const criticalItems = lowProducts.filter(p => p.quantity <= p.minStock)

            return NextResponse.json({
                intent: 'FORECASTING_IBP',
                title: 'التخطيط التنبؤي للسيولة والمخزون (SAP IBP)',
                summary: `السيولة المتاحة حالياً ${fmt(openingCash)} ${cur} مع تدفقات متوقعة من الذمم المدينة (${fmt(arTotal)} ${cur}) ومستخلصات العقود (${fmt(psTotal)} ${cur}). يوجد ${criticalItems.length} صنف حرج يحتاج لإعادة تموين فورية عبر RFQ تلقائي.`,
                metrics: [
                    { label: 'السيولة الفورية (GL)', value: `${fmt(openingCash)} ${cur}`, tone: openingCash >= 0 ? 'emerald' : 'rose' },
                    { label: 'ذمم قابلة للتحصيل (AR)', value: `${fmt(arTotal)} ${cur}`, tone: 'blue' },
                    { label: 'مستخلصات عقود متوقعة', value: `${fmt(psTotal)} ${cur}`, tone: 'indigo' },
                    { label: 'أصناف حرجة (MRP)', value: String(criticalItems.length), tone: criticalItems.length > 0 ? 'amber' : 'emerald' }
                ],
                tableHeaders: ['الصنف', 'الرصيد الحالي', 'الحد الأدنى'],
                tableRows: lowProducts.slice(0, 5).map(p => ({
                    col1: p.name,
                    col2: String(p.quantity),
                    col3: String(p.minStock)
                })),
                actions: [
                    { label: 'فتح مركز التنبؤ والسيولة (IBP)', href: '/forecasting' },
                    { label: 'فتح مصفوفة عروض الأسعار (RFQ)', href: '/rfq' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 0b. CO-PA PROFITABILITY & ABC PARETO ANALYSIS
        if (/(abc|باريتو|co-pa|copa|هامش|ربحيه الاصناف|ربحية الأصناف|اكثر ربح|أكثر ربح|اربح صنف|أربح صنف)/.test(q)) {
            const topSalesItems = await prisma.saleItem.findMany({
                where: { sale: { branchId: { in: branchIds }, status: { not: 'QUOTATION' } } },
                select: {
                    productId: true,
                    quantity: true,
                    price: true,
                    product: { select: { name: true } }
                }
            })
            const revByProd = new Map<string, { rev: number; qty: number }>()
            let totalRev = 0
            for (const si of topSalesItems) {
                const name = si.product?.name || `صنف #${si.productId}`
                const r = Math.round((si.price || 0) * (si.quantity || 0))
                totalRev += r
                const prev = revByProd.get(name) || { rev: 0, qty: 0 }
                prev.rev += r
                prev.qty += si.quantity || 0
                revByProd.set(name, prev)
            }
            const top5 = Array.from(revByProd.entries())
                .sort((a, b) => b[1].rev - a[1].rev)
                .slice(0, 5)
            const top3Share =
                totalRev > 0
                    ? Math.round((top5.slice(0, 3).reduce((s, [, v]) => s + v.rev, 0) / totalRev) * 100)
                    : 0

            return NextResponse.json({
                intent: 'PROFITABILITY_COPA',
                title: 'تحليل الربحية وتصنيف ABC (SAP CO-PA)',
                summary: `أعلى 3 أصناف (فئة A) تستحوذ على ${top3Share}% من إجمالي مبيعات الأصناف البالغة ${fmt(totalRev)} ${cur}. يمكنك مراجعة الهوامش الصافية وكشف الأصناف منخفضة الهامش عبر مركز تحليل الربحية.`,
                metrics: [
                    { label: 'إجمالي مبيعات الأصناف', value: `${fmt(totalRev)} ${cur}`, tone: 'blue' },
                    { label: 'تركّز أعلى 3 أصناف', value: `${top3Share}%`, tone: 'emerald' },
                    { label: 'الأصناف النشطة بيعياً', value: String(revByProd.size), tone: 'indigo' },
                    { label: 'النجم الأعلى إيراداً', value: top5[0]?.[0]?.slice(0, 18) || '-', tone: 'amber' }
                ],
                tableHeaders: ['الصنف (فئة A)', 'الكمية المباعة', 'الإيراد'],
                tableRows: top5.map(([name, v]) => ({
                    col1: name,
                    col2: String(v.qty),
                    col3: `${fmt(v.rev)} ${cur}`
                })),
                actions: [
                    { label: 'فتح مركز تحليل الربحية (CO-PA)', href: '/profitability' },
                    { label: 'فتح التنبؤ والسيولة (IBP)', href: '/forecasting' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 1. CASH, BANKS & LIQUIDITY
        if (/(سيول|نقد|كاش|خزين|بنك|بنوك|تسويه|تسوية)/.test(q) && !/(ملخص|شامل|وضع الشركه)/.test(q)) {
            const [bankAccounts, glLines, unmatchedBank] = await Promise.all([
                prisma.glAccount.findMany({
                    where: { tenantId, code: { in: ['1110', '1121', '1122', '1123', '1124', '1129'] } },
                    select: { id: true, code: true, name: true },
                    orderBy: { code: 'asc' }
                }),
                prisma.journalLine.findMany({
                    where: {
                        tenantId,
                        entry: { tenantId, status: 'POSTED' },
                        account: { code: { in: ['1110', '1121', '1122', '1123', '1124', '1129'] } }
                    },
                    select: { accountId: true, debit: true, credit: true }
                }),
                prisma.bankStatementLine.count({ where: { tenantId, status: 'UNMATCHED' } })
            ])

            const balById = new Map<number, number>()
            for (const l of glLines) balById.set(l.accountId, (balById.get(l.accountId) || 0) + (l.debit - l.credit))

            let cashTotal = 0
            let banksTotal = 0
            const rows: AssistantTableRow[] = []
            for (const acc of bankAccounts) {
                const bal = Math.round(balById.get(acc.id) || 0)
                if (acc.code === '1110') cashTotal += bal
                else banksTotal += bal
                if (bal !== 0 || acc.code === '1110' || acc.code === '1121') {
                    rows.push({ col1: `${acc.code} — ${acc.name}`, col2: `${fmt(bal)} ${cur}`, col3: bal >= 0 ? 'موجب' : 'سحب/مكشوف' })
                }
            }
            const totalLiq = cashTotal + banksTotal

            return NextResponse.json({
                intent: 'LIQUIDITY',
                title: 'تقرير السيولة الفورية والخزينة والبنوك (SAP FI-BL)',
                summary: `إجمالي السيولة المتاحة حالياً في دفاتر الأستاذ يبلغ ${fmt(totalLiq)} ${cur} (${fmt(cashTotal)} نقداً بالخزائن + ${fmt(banksTotal)} في الحسابات البنكية). يوجد حالياً ${unmatchedBank} سطر غير مطابق في التسوية البنكية.`,
                metrics: [
                    { label: 'إجمالي النقد والبنوك', value: `${fmt(totalLiq)} ${cur}`, tone: totalLiq >= 0 ? 'emerald' : 'rose' },
                    { label: 'رصيد الصناديق (1110)', value: `${fmt(cashTotal)} ${cur}`, tone: 'blue' },
                    { label: 'أرصدة البنوك (112x)', value: `${fmt(banksTotal)} ${cur}`, tone: 'indigo' },
                    { label: 'فروقات تسوية معلقة', value: String(unmatchedBank), tone: unmatchedBank > 0 ? 'amber' : 'emerald' }
                ],
                tableHeaders: ['الحساب البنكي / الخزينة', 'الرصيد الدفتري', 'الحالة'],
                tableRows: rows,
                actions: [
                    { label: 'فتح التسوية البنكية (FI-BL)', href: '/reconciliation' },
                    { label: 'فتح الخزنة والبنوك', href: '/treasury' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 2. CUSTOMER DEBT & TOP DEBTORS
        if (/(ديون|مديون|عملاء|عميل|ذمم|اجل|متاخر)/.test(q)) {
            const creditSales = await prisma.sale.findMany({
                where: { branchId: { in: branchIds }, status: 'CREDIT', remainingAmount: { gt: 0 } },
                select: { customer: true, remainingAmount: true, createdAt: true }
            })
            const byCustomer = new Map<string, { total: number; count: number }>()
            let totalAr = 0
            for (const s of creditSales) {
                const name = s.customer || 'عميل غير محدد'
                const curr = byCustomer.get(name) || { total: 0, count: 0 }
                curr.total += s.remainingAmount
                curr.count += 1
                totalAr += s.remainingAmount
                byCustomer.set(name, curr)
            }
            const top5 = Array.from(byCustomer.entries())
                .sort((a, b) => b[1].total - a[1].total)
                .slice(0, 5)

            return NextResponse.json({
                intent: 'DEBTORS',
                title: 'تحليل ذمم العملاء والمديونيات المفتوحة (AR / Aging)',
                summary: `إجمالي المبالغ الآجلة المفتوحة على العملاء يبلغ ${fmt(totalAr)} ${cur} موزعة على ${creditSales.length} فاتورة آجلة لعدد ${byCustomer.size} عميل.`,
                metrics: [
                    { label: 'إجمالي الذمم الآجلة', value: `${fmt(totalAr)} ${cur}`, tone: 'amber' },
                    { label: 'فواتير آجلة مفتوحة', value: String(creditSales.length), tone: 'blue' },
                    { label: 'عدد العملاء المدينين', value: String(byCustomer.size), tone: 'indigo' },
                    { label: 'أكبر مديونية عميل', value: top5[0] ? `${fmt(top5[0][1].total)} ${cur}` : '0', tone: 'rose' }
                ],
                tableHeaders: ['العميل', 'الرصيد المتبقي', 'الفواتير'],
                tableRows: top5.map(([name, info]) => ({
                    col1: name,
                    col2: `${fmt(info.total)} ${cur}`,
                    col3: `${info.count} فاتورة`
                })),
                actions: [
                    { label: 'فتح أعمار الديون', href: '/aging' },
                    { label: 'حسابات العملاء وبواباتهم', href: '/customers' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 3. INVENTORY & LOW STOCK (MRP)
        if (/(مخزون|نواقص|نفاد|اصناف|صنف|بضاع|جرد|mrp)/.test(q)) {
            const products = await prisma.product.findMany({
                where: { branchId: { in: branchIds } },
                include: { branch: { select: { name: true } } },
                orderBy: { quantity: 'asc' }
            })
            const lowStock = products.filter(p => p.minStock > 0 && p.quantity <= p.minStock)
            const totalUnits = products.reduce((s, p) => s + p.quantity, 0)
            const retailValue = Math.round(products.reduce((s, p) => s + p.quantity * p.price, 0))

            return NextResponse.json({
                intent: 'INVENTORY',
                title: 'تقرير المخزون والنواقص الحرجة (SAP MM / MRP)',
                summary: `يضم المخزون حالياً ${products.length} صنفاً بإجمالي ${fmt(totalUnits)} وحدة وقيمة بيعية تقديرية ${fmt(retailValue)} ${cur}. يوجد ${lowStock.length} أصناف وصلت للحد الأدنى لإعادة الطلب.`,
                metrics: [
                    { label: 'إجمالي الأصناف (SKUs)', value: String(products.length), tone: 'blue' },
                    { label: 'القيمة البيعية للمخزون', value: `${fmt(retailValue)} ${cur}`, tone: 'emerald' },
                    { label: 'أصناف تحت الحد الأدنى', value: String(lowStock.length), tone: lowStock.length > 0 ? 'rose' : 'emerald' },
                    { label: 'إجمالي الوحدات بالمخازن', value: fmt(totalUnits), tone: 'indigo' }
                ],
                tableHeaders: ['الصنف والفرع', 'المتوفر حالياً', 'الحد الأدنى'],
                tableRows: (lowStock.length > 0 ? lowStock : products.slice(0, 5)).slice(0, 6).map(p => ({
                    col1: `${p.name} (${p.branch?.name || '-'})`,
                    col2: fmt(p.quantity),
                    col3: fmt(p.minStock)
                })),
                actions: [
                    { label: 'تخطيط إعادة الطلب (BI/MRP)', href: '/executive' },
                    { label: 'فتح أرصدة المخزون', href: '/inventory' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 4. TAX, VAT & ZAKAT
        if (/(ضريب|ضرائب|قيمه مضاف|vat|زكاه|زكات|zatca)/.test(q)) {
            const [sales, returns, purchases, maint, glLines] = await Promise.all([
                prisma.sale.aggregate({ where: { branchId: { in: branchIds }, status: { in: ['PAID', 'CREDIT'] } }, _sum: { total: true }, _count: { id: true } }),
                prisma.saleReturn.aggregate({ where: { branchId: { in: branchIds } }, _sum: { totalRefund: true } }),
                prisma.purchase.aggregate({ where: { branchId: { in: branchIds } }, _sum: { total: true }, _count: { id: true } }),
                prisma.maintenanceOrder.aggregate({ where: { tenantId, status: 'COMPLETED' }, _sum: { totalCost: true } }),
                prisma.journalLine.findMany({ where: { tenantId, entry: { tenantId, status: 'POSTED' } }, select: { debit: true, credit: true, account: { select: { code: true } } } })
            ])

            const netSales = Math.max(0, (sales._sum.total || 0) - (returns._sum.totalRefund || 0))
            const outputVat = Math.round(netSales - netSales / 1.15)
            const totalInputs = (purchases._sum.total || 0) + (maint._sum.totalCost || 0)
            const inputVat = Math.round(totalInputs - totalInputs / 1.15)
            const netVatDue = outputVat - inputVat

            let currAssets = 0
            let currLiab = 0
            for (const l of glLines) {
                if (l.account.code.startsWith('11')) currAssets += l.debit - l.credit
                if (l.account.code.startsWith('21')) currLiab += l.credit - l.debit
            }
            const zakatBase = Math.max(0, Math.round(currAssets - currLiab))
            const estZakat = Math.round(zakatBase * 0.025)

            return NextResponse.json({
                intent: 'TAX_ZAKAT',
                title: 'ملخص إقرار القيمة المضافة (VAT 15%) والزكاة الشرعية (2.5%)',
                summary: `باحتساب ضريبة 15% شاملة الأسعار: ضريبة المخرجات ${fmt(outputVat)} ${cur}، وضريبة المدخلات القابلة للخصم ${fmt(inputVat)} ${cur}، بصافي مستحق ${fmt(netVatDue)} ${cur}. الوعاء الزكوي التقديري ${fmt(zakatBase)} ${cur} وزكاته ${fmt(estZakat)} ${cur}.`,
                metrics: [
                    { label: 'ضريبة المخرجات (15%)', value: `${fmt(outputVat)} ${cur}`, tone: 'blue' },
                    { label: 'ضريبة المدخلات', value: `${fmt(inputVat)} ${cur}`, tone: 'emerald' },
                    { label: 'صافي VAT مستحق', value: `${fmt(netVatDue)} ${cur}`, tone: netVatDue >= 0 ? 'rose' : 'emerald' },
                    { label: 'تقدير الزكاة (2.5%)', value: `${fmt(estZakat)} ${cur}`, tone: 'indigo' }
                ],
                actions: [
                    { label: 'فتح مركز الضرائب والزكاة', href: '/tax' },
                    { label: 'ملف مجلس الإدارة (A4)', href: '/executive/boardroom' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 5. BUDGETS & VARIANCES (CO-OM)
        if (/(موازن|انحراف|منصرف|مصروف|تجاوز)/.test(q)) {
            const [budgets, periodLines] = await Promise.all([
                prisma.budgetItem.findMany({ where: { tenantId, periodKey }, orderBy: { accountCode: 'asc' } }),
                prisma.journalLine.findMany({
                    where: { tenantId, entry: { tenantId, status: 'POSTED', periodKey } },
                    select: { debit: true, credit: true, account: { select: { code: true } } }
                })
            ])
            const actMap = new Map<string, number>()
            for (const l of periodLines) actMap.set(l.account.code, (actMap.get(l.account.code) || 0) + (l.debit - l.credit))

            let overruns = 0
            const rows: AssistantTableRow[] = budgets.map(b => {
                const rawAct = actMap.get(b.accountCode) || 0
                const act = Math.round(b.budgetType === 'REVENUE' ? -rawAct : rawAct)
                const pct = b.plannedAmount > 0 ? Math.round((act / b.plannedAmount) * 100) : 0
                if (b.budgetType === 'EXPENSE' && pct > 100) overruns++
                return { col1: `${b.accountCode} — ${b.accountName}`, col2: `${fmt(act)} / ${fmt(b.plannedAmount)}`, col3: `${pct}%` }
            })

            return NextResponse.json({
                intent: 'BUDGETS',
                title: `تقرير الموازنات التقديرية والانحرافات (${periodLabel})`,
                summary: `يوجد ${budgets.length} بنود موازنة معتمدة لفترة ${periodKey}، رُصد تجاوز للسقف المعتمد في ${overruns} بند مصروفات.`,
                metrics: [
                    { label: 'فترة الموازنة', value: periodKey, tone: 'blue' },
                    { label: 'بنود الموازنة', value: String(budgets.length), tone: 'indigo' },
                    { label: 'تجاوزات السقف', value: String(overruns), tone: overruns > 0 ? 'rose' : 'emerald' }
                ],
                tableHeaders: ['بند الموازنة', 'الفعلي / المخطط', 'النسبة'],
                tableRows: rows.slice(0, 6),
                actions: [{ label: 'فتح الموازنات والانحرافات (CO-OM)', href: '/budgets' }],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 6. CONTRACTS (PS) & CRM / RFQ
        if (/(عقد|عقود|مشروع|مشاريع|مناقص|فرص|crm|rfq|عروض)/.test(q)) {
            const [contracts, openDeals, openRfqs] = await Promise.all([
                prisma.projectContract.findMany({ where: { tenantId, status: { not: 'CANCELLED' } }, orderBy: { contractNumber: 'desc' } }),
                prisma.crmLead.findMany({ where: { tenantId, stage: { notIn: ['WON', 'LOST'] } } }),
                prisma.supplierRfq.count({ where: { tenantId, status: 'OPEN' } })
            ])
            const psVal = Math.round(contracts.reduce((s, c) => s + c.contractValue, 0))
            const psCol = Math.round(contracts.reduce((s, c) => s + c.collectedAmount, 0))
            const crmVal = Math.round(openDeals.reduce((s, d) => s + d.expectedValue, 0))

            return NextResponse.json({
                intent: 'CONTRACTS_CRM',
                title: 'حالة عقود التوريد (SAP PS) وخط الفرص البيعية (CRM)',
                summary: `لديك ${contracts.length} عقود ومشاريع بإجمالي ${fmt(psVal)} ${cur} (محصّل ${fmt(psCol)} ${cur})، إضافة إلى ${openDeals.length} فرص بيعية مفتوحة بقيمة ${fmt(crmVal)} ${cur} و${openRfqs} عروض أسعار موردين مفتوحة.`,
                metrics: [
                    { label: 'محفظة العقود (PS)', value: `${fmt(psVal)} ${cur}`, tone: 'blue' },
                    { label: 'المحصّل من العقود', value: `${fmt(psCol)} ${cur}`, tone: 'emerald' },
                    { label: 'خط الفرص (CRM)', value: `${fmt(crmVal)} ${cur}`, tone: 'indigo' },
                    { label: 'طلبات RFQ مفتوحة', value: String(openRfqs), tone: 'amber' }
                ],
                tableHeaders: ['العقد / المشروع', 'القيمة', 'الإنجاز'],
                tableRows: contracts.slice(0, 5).map(c => ({
                    col1: `#PRJ-${String(c.contractNumber).padStart(4, '0')} — ${c.title}`,
                    col2: `${fmt(c.contractValue)} ${cur}`,
                    col3: `${c.progressPct}%`
                })),
                actions: [
                    { label: 'فتح العقود والمشاريع (PS)', href: '/projects' },
                    { label: 'فتح الفرص البيعية (CRM)', href: '/crm' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 7. DOCUMENTS & LICENSES (DMS)
        if (/(مستند|رخص|تراخيص|وثيق|انتهاء|dms|صلاحيه)/.test(q)) {
            const docs = await prisma.companyDocument.findMany({ where: { tenantId, status: 'ACTIVE' }, orderBy: { expiryDate: 'asc' } })
            const nowMs = now.getTime()
            const withDays = docs.map(d => ({
                ...d,
                daysLeft: d.expiryDate ? Math.ceil((new Date(d.expiryDate).getTime() - nowMs) / 86400000) : null
            }))
            const soonOrExp = withDays.filter(d => d.daysLeft != null && d.daysLeft <= 30)

            return NextResponse.json({
                intent: 'DMS',
                title: 'حالة أرشيف المستندات والتراخيص الرسمية (Enterprise DMS)',
                summary: `يوجد ${docs.length} وثائق رسمية نشطة في الأرشيف، منها ${soonOrExp.length} وثيقة منتهية أو تنتهي خلال 30 يوماً وتحتاج للتجديد.`,
                metrics: [
                    { label: 'إجمالي الوثائق النشطة', value: String(docs.length), tone: 'blue' },
                    { label: 'تحتاج تجديد (≤30 يوم)', value: String(soonOrExp.length), tone: soonOrExp.length > 0 ? 'amber' : 'emerald' }
                ],
                tableHeaders: ['الوثيقة / الترخيص', 'تاريخ الانتهاء', 'المتبقي'],
                tableRows: withDays.slice(0, 5).map(d => ({
                    col1: `#DOC-${String(d.docNumber).padStart(4, '0')} — ${d.title}`,
                    col2: d.expiryDate ? new Date(d.expiryDate).toISOString().slice(0, 10) : 'دائم',
                    col3: d.daysLeft == null ? 'دائم' : d.daysLeft < 0 ? `منتهي (${Math.abs(d.daysLeft)} ي)` : `${d.daysLeft} يوم`
                })),
                actions: [{ label: 'فتح أرشيف المستندات (DMS)', href: '/documents' }],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 8. MANUFACTURING (PP), QUALITY (QM), ASSETS (FI-AA) & MAINTENANCE (PM)
        if (/(تصنيع|انتاج|جود|اصول|اهلاك|صيان|الات|معدات|pp|qm|pm)/.test(q)) {
            const [prodOrders, qcRows, assets, pmOrders] = await Promise.all([
                prisma.productionOrder.findMany({ where: { tenantId } }),
                prisma.qualityInspection.findMany({ where: { tenantId } }),
                prisma.fixedAsset.aggregate({ where: { tenantId, status: { not: 'DISPOSED' } }, _count: { id: true }, _sum: { netBookValue: true } }),
                prisma.maintenanceOrder.findMany({ where: { tenantId } })
            ])
            const pmCost = Math.round(pmOrders.filter(m => m.status === 'COMPLETED').reduce((s, m) => s + m.totalCost, 0))
            const finalizedQc = qcRows.filter(x => x.decision !== 'PENDING')
            const qcPassRate = finalizedQc.length > 0
                ? Math.round((finalizedQc.filter(x => x.decision === 'PASSED' || x.decision === 'CONDITIONAL').length / finalizedQc.length) * 100)
                : 100

            return NextResponse.json({
                intent: 'INDUSTRIAL',
                title: 'ملخص التشغيل الصناعي والأصول والجودة والصيانة (PP / QM / FI-AA / PM)',
                summary: `أُنجز ${prodOrders.filter(p => p.status === 'COMPLETED').length} من ${prodOrders.length} أمر إنتاج بمعدل قبول جودة ${qcPassRate}%. صافي قيمة الأصول الثابتة ${fmt(assets._sum.netBookValue)} ${cur} وتكلفة الصيانة المرحّلة (5245) تبلغ ${fmt(pmCost)} ${cur}.`,
                metrics: [
                    { label: 'أوامر الإنتاج المكتملة', value: `${prodOrders.filter(p => p.status === 'COMPLETED').length} / ${prodOrders.length}`, tone: 'blue' },
                    { label: 'معدل قبول الجودة (QM)', value: `${qcPassRate}%`, tone: 'emerald' },
                    { label: 'صافي الأصول الثابتة', value: `${fmt(assets._sum.netBookValue)} ${cur}`, tone: 'indigo' },
                    { label: 'تكلفة الصيانة (5245)', value: `${fmt(pmCost)} ${cur}`, tone: 'amber' }
                ],
                actions: [
                    { label: 'فتح الجودة والصيانة (QM/PM)', href: '/operations' },
                    { label: 'فتح الأصول الثابتة (FI-AA)', href: '/assets' }
                ],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 9. HR & PAYROLL (HCM)
        if (/(موظف|رواتب|مرتب|سلف|قروض|اجاز|موارد بشريه|hcm)/.test(q)) {
            const [employees, loans, pendingLeaves] = await Promise.all([
                prisma.employee.findMany({ where: { branchId: { in: branchIds }, isActive: true }, select: { name: true, jobTitle: true, monthlySalaryUSD: true, monthlySalary: true } }),
                prisma.employeeLoan.aggregate({ where: { tenantId, status: 'ACTIVE' }, _sum: { remainingAmount: true }, _count: { id: true } }),
                prisma.employeeLeave.count({ where: { tenantId, status: 'PENDING' } })
            ])
            const totalUsd = Math.round(employees.reduce((s, e) => s + (e.monthlySalaryUSD || 0), 0))

            return NextResponse.json({
                intent: 'HCM',
                title: 'ملخص الموارد البشرية والرواتب والسلف (SAP HCM)',
                summary: `يعمل حالياً ${employees.length} موظفاً نشطاً بكتلة رواتب شهرية ${fmt(totalUsd)} دولار، ورصيد سلف وقروض قائمة ${fmt(loans._sum.remainingAmount)} ${cur} (${loans._count.id} قرض) و${pendingLeaves} طلب إجازة معلق.`,
                metrics: [
                    { label: 'الموظفون النشطون', value: String(employees.length), tone: 'blue' },
                    { label: 'الرواتب الشهرية (USD)', value: `$${fmt(totalUsd)}`, tone: 'indigo' },
                    { label: 'السلف القائمة (1170)', value: `${fmt(loans._sum.remainingAmount)} ${cur}`, tone: 'amber' },
                    { label: 'إجازات بانتظار القرار', value: String(pendingLeaves), tone: pendingLeaves > 0 ? 'rose' : 'emerald' }
                ],
                actions: [{ label: 'فتح الموارد البشرية والرواتب', href: '/employees' }],
                suggestions: baseSuggestions,
                generatedAt: now.toISOString()
            } satisfies AssistantResponsePayload)
        }

        // 10. DEFAULT / EXECUTIVE BRIEFING & PROFITABILITY (Handles "ملخص", "ربح", "وضع الشركة", and general questions)
        const [glLines, contractsAgg, lowStockRows, pendingDocs] = await Promise.all([
            prisma.journalLine.findMany({
                where: { tenantId, entry: { tenantId, status: 'POSTED' } },
                select: { debit: true, credit: true, account: { select: { code: true, type: true } } }
            }),
            prisma.projectContract.aggregate({ where: { tenantId, status: { not: 'CANCELLED' } }, _sum: { contractValue: true, collectedAmount: true }, _count: { id: true } }),
            prisma.product.findMany({ where: { branchId: { in: branchIds }, minStock: { gt: 0 } }, select: { quantity: true, minStock: true } }),
            prisma.companyDocument.count({ where: { tenantId, status: 'ACTIVE', expiryDate: { lte: new Date(now.getTime() + 30 * 86400000) } } })
        ])

        let totalDebit = 0
        let totalCredit = 0
        let revenue = 0
        let cogs = 0
        let expenses = 0
        let cashAndBanks = 0
        let receivables = 0
        let totalAssets = 0

        for (const l of glLines) {
            totalDebit += l.debit
            totalCredit += l.credit
            const netD = l.debit - l.credit
            const netC = l.credit - l.debit
            if (l.account.type === 'ASSET') totalAssets += netD
            if (l.account.type === 'REVENUE') revenue += netC
            if (l.account.type === 'EXPENSE') {
                expenses += netD
                if (l.account.code === '5100') cogs += netD
            }
            if (l.account.code === '1110' || l.account.code.startsWith('112')) cashAndBanks += netD
            if (l.account.code === '1140') receivables += netD
        }

        const netProfit = Math.round(revenue - expenses)
        const netMarginPct = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0
        const grossProfit = Math.round(revenue - cogs)
        const isBalanced = Math.abs(totalDebit - totalCredit) <= 1
        const lowCount = lowStockRows.filter(p => p.quantity <= p.minStock).length

        return NextResponse.json({
            intent: 'EXECUTIVE_SUMMARY',
            title: `الموجز التنفيذي الشامل — ${auth.tenant.name} (${periodLabel})`,
            summary: `ميزان المراجعة ${isBalanced ? 'متوازن 100%' : 'يحتاج مراجعة'} بإجمالي حركة ${fmt(totalDebit)} ${cur}. بلغت الإيرادات ${fmt(revenue)} ${cur} وصافي الربح ${fmt(netProfit)} ${cur} (هامش ${netMarginPct}%) مع سيولة متاحة ${fmt(cashAndBanks)} ${cur} ومحفظة عقود ${fmt(contractsAgg._sum.contractValue)} ${cur}.`,
            metrics: [
                { label: 'صافي الربح (FI)', value: `${fmt(netProfit)} ${cur} (${netMarginPct}%)`, tone: netProfit >= 0 ? 'emerald' : 'rose' },
                { label: 'النقد والبنوك (السيولة)', value: `${fmt(cashAndBanks)} ${cur}`, tone: cashAndBanks >= 0 ? 'blue' : 'rose' },
                { label: 'إجمالي الأصول', value: `${fmt(totalAssets)} ${cur}`, tone: 'indigo' },
                { label: 'محفظة العقود (PS)', value: `${fmt(contractsAgg._sum.contractValue)} ${cur}`, tone: 'slate' }
            ],
            tableHeaders: ['المؤشر التنفيذي', 'القيمة الحية', 'التقييم'],
            tableRows: [
                { col1: 'إجمالي الإيرادات ومجمل الربح', col2: `${fmt(revenue)} / ${fmt(grossProfit)}`, col3: 'دفتر الأستاذ' },
                { col1: 'ذمم العملاء المدينة (1140)', col2: `${fmt(receivables)} ${cur}`, col3: 'متابعة تحصيل' },
                { col1: 'نواقص المخزون (MRP)', col2: `${lowCount} أصناف`, col3: lowCount > 0 ? 'يتطلب طلب شراء' : 'آمن ✓' },
                { col1: 'تراخيص تنتهي ≤30 يوماً (DMS)', col2: `${pendingDocs} وثيقة`, col3: pendingDocs > 0 ? 'يتطلب تجديد' : 'سارية ✓' }
            ],
            actions: [
                { label: 'فتح ملف مجلس الإدارة (A4)', href: '/executive/boardroom' },
                { label: 'فتح رادار الـ 12 منظومة', href: '/integrations' }
            ],
            suggestions: baseSuggestions,
            generatedAt: now.toISOString()
        } satisfies AssistantResponsePayload)
    } catch (error) {
        console.error('POST /api/assistant/query error:', error)
        return NextResponse.json({ error: 'تعذر معالجة الاستعلام التنفيذي' }, { status: 500 })
    }
}
