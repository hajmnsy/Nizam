export interface CompanyBankOption {
    key: string
    name: string
    glCode: string
    branchId?: number
    isCustom?: boolean
}

export function formatBranchBankName(branchName?: string | null): string {
    const clean = String(branchName || '').trim()
    if (!clean) return 'بنك الفرع 1'
    if (clean.startsWith('بنك') || clean.startsWith('البنك')) return clean
    return `بنك ${clean}`
}

/**
 * Neutral fallback company banks before tenant branches finish hydrating.
 * Actual tenant bank lists are built dynamically from the tenant's real branches
 * (e.g. بنك الفرع 1, بنك الفرع 2, ... or whatever custom names the subscriber chose)
 * plus Management & Reserve accounts and any custom tenant accounts via /api/banks.
 */
export const COMPANY_BANKS: CompanyBankOption[] = [
    { key: 'BANK_BRANCH_1', name: 'بنك الفرع 1', glCode: '1121' },
    { key: 'BANK_MANAGER', name: 'بنك المدير', glCode: '1124' },
    { key: 'BANK_RESERVE', name: 'البنك الاحتياطي', glCode: '1129' }
]

const BRANCH_SLOT_GL_CODES = ['1121', '1122', '1123']

export function buildCompanyBanksFromBranches(
    branches: Array<{ id: number; name: string; code?: string }>,
    customBanks: CompanyBankOption[] = []
): CompanyBankOption[] {
    const list: CompanyBankOption[] = []
    const seen = new Set<string>()
    const pushUnique = (opt: CompanyBankOption) => {
        const norm = opt.name.trim().toLowerCase()
        if (!norm || seen.has(norm)) return
        seen.add(norm)
        list.push(opt)
    }

    if (Array.isArray(branches) && branches.length > 0) {
        branches.forEach((br, idx) => {
            const customForBranch = customBanks.find(c => c.key === `BRANCH_${br.id}`)
            pushUnique({
                key: `BRANCH_${br.id}`,
                name: formatBranchBankName(br.name),
                glCode: customForBranch?.glCode || BRANCH_SLOT_GL_CODES[idx] || `112${idx + 2}`,
                branchId: br.id
            })
        })
    } else {
        pushUnique({ key: 'BANK_BRANCH_1', name: 'بنك الفرع 1', glCode: '1121' })
    }

    pushUnique({ key: 'BANK_MANAGER', name: 'بنك المدير', glCode: '1124' })
    pushUnique({ key: 'BANK_RESERVE', name: 'البنك الاحتياطي', glCode: '1129' })

    for (const cb of customBanks) {
        if (cb.key.startsWith('BRANCH_')) continue
        pushUnique(cb)
    }

    return list
}

export const COMMERCIAL_BANKS: string[] = [
    'بنك الخرطوم (بنكك)',
    'بنك فيصل الإسلامي (فوري)',
    'بنك أم درمان الوطني (أوكاش)',
    'بنك النيل',
    'البنك الأهلي السوداني',
    'بنك العمال الوطني',
    'بنك البركة السوداني',
    'بنك دبي الإسلامي (DIB)',
    'مصرف أبوظبي الإسلامي (ADIB)',
    'بنك الإمارات دبي الوطني (ENBD)',
    'مصرف الشارقة الإسلامي',
    'أخرى (تحديد يدوي)'
]

export const ALL_BANK_NAMES: string[] = [
    ...COMPANY_BANKS.map(b => b.name),
    ...COMMERCIAL_BANKS
]

export function getDefaultCompanyBankForBranch(
    branchName?: string | null,
    availableBanks?: CompanyBankOption[]
): string {
    if (branchName && branchName.trim()) {
        const expected = formatBranchBankName(branchName)
        if (!availableBanks || availableBanks.length === 0) return expected
        const exact = availableBanks.find(b => b.name.trim().toLowerCase() === expected.toLowerCase())
        if (exact) return exact.name
    }
    return availableBanks?.[0]?.name || COMPANY_BANKS[0].name
}
