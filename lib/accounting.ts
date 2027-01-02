import { prisma } from '@/lib/prisma'
import { computeProductLandedCost } from '@/lib/costing'

export interface GlAccountSeed {
    code: string
    name: string
    nameEn: string
    type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE'
    subType: string
    normalSide: 'DEBIT' | 'CREDIT'
    parentCode: string
    bankKey?: string
    description?: string
}

export const DEFAULT_CHART_OF_ACCOUNTS: GlAccountSeed[] = [
    // 1000 — الأصول (Assets)
    { code: '1110', name: 'الصندوق والخزينة النقدية', nameEn: 'Cash on Hand', type: 'ASSET', subType: 'CASH', normalSide: 'DEBIT', parentCode: '1100', description: 'النقد المتوفر في خزائن الفروع' },
    { code: '1121', name: 'بنك الفرع 1', nameEn: 'Branch 1 Bank Account', type: 'ASSET', subType: 'BANK', normalSide: 'DEBIT', parentCode: '1120', bankKey: 'BANK_MAIN', description: 'الحساب البنكي للفرع الأول / الرئيسي' },
    { code: '1122', name: 'بنك الفرع 2', nameEn: 'Branch 2 Bank Account', type: 'ASSET', subType: 'BANK', normalSide: 'DEBIT', parentCode: '1120', bankKey: 'BANK_2', description: 'الحساب البنكي للفرع الثاني' },
    { code: '1123', name: 'بنك الفرع 3', nameEn: 'Branch 3 Bank Account', type: 'ASSET', subType: 'BANK', normalSide: 'DEBIT', parentCode: '1120', bankKey: 'BANK_3', description: 'الحساب البنكي للفرع الثالث' },
    { code: '1124', name: 'بنك المدير', nameEn: 'Management Bank Account', type: 'ASSET', subType: 'BANK', normalSide: 'DEBIT', parentCode: '1120', bankKey: 'BANK_MANAGER', description: 'الحساب البنكي للإدارة العليا' },
    { code: '1129', name: 'البنك الاحتياطي', nameEn: 'Reserve & Other Bank Accounts', type: 'ASSET', subType: 'BANK', normalSide: 'DEBIT', parentCode: '1120', bankKey: 'BANK_RESERVE', description: 'الحساب البنكي الاحتياطي وتحويلات بنكية أخرى' },
    { code: '1130', name: 'أوراق قبض وشيكات تحت التحصيل', nameEn: 'Cheques Receivable', type: 'ASSET', subType: 'RECEIVABLE', normalSide: 'DEBIT', parentCode: '1100', description: 'الشيكات الواردة من العملاء قبل التحصيل' },
    { code: '1140', name: 'ذمم العملاء المدينة', nameEn: 'Accounts Receivable', type: 'ASSET', subType: 'RECEIVABLE', normalSide: 'DEBIT', parentCode: '1100', description: 'المبالغ الآجلة المستحقة على العملاء' },
    { code: '1150', name: 'المخزون والبضاعة', nameEn: 'Merchandise Inventory', type: 'ASSET', subType: 'INVENTORY', normalSide: 'DEBIT', parentCode: '1100', description: 'رصيد البضاعة والمخزون بالمستودعات' },
    { code: '1160', name: 'دفعات مقدمة للموردين والمصانع', nameEn: 'Supplier Advances', type: 'ASSET', subType: 'PREPAYMENT', normalSide: 'DEBIT', parentCode: '1100', description: 'الأرصدة المودعة مقدماً لدى الموردين والمصانع' },
    { code: '1170', name: 'سلف وقروض الموظفين', nameEn: 'Employee Loans Receivable', type: 'ASSET', subType: 'RECEIVABLE', normalSide: 'DEBIT', parentCode: '1100', description: 'القروض المجدولة طويلة الأجل الممنوحة للموظفين' },
    { code: '1210', name: 'الأصول الثابتة والآلات والمعدات', nameEn: 'Fixed Assets & Equipment', type: 'ASSET', subType: 'FIXED_ASSET', normalSide: 'DEBIT', parentCode: '1200', description: 'الآلات وخطوط الإنتاج والشاحنات والمباني والمعدات' },
    { code: '1290', name: 'مجمع إهلاك الأصول الثابتة', nameEn: 'Accumulated Depreciation', type: 'ASSET', subType: 'CONTRA_ASSET', normalSide: 'CREDIT', parentCode: '1200', description: 'حساب مقابل يخفض القيمة الدفترية للأصول الثابتة' },

    // 2000 — الالتزامات (Liabilities)
    { code: '2110', name: 'ذمم الموردين الدائنة', nameEn: 'Accounts Payable', type: 'LIABILITY', subType: 'PAYABLE', normalSide: 'CREDIT', parentCode: '2100', description: 'فواتير المشتريات الآجلة المستحقة للموردين' },
    { code: '2120', name: 'ودائع وأرصدة العملاء المقدمة', nameEn: 'Customer Advances', type: 'LIABILITY', subType: 'CUSTOMER_ADVANCE', normalSide: 'CREDIT', parentCode: '2100', description: 'إيداعات العملاء المسبقة وفوائض السداد' },
    { code: '2130', name: 'أوراق دفع وشيكات صادرة', nameEn: 'Cheques Payable', type: 'LIABILITY', subType: 'PAYABLE', normalSide: 'CREDIT', parentCode: '2100', description: 'الشيكات الصادرة للموردين والمستفيدين' },
    { code: '2140', name: 'مرتبات ومستحقات موظفين', nameEn: 'Accrued Payroll', type: 'LIABILITY', subType: 'PAYABLE', normalSide: 'CREDIT', parentCode: '2100', description: 'المستحقات المتأخرة للموظفين' },

    // 3000 — حقوق الملكية (Equity)
    { code: '3100', name: 'رأس المال والأرصدة الافتتاحية', nameEn: 'Owners Equity', type: 'EQUITY', subType: 'EQUITY', normalSide: 'CREDIT', parentCode: '3000', description: 'رأس المال المدفوع والأرصدة الافتتاحية' },
    { code: '3200', name: 'الأرباح المحتجزة', nameEn: 'Retained Earnings', type: 'EQUITY', subType: 'EQUITY', normalSide: 'CREDIT', parentCode: '3000', description: 'صافي الأرباح المرحلة من الفترات السابقة' },

    // 4000 — الإيرادات (Revenue)
    { code: '4100', name: 'إيرادات المبيعات', nameEn: 'Sales Revenue', type: 'REVENUE', subType: 'SALES_REVENUE', normalSide: 'CREDIT', parentCode: '4000', description: 'صافي إيرادات فواتير البيع المعتمدة' },
    { code: '4110', name: 'مرتجعات ومسموحات المبيعات', nameEn: 'Sales Returns', type: 'REVENUE', subType: 'SALES_RETURN', normalSide: 'DEBIT', parentCode: '4000', description: 'حساب مقابل يخفض إيراد المبيعات عند الإرجاع' },
    { code: '4200', name: 'إيرادات أخرى وإسكراب', nameEn: 'Other & Scrap Revenue', type: 'REVENUE', subType: 'OTHER_REVENUE', normalSide: 'CREDIT', parentCode: '4000', description: 'إيرادات ثانوية وعوائد الإسكراب والتالف' },
    { code: '4300', name: 'أرباح فروقات أسعار الصرف المحققة', nameEn: 'Realized FX Gain', type: 'REVENUE', subType: 'FX_DIFF', normalSide: 'CREDIT', parentCode: '4000', description: 'فروقات الصرف الإيجابية المحققة عند التحصيل' },

    // 5000 — التكاليف والمصروفات (Costs & Expenses)
    { code: '5100', name: 'تكلفة البضاعة المباعة (COGS)', nameEn: 'Cost of Goods Sold', type: 'EXPENSE', subType: 'COGS', normalSide: 'DEBIT', parentCode: '5100', description: 'التكلفة الفعلية الواصلة للبضاعة المباعة' },
    { code: '5210', name: 'المرتبات والأجور', nameEn: 'Salaries & Wages', type: 'EXPENSE', subType: 'PAYROLL', normalSide: 'DEBIT', parentCode: '5200', description: 'مرتبات الموظفين الشهرية والبدلات' },
    { code: '5220', name: 'العتالة والترحيل واللوجستيات', nameEn: 'Freight & Logistics', type: 'EXPENSE', subType: 'LOGISTICS', normalSide: 'DEBIT', parentCode: '5200', description: 'تكاليف ترحيل العربات والوقود والميزان والتحويل الداخلي' },
    { code: '5230', name: 'النثريات والحوافز والأوفرتايم', nameEn: 'Allowances & Overtime', type: 'EXPENSE', subType: 'OPERATING_EXPENSE', normalSide: 'DEBIT', parentCode: '5200', description: 'النثريات اليومية وحوافز السائقين والموظفين' },
    { code: '5240', name: 'مصروفات تشغيلية وإدارية', nameEn: 'Operating & Admin Expenses', type: 'EXPENSE', subType: 'OPERATING_EXPENSE', normalSide: 'DEBIT', parentCode: '5200', description: 'الإيجارات والكهرباء والصيانة والمصروفات العامة' },
    { code: '5245', name: 'مصروفات صيانة الآلات والمعدات', nameEn: 'Maintenance & Repairs Expense', type: 'EXPENSE', subType: 'MAINTENANCE', normalSide: 'DEBIT', parentCode: '5200', description: 'قطع الغيار وأجور الصيانة الوقائية والتصحيحية للأصول والمصنع' },
    { code: '5250', name: 'خسائر فروقات الصرف والعجز', nameEn: 'FX Loss & Variances', type: 'EXPENSE', subType: 'FX_DIFF', normalSide: 'DEBIT', parentCode: '5200', description: 'فروقات العملة وفروقات جرد الخزينة' },
    { code: '5260', name: 'مصروف إهلاك الأصول الثابتة', nameEn: 'Depreciation Expense', type: 'EXPENSE', subType: 'DEPRECIATION', normalSide: 'DEBIT', parentCode: '5200', description: 'قسط الإهلاك الشهري للآلات والشاحنات والمعدات' },
    { code: '5290', name: 'مصروفات أخرى', nameEn: 'Other Expenses', type: 'EXPENSE', subType: 'OPERATING_EXPENSE', normalSide: 'DEBIT', parentCode: '5200', description: 'مصروفات متنوعة غير مصنفة' }
]

