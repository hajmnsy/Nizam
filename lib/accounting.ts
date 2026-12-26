import { prisma } from '@/lib/prisma'
import { getDefaultCompanyBankForBranch, matchCompanyBankKey } from '@/lib/companyBanks'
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
    {
        code: '1110',
        name: 'الصندوق والخزينة النقدية',
        nameEn: 'Cash on Hand',
        type: 'ASSET',
        subType: 'CASH',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'النقد المتوفر في خزائن الفروع (الكاش)'
    },
    {
        code: '1121',
        name: 'بنك السوق',
        nameEn: 'Al-Souq Bank',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        bankKey: 'BANK_SOUQ',
        description: 'الحساب البنكي المخصص لفرع السوق'
    },
    {
        code: '1122',
        name: 'بنك الغابات',
        nameEn: 'Al-Ghabat Bank',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        bankKey: 'BANK_GHABAT',
        description: 'الحساب البنكي المخصص لفرع الغابات'
    },
    {
        code: '1123',
        name: 'بنك المنطقة',
        nameEn: 'Al-Mantiga Bank',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        bankKey: 'BANK_MANTIGA',
        description: 'الحساب البنكي المخصص لفرع الإشلاق / المنطقة'
    },
    {
        code: '1124',
        name: 'بنك المدير',
        nameEn: 'Manager Bank',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        bankKey: 'BANK_MANAGER',
        description: 'الحساب البنكي المركزي للإدارة والمدير'
    },
    {
        code: '1125',
        name: 'بنك احتياطي',
        nameEn: 'Reserve Bank',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        bankKey: 'BANK_RESERVE',
        description: 'الحساب البنكي الاحتياطي للشركة'
    },
    {
        code: '1129',
        name: 'حسابات بنكية أخرى',
        nameEn: 'Other Bank Accounts',
        type: 'ASSET',
        subType: 'BANK',
        normalSide: 'DEBIT',
        parentCode: '1120',
        description: 'تحويلات بنكية غير مصنفة ضمن البنوك الخمسة الرئيسية'
    },
    {
        code: '1130',
        name: 'أوراق قبض وشيكات تحت التحصيل',
        nameEn: 'Cheques Receivable',
        type: 'ASSET',
        subType: 'RECEIVABLE',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'الشيكات الواردة من العملاء قبل التحصيل'
    },
    {
        code: '1140',
        name: 'ذمم العملاء المدينة',
        nameEn: 'Accounts Receivable',
        type: 'ASSET',
        subType: 'RECEIVABLE',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'المبالغ الآجلة المستحقة على العملاء'
    },
    {
        code: '1150',
        name: 'المخزون والبضاعة',
        nameEn: 'Merchandise Inventory',
        type: 'ASSET',
        subType: 'INVENTORY',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'مخزون الحديد والمواسير والصاج بالمستودعات'
    },
    {
        code: '1160',
        name: 'دفعات مقدمة للموردين والمصانع',
        nameEn: 'Supplier Advances',
        type: 'ASSET',
        subType: 'PREPAYMENT',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'الأرصدة المودعة مقدماً لدى المصانع والموردين والتحويلات المباشرة لهم'
    },
    {
        code: '1170',
        name: 'سلف وقروض الموظفين',
        nameEn: 'Employee Loans Receivable',
        type: 'ASSET',
        subType: 'RECEIVABLE',
        normalSide: 'DEBIT',
        parentCode: '1100',
        description: 'القروض والسلف المجدولة طويلة الأجل الممنوحة للموظفين والمستقطعة عبر الأقساط الشهرية'
    },

    // 2000 — الالتزامات (Liabilities)
    {
        code: '2110',
        name: 'ذمم الموردين والمصانع الدائنة',
        nameEn: 'Accounts Payable',
        type: 'LIABILITY',
        subType: 'PAYABLE',
        normalSide: 'CREDIT',
        parentCode: '2100',
        description: 'فواتير المشتريات الآجلة المستحقة للموردين'
    },
    {
        code: '2120',
        name: 'ودائع وأرصدة العملاء المقدمة',
        nameEn: 'Customer Advances',
        type: 'LIABILITY',
        subType: 'CUSTOMER_ADVANCE',
        normalSide: 'CREDIT',
        parentCode: '2100',
        description: 'إيداعات العملاء المسبقة وفوائض السداد المرحلة لرصيدهم'
    },
    {
        code: '2130',
        name: 'أوراق دفع وشيكات صادرة',
        nameEn: 'Cheques Payable',
        type: 'LIABILITY',
        subType: 'PAYABLE',
        normalSide: 'CREDIT',
        parentCode: '2100',
        description: 'الشيكات الصادرة للموردين والمستفيدين'
    },
    {
        code: '2140',
        name: 'مرتبات ومستحقات موظفين',
        nameEn: 'Accrued Payroll',
        type: 'LIABILITY',
        subType: 'PAYABLE',
        normalSide: 'CREDIT',
        parentCode: '2100',
        description: 'المستحقات المتأخرة للموظفين والرواتب'
    },

    // 3000 — حقوق الملكية (Equity)
    {
        code: '3100',
        name: 'رأس المال والأرصدة الافتتاحية',
        nameEn: 'Owners Equity',
        type: 'EQUITY',
        subType: 'EQUITY',
        normalSide: 'CREDIT',
        parentCode: '3000',
        description: 'رأس المال المدفوع والأرصدة الافتتاحية للنظام'
    },
    {
        code: '3200',
        name: 'الأرباح المحتجزة',
        nameEn: 'Retained Earnings',
        type: 'EQUITY',
        subType: 'EQUITY',
        normalSide: 'CREDIT',
        parentCode: '3000',
        description: 'صافي الأرباح المرحلة من الفترات السابقة'
    },

    // 4000 — الإيرادات (Revenue)
    {
        code: '4100',
        name: 'إيرادات المبيعات',
        nameEn: 'Sales Revenue',
        type: 'REVENUE',
        subType: 'SALES_REVENUE',
        normalSide: 'CREDIT',
        parentCode: '4000',
        description: 'صافي إيرادات فواتير البيع المعتمدة'
    },
    {
        code: '4110',
        name: 'مرتجعات ومسموحات المبيعات',
        nameEn: 'Sales Returns',
        type: 'REVENUE',
        subType: 'SALES_RETURN',
        normalSide: 'DEBIT',
        parentCode: '4000',
        description: 'حساب مقابل يخفض إجمالي إيرادات المبيعات عند إرجاع البضاعة'
    },
    {
        code: '4200',
        name: 'إيرادات مبيعات الإسكراب والتالف',
        nameEn: 'Scrap Sales Revenue',
        type: 'REVENUE',
        subType: 'OTHER_REVENUE',
        normalSide: 'CREDIT',
        parentCode: '4000',
        description: 'عوائد بيع خردة الحديد والقصاصات والتالف'
    },
    {
        code: '4300',
        name: 'أرباح فروقات أسعار الصرف المحققة',
        nameEn: 'Realized FX Gain',
        type: 'REVENUE',
        subType: 'FX_DIFF',
        normalSide: 'CREDIT',
        parentCode: '4000',
        description: 'فروقات الصرف الإيجابية المحققة عند تحصيل المديونيات المتحركة'
    },

    // 5000 — التكاليف والمصروفات (Costs & Expenses)
    {
        code: '5100',
        name: 'تكلفة البضاعة المباعة',
        nameEn: 'Cost of Goods Sold (COGS)',
        type: 'EXPENSE',
        subType: 'COGS',
        normalSide: 'DEBIT',
        parentCode: '5100',
        description: 'التكلفة التقديرية/الفعلية للبضاعة المنصرفة في فواتير البيع'
    },
    {
        code: '5210',
        name: 'المرتبات والأجور والحوافز',
        nameEn: 'Salaries & Wages',
        type: 'EXPENSE',
        subType: 'PAYROLL',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'مرتبات الموظفين الشهرية والسلف والأوفرتايم'
    },
    {
        code: '5220',
        name: 'العتالة والترحيل واللوجستيات',
        nameEn: 'Freight & Logistics',
        type: 'EXPENSE',
        subType: 'LOGISTICS',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'تكاليف ترحيل العربات والوقود والميزان وأذون الدخول والتحويل الداخلي'
    },
    {
        code: '5230',
        name: 'النثريات ومصروفات السائقين',
        nameEn: 'Petty Cash & Allowances',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'النثريات اليومية وحوافز السائقين والموظفين'
    },
    {
        code: '5240',
        name: 'مصروفات تشغيلية وإدارية',
        nameEn: 'Operating & Admin Expenses',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'الإيجارات والكهرباء والصيانة والمصروفات التشغيلية العامة'
    },
    {
        code: '5250',
        name: 'خسائر فروقات الصرف والفوارق المالية',
        nameEn: 'FX Loss & Variances',
        type: 'EXPENSE',
        subType: 'FX_DIFF',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'خسائر فروقات العملة وفروقات جرد الخزينة'
    },
    {
        code: '5290',
        name: 'مصروفات أخرى',
        nameEn: 'Other Expenses',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalSide: 'DEBIT',
        parentCode: '5200',
        description: 'مصروفات متنوعة غير مصنفة ضمن البنود الرئيسية'
    }
]