const ARABIC_MONTHS = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
]

export function toPeriodKey(input?: Date | string | null): string {
    const d = input ? new Date(input) : new Date()
    if (isNaN(d.getTime())) {
        const now = new Date(Date.now() + 2 * 60 * 60 * 1000)
        return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    }
    const sudan = new Date(d.getTime() + 2 * 60 * 60 * 1000)
    return `${sudan.getUTCFullYear()}-${String(sudan.getUTCMonth() + 1).padStart(2, '0')}`
}

export function formatArabicPeriodLabel(periodKey: string): string {
    const [yStr, mStr] = String(periodKey || '').split('-')
    const m = parseInt(mStr, 10)
    if (!yStr || isNaN(m) || m < 1 || m > 12) return periodKey
    return `${ARABIC_MONTHS[m - 1]} ${yStr}`
}

export function resolveBankAccountCode(bankName?: string | null): string {
    const s = String(bankName || '').trim().toLowerCase()
    if (!s) return '1121'
    // 1. Prioritize explicit company/branch account names (generic multi-tenant & custom)
    if (/المدير|إدارة|ادارة|manager/.test(s)) return '1124'
    if (/الاحتياطي|احتياطي|reserve/.test(s)) return '1129'
    if (/الفرع\s*1|فرع\s*1|رئيسي|main|branch\s*1/.test(s)) return '1121'
    if (/الفرع\s*2|فرع\s*2|ثاني|branch\s*2/.test(s)) return '1122'
    if (/الفرع\s*3|فرع\s*3|ثالث|branch\s*3/.test(s)) return '1123'
    // 2. Fallback to commercial bank names when no explicit company account prefix is present
    if (/بنكك|الخرطوم|khartoum/.test(s)) return '1121'
    if (/فيصل|فوري|faisal|fawry/.test(s)) return '1122'
    if (/أوكاش|ام درمان|أم درمان|ocash/.test(s)) return '1123'
    return '1129'
}

export async function resolveTenantBankAccountCode(tenantId: number, bankName?: string | null): Promise<string> {
    const raw = String(bankName || '').trim()
    if (raw) {
        // Support combined labels like "بنك الفرع 2 — عبر بنك الخرطوم (بنكك)"
        const primarySegment = raw.split(/\s*[—|–]\s*/)[0]?.trim() || raw
        const candidates = primarySegment !== raw ? [primarySegment, raw] : [raw]

        for (const candidate of candidates) {
            const exact = await prisma.glAccount.findFirst({
                where: {
                    tenantId,
                    isActive: true,
                    OR: [{ subType: 'BANK' }, { code: { startsWith: '112' } }],
                    name: { equals: candidate, mode: 'insensitive' }
                },
                select: { code: true }
            })
            if (exact?.code) return exact.code
        }

        // Match against this tenant's real Branch list (in creation order: Branch 1 -> 1121, Branch 2 -> 1122, Branch 3 -> 1123, Branch 4+ -> BRANCH_<id>)
        const branches = await prisma.branch.findMany({
            where: { tenantId },
            orderBy: { id: 'asc' },
            select: { id: true, name: true }
        })
        const normPrimary = primarySegment.toLowerCase()
        const matchedIdx = branches.findIndex(br => {
            const bName = br.name.trim().toLowerCase()
            const withPrefix = bName.startsWith('بنك') ? bName : `بنك ${bName}`
            return normPrimary === bName || normPrimary === withPrefix
        })
        if (matchedIdx >= 0) {
            const matchedBranch = branches[matchedIdx]
            const branchGl = await prisma.glAccount.findFirst({
                where: { tenantId, bankKey: `BRANCH_${matchedBranch.id}`, isActive: true },
                select: { code: true }
            })
            if (branchGl?.code) return branchGl.code
            if (matchedIdx === 0) return '1121'
            if (matchedIdx === 1) return '1122'
            if (matchedIdx === 2) return '1123'
        }

        return resolveBankAccountCode(primarySegment)
    }
    return '1121'
}

export function resolveExpenseAccountCode(category?: string | null, employeeId?: number | null): string {
    const c = String(category || '').trim()
    if (c === 'سداد موردين') return '1160'
    if (c === 'النثريات' || /نثريات|حوافز|أوفرتايم|اوفر تايم/.test(c)) return '5230'
    if (employeeId != null || /رواتب|مرتبات|سلفة|سلف|أجور/.test(c)) return '5210'
    if (/عتالة|ترحيل|وقود|ميزان|لوجست|إذن دخول|اذن دخول/.test(c)) return '5220'
    if (/تشغيل|إيجار|ايجار|كهرباء|ماء|صيانة|إدار|ادار/.test(c)) return '5240'
    if (/فرق صرف|عجز|خسائر/.test(c)) return '5250'
    return '5290'
}

const seededTenants = new Set<number>()

export async function ensureChartOfAccounts(tenantId: number) {
    if (!seededTenants.has(tenantId)) {
        const existing = await prisma.glAccount.findMany({
            where: { tenantId },
            select: { code: true }
        })
        const existingSet = new Set(existing.map(a => a.code))
        const missing = DEFAULT_CHART_OF_ACCOUNTS.filter(a => !existingSet.has(a.code))
        if (missing.length > 0) {
            await prisma.glAccount.createMany({
                data: missing.map(a => ({
                    tenantId,
                    code: a.code,
                    name: a.name,
                    nameEn: a.nameEn,
                    type: a.type,
                    subType: a.subType,
                    normalSide: a.normalSide,
                    parentCode: a.parentCode,
                    bankKey: a.bankKey || null,
                    isSystem: true,
                    isActive: true,
                    description: a.description || null
                })),
                skipDuplicates: true
            })
        }
        seededTenants.add(tenantId)
    }

    const all = await prisma.glAccount.findMany({
        where: { tenantId },
        orderBy: { code: 'asc' }
    })
    const byCode = new Map<string, (typeof all)[number]>()
    for (const acc of all) byCode.set(acc.code, acc)
    return byCode
}

export async function checkFiscalPeriodLocked(tenantId: number, date?: Date | string | null) {
    const periodKey = toPeriodKey(date)
    try {
        const period = await prisma.fiscalPeriod.findUnique({
            where: { tenantId_periodKey: { tenantId, periodKey } }
        })
        if (period && period.status === 'CLOSED') {
            return {
                locked: true,
                periodKey,
                label: period.label || formatArabicPeriodLabel(periodKey),
                closedByName: period.closedByName || 'المدير',
                error: `الفترة المحاسبية (${period.label || formatArabicPeriodLabel(periodKey)}) مقفلة محاسبياً ولا يُسمح بالتسجيل فيها.`
            }
        }
        return {
            locked: false,
            periodKey,
            label: period?.label || formatArabicPeriodLabel(periodKey),
            closedByName: null,
            error: null
        }
    } catch {
        return { locked: false, periodKey, label: formatArabicPeriodLabel(periodKey), closedByName: null, error: null }
    }
}

export interface JournalLineInput {
    accountCode: string
    debit?: number
    credit?: number
    currency?: string
    amountForeign?: number | null
    exchangeRate?: number
    memo?: string | null
    costCenter?: string | null
    partyType?: 'CUSTOMER' | 'SUPPLIER' | 'EMPLOYEE' | 'BANK' | null
    partyId?: number | null
    partyName?: string | null
    branchId?: number
}

export interface CreateJournalEntryInput {
    tenantId: number
    entryDate?: Date | string | null
    sourceType:
        | 'MANUAL'
        | 'SALE'
        | 'SALE_PAYMENT'
        | 'SALE_RETURN'
        | 'PURCHASE'
        | 'EXPENSE'
        | 'CUSTOMER_DEPOSIT'
        | 'SUPPLIER_DEPOSIT'
        | 'EMPLOYEE_LOAN'
        | 'EMPLOYEE_LOAN_REPAYMENT'
        | 'PRODUCTION_ORDER'
        | 'FIXED_ASSET_ACQUISITION'
        | 'ASSET_DEPRECIATION'
        | 'FIXED_ASSET_DISPOSAL'
        | 'MAINTENANCE_ORDER'
        | 'BANK_RECONCILIATION'
        | 'OPENING_BALANCE'
        | 'YEAR_END_CLOSE'
        | 'FX_REVALUATION'
        | 'SALES_COMMISSION'
        | 'REVERSAL'
    sourceId?: number | null
    sourceRef?: string | null
    description: string
    currency?: string
    exchangeRate?: number
    branchId: number
    createdById?: number | null
    createdByName?: string | null
    lines: JournalLineInput[]
    skipPeriodCheck?: boolean
    upsert?: boolean
    reversalOfId?: number | null
}

function round2(n: number): number {
    return Math.round((Number(n) || 0) * 100) / 100
}

export async function createBalancedJournalEntry(input: CreateJournalEntryInput) {
    const { tenantId } = input
    const entryDate = input.entryDate ? new Date(input.entryDate) : new Date()
    const periodKey = toPeriodKey(entryDate)

    if (!input.skipPeriodCheck) {
        const lock = await checkFiscalPeriodLocked(tenantId, entryDate)
        if (lock.locked) throw new Error(lock.error || 'الفترة المحاسبية مقفلة')
    }

    const cleanLines = input.lines
        .map(l => ({
            ...l,
            debit: round2(Math.max(0, Number(l.debit || 0))),
            credit: round2(Math.max(0, Number(l.credit || 0)))
        }))
        .filter(l => l.debit > 0.005 || l.credit > 0.005)

    if (cleanLines.length < 2) return null

    const totalDebit = round2(cleanLines.reduce((s, l) => s + l.debit, 0))
    const totalCredit = round2(cleanLines.reduce((s, l) => s + l.credit, 0))
    if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 1.5) {
        throw new Error(`قيد غير متوازن (مدين ${totalDebit} مقابل دائن ${totalCredit})`)
    }
    if (totalDebit !== totalCredit) {
        const diff = round2(totalDebit - totalCredit)
        const lastCreditIdx = cleanLines.findIndex(l => l.credit > 0)
        if (lastCreditIdx >= 0 && cleanLines[lastCreditIdx].credit + diff > 0) {
            cleanLines[lastCreditIdx].credit = round2(cleanLines[lastCreditIdx].credit + diff)
        }
    }

    const accountMap = await ensureChartOfAccounts(tenantId)
    const resolvedLines = cleanLines.map(l => {
        const acc = accountMap.get(l.accountCode) || accountMap.get('5290')
        if (!acc) throw new Error(`الحساب ${l.accountCode} غير موجود في شجرة الحسابات`)
        return {
            tenantId,
            accountId: acc.id,
            debit: l.debit,
            credit: l.credit,
            currency: l.currency || input.currency || 'SDG',
            amountForeign: l.amountForeign ?? null,
            exchangeRate: l.exchangeRate || input.exchangeRate || 1,
            memo: l.memo || null,
            costCenter: l.costCenter || null,
            partyType: l.partyType || null,
            partyId: l.partyId ?? null,
            partyName: l.partyName || null,
            branchId: l.branchId || input.branchId
        }
    })

    const finalDebit = round2(resolvedLines.reduce((s, l) => s + l.debit, 0))
    const finalCredit = round2(resolvedLines.reduce((s, l) => s + l.credit, 0))

    return prisma.$transaction(async tx => {
        await tx.fiscalPeriod.upsert({
            where: { tenantId_periodKey: { tenantId, periodKey } },
            create: { tenantId, periodKey, label: formatArabicPeriodLabel(periodKey), status: 'OPEN' },
            update: {}
        })

        if (input.sourceId != null) {
            const existing = await tx.journalEntry.findUnique({
                where: {
                    tenantId_sourceType_sourceId: {
                        tenantId,
                        sourceType: input.sourceType,
                        sourceId: input.sourceId
                    }
                }
            })
            if (existing) {
                if (!input.upsert) return existing
                await tx.journalLine.deleteMany({ where: { entryId: existing.id } })
                return tx.journalEntry.update({
                    where: { id: existing.id },
                    data: {
                        entryDate,
                        periodKey,
                        description: input.description,
                        sourceRef: input.sourceRef || existing.sourceRef,
                        totalDebit: finalDebit,
                        totalCredit: finalCredit,
                        lines: { create: resolvedLines }
                    },
                    include: { lines: { include: { account: true } } }
                })
            }
        }

        const maxNum = await tx.journalEntry.aggregate({
            where: { tenantId },
            _max: { entryNumber: true }
        })
        const nextEntryNumber = (maxNum._max.entryNumber || 0) + 1

        return tx.journalEntry.create({
            data: {
                tenantId,
                entryNumber: nextEntryNumber,
                entryDate,
                periodKey,
                status: 'POSTED',
                sourceType: input.sourceType,
                sourceId: input.sourceId ?? null,
                sourceRef: input.sourceRef || null,
                description: input.description,
                currency: input.currency || 'SDG',
                exchangeRate: input.exchangeRate || 1,
                totalDebit: finalDebit,
                totalCredit: finalCredit,
                reversalOfId: input.reversalOfId ?? null,
                branchId: input.branchId,
                createdById: input.createdById ?? null,
                createdByName: input.createdByName || 'النظام',
                lines: { create: resolvedLines }
            },
            include: { lines: { include: { account: true } } }
        })
    })
}