const ARABIC_MONTHS = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر'
]

/**
 * Returns YYYY-MM in Sudan time (UTC+2) so financial periods align with local factory daybooks.
 */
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

const BANK_KEY_TO_ACCOUNT_CODE: Record<string, string> = {
    BANK_SOUQ: '1121',
    BANK_GHABAT: '1122',
    BANK_MANTIGA: '1123',
    BANK_MANAGER: '1124',
    BANK_RESERVE: '1125'
}

export function resolveBankAccountCode(
    bankName?: string | null,
    branch?: { id?: number; name?: string | null; code?: string | null } | null
): string {
    const directKey = matchCompanyBankKey(bankName)
    if (directKey && BANK_KEY_TO_ACCOUNT_CODE[directKey]) {
        return BANK_KEY_TO_ACCOUNT_CODE[directKey]
    }
    if (!bankName || !bankName.trim()) {
        const defName = getDefaultCompanyBankForBranch(branch)
        const defKey = matchCompanyBankKey(defName)
        if (defKey && BANK_KEY_TO_ACCOUNT_CODE[defKey]) {
            return BANK_KEY_TO_ACCOUNT_CODE[defKey]
        }
    }
    return '1129'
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

let seededAccountsOnce = false

/**
 * Ensures the default Chart of Accounts exists in GlAccount and returns a Map<code, { id, code, name, type, normalSide }>.
 */
export async function ensureChartOfAccounts() {
    if (!seededAccountsOnce) {
        const existing = await prisma.glAccount.findMany({ select: { code: true } })
        const existingSet = new Set(existing.map(a => a.code))
        const missing = DEFAULT_CHART_OF_ACCOUNTS.filter(a => !existingSet.has(a.code))
        if (missing.length > 0) {
            await prisma.glAccount.createMany({
                data: missing.map(a => ({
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
        seededAccountsOnce = true
    }

    const all = await prisma.glAccount.findMany({ orderBy: { code: 'asc' } })
    const byCode = new Map<string, (typeof all)[number]>()
    for (const acc of all) byCode.set(acc.code, acc)
    return byCode
}

/**
 * SAP OB52 Fiscal Period Lock Check: returns locked=true if the period is CLOSED.
 */
export async function checkFiscalPeriodLocked(date?: Date | string | null) {
    const periodKey = toPeriodKey(date)
    try {
        const period = await prisma.fiscalPeriod.findUnique({ where: { periodKey } })
        if (period && period.status === 'CLOSED') {
            return {
                locked: true,
                periodKey,
                label: period.label || formatArabicPeriodLabel(periodKey),
                closedByName: period.closedByName || 'المدير',
                error: `الفترة المحاسبية (${period.label || formatArabicPeriodLabel(periodKey)}) مقفلة محاسبياً ولا يُسمح بالتسجيل أو التعديل فيها. يمكن للمدير إعادة فتحها مؤقتاً من مركز المحاسبة أو التسجيل في فترة مفتوحة.`
            }
        }
        return {
            locked: false,
            periodKey,
            label: period?.label || formatArabicPeriodLabel(periodKey),
            closedByName: null,
            error: null
        }
    } catch (err: any) {
        // Fail-safe if FiscalPeriod table hasn't been pushed yet on an environment
        if (err?.code === 'P2021') {
            return {
                locked: false,
                periodKey,
                label: formatArabicPeriodLabel(periodKey),
                closedByName: null,
                error: null
            }
        }
        throw err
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
        | 'TREASURY_TRANSFER'
        | 'SCRAP_SALE'
        | 'EMPLOYEE_LOAN'
        | 'EMPLOYEE_LOAN_REPAYMENT'
        | 'OPENING_BALANCE'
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

/**
 * Core Atomic Double-Entry Posting Engine (SAP ACDOCA Invariant: Total Debit === Total Credit).
 */
export async function createBalancedJournalEntry(input: CreateJournalEntryInput) {
    const entryDate = input.entryDate ? new Date(input.entryDate) : new Date()
    const periodKey = toPeriodKey(entryDate)

    if (!input.skipPeriodCheck) {
        const lock = await checkFiscalPeriodLocked(entryDate)
        if (lock.locked) {
            throw new Error(lock.error || 'الفترة المحاسبية مقفلة')
        }
    }

    const accountMap = await ensureChartOfAccounts()

    // Normalize & filter non-zero lines
    const normalizedLines = input.lines
        .map(l => ({
            ...l,
            debit: round2(Math.max(0, Number(l.debit) || 0)),
            credit: round2(Math.max(0, Number(l.credit) || 0))
        }))
        .filter(l => l.debit > 0.005 || l.credit > 0.005)

    if (normalizedLines.length < 2) {
        return null // Nothing balanced to post (e.g., 0-value record)
    }

    // Consolidate tiny rounding residual (<= 1 SDG) cleanly if needed, otherwise strictly reject unbalanced entries
    const totalDebit = round2(normalizedLines.reduce((s, l) => s + l.debit, 0))
    const totalCredit = round2(normalizedLines.reduce((s, l) => s + l.credit, 0))
    const diff = round2(totalDebit - totalCredit)

    if (Math.abs(diff) > 1) {
        throw new Error(
            `القيد المحاسبي غير متوازن! إجمالي المدين (${totalDebit.toLocaleString()}) لا يساوي إجمالي الدائن (${totalCredit.toLocaleString()}) — الفرق: ${diff.toLocaleString()} ج.س`
        )
    }
    // Absorb sub-1-SDG floating rounding into the largest matching side
    if (Math.abs(diff) > 0 && Math.abs(diff) <= 1) {
        if (diff > 0) {
            const target = normalizedLines.find(l => l.credit > 0)
            if (target) target.credit = round2(target.credit + diff)
        } else {
            const target = normalizedLines.find(l => l.debit > 0)
            if (target) target.debit = round2(target.debit + Math.abs(diff))
        }
    }

    const finalDebit = round2(normalizedLines.reduce((s, l) => s + l.debit, 0))
    const finalCredit = round2(normalizedLines.reduce((s, l) => s + l.credit, 0))

    // Resolve GlAccount IDs
    const resolvedLines = normalizedLines.map(l => {
        const acc = accountMap.get(l.accountCode)
        if (!acc) {
            throw new Error(`رمز الحساب المحاسبي (${l.accountCode}) غير موجود في شجرة الحسابات`)
        }
        return {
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
            branchId: l.branchId || input.branchId || 1
        }
    })

    // Idempotency check for system-generated entries
    if (input.sourceType !== 'MANUAL' && input.sourceId != null) {
        const existing = await prisma.journalEntry.findUnique({
            where: {
                sourceType_sourceId: {
                    sourceType: input.sourceType,
                    sourceId: input.sourceId
                }
            },
            include: { lines: true }
        })
        if (existing) {
            if (!input.upsert) {
                return existing
            }
            // Replace lines cleanly on edit (only if not reversed)
            if (existing.status === 'POSTED') {
                return prisma.$transaction(async tx => {
                    await tx.journalLine.deleteMany({ where: { entryId: existing.id } })
                    return tx.journalEntry.update({
                        where: { id: existing.id },
                        data: {
                            entryDate,
                            periodKey,
                            sourceRef: input.sourceRef || existing.sourceRef,
                            description: input.description,
                            currency: input.currency || 'SDG',
                            exchangeRate: input.exchangeRate || 1,
                            totalDebit: finalDebit,
                            totalCredit: finalCredit,
                            branchId: input.branchId || 1,
                            lines: { create: resolvedLines }
                        },
                        include: { lines: { include: { account: true } }, branch: true }
                    })
                })
            }
            return existing
        }
    }

    return prisma.$transaction(async tx => {
        const maxRow = await tx.journalEntry.aggregate({ _max: { entryNumber: true } })
        const nextNum = (maxRow._max.entryNumber || 0) + 1

        return tx.journalEntry.create({
            data: {
                entryNumber: nextNum,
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
                branchId: input.branchId || 1,
                createdById: input.createdById ?? null,
                createdByName: input.createdByName || null,
                lines: {
                    create: resolvedLines
                }
            },
            include: {
                lines: { include: { account: true } },
                branch: true
            }
        })
    })
}

/**
 * SAP Immutability: Reverse a posted JournalEntry instead of deleting it.
 */
export async function reverseJournalEntry(params: {
    entryId: number
    reason?: string
    userId?: number | null
    userName?: string | null
}) {
    const original = await prisma.journalEntry.findUnique({
        where: { id: params.entryId },
        include: { lines: { include: { account: true } } }
    })
    if (!original) throw new Error('القيد المحاسبي غير موجود')
    if (original.status === 'REVERSED') throw new Error('تم عكس هذا القيد مسبقاً')

    // Ensure target reversal period (today) is open
    const lock = await checkFiscalPeriodLocked(new Date())
    if (lock.locked) throw new Error(lock.error || 'الفترة الحالية مقفلة')

    const reversal = await createBalancedJournalEntry({
        entryDate: new Date(),
        sourceType: 'REVERSAL',
        sourceId: original.id,
        sourceRef: `عكس قيد #${original.entryNumber}`,
        description: `قيد عكسي للقيد #${original.entryNumber}: ${original.description}${params.reason ? ` — السبب: ${params.reason}` : ''}`,
        currency: original.currency,
        exchangeRate: original.exchangeRate,
        branchId: original.branchId,
        createdById: params.userId ?? null,
        createdByName: params.userName || 'المدير',
        reversalOfId: original.id,
        lines: original.lines.map(l => ({
            accountCode: l.account.code,
            debit: l.credit,
            credit: l.debit,
            currency: l.currency,
            amountForeign: l.amountForeign,
            exchangeRate: l.exchangeRate,
            memo: `عكس: ${l.memo || original.description}`,
            costCenter: l.costCenter,
            partyType: (l.partyType as any) || null,
            partyId: l.partyId,
            partyName: l.partyName,
            branchId: l.branchId
        }))
    })

    if (reversal) {
        await prisma.journalEntry.update({
            where: { id: original.id },
            data: { status: 'REVERSED', reversedById: reversal.id }
        })
    }

    return reversal
}

// ============================================================================
// AUTOMATED SUB-LEDGER → UNIVERSAL JOURNAL POSTERS
// ============================================================================

function parseBankTransfersJson(raw?: string | null): Array<{
    bank?: string
    bankName?: string
    amount?: number
    destinationType?: string
    supplierId?: number | null
    supplierName?: string | null
    ref?: string
}> {
    if (!raw) return []
    try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

/**
 * Posts a Sale invoice to the Universal Journal (Revenue + Cash/Banks/SupplierDirect/Cheques/CustomerAdvance/AR + COGS/Inventory).
 * Automatically reconstructs sale-day figures if subsequent credit installments exist (preventing double-count during backfill).
 */
export async function postSaleJournal(
    saleId: number,
    options?: { upsert?: boolean; skipPeriodCheck?: boolean }
) {
    try {
        const sale = await prisma.sale.findUnique({
            where: { id: saleId },
            include: {
                items: { include: { product: true } },
                payments: { orderBy: { createdAt: 'asc' } },
                branch: true,
                createdBy: { select: { id: true, fullName: true, username: true } }
            }
        })
        if (!sale || sale.status === 'QUOTATION' || (sale.total || 0) <= 0) return null

        const branchLabel = sale.branch?.name || `فرع #${sale.branchId}`
        const saleTime = new Date(sale.createdAt).getTime()

        // Identify subsequent installment payments (created > 10s after the sale itself)
        const subsequentPayments = sale.payments.filter(
            p => new Date(p.createdAt).getTime() - saleTime > 10000
        )

        const subCash = subsequentPayments
            .filter(p => p.paymentMethod === 'CASH')
            .reduce((s, p) => s + (p.amount || 0), 0)
        const subBankTotal = subsequentPayments
            .filter(p => p.paymentMethod === 'BANK')
            .reduce((s, p) => s + (p.amount || 0), 0)
        const subSupplierDirect = subsequentPayments
            .filter(p => p.paymentMethod === 'BANK' && p.destinationType === 'SUPPLIER')
            .reduce((s, p) => s + (p.amount || 0), 0)

        // Reconstruct sale-day invoice total & channels accurately
        const saleDayTotal = round2(
            subsequentPayments.length > 0 && sale.originalTotal && sale.originalTotal > 0
                ? sale.originalTotal
                : sale.total
        )

        let initCash = round2(Math.max(0, (sale.cashAmount || 0) - subCash))
        let initBankTotal = round2(Math.max(0, (sale.bankAmount || 0) - subBankTotal))
        let initSupplierDirect = round2(Math.max(0, (sale.supplierTransferAmount || 0) - subSupplierDirect))
        let initCheque = round2(Math.max(0, sale.chequeAmount || 0))
        let initBalance = round2(Math.max(0, sale.balanceAmount || 0))

        // Legacy fallback when channel fields were all 0 on older rows
        const channelSum = round2(initCash + initBankTotal + initCheque + initBalance)
        const subPaidTotal = subsequentPayments.reduce((s, p) => s + (p.amount || 0), 0)
        const expectedInitPaid = round2(Math.max(0, (sale.paidAmount || 0) - subPaidTotal))

        if (channelSum <= 0.01 && expectedInitPaid > 0) {
            if (sale.paymentMethod === 'BANK') initBankTotal = expectedInitPaid
            else if (sale.paymentMethod === 'CHEQUE') initCheque = expectedInitPaid
            else if (sale.paymentMethod === 'CUSTOMER_BALANCE') initBalance = expectedInitPaid
            else initCash = expectedInitPaid
        }

        const totalInitCollected = round2(initCash + initBankTotal + initCheque + initBalance)
        const initSurplus = round2(Math.max(0, totalInitCollected - saleDayTotal))
        const initReceivable = round2(Math.max(0, saleDayTotal - totalInitCollected))

        const lines: JournalLineInput[] = []

        // 1. Cash collected
        if (initCash > 0.01) {
            lines.push({
                accountCode: '1110',
                debit: initCash,
                memo: `تحصيل نقدي — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        // 2. Bank transfers (split cleanly across the 5 company banks + direct supplier transfers!)
        if (initBankTotal > 0.01) {
            const parsedRows = parseBankTransfersJson(sale.bankTransfers)
            // Exclude rows added by subsequent payments if possible (tail rows match subPayments count)
            const initialRows =
                subsequentPayments.length > 0 && parsedRows.length > subsequentPayments.filter(p => p.paymentMethod === 'BANK').length
                    ? parsedRows.slice(0, parsedRows.length - subsequentPayments.filter(p => p.paymentMethod === 'BANK').length)
                    : subsequentPayments.length === 0
                    ? parsedRows
                    : []

            const bankBuckets = new Map<string, number>()
            let allocatedBank = 0
            let allocatedSupplier = 0

            for (const row of initialRows) {
                const amt = round2(Number(row.amount) || 0)
                if (amt <= 0) continue
                if (row.destinationType === 'SUPPLIER') {
                    allocatedSupplier = round2(allocatedSupplier + amt)
                } else {
                    const code = resolveBankAccountCode(row.bank || row.bankName || sale.bankName, sale.branch)
                    bankBuckets.set(code, round2((bankBuckets.get(code) || 0) + amt))
                }
                allocatedBank = round2(allocatedBank + amt)
            }

            if (allocatedBank > 0 && Math.abs(allocatedBank - initBankTotal) <= Math.max(5, initBankTotal * 0.02)) {
                // Scale tiny rounding difference cleanly
                const scaleDiff = round2(initBankTotal - allocatedBank)
                if (allocatedSupplier > 0) {
                    lines.push({
                        accountCode: '1160',
                        debit: allocatedSupplier,
                        memo: `تحويل مباشر من العميل للمورد — فاتورة #${sale.invoiceNumber || sale.id}`,
                        costCenter: branchLabel,
                        partyType: 'SUPPLIER',
                        partyName: sale.customer,
                        branchId: sale.branchId
                    })
                }
                let firstBankAdjusted = false
                for (const [code, amt] of Array.from(bankBuckets.entries())) {
                    const finalAmt = !firstBankAdjusted ? round2(amt + scaleDiff) : amt
                    firstBankAdjusted = true
                    if (finalAmt > 0.01) {
                        lines.push({
                            accountCode: code,
                            debit: finalAmt,
                            memo: `تحويل بنكي — فاتورة #${sale.invoiceNumber || sale.id}`,
                            costCenter: branchLabel,
                            partyType: 'CUSTOMER',
                            partyId: sale.customerId,
                            partyName: sale.customer,
                            branchId: sale.branchId
                        })
                    }
                }
            } else {
                // Fallback single split between supplier-direct and primary bank
                const supAmt = round2(Math.min(initBankTotal, initSupplierDirect))
                const compBankAmt = round2(Math.max(0, initBankTotal - supAmt))
                if (supAmt > 0.01) {
                    lines.push({
                        accountCode: '1160',
                        debit: supAmt,
                        memo: `تحويل مباشر من العميل للمورد — فاتورة #${sale.invoiceNumber || sale.id}`,
                        costCenter: branchLabel,
                        partyType: 'SUPPLIER',
                        branchId: sale.branchId
                    })
                }
                if (compBankAmt > 0.01) {
                    const code = resolveBankAccountCode(sale.bankName, sale.branch)
                    lines.push({
                        accountCode: code,
                        debit: compBankAmt,
                        memo: `تحويل بنكي (${sale.bankName || 'بنك الفرع'}) — فاتورة #${sale.invoiceNumber || sale.id}`,
                        costCenter: branchLabel,
                        partyType: 'CUSTOMER',
                        partyId: sale.customerId,
                        partyName: sale.customer,
                        branchId: sale.branchId
                    })
                }
            }
        }

        // 3. Cheques receivable
        if (initCheque > 0.01) {
            lines.push({
                accountCode: '1130',
                debit: initCheque,
                memo: `شيك وارد #${sale.chequeNumber || ''} — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        // 4. Deducted from Customer Advance Balance (reduces 2120 Liability)
        if (initBalance > 0.01) {
            lines.push({
                accountCode: '2120',
                debit: initBalance,
                memo: `خصم من رصيد العميل المودع — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        // 5. Credit Receivable (AR 1140)
        if (initReceivable > 0.01) {
            lines.push({
                accountCode: '1140',
                debit: initReceivable,
                memo: `مديونية آجلة على العميل (${sale.customer || 'عميل'}) — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        // 6. Credit Sales Revenue (4100)
        lines.push({
            accountCode: '4100',
            credit: saleDayTotal,
            memo: `إيراد مبيعات — فاتورة #${sale.invoiceNumber || sale.id} (${sale.customer || 'عميل نقدي'})`,
            costCenter: branchLabel,
            partyType: 'CUSTOMER',
            partyId: sale.customerId,
            partyName: sale.customer,
            branchId: sale.branchId
        })

        // 7. Credit Customer Advances (2120) if overpayment surplus transferred to balance
        if (initSurplus > 0.01) {
            lines.push({
                accountCode: '2120',
                credit: initSurplus,
                memo: `فائض سداد مرحّل لرصيد العميل (${sale.customer || 'عميل'}) — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        // 8. Real-time COGS & Inventory reduction (SAP SD→FI→MM Integration using exact per-ton landed transport cost!)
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
                if (landed.hasValidCost && landed.landedUnitCostSDG > 0) {
                    return sum + landed.landedUnitCostSDG * (it.quantity || 0)
                }
                return sum
            }, 0)
        )
        if (cogsSDG > 0.01) {
            lines.push({
                accountCode: '5100',
                debit: cogsSDG,
                memo: `تكلفة البضاعة المباعة — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                branchId: sale.branchId
            })
            lines.push({
                accountCode: '1150',
                credit: cogsSDG,
                memo: `صرف مخزني — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                branchId: sale.branchId
            })
        }

        return await createBalancedJournalEntry({
            entryDate: sale.createdAt,
            sourceType: 'SALE',
            sourceId: sale.id,
            sourceRef: `فاتورة بيع #${sale.invoiceNumber || sale.id}`,
            description: `قيد مبيعات فاتورة #${sale.invoiceNumber || sale.id} — العميل: ${sale.customer || 'عميل نقدي'}`,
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
        console.error('[SAP-FI] postSaleJournal error for sale', saleId, err)
        return null
    }
}

/**
 * Posts a subsequent credit installment payment (from /api/sales/[id]/pay).
 */
export async function postSalePaymentJournal(
    paymentId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const payment = await prisma.payment.findUnique({
            where: { id: paymentId },
            include: {
                sale: {
                    include: { branch: true }
                }
            }
        })
        if (!payment || !payment.sale || (payment.amount || 0) <= 0) return null

        const sale = payment.sale
        // Skip the initial down-payment row automatically created at sale creation time (already in SALE entry!)
        if (Math.abs(new Date(payment.createdAt).getTime() - new Date(sale.createdAt).getTime()) <= 10000) {
            return null
        }

        const branchLabel = sale.branch?.name || `فرع #${sale.branchId}`
        const debitCode =
            payment.paymentMethod === 'BANK'
                ? payment.destinationType === 'SUPPLIER'
                    ? '1160'
                    : resolveBankAccountCode(payment.bankName, sale.branch)
                : payment.paymentMethod === 'CHEQUE'
                ? '1130'
                : '1110'

        // Check if floating FX revaluation generated realized FX gain on this installment
        let fxGain = 0
        if (payment.pricingSnapshot) {
            try {
                const snap = JSON.parse(payment.pricingSnapshot)
                if (snap.mode === 'FLOATING_USD' && snap.settledUSD > 0 && snap.saleExchangeRate > 0 && snap.paymentExchangeRate > snap.saleExchangeRate) {
                    fxGain = round2(snap.settledUSD * (snap.paymentExchangeRate - snap.saleExchangeRate))
                } else if (snap.mode === 'FLOATING_AED' && snap.settledAED > 0 && snap.saleAedRate > 0 && snap.paymentAedRate > snap.saleAedRate) {
                    fxGain = round2(snap.settledAED * (snap.paymentAedRate - snap.saleAedRate))
                }
            } catch {}
        }

        const totalAmt = round2(payment.amount)
        const cappedFxGain = fxGain > 0 && fxGain < totalAmt ? fxGain : 0
        const arCredit = round2(totalAmt - cappedFxGain)

        const lines: JournalLineInput[] = [
            {
                accountCode: debitCode,
                debit: totalAmt,
                memo: `تحصيل قسط فاتورة #${sale.invoiceNumber || sale.id}${payment.bankRef ? ` — إشعار #${payment.bankRef}` : ''}`,
                costCenter: branchLabel,
                partyType: payment.destinationType === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER',
                partyId: payment.destinationType === 'SUPPLIER' ? payment.supplierId : sale.customerId,
                partyName: payment.destinationType === 'SUPPLIER' ? payment.supplierName : sale.customer,
                branchId: sale.branchId
            },
            {
                accountCode: '1140',
                credit: arCredit,
                memo: `سداد ذمة عميل (${sale.customer || 'عميل'}) — فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            }
        ]

        if (cappedFxGain > 0.01) {
            lines.push({
                accountCode: '4300',
                credit: cappedFxGain,
                memo: `ربح فرق صرف محقق عند سداد فاتورة #${sale.invoiceNumber || sale.id}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: sale.customerId,
                partyName: sale.customer,
                branchId: sale.branchId
            })
        }

        return await createBalancedJournalEntry({
            entryDate: payment.createdAt,
            sourceType: 'SALE_PAYMENT',
            sourceId: payment.id,
            sourceRef: `سند قبض #${payment.id} / فاتورة #${sale.invoiceNumber || sale.id}`,
            description: `تحصيل دفعة مديونية من (${sale.customer || 'عميل'}) على فاتورة #${sale.invoiceNumber || sale.id}`,
            currency: 'SDG',
            exchangeRate: payment.exchangeRateUsed || 1,
            branchId: sale.branchId,
            createdById: payment.createdById,
            lines,
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postSalePaymentJournal error for payment', paymentId, err)
        return null
    }
}

/**
 * Posts a Sale Return (Dr 4110 Sales Returns / Cr 1110 Cash).
 */
export async function postSaleReturnJournal(
    returnId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const ret = await prisma.saleReturn.findUnique({
            where: { id: returnId },
            include: {
                sale: { select: { invoiceNumber: true, customer: true, customerId: true } },
                branch: true
            }
        })
        if (!ret || (ret.totalRefund || 0) <= 0) return null

        const branchLabel = ret.branch?.name || `فرع #${ret.branchId}`
        const amt = round2(ret.totalRefund)

        return await createBalancedJournalEntry({
            entryDate: ret.createdAt,
            sourceType: 'SALE_RETURN',
            sourceId: ret.id,
            sourceRef: `مرتجع مبيعات #${ret.returnNumber || ret.id}`,
            description: `قيد مرتجع بضاعة — فاتورة #${ret.sale?.invoiceNumber || ret.saleId} (${ret.sale?.customer || 'عميل'})`,
            branchId: ret.branchId,
            createdById: ret.createdById,
            lines: [
                {
                    accountCode: '4110',
                    debit: amt,
                    memo: ret.reason || 'مرتجع مبيعات',
                    costCenter: branchLabel,
                    partyType: 'CUSTOMER',
                    partyId: ret.sale?.customerId,
                    partyName: ret.sale?.customer,
                    branchId: ret.branchId
                },
                {
                    accountCode: '1110',
                    credit: amt,
                    memo: `رد مبلغ مرتجع للعميل (${ret.sale?.customer || 'عميل'})`,
                    costCenter: branchLabel,
                    partyType: 'CUSTOMER',
                    partyId: ret.sale?.customerId,
                    partyName: ret.sale?.customer,
                    branchId: ret.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postSaleReturnJournal error for return', returnId, err)
        return null
    }
}

/**
 * Posts a Purchase invoice (Dr 1150 Inventory / Cr 1160 Supplier Advances or 2110 AP or 1110 Cash or 112x Bank or 2130 Cheques Payable).
 */
export async function postPurchaseJournal(
    purchaseId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const purchase = await prisma.purchase.findUnique({
            where: { id: purchaseId },
            include: { branch: true }
        })
        if (!purchase || (purchase.total || 0) <= 0) return null

        const branchLabel = purchase.branch?.name || `فرع #${purchase.branchId}`
        const total = round2(purchase.total)
        const lines: JournalLineInput[] = [
            {
                accountCode: '1150',
                debit: total,
                memo: `مشتريات بضاعة من (${purchase.supplier || 'مورد'}) — فاتورة #${purchase.invoiceNumber || purchase.id}`,
                costCenter: branchLabel,
                partyType: 'SUPPLIER',
                partyId: purchase.supplierId,
                partyName: purchase.supplier,
                branchId: purchase.branchId
            }
        ]

        const isDepositOnly =
            purchase.paymentMethod === 'DEPOSIT' || purchase.paymentMethod === 'DEPOSIT_DEDUCTION'
        const depUsed = round2(
            isDepositOnly ? total : Math.min(total, Math.max(0, purchase.depositDeducted || 0))
        )
        const remainder = round2(Math.max(0, total - depUsed))

        if (depUsed > 0.01) {
            lines.push({
                accountCode: '1160',
                credit: depUsed,
                memo: `خصم من رصيدنا المسبق لدى المورد (${purchase.supplier || 'مورد'})`,
                costCenter: branchLabel,
                partyType: 'SUPPLIER',
                partyId: purchase.supplierId,
                partyName: purchase.supplier,
                branchId: purchase.branchId
            })
        }

        if (remainder > 0.01) {
            const creditCode =
                purchase.paymentMethod === 'CREDIT'
                    ? '2110'
                    : purchase.paymentMethod === 'BANK'
                    ? resolveBankAccountCode(purchase.bankName, purchase.branch)
                    : purchase.paymentMethod === 'CHEQUE'
                    ? '2130'
                    : '1110'
            lines.push({
                accountCode: creditCode,
                credit: remainder,
                memo: `سداد/استحقاق مشتريات #${purchase.invoiceNumber || purchase.id} (${purchase.supplier || 'مورد'})`,
                costCenter: branchLabel,
                partyType: 'SUPPLIER',
                partyId: purchase.supplierId,
                partyName: purchase.supplier,
                branchId: purchase.branchId
            })
        }

        return await createBalancedJournalEntry({
            entryDate: purchase.createdAt,
            sourceType: 'PURCHASE',
            sourceId: purchase.id,
            sourceRef: `مشتريات #${purchase.invoiceNumber || purchase.id}`,
            description: `قيد مشتريات من المورد (${purchase.supplier || 'مورد عام'})`,
            currency: purchase.currency || 'SDG',
            exchangeRate: purchase.currencyRate || 1,
            branchId: purchase.branchId,
            lines,
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postPurchaseJournal error for purchase', purchaseId, err)
        return null
    }
}

/**
 * Posts an Expense entry (auto-skipping Purchase-linked and SaleReturn-linked auto-expenses to guarantee zero double-counting).
 */
export async function postExpenseJournal(
    expenseId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const exp = await prisma.expense.findUnique({
            where: { id: expenseId },
            include: { branch: true, employee: true, supplier: true }
        })
        if (!exp || (exp.amount || 0) <= 0) return null
        if (exp.category === 'سعر الصرف' || exp.category === 'مشتريات' || exp.category === 'مرتجع مبيعات') {
            return null // Owned by Purchase / SaleReturn journal entries!
        }

        const branchLabel = exp.branch?.name || `فرع #${exp.branchId}`
        const debitCode = resolveExpenseAccountCode(exp.category, exp.employeeId)
        const creditCode =
            exp.paymentMethod === 'BANK'
                ? resolveBankAccountCode(exp.bankName, exp.branch)
                : exp.paymentMethod === 'CHEQUE'
                ? '2130'
                : '1110'
        const amt = round2(exp.amount)

        return await createBalancedJournalEntry({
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
                {
                    accountCode: debitCode,
                    debit: amt,
                    amountForeign: exp.amountUSD ?? null,
                    currency: exp.amountUSD ? 'USD' : 'SDG',
                    exchangeRate: exp.exchangeRateUsed || 1,
                    memo: exp.description,
                    costCenter: branchLabel,
                    partyType: exp.supplierId ? 'SUPPLIER' : exp.employeeId ? 'EMPLOYEE' : null,
                    partyId: exp.supplierId || exp.employeeId || null,
                    partyName: exp.supplier?.name || exp.employee?.name || null,
                    branchId: exp.branchId
                },
                {
                    accountCode: creditCode,
                    credit: amt,
                    memo: `${exp.paymentMethod === 'BANK' ? exp.bankName || 'تحويل بنكي' : 'صرف نقدي'} — ${exp.category}`,
                    costCenter: branchLabel,
                    branchId: exp.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postExpenseJournal error for expense', expenseId, err)
        return null
    }
}

/**
 * Posts a Customer Advance Deposit (skipping SALE_SURPLUS auto-deposits already credited inside SALE entry).
 */
export async function postCustomerDepositJournal(
    depositId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const dep = await prisma.customerDeposit.findUnique({
            where: { id: depositId },
            include: { customer: true, branch: true }
        })
        if (!dep || (dep.amount || 0) <= 0) return null
        if (dep.paymentMethod === 'SALE_SURPLUS' || dep.description?.startsWith('فائض سداد')) {
            return null // Already credited to 2120 inside SALE / SALE_PAYMENT!
        }

        const branchLabel = dep.branch?.name || `فرع #${dep.branchId}`
        const rate = dep.currency === 'SDG' ? 1 : dep.currencyRate || 1
        const amountSDG = round2(dep.currency === 'SDG' ? dep.amount : dep.amount * rate)
        if (amountSDG <= 0.01) return null

        const lines: JournalLineInput[] = []
        const supplierSDG = round2(
            dep.supplierTransferAmount > 0
                ? Math.min(amountSDG, dep.currency === 'SDG' ? dep.supplierTransferAmount : dep.supplierTransferAmount * rate)
                : dep.destinationType === 'SUPPLIER'
                ? amountSDG
                : 0
        )
        const companySDG = round2(Math.max(0, amountSDG - supplierSDG))

        if (supplierSDG > 0.01) {
            lines.push({
                accountCode: '1160',
                debit: supplierSDG,
                memo: `توريد عميل (${dep.customer.name}) مباشر لحساب المورد (${dep.supplierName || ''})`,
                costCenter: branchLabel,
                partyType: 'SUPPLIER',
                partyId: dep.supplierId,
                partyName: dep.supplierName,
                branchId: dep.branchId
            })
        }

        if (companySDG > 0.01) {
            const debitCode =
                dep.paymentMethod === 'BANK'
                    ? resolveBankAccountCode(dep.bankName, dep.branch)
                    : dep.paymentMethod === 'CHEQUE'
                    ? '1130'
                    : '1110'
            lines.push({
                accountCode: debitCode,
                debit: companySDG,
                amountForeign: dep.currency !== 'SDG' ? dep.amount : null,
                currency: dep.currency,
                exchangeRate: rate,
                memo: `إيداع عميل (${dep.customer.name})${dep.bankRef ? ` — إشعار #${dep.bankRef}` : ''}`,
                costCenter: branchLabel,
                partyType: 'CUSTOMER',
                partyId: dep.customerId,
                partyName: dep.customer.name,
                branchId: dep.branchId
            })
        }

        lines.push({
            accountCode: '2120',
            credit: amountSDG,
            amountForeign: dep.currency !== 'SDG' ? dep.amount : null,
            currency: dep.currency,
            exchangeRate: rate,
            memo: `رصيد مقدم للعميل (${dep.customer.name})`,
            costCenter: branchLabel,
            partyType: 'CUSTOMER',
            partyId: dep.customerId,
            partyName: dep.customer.name,
            branchId: dep.branchId
        })

        return await createBalancedJournalEntry({
            entryDate: dep.date || dep.createdAt,
            sourceType: 'CUSTOMER_DEPOSIT',
            sourceId: dep.id,
            sourceRef: `إيداع عميل #${dep.id}`,
            description: `توريد/إيداع في حساب العميل (${dep.customer.name})`,
            currency: dep.currency || 'SDG',
            exchangeRate: rate,
            branchId: dep.branchId,
            lines,
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postCustomerDepositJournal error for deposit', depositId, err)
        return null
    }
}

/**
 * Posts a standalone Supplier Deposit (skips rows already posted via Expense or Customer Direct Transfer).
 */
export async function postSupplierDepositJournal(
    depositId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const dep = await prisma.supplierDeposit.findUnique({
            where: { id: depositId },
            include: { supplier: true, branch: true }
        })
        if (!dep || (dep.amount || 0) <= 0) return null
        if (dep.expenseId != null || dep.sourceType === 'CUSTOMER_DIRECT_TRANSFER') {
            return null // Already posted cleanly via EXPENSE (1160) or SALE/CUSTOMER_DEPOSIT!
        }

        const branchLabel = dep.branch?.name || `فرع #${dep.branchId}`
        const rate = dep.currency === 'SDG' ? 1 : dep.currencyRate || 1
        const amountSDG = round2(dep.currency === 'SDG' ? dep.amount : dep.amount * rate)
        if (amountSDG <= 0.01) return null

        const creditCode =
            dep.paymentMethod === 'BANK'
                ? resolveBankAccountCode(dep.bankName, dep.branch)
                : dep.paymentMethod === 'CHEQUE'
                ? '2130'
                : '1110'

        return await createBalancedJournalEntry({
            entryDate: dep.date || dep.createdAt,
            sourceType: 'SUPPLIER_DEPOSIT',
            sourceId: dep.id,
            sourceRef: `توريد مورد #${dep.id}`,
            description: `إيداع مسبق لدى المورد (${dep.supplier.name})`,
            currency: dep.currency || 'SDG',
            exchangeRate: rate,
            branchId: dep.branchId,
            lines: [
                {
                    accountCode: '1160',
                    debit: amountSDG,
                    amountForeign: dep.currency !== 'SDG' ? dep.amount : null,
                    currency: dep.currency,
                    exchangeRate: rate,
                    memo: dep.description || `دفعة مقدمة للمورد (${dep.supplier.name})`,
                    costCenter: branchLabel,
                    partyType: 'SUPPLIER',
                    partyId: dep.supplierId,
                    partyName: dep.supplier.name,
                    branchId: dep.branchId
                },
                {
                    accountCode: creditCode,
                    credit: amountSDG,
                    memo: `تحويل/صرف للمورد (${dep.supplier.name})`,
                    costCenter: branchLabel,
                    branchId: dep.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postSupplierDepositJournal error for deposit', depositId, err)
        return null
    }
}

/**
 * Posts an internal Treasury Transfer between Cash/Banks.
 */
export async function postTreasuryTransferJournal(
    transferId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const tr = await prisma.treasuryTransfer.findUnique({
            where: { id: transferId },
            include: { fromAccount: true, toAccount: true, branch: true }
        })
        if (!tr || (tr.amount || 0) <= 0) return null

        const branchLabel = tr.branch?.name || `فرع #${tr.branchId}`
        const fromCode =
            tr.fromAccount.type === 'CASH'
                ? '1110'
                : resolveBankAccountCode(tr.fromAccount.bankKey || tr.fromAccount.name, tr.branch)
        const toCode =
            tr.toAccount.type === 'CASH'
                ? '1110'
                : resolveBankAccountCode(tr.toAccount.bankKey || tr.toAccount.name, tr.branch)
        const amt = round2(tr.amount)

        return await createBalancedJournalEntry({
            entryDate: tr.transferDate,
            sourceType: 'TREASURY_TRANSFER',
            sourceId: tr.id,
            sourceRef: `تحويل خزنة #${tr.transferNumber}`,
            description: `تحويل مالي داخلي من (${tr.fromAccount.name}) إلى (${tr.toAccount.name})`,
            currency: tr.currency || 'SDG',
            branchId: tr.branchId,
            createdById: tr.createdById,
            createdByName: tr.createdByName,
            lines: [
                {
                    accountCode: toCode,
                    debit: amt,
                    memo: `وارد تحويل داخلي من (${tr.fromAccount.name})${tr.bankRef ? ` — إشعار #${tr.bankRef}` : ''}`,
                    costCenter: branchLabel,
                    partyType: 'BANK',
                    partyName: tr.toAccount.name,
                    branchId: tr.branchId
                },
                {
                    accountCode: fromCode,
                    credit: amt,
                    memo: `صادر تحويل داخلي إلى (${tr.toAccount.name})`,
                    costCenter: branchLabel,
                    partyType: 'BANK',
                    partyName: tr.fromAccount.name,
                    branchId: tr.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postTreasuryTransferJournal error for transfer', transferId, err)
        return null
    }
}

/**
 * Posts a Scrap Sale movement (Dr Cash/Bank / Cr 4200 Scrap Sales Revenue).
 */
export async function postScrapSaleJournal(
    scrapId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const sc = await prisma.scrapMovement.findUnique({
            where: { id: scrapId },
            include: { branch: true }
        })
        if (!sc || sc.type !== 'SALE' || (sc.totalAmount || 0) <= 0) return null

        const branchLabel = sc.branch?.name || `فرع #${sc.branchId}`
        const debitCode =
            sc.paymentMethod === 'BANK'
                ? resolveBankAccountCode(sc.bankName, sc.branch)
                : '1110'
        const amt = round2(sc.totalAmount)

        return await createBalancedJournalEntry({
            entryDate: sc.date,
            sourceType: 'SCRAP_SALE',
            sourceId: sc.id,
            sourceRef: `بيع إسكراب #${sc.movementNumber}`,
            description: `إيراد بيع إسكراب (${sc.productName})${sc.buyerName ? ` — المشتري: ${sc.buyerName}` : ''}`,
            branchId: sc.branchId,
            createdById: sc.createdById,
            createdByName: sc.createdByName,
            lines: [
                {
                    accountCode: debitCode,
                    debit: amt,
                    memo: `تحصيل بيع إسكراب (${sc.productName})`,
                    costCenter: branchLabel,
                    branchId: sc.branchId
                },
                {
                    accountCode: '4200',
                    credit: amt,
                    memo: `إيراد بيع إسكراب — ${sc.quantity} قطعة`,
                    costCenter: branchLabel,
                    branchId: sc.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postScrapSaleJournal error for scrap', scrapId, err)
        return null
    }
}

/**
 * Posts a Scheduled Employee Loan disbursement (Dr 1170 Employee Loans Receivable / Cr 1110 Cash or 112x Bank).
 */
export async function postEmployeeLoanJournal(
    loanId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const loan = await prisma.employeeLoan.findUnique({
            where: { id: loanId },
            include: { employee: true, branch: true }
        })
        if (!loan || (loan.amountSDG || 0) <= 0) return null

        const branchLabel = loan.branch?.name || `فرع #${loan.branchId}`
        const creditCode =
            loan.paymentMethod === 'BANK'
                ? resolveBankAccountCode(loan.bankName, loan.branch)
                : '1110'
        const amt = round2(loan.amountSDG)

        return await createBalancedJournalEntry({
            entryDate: loan.createdAt,
            sourceType: 'EMPLOYEE_LOAN',
            sourceId: loan.id,
            sourceRef: `قرض موظف #LN-${String(loan.loanNumber).padStart(4, '0')}`,
            description: `صرف قرض/سلفة مجدولة للموظف (${loan.employee?.name || 'موظف'}) — ${loan.installmentsCount} أقساط`,
            currency: loan.currency || 'SDG',
            exchangeRate: loan.exchangeRate || 1,
            branchId: loan.branchId,
            createdById: loan.approvedById,
            createdByName: loan.approvedByName,
            lines: [
                {
                    accountCode: '1170',
                    debit: amt,
                    amountForeign: loan.currency === 'USD' ? loan.principalAmount : null,
                    currency: loan.currency || 'SDG',
                    exchangeRate: loan.exchangeRate || 1,
                    memo: `قرض موظف (${loan.employee?.name || 'موظف'})${loan.reason ? ` — ${loan.reason}` : ''}`,
                    costCenter: branchLabel,
                    partyType: 'EMPLOYEE',
                    partyId: loan.employeeId,
                    partyName: loan.employee?.name || null,
                    branchId: loan.branchId
                },
                {
                    accountCode: creditCode,
                    credit: amt,
                    memo: `صرف قرض موظف (${loan.paymentMethod === 'BANK' ? loan.bankName || 'تحويل بنكي' : 'نقدي'})`,
                    costCenter: branchLabel,
                    branchId: loan.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postEmployeeLoanJournal error for loan', loanId, err)
        return null
    }
}

/**
 * Posts an Employee Loan Repayment:
 * - PAYROLL_DEDUCTION: Dr 5210 Salaries Expense / Cr 1170 Employee Loans Receivable
 * - CASH_REPAYMENT: Dr 1110 Cash (or 112x Bank) / Cr 1170 Employee Loans Receivable
 */
export async function postEmployeeLoanRepaymentJournal(
    repaymentId: number,
    options?: { skipPeriodCheck?: boolean }
) {
    try {
        const rep = await prisma.employeeLoanRepayment.findUnique({
            where: { id: repaymentId },
            include: {
                loan: {
                    include: { employee: true, branch: true }
                }
            }
        })
        if (!rep || !rep.loan || (rep.amountSDG || 0) <= 0) return null

        const loan = rep.loan
        const branchLabel = loan.branch?.name || `فرع #${loan.branchId}`
        const isPayroll = rep.source === 'PAYROLL_DEDUCTION'
        const debitCode = isPayroll
            ? '5210'
            : rep.paymentMethod === 'BANK'
            ? resolveBankAccountCode(rep.bankName, loan.branch)
            : '1110'
        const amt = round2(rep.amountSDG)

        return await createBalancedJournalEntry({
            entryDate: rep.paidAt,
            sourceType: 'EMPLOYEE_LOAN_REPAYMENT',
            sourceId: rep.id,
            sourceRef: `قسط قرض #LN-${String(loan.loanNumber).padStart(4, '0')} (${rep.monthKey})`,
            description: isPayroll
                ? `استقطاع قسط قرض من راتب (${loan.employee?.name || 'موظف'}) لشهر ${rep.monthKey}`
                : `سداد نقدي/بنكي لقرض الموظف (${loan.employee?.name || 'موظف'})`,
            currency: loan.currency || 'SDG',
            exchangeRate: loan.exchangeRate || 1,
            branchId: loan.branchId,
            createdById: rep.recordedById,
            createdByName: rep.recordedBy,
            lines: [
                {
                    accountCode: debitCode,
                    debit: amt,
                    memo: isPayroll
                        ? `استحقاق راتب محوَّل لسداد قسط قرض #LN-${String(loan.loanNumber).padStart(4, '0')}`
                        : `تحصيل قسط قرض من الموظف (${loan.employee?.name || 'موظف'})`,
                    costCenter: branchLabel,
                    partyType: 'EMPLOYEE',
                    partyId: loan.employeeId,
                    partyName: loan.employee?.name || null,
                    branchId: loan.branchId
                },
                {
                    accountCode: '1170',
                    credit: amt,
                    memo: `تخفيض رصيد قرض الموظف (${loan.employee?.name || 'موظف'})`,
                    costCenter: branchLabel,
                    partyType: 'EMPLOYEE',
                    partyId: loan.employeeId,
                    partyName: loan.employee?.name || null,
                    branchId: loan.branchId
                }
            ],
            skipPeriodCheck: options?.skipPeriodCheck
        })
    } catch (err) {
        console.error('[SAP-FI] postEmployeeLoanRepaymentJournal error for repayment', repaymentId, err)
        return null
    }
}

/**
 * Idempotent Historical Backfill Engine:
 * Syncs all existing operational documents into the Universal Journal (skipping anything already posted).
 */
export async function syncAllHistoricalJournals() {
    await ensureChartOfAccounts()

    const existing = await prisma.journalEntry.findMany({
        where: { sourceId: { not: null } },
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
        treasuryTransfersPosted: 0,
        scrapSalesPosted: 0,
        employeeLoansPosted: 0,
        employeeLoanRepaymentsPosted: 0,
        totalCreated: 0
    }

    const [
        sales,
        payments,
        returns,
        purchases,
        expenses,
        custDeposits,
        supDeposits,
        transfers,
        scraps,
        empLoans,
        empLoanRepayments
    ] = await Promise.all([
            prisma.sale.findMany({
                where: { status: { not: 'QUOTATION' } },
                select: { id: true },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.payment.findMany({
                select: { id: true },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.saleReturn.findMany({
                select: { id: true },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.purchase.findMany({
                select: { id: true },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.expense.findMany({
                where: { category: { notIn: ['سعر الصرف', 'مشتريات', 'مرتجع مبيعات'] } },
                select: { id: true },
                orderBy: { date: 'asc' }
            }),
            prisma.customerDeposit.findMany({
                where: { paymentMethod: { not: 'SALE_SURPLUS' } },
                select: { id: true },
                orderBy: { date: 'asc' }
            }),
            prisma.supplierDeposit.findMany({
                where: { expenseId: null, sourceType: { not: 'CUSTOMER_DIRECT_TRANSFER' } },
                select: { id: true },
                orderBy: { date: 'asc' }
            }),
            prisma.treasuryTransfer.findMany({
                select: { id: true },
                orderBy: { transferDate: 'asc' }
            }),
            prisma.scrapMovement.findMany({
                where: { type: 'SALE' },
                select: { id: true },
                orderBy: { date: 'asc' }
            }),
            prisma.employeeLoan.findMany({
                where: { status: { not: 'CANCELLED' } },
                select: { id: true },
                orderBy: { createdAt: 'asc' }
            }),
            prisma.employeeLoanRepayment.findMany({
                select: { id: true },
                orderBy: { paidAt: 'asc' }
            })
        ])

    for (const s of sales) {
        if (postedKeys.has(`SALE:${s.id}`)) continue
        const res = await postSaleJournal(s.id, { skipPeriodCheck: true })
        if (res) summary.salesPosted++
    }
    for (const p of payments) {
        if (postedKeys.has(`SALE_PAYMENT:${p.id}`)) continue
        const res = await postSalePaymentJournal(p.id, { skipPeriodCheck: true })
        if (res) summary.paymentsPosted++
    }
    for (const r of returns) {
        if (postedKeys.has(`SALE_RETURN:${r.id}`)) continue
        const res = await postSaleReturnJournal(r.id, { skipPeriodCheck: true })
        if (res) summary.returnsPosted++
    }
    for (const pu of purchases) {
        if (postedKeys.has(`PURCHASE:${pu.id}`)) continue
        const res = await postPurchaseJournal(pu.id, { skipPeriodCheck: true })
        if (res) summary.purchasesPosted++
    }
    for (const e of expenses) {
        if (postedKeys.has(`EXPENSE:${e.id}`)) continue
        const res = await postExpenseJournal(e.id, { skipPeriodCheck: true })
        if (res) summary.expensesPosted++
    }
    for (const cd of custDeposits) {
        if (postedKeys.has(`CUSTOMER_DEPOSIT:${cd.id}`)) continue
        const res = await postCustomerDepositJournal(cd.id, { skipPeriodCheck: true })
        if (res) summary.customerDepositsPosted++
    }
    for (const sd of supDeposits) {
        if (postedKeys.has(`SUPPLIER_DEPOSIT:${sd.id}`)) continue
        const res = await postSupplierDepositJournal(sd.id, { skipPeriodCheck: true })
        if (res) summary.supplierDepositsPosted++
    }
    for (const tr of transfers) {
        if (postedKeys.has(`TREASURY_TRANSFER:${tr.id}`)) continue
        const res = await postTreasuryTransferJournal(tr.id, { skipPeriodCheck: true })
        if (res) summary.treasuryTransfersPosted++
    }
    for (const sc of scraps) {
        if (postedKeys.has(`SCRAP_SALE:${sc.id}`)) continue
        const res = await postScrapSaleJournal(sc.id, { skipPeriodCheck: true })
        if (res) summary.scrapSalesPosted++
    }
    for (const ln of empLoans) {
        if (postedKeys.has(`EMPLOYEE_LOAN:${ln.id}`)) continue
        const res = await postEmployeeLoanJournal(ln.id, { skipPeriodCheck: true })
        if (res) summary.employeeLoansPosted++
    }
    for (const rep of empLoanRepayments) {
        if (postedKeys.has(`EMPLOYEE_LOAN_REPAYMENT:${rep.id}`)) continue
        const res = await postEmployeeLoanRepaymentJournal(rep.id, { skipPeriodCheck: true })
        if (res) summary.employeeLoanRepaymentsPosted++
    }

    summary.totalCreated =
        summary.salesPosted +
        summary.paymentsPosted +
        summary.returnsPosted +
        summary.purchasesPosted +
        summary.expensesPosted +
        summary.customerDepositsPosted +
        summary.supplierDepositsPosted +
        summary.treasuryTransfersPosted +
        summary.scrapSalesPosted +
        summary.employeeLoansPosted +
        summary.employeeLoanRepaymentsPosted

    return summary
}