export async function reverseJournalEntry(
    tenantId: number,
    entryId: number,
    auth: { userId?: number | null; displayName?: string | null } | null,
    reason?: string
) {
    const orig = await prisma.journalEntry.findUnique({
        where: { id: entryId },
        include: { lines: { include: { account: true } } }
    })
    if (!orig || orig.tenantId !== tenantId) throw new Error('القيد المحاسبي غير موجود')
    if (orig.status === 'REVERSED') throw new Error('تم عكس هذا القيد مسبقاً')

    const reversal = await createBalancedJournalEntry({
        tenantId,
        entryDate: new Date(),
        sourceType: 'REVERSAL',
        sourceRef: `عكس قيد #JV-${String(orig.entryNumber).padStart(5, '0')}`,
        description: `قيد عكسي للقيد #${orig.entryNumber} (${orig.description})${reason ? ` — السبب: ${reason}` : ''}`,
        currency: orig.currency,
        exchangeRate: orig.exchangeRate,
        branchId: orig.branchId,
        createdById: auth?.userId ?? null,
        createdByName: auth?.displayName ?? 'المدير',
        reversalOfId: orig.id,
        lines: orig.lines.map(l => ({
            accountCode: l.account.code,
            debit: l.credit,
            credit: l.debit,
            memo: `عكس: ${l.memo || orig.description}`,
            costCenter: l.costCenter,
            partyType: (l.partyType as any) || null,
            partyId: l.partyId,
            partyName: l.partyName,
            branchId: l.branchId
        }))
    })

    if (reversal) {
        await prisma.journalEntry.update({
            where: { id: orig.id },
            data: { status: 'REVERSED', reversedById: reversal.id }
        })
    }
    return reversal
}

export async function postSaleJournal(saleId: number, options?: { skipPeriodCheck?: boolean; upsert?: boolean }) {
    try {
        const sale = await prisma.sale.findUnique({
            where: { id: saleId },
            include: {
                branch: true,
                createdBy: { select: { username: true, fullName: true } },
                items: { include: { product: true } }
            }
        })
        if (!sale || sale.status === 'QUOTATION' || (sale.total || 0) <= 0 || !sale.branch) return null

        const tenantId = sale.branch.tenantId
        const branchLabel = sale.branch.name
        const saleTotal = round2(sale.originalTotal && sale.originalTotal > 0 ? sale.originalTotal : sale.total)
        const initCash = round2(sale.cashAmount || (sale.paymentMethod === 'CASH' ? sale.paidAmount : 0))
        const initBank = round2(sale.bankAmount || (sale.paymentMethod === 'BANK' ? sale.paidAmount : 0))
        const initSupplier = round2(Math.min(initBank, sale.supplierTransferAmount || 0))
        const initCompanyBank = round2(Math.max(0, initBank - initSupplier))
        const initCheque = round2(sale.chequeAmount || (sale.paymentMethod === 'CHEQUE' ? sale.paidAmount : 0))
        const initBalance = round2(sale.balanceAmount || (sale.paymentMethod === 'CUSTOMER_BALANCE' ? sale.paidAmount : 0))
        const initSurplus = round2(Math.max(0, sale.surplusAmount || 0))
        const initSettled = round2(initCash + initBank + initCheque + initBalance)
        const initReceivable = round2(Math.max(0, saleTotal - Math.min(saleTotal, initSettled)))

        const lines: JournalLineInput[] = []
        if (initCash > 0.01) {
            lines.push({ accountCode: '1110', debit: initCash, memo: `تحصيل نقدي — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        if (initSupplier > 0.01) {
            lines.push({ accountCode: '1160', debit: initSupplier, memo: `تحويل عميل مباشر لمورد — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        if (initCompanyBank > 0.01) {
            const saleBankAccountCode = await resolveTenantBankAccountCode(tenantId, sale.bankRecipient || sale.bankName)
            lines.push({ accountCode: saleBankAccountCode, debit: initCompanyBank, memo: `تحويل بنكي (${sale.bankRecipient ? `${sale.bankRecipient} — عبر ` : ''}${sale.bankName || 'بنك'}) — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        if (initCheque > 0.01) {
            lines.push({ accountCode: '1130', debit: initCheque, memo: `شيك وارد — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        if (initBalance > 0.01) {
            lines.push({ accountCode: '2120', debit: initBalance, memo: `خصم من رصيد العميل — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        if (initReceivable > 0.01) {
            lines.push({ accountCode: '1140', debit: initReceivable, memo: `ذمة عميل آجلة (${sale.customer || 'عميل'})`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }
        lines.push({ accountCode: '4100', credit: saleTotal, memo: `إيراد مبيعات — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        if (initSurplus > 0.01) {
            lines.push({ accountCode: '2120', credit: initSurplus, memo: `فائض سداد مرحّل لرصيد العميل`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId })
        }

        const cogsSDG = round2(
            sale.items.reduce((sum, it) => {
                const rate = it.exchangeRateAtSale || sale.saleExchangeRate || 0
                const landed = computeProductLandedCost(
                    {
                        purchasePriceUSD: it.unitCostUSD || it.product?.purchasePriceUSD || 0,
                        transportCostUSD: it.transportCostUSD ?? it.product?.transportCostUSD ?? 0,
                        weightPerUnit: it.product?.weightPerUnit ?? null,
                        thickness: it.product?.thickness ?? null,
                        width: it.product?.width ?? null,
                        length: it.product?.length ?? null
                    },
                    rate
                )
                return landed.hasValidCost && landed.landedUnitCostSDG > 0 ? sum + landed.landedUnitCostSDG * (it.quantity || 0) : sum
            }, 0)
        )
        if (cogsSDG > 0.01) {
            lines.push({ accountCode: '5100', debit: cogsSDG, memo: `تكلفة البضاعة المباعة — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, branchId: sale.branchId })
            lines.push({ accountCode: '1150', credit: cogsSDG, memo: `صرف مخزني — فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, branchId: sale.branchId })
        }

        return await createBalancedJournalEntry({
            tenantId,
            entryDate: sale.createdAt,
            sourceType: 'SALE',
            sourceId: sale.id,
            sourceRef: `فاتورة بيع #${sale.invoiceNumber || sale.id}`,
            description: `قيد مبيعات فاتورة #${sale.invoiceNumber || sale.id} — ${sale.customer || 'عميل نقدي'}`,
            currency: sale.currency || 'SDG',
            exchangeRate: sale.saleExchangeRate || sale.currencyRate || 1,
            branchId: sale.branchId,
            createdById: sale.createdById,
            createdByName: sale.createdBy?.fullName || sale.createdBy?.username || 'النظام',
            lines,
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })
    } catch (err) {
        console.error('[Mizan-FI] postSaleJournal error:', saleId, err)
        return null
    }
}

export async function postSalePaymentJournal(paymentId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const payment = await prisma.payment.findUnique({
            where: { id: paymentId },
            include: { sale: { include: { branch: true } } }
        })
        if (!payment || !payment.sale?.branch || (payment.amount || 0) <= 0) return null
        const sale = payment.sale
        if (Math.abs(new Date(payment.createdAt).getTime() - new Date(sale.createdAt).getTime()) <= 10000) return null

        const tenantId = sale.branch.tenantId
        const branchLabel = sale.branch.name
        const debitCode =
            payment.paymentMethod === 'BANK'
                ? payment.destinationType === 'SUPPLIER'
                    ? '1160'
                    : await resolveTenantBankAccountCode(tenantId, payment.bankName)
                : payment.paymentMethod === 'CHEQUE'
                ? '1130'
                : '1110'
        const amt = round2(payment.amount)

        return await createBalancedJournalEntry({
            tenantId,
            entryDate: payment.createdAt,
            sourceType: 'SALE_PAYMENT',
            sourceId: payment.id,
            sourceRef: `سند قبض #${payment.id}`,
            description: `تحصيل قسط من (${sale.customer || 'عميل'}) — فاتورة #${sale.invoiceNumber || sale.id}`,
            branchId: sale.branchId,
            createdById: payment.createdById,
            lines: [
                { accountCode: debitCode, debit: amt, memo: `تحصيل قسط فاتورة #${sale.invoiceNumber || sale.id}`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId },
                { accountCode: '1140', credit: amt, memo: `سداد ذمة عميل (${sale.customer || 'عميل'})`, costCenter: branchLabel, partyType: 'CUSTOMER', partyId: sale.customerId, partyName: sale.customer, branchId: sale.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[Mizan-FI] postSalePaymentJournal error:', paymentId, err)
        return null
    }
}

export async function postSaleReturnJournal(returnId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const ret = await prisma.saleReturn.findUnique({
            where: { id: returnId },
            include: { sale: { select: { invoiceNumber: true, customer: true, customerId: true } }, branch: true }
        })
        if (!ret || !ret.branch || (ret.totalRefund || 0) <= 0) return null
        const amt = round2(ret.totalRefund)
        return await createBalancedJournalEntry({
            tenantId: ret.branch.tenantId,
            entryDate: ret.createdAt,
            sourceType: 'SALE_RETURN',
            sourceId: ret.id,
            sourceRef: `مرتجع #${ret.returnNumber || ret.id}`,
            description: `مرتجع مبيعات — فاتورة #${ret.sale?.invoiceNumber || ret.saleId}`,
            branchId: ret.branchId,
            createdById: ret.createdById,
            lines: [
                { accountCode: '4110', debit: amt, memo: ret.reason || 'مرتجع مبيعات', costCenter: ret.branch.name, branchId: ret.branchId },
                { accountCode: '1110', credit: amt, memo: `رد مبلغ مرتجع للعميل`, costCenter: ret.branch.name, branchId: ret.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postPurchaseJournal(purchaseId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const purchase = await prisma.purchase.findUnique({
            where: { id: purchaseId },
            include: { branch: true }
        })
        if (!purchase || !purchase.branch || (purchase.total || 0) <= 0) return null
        const total = round2(purchase.total)
        const isDep = purchase.paymentMethod === 'DEPOSIT' || purchase.paymentMethod === 'DEPOSIT_DEDUCTION'
        const depUsed = round2(isDep ? total : Math.min(total, Math.max(0, purchase.depositDeducted || 0)))
        const rem = round2(Math.max(0, total - depUsed))
        const lines: JournalLineInput[] = [
            { accountCode: '1150', debit: total, memo: `مشتريات من (${purchase.supplier || 'مورد'})`, costCenter: purchase.branch.name, partyType: 'SUPPLIER', partyId: purchase.supplierId, partyName: purchase.supplier, branchId: purchase.branchId }
        ]
        if (depUsed > 0.01) {
            lines.push({ accountCode: '1160', credit: depUsed, memo: `خصم من وديعة المورد`, costCenter: purchase.branch.name, partyType: 'SUPPLIER', partyId: purchase.supplierId, partyName: purchase.supplier, branchId: purchase.branchId })
        }
        if (rem > 0.01) {
            const creditCode = purchase.paymentMethod === 'CREDIT' ? '2110' : purchase.paymentMethod === 'BANK' ? resolveBankAccountCode(purchase.bankName) : purchase.paymentMethod === 'CHEQUE' ? '2130' : '1110'
            lines.push({ accountCode: creditCode, credit: rem, memo: `سداد/استحقاق مشتريات #${purchase.invoiceNumber || purchase.id}`, costCenter: purchase.branch.name, partyType: 'SUPPLIER', partyId: purchase.supplierId, partyName: purchase.supplier, branchId: purchase.branchId })
        }
        return await createBalancedJournalEntry({
            tenantId: purchase.branch.tenantId,
            entryDate: purchase.createdAt,
            sourceType: 'PURCHASE',
            sourceId: purchase.id,
            sourceRef: `مشتريات #${purchase.invoiceNumber || purchase.id}`,
            description: `قيد مشتريات من (${purchase.supplier || 'مورد'})`,
            currency: purchase.currency || 'SDG',
            exchangeRate: purchase.currencyRate || 1,
            branchId: purchase.branchId,
            lines,
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postExpenseJournal(expenseId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const exp = await prisma.expense.findUnique({
            where: { id: expenseId },
            include: { branch: true, employee: true, supplier: true }
        })
        if (!exp || !exp.branch || (exp.amount || 0) <= 0) return null
        if (['سعر الصرف', 'مشتريات', 'مرتجع مبيعات'].includes(exp.category)) return null

        const debitCode = resolveExpenseAccountCode(exp.category, exp.employeeId)
        const creditCode =
            exp.paymentMethod === 'BANK'
                ? await resolveTenantBankAccountCode(exp.branch.tenantId, exp.bankName)
                : exp.paymentMethod === 'CHEQUE'
                ? '2130'
                : '1110'
        const amt = round2(exp.amount)

        return await createBalancedJournalEntry({
            tenantId: exp.branch.tenantId,
            entryDate: exp.date,
            sourceType: 'EXPENSE',
            sourceId: exp.id,
            sourceRef: `منصرف #${exp.id}`,
            description: `${exp.category}: ${exp.description}`,
            currency: exp.amountUSD ? 'USD' : 'SDG',
            exchangeRate: exp.exchangeRateUsed || 1,
            branchId: exp.branchId,
            createdById: exp.createdById,
            lines: [
                { accountCode: debitCode, debit: amt, memo: exp.description, costCenter: exp.branch.name, partyType: exp.supplierId ? 'SUPPLIER' : exp.employeeId ? 'EMPLOYEE' : null, partyId: exp.supplierId || exp.employeeId || null, partyName: exp.supplier?.name || exp.employee?.name || null, branchId: exp.branchId },
                { accountCode: creditCode, credit: amt, memo: `${exp.paymentMethod === 'BANK' ? exp.bankName || 'بنك' : 'كاش'} — ${exp.category}`, costCenter: exp.branch.name, branchId: exp.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postCustomerDepositJournal(depositId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const dep = await prisma.customerDeposit.findUnique({
            where: { id: depositId },
            include: { customer: true, branch: true }
        })
        if (!dep || !dep.branch || (dep.amount || 0) <= 0) return null
        if (dep.paymentMethod === 'SALE_SURPLUS' || dep.description?.startsWith('فائض سداد')) return null

        const rate = dep.currency === 'SDG' ? 1 : dep.currencyRate || 1
        const amtSDG = round2(dep.currency === 'SDG' ? dep.amount : dep.amount * rate)
        if (amtSDG <= 0.01) return null
        const debitCode =
            dep.destinationType === 'SUPPLIER'
                ? '1160'
                : dep.paymentMethod === 'BANK'
                ? await resolveTenantBankAccountCode(dep.branch.tenantId, dep.recipientAccount || dep.bankName)
                : dep.paymentMethod === 'CHEQUE'
                ? '1130'
                : '1110'

        return await createBalancedJournalEntry({
            tenantId: dep.branch.tenantId,
            entryDate: dep.date,
            sourceType: 'CUSTOMER_DEPOSIT',
            sourceId: dep.id,
            sourceRef: `إيداع عميل #${dep.id}`,
            description: `إيداع مقدم من العميل (${dep.customer.name})`,
            currency: dep.currency || 'SDG',
            exchangeRate: rate,
            branchId: dep.branchId,
            lines: [
                { accountCode: debitCode, debit: amtSDG, memo: dep.description || `إيداع عميل (${dep.customer.name})`, costCenter: dep.branch.name, partyType: 'CUSTOMER', partyId: dep.customerId, partyName: dep.customer.name, branchId: dep.branchId },
                { accountCode: '2120', credit: amtSDG, memo: `رصيد مقدم للعميل (${dep.customer.name})`, costCenter: dep.branch.name, partyType: 'CUSTOMER', partyId: dep.customerId, partyName: dep.customer.name, branchId: dep.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postSupplierDepositJournal(depositId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const dep = await prisma.supplierDeposit.findUnique({
            where: { id: depositId },
            include: { supplier: true, branch: true }
        })
        if (!dep || !dep.branch || (dep.amount || 0) <= 0) return null
        if (dep.expenseId != null || dep.sourceType === 'CUSTOMER_DIRECT_TRANSFER') return null

        const rate = dep.currency === 'SDG' ? 1 : dep.currencyRate || 1
        const amtSDG = round2(dep.currency === 'SDG' ? dep.amount : dep.amount * rate)
        if (amtSDG <= 0.01) return null
        const creditCode =
            dep.paymentMethod === 'BANK'
                ? await resolveTenantBankAccountCode(dep.branch.tenantId, dep.bankName)
                : dep.paymentMethod === 'CHEQUE'
                ? '2130'
                : '1110'

        return await createBalancedJournalEntry({
            tenantId: dep.branch.tenantId,
            entryDate: dep.date,
            sourceType: 'SUPPLIER_DEPOSIT',
            sourceId: dep.id,
            sourceRef: `توريد مورد #${dep.id}`,
            description: `دفعة مقدمة للمورد (${dep.supplier.name})`,
            currency: dep.currency || 'SDG',
            exchangeRate: rate,
            branchId: dep.branchId,
            lines: [
                { accountCode: '1160', debit: amtSDG, memo: dep.description || `دفعة للمورد (${dep.supplier.name})`, costCenter: dep.branch.name, partyType: 'SUPPLIER', partyId: dep.supplierId, partyName: dep.supplier.name, branchId: dep.branchId },
                { accountCode: creditCode, credit: amtSDG, memo: `تحويل/صرف للمورد (${dep.supplier.name})`, costCenter: dep.branch.name, branchId: dep.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postEmployeeLoanJournal(loanId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const loan = await prisma.employeeLoan.findUnique({
            where: { id: loanId },
            include: { employee: true, branch: true }
        })
        if (!loan || !loan.branch || (loan.amountSDG || 0) <= 0) return null
        const creditCode =
            loan.paymentMethod === 'BANK'
                ? await resolveTenantBankAccountCode(loan.tenantId, loan.bankName)
                : '1110'
        const amt = round2(loan.amountSDG)

        return await createBalancedJournalEntry({
            tenantId: loan.tenantId,
            entryDate: loan.createdAt,
            sourceType: 'EMPLOYEE_LOAN',
            sourceId: loan.id,
            sourceRef: `قرض موظف #LN-${String(loan.loanNumber).padStart(4, '0')}`,
            description: `صرف قرض مجدول للموظف (${loan.employee?.name || 'موظف'})`,
            currency: loan.currency || 'SDG',
            exchangeRate: loan.exchangeRate || 1,
            branchId: loan.branchId,
            createdById: loan.approvedById,
            createdByName: loan.approvedByName,
            lines: [
                { accountCode: '1170', debit: amt, memo: `قرض موظف (${loan.employee?.name || 'موظف'})`, costCenter: loan.branch.name, partyType: 'EMPLOYEE', partyId: loan.employeeId, partyName: loan.employee?.name || null, branchId: loan.branchId },
                { accountCode: creditCode, credit: amt, memo: `صرف قرض موظف`, costCenter: loan.branch.name, branchId: loan.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postEmployeeLoanRepaymentJournal(repaymentId: number, options?: { skipPeriodCheck?: boolean }) {
    try {
        const rep = await prisma.employeeLoanRepayment.findUnique({
            where: { id: repaymentId },
            include: { loan: { include: { employee: true, branch: true } } }
        })
        if (!rep || !rep.loan?.branch || (rep.amountSDG || 0) <= 0) return null
        const loan = rep.loan
        const isPayroll = rep.source === 'PAYROLL_DEDUCTION'
        const debitCode = isPayroll ? '5210' : rep.paymentMethod === 'BANK' ? resolveBankAccountCode(rep.bankName) : '1110'
        const amt = round2(rep.amountSDG)

        return await createBalancedJournalEntry({
            tenantId: loan.tenantId,
            entryDate: rep.paidAt,
            sourceType: 'EMPLOYEE_LOAN_REPAYMENT',
            sourceId: rep.id,
            sourceRef: `قسط قرض #LN-${String(loan.loanNumber).padStart(4, '0')}`,
            description: isPayroll ? `استقطاع قسط قرض من راتب (${loan.employee?.name})` : `سداد قسط قرض من (${loan.employee?.name})`,
            branchId: loan.branchId,
            createdById: rep.recordedById,
            createdByName: rep.recordedBy,
            lines: [
                { accountCode: debitCode, debit: amt, memo: `قسط قرض (${loan.employee?.name})`, costCenter: loan.branch.name, partyType: 'EMPLOYEE', partyId: loan.employeeId, partyName: loan.employee?.name || null, branchId: loan.branchId },
                { accountCode: '1170', credit: amt, memo: `تخفيض رصيد قرض الموظف`, costCenter: loan.branch.name, partyType: 'EMPLOYEE', partyId: loan.employeeId, partyName: loan.employee?.name || null, branchId: loan.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch {
        return null
    }
}

export async function postProductionOrderJournal(
    orderId: number,
    options?: { skipPeriodCheck?: boolean; upsert?: boolean }
) {
    try {
        const order = await prisma.productionOrder.findUnique({
            where: { id: orderId },
            include: { branch: true, outputProduct: true }
        })
        if (!order || order.status !== 'COMPLETED' || !order.branch) return null

        const rawCost = round2(Math.max(0, order.rawMaterialsCost || 0))
        const laborCost = round2(Math.max(0, order.laborCost || 0))
        const overheadCost = round2(Math.max(0, order.overheadCost || 0))
        const totalCost = round2(rawCost + laborCost + overheadCost)
        if (totalCost <= 0.01) return null

        const scrapVal = round2(Math.min(totalCost, Math.max(0, order.scrapValue || 0)))
        const goodVal = round2(totalCost - scrapVal)
        const orderRef = `#MO-${String(order.orderNumber).padStart(4, '0')}`
        const cc = order.workCenter ? `${order.branch.name} — ${order.workCenter}` : order.branch.name

        const lines: JournalLineInput[] = []
        if (goodVal > 0.01) {
            lines.push({
                accountCode: '1150',
                debit: goodVal,
                memo: `استلام منتج تام (${order.outputProductName} × ${order.producedQuantity}) — ${orderRef}`,
                costCenter: cc,
                branchId: order.branchId
            })
        }
        if (scrapVal > 0.01) {
            lines.push({
                accountCode: '1150',
                debit: scrapVal,
                memo: `إسكراب وهالك إنتاج قابل للبيع (${order.scrapQuantity}) — ${orderRef}`,
                costCenter: cc,
                branchId: order.branchId
            })
        }
        if (rawCost > 0.01) {
            lines.push({
                accountCode: '1150',
                credit: rawCost,
                memo: `صرف خامات ومواد لأمر الإنتاج ${orderRef}`,
                costCenter: cc,
                branchId: order.branchId
            })
        }
        if (laborCost > 0.01) {
            lines.push({
                accountCode: '5210',
                credit: laborCost,
                memo: `أجور تصنيع مباشرة محمّلة على تكلفة الإنتاج ${orderRef}`,
                costCenter: cc,
                branchId: order.branchId
            })
        }
        if (overheadCost > 0.01) {
            lines.push({
                accountCode: '5240',
                credit: overheadCost,
                memo: `تكاليف تشغيل ومصنع محمّلة على تكلفة الإنتاج ${orderRef}`,
                costCenter: cc,
                branchId: order.branchId
            })
        }

        if (lines.length < 2) return null

        return await createBalancedJournalEntry({
            tenantId: order.tenantId,
            entryDate: order.completedAt || order.updatedAt || new Date(),
            sourceType: 'PRODUCTION_ORDER',
            sourceId: order.id,
            sourceRef: `أمر إنتاج ${orderRef}`,
            description: `قيد تكلفة وإغلاق أمر إنتاج ${orderRef} — ${order.outputProductName} (كمية: ${order.producedQuantity}${order.scrapQuantity > 0 ? `، هالك: ${order.scrapQuantity}` : ''})`,
            branchId: order.branchId,
            createdById: order.createdById,
            createdByName: order.createdByName || 'إدارة التصنيع',
            lines,
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })
    } catch {
        return null
    }
}

export async function postFixedAssetAcquisitionJournal(
    assetId: number,
    options?: { skipPeriodCheck?: boolean; upsert?: boolean }
) {
    try {
        const asset = await prisma.fixedAsset.findUnique({
            where: { id: assetId },
            include: { branch: true }
        })
        if (!asset || !asset.branch || (asset.purchaseCost || 0) <= 0) return null

        const cost = round2(asset.purchaseCost)
        let creditCode = '3100'
        let creditMemo = `رسملة أصل ثابت ضمن الأرصدة الافتتاحية (${asset.assetCode})`
        if (asset.fundingSource === 'CASH') {
            creditCode = '1110'
            creditMemo = `شراء أصل ثابت نقداً (${asset.assetCode})`
        } else if (asset.fundingSource === 'BANK') {
            creditCode = resolveBankAccountCode(asset.bankName)
            creditMemo = `شراء أصل ثابت بتحويل بنكي (${asset.bankName || 'بنك'})`
        } else if (asset.fundingSource === 'CREDIT_PAYABLE') {
            creditCode = '2110'
            creditMemo = `شراء أصل ثابت بالآجل على الموردين (${asset.assetCode})`
        }

        return await createBalancedJournalEntry({
            tenantId: asset.tenantId,
            entryDate: asset.purchaseDate || asset.createdAt,
            sourceType: 'FIXED_ASSET_ACQUISITION',
            sourceId: asset.id,
            sourceRef: `أصل ثابت ${asset.assetCode}`,
            description: `اقتناء ورسملة أصل ثابت (${asset.assetCode}) — ${asset.name}`,
            branchId: asset.branchId,
            createdById: asset.createdById,
            createdByName: asset.createdByName || 'إدارة الأصول',
            lines: [
                { accountCode: '1210', debit: cost, memo: `أصل ثابت: ${asset.name} (${asset.assetCode})`, costCenter: asset.branch.name, branchId: asset.branchId },
                { accountCode: creditCode, credit: cost, memo: creditMemo, costCenter: asset.branch.name, branchId: asset.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })
    } catch {
        return null
    }
}

export async function postDepreciationJournal(
    depreciationId: number,
    options?: { skipPeriodCheck?: boolean; upsert?: boolean }
) {
    try {
        const dep = await prisma.assetDepreciation.findUnique({
            where: { id: depreciationId },
            include: { asset: true, branch: true }
        })
        if (!dep || !dep.asset || !dep.branch || (dep.amount || 0) <= 0) return null

        const amt = round2(dep.amount)
        const periodLabel = formatArabicPeriodLabel(dep.periodKey)

        return await createBalancedJournalEntry({
            tenantId: dep.tenantId,
            entryDate: dep.postedAt || new Date(),
            sourceType: 'ASSET_DEPRECIATION',
            sourceId: dep.id,
            sourceRef: `إهلاك ${dep.asset.assetCode} (${dep.periodKey})`,
            description: `قيد إهلاك شهري (${periodLabel}) — ${dep.asset.name} (${dep.asset.assetCode})`,
            branchId: dep.branchId,
            createdById: dep.postedById,
            createdByName: dep.postedByName || 'محرك الإهلاك (FI-AA)',
            lines: [
                { accountCode: '5260', debit: amt, memo: `مصروف إهلاك ${dep.asset.name} — ${periodLabel}`, costCenter: dep.branch.name, branchId: dep.branchId },
                { accountCode: '1290', credit: amt, memo: `مجمع إهلاك ${dep.asset.assetCode} — ${periodLabel}`, costCenter: dep.branch.name, branchId: dep.branchId }
            ],
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })
    } catch {
        return null
    }
}

export async function postFixedAssetDisposalJournal(
    assetId: number,
    options?: { skipPeriodCheck?: boolean; upsert?: boolean; paymentMethod?: string; bankName?: string }
) {
    try {
        const asset = await prisma.fixedAsset.findUnique({
            where: { id: assetId },
            include: { branch: true }
        })
        if (!asset || asset.status !== 'DISPOSED' || !asset.branch) return null

        const origCost = round2(asset.purchaseCost)
        const accumDep = round2(Math.min(origCost, asset.accumulatedDepreciation || 0))
        const proceeds = round2(Math.max(0, asset.disposalAmount || 0))
        const nbv = round2(origCost - accumDep)
        const gainOrLoss = round2(proceeds - nbv) // > 0 gain (Credit 4200), < 0 loss (Debit 5290)

        const lines: JournalLineInput[] = []
        if (proceeds > 0.01) {
            const cashOrBank = options?.paymentMethod === 'BANK' ? resolveBankAccountCode(options?.bankName) : '1110'
            lines.push({ accountCode: cashOrBank, debit: proceeds, memo: `متحصلات بيع/استبعاد أصل ثابت (${asset.assetCode})`, costCenter: asset.branch.name, branchId: asset.branchId })
        }
        if (accumDep > 0.01) {
            lines.push({ accountCode: '1290', debit: accumDep, memo: `إقفال مجمع إهلاك الأصل المستبعد (${asset.assetCode})`, costCenter: asset.branch.name, branchId: asset.branchId })
        }
        if (gainOrLoss < -0.01) {
            lines.push({ accountCode: '5290', debit: round2(-gainOrLoss), memo: `خسارة استبعاد أصل ثابت (${asset.assetCode})`, costCenter: asset.branch.name, branchId: asset.branchId })
        }
        lines.push({ accountCode: '1210', credit: origCost, memo: `استبعاد أصل ثابت من الدفاتر (${asset.name})`, costCenter: asset.branch.name, branchId: asset.branchId })
        if (gainOrLoss > 0.01) {
            lines.push({ accountCode: '4200', credit: gainOrLoss, memo: `أرباح رأسمالية من بيع أصل ثابت (${asset.assetCode})`, costCenter: asset.branch.name, branchId: asset.branchId })
        }

        return await createBalancedJournalEntry({
            tenantId: asset.tenantId,
            entryDate: asset.disposedAt || new Date(),
            sourceType: 'FIXED_ASSET_DISPOSAL',
            sourceId: asset.id,
            sourceRef: `استبعاد أصل ${asset.assetCode}`,
            description: `قيد استبعاد/بيع أصل ثابت (${asset.assetCode}) — ${asset.name}`,
            branchId: asset.branchId,
            createdById: asset.createdById,
            createdByName: asset.createdByName || 'إدارة الأصول',
            lines,
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })
    } catch {
        return null
    }
}

export async function postMaintenanceOrderJournal(
    orderId: number,
    options?: { skipPeriodCheck?: boolean; upsert?: boolean }
) {
    try {
        const order = await prisma.maintenanceOrder.findUnique({
            where: { id: orderId },
            include: { branch: true, asset: true }
        })
        if (!order || order.status !== 'COMPLETED' || !order.branch || (order.totalCost || 0) <= 0) return null

        const cost = round2(order.totalCost)
        const pmRef = `#PM-${String(order.orderNumber).padStart(4, '0')}`
        let creditCode = '1110'
        let creditMemo = `سداد مصروف صيانة نقداً (${pmRef})`
        if (order.paymentMethod === 'BANK') {
            creditCode = resolveBankAccountCode(order.bankName)
            creditMemo = `سداد مصروف صيانة بتحويل بنكي (${order.bankName || 'بنك'}) — ${pmRef}`
        } else if (order.paymentMethod === 'CREDIT_PAYABLE') {
            creditCode = '2110'
            creditMemo = `مستحق مورد/فني صيانة بالآجل (${order.vendorName || order.technicianName || pmRef})`
        }

        const entry = await createBalancedJournalEntry({
            tenantId: order.tenantId,
            entryDate: order.completedAt || order.updatedAt || new Date(),
            sourceType: 'MAINTENANCE_ORDER',
            sourceId: order.id,
            sourceRef: `أمر صيانة ${pmRef}`,
            description: `قيد صيانة أصل ثابت ${pmRef} — ${order.assetName} (${order.assetCode}): ${order.title}`,
            branchId: order.branchId,
            createdById: order.createdById,
            createdByName: order.createdByName || 'إدارة الصيانة (PM)',
            lines: [
                {
                    accountCode: '5245',
                    debit: cost,
                    memo: `صيانة ${order.assetName} (${order.assetCode}) — قطع: ${round2(order.partsCost)} + عمالة: ${round2(order.laborCost)}`,
                    costCenter: order.branch.name,
                    branchId: order.branchId
                },
                {
                    accountCode: creditCode,
                    credit: cost,
                    memo: creditMemo,
                    costCenter: order.branch.name,
                    branchId: order.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck,
            upsert: options?.upsert
        })

        if (entry && order.journalEntryId !== entry.id) {
            await prisma.maintenanceOrder.update({
                where: { id: order.id },
                data: { journalEntryId: entry.id }
            })
        }

        return entry
    } catch {
        return null
    }
}

export async function syncAllHistoricalJournals(tenantId: number, tenantBranchIds: number[]) {
    await ensureChartOfAccounts(tenantId)

    const existing = await prisma.journalEntry.findMany({
        where: { tenantId, sourceId: { not: null } },
        select: { sourceType: true, sourceId: true }
    })
    const postedKeys = new Set(existing.map(e => `${e.sourceType}:${e.sourceId}`))

    const summary = {
        salesPosted: 0,
        paymentsPosted: 0,
        returnsPosted: 0,
        purchasesPosted: 0,
        expensesPosted: 0,
        customerDepositsPosted: 0,
        supplierDepositsPosted: 0,
        employeeLoansPosted: 0,
        employeeLoanRepaymentsPosted: 0,
        productionOrdersPosted: 0,
        fixedAssetsPosted: 0,
        depreciationsPosted: 0,
        maintenanceOrdersPosted: 0,
        totalCreated: 0
    }

    const branchScope = { branchId: { in: tenantBranchIds } }
    const [sales, payments, returns, purchases, expenses, custDeposits, supDeposits, empLoans, empLoanReps, prodOrders, fixedAssets, assetDeps, maintOrders] =
        await Promise.all([
            prisma.sale.findMany({ where: { ...branchScope, status: { not: 'QUOTATION' } }, select: { id: true }, orderBy: { createdAt: 'asc' } }),
            prisma.payment.findMany({ where: { sale: branchScope }, select: { id: true }, orderBy: { createdAt: 'asc' } }),
            prisma.saleReturn.findMany({ where: branchScope, select: { id: true }, orderBy: { createdAt: 'asc' } }),
            prisma.purchase.findMany({ where: branchScope, select: { id: true }, orderBy: { createdAt: 'asc' } }),
            prisma.expense.findMany({ where: { ...branchScope, category: { notIn: ['سعر الصرف', 'مشتريات', 'مرتجع مبيعات'] } }, select: { id: true }, orderBy: { date: 'asc' } }),
            prisma.customerDeposit.findMany({ where: { ...branchScope, paymentMethod: { not: 'SALE_SURPLUS' } }, select: { id: true }, orderBy: { date: 'asc' } }),
            prisma.supplierDeposit.findMany({ where: { ...branchScope, expenseId: null, sourceType: { not: 'CUSTOMER_DIRECT_TRANSFER' } }, select: { id: true }, orderBy: { date: 'asc' } }),
            prisma.employeeLoan.findMany({ where: { tenantId, status: { not: 'CANCELLED' } }, select: { id: true }, orderBy: { createdAt: 'asc' } }),
            prisma.employeeLoanRepayment.findMany({ where: { loan: { tenantId } }, select: { id: true }, orderBy: { paidAt: 'asc' } }),
            prisma.productionOrder.findMany({ where: { tenantId, status: 'COMPLETED' }, select: { id: true }, orderBy: { completedAt: 'asc' } }),
            prisma.fixedAsset.findMany({ where: { tenantId }, select: { id: true, status: true }, orderBy: { purchaseDate: 'asc' } }),
            prisma.assetDepreciation.findMany({ where: { tenantId }, select: { id: true }, orderBy: { postedAt: 'asc' } }),
            prisma.maintenanceOrder.findMany({ where: { tenantId, status: 'COMPLETED', totalCost: { gt: 0 } }, select: { id: true }, orderBy: { completedAt: 'asc' } })
        ])

    for (const s of sales) { if (!postedKeys.has(`SALE:${s.id}`) && (await postSaleJournal(s.id, { skipPeriodCheck: true }))) summary.salesPosted++ }
    for (const p of payments) { if (!postedKeys.has(`SALE_PAYMENT:${p.id}`) && (await postSalePaymentJournal(p.id, { skipPeriodCheck: true }))) summary.paymentsPosted++ }
    for (const r of returns) { if (!postedKeys.has(`SALE_RETURN:${r.id}`) && (await postSaleReturnJournal(r.id, { skipPeriodCheck: true }))) summary.returnsPosted++ }
    for (const pu of purchases) { if (!postedKeys.has(`PURCHASE:${pu.id}`) && (await postPurchaseJournal(pu.id, { skipPeriodCheck: true }))) summary.purchasesPosted++ }
    for (const e of expenses) { if (!postedKeys.has(`EXPENSE:${e.id}`) && (await postExpenseJournal(e.id, { skipPeriodCheck: true }))) summary.expensesPosted++ }
    for (const cd of custDeposits) { if (!postedKeys.has(`CUSTOMER_DEPOSIT:${cd.id}`) && (await postCustomerDepositJournal(cd.id, { skipPeriodCheck: true }))) summary.customerDepositsPosted++ }
    for (const sd of supDeposits) { if (!postedKeys.has(`SUPPLIER_DEPOSIT:${sd.id}`) && (await postSupplierDepositJournal(sd.id, { skipPeriodCheck: true }))) summary.supplierDepositsPosted++ }
    for (const ln of empLoans) { if (!postedKeys.has(`EMPLOYEE_LOAN:${ln.id}`) && (await postEmployeeLoanJournal(ln.id, { skipPeriodCheck: true }))) summary.employeeLoansPosted++ }
    for (const rep of empLoanReps) { if (!postedKeys.has(`EMPLOYEE_LOAN_REPAYMENT:${rep.id}`) && (await postEmployeeLoanRepaymentJournal(rep.id, { skipPeriodCheck: true }))) summary.employeeLoanRepaymentsPosted++ }
    for (const mo of prodOrders) { if (!postedKeys.has(`PRODUCTION_ORDER:${mo.id}`) && (await postProductionOrderJournal(mo.id, { skipPeriodCheck: true }))) summary.productionOrdersPosted++ }
    for (const fa of fixedAssets) {
        if (!postedKeys.has(`FIXED_ASSET_ACQUISITION:${fa.id}`) && (await postFixedAssetAcquisitionJournal(fa.id, { skipPeriodCheck: true }))) summary.fixedAssetsPosted++
        if (fa.status === 'DISPOSED' && !postedKeys.has(`FIXED_ASSET_DISPOSAL:${fa.id}`) && (await postFixedAssetDisposalJournal(fa.id, { skipPeriodCheck: true }))) summary.fixedAssetsPosted++
    }
    for (const dep of assetDeps) { if (!postedKeys.has(`ASSET_DEPRECIATION:${dep.id}`) && (await postDepreciationJournal(dep.id, { skipPeriodCheck: true }))) summary.depreciationsPosted++ }
    for (const pm of maintOrders) { if (!postedKeys.has(`MAINTENANCE_ORDER:${pm.id}`) && (await postMaintenanceOrderJournal(pm.id, { skipPeriodCheck: true }))) summary.maintenanceOrdersPosted++ }

    summary.totalCreated =
        summary.salesPosted + summary.paymentsPosted + summary.returnsPosted +
        summary.purchasesPosted + summary.expensesPosted + summary.customerDepositsPosted +
        summary.supplierDepositsPosted + summary.employeeLoansPosted + summary.employeeLoanRepaymentsPosted +
        summary.productionOrdersPosted + summary.fixedAssetsPosted + summary.depreciationsPosted +
        summary.maintenanceOrdersPosted

    return summary
}
