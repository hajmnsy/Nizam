/**
 * Sudanese-Malaysian Steel Factory — Authoritative 5 Company Bank Accounts
 * Each branch defaults automatically to its dedicated branch bank account,
 * while cashiers can switch freely between any of the 5 company banks or direct-to-supplier transfers.
 */

export interface CompanyBankDefinition {
    key: string
    name: string
    branchCode?: 'alsouq' | 'alghabat' | 'alishlaq' | null
    branchMatchKeywords?: string[]
    isShared?: boolean
}

export const COMPANY_BANKS: CompanyBankDefinition[] = [
    {
        key: 'BANK_SOUQ',
        name: 'بنك السوق',
        branchCode: 'alsouq',
        branchMatchKeywords: ['السوق', 'alsouq', 'souq']
    },
    {
        key: 'BANK_GHABAT',
        name: 'بنك الغابات',
        branchCode: 'alghabat',
        branchMatchKeywords: ['الغابات', 'alghabat', 'ghabat']
    },
    {
        key: 'BANK_MANTIGA',
        name: 'بنك المنطقة',
        branchCode: 'alishlaq',
        branchMatchKeywords: ['الإشلاق', 'الاشلاق', 'المنطقة', 'المنطقه', 'alishlaq', 'ishlaq']
    },
    {
        key: 'BANK_MANAGER',
        name: 'بنك المدير',
        branchCode: null,
        isShared: true
    },
    {
        key: 'BANK_RESERVE',
        name: 'بنك احتياطي',
        branchCode: null,
        isShared: true
    }
]

export const SUPPLIER_TRANSFER_VALUE = '__SUPPLIER__'

export function getDefaultCompanyBankForBranch(
    branch?: { id?: number; name?: string | null; code?: string | null } | null
): string {
    if (!branch) return 'بنك السوق'
    const text = `${branch.code || ''} ${branch.name || ''}`.toLowerCase()
    if (text.includes('الغابات') || text.includes('ghabat') || branch.id === 6) {
        return 'بنك الغابات'
    }
    if (
        text.includes('الإشلاق') ||
        text.includes('الاشلاق') ||
        text.includes('المنطقة') ||
        text.includes('المنطقه') ||
        text.includes('ishlaq') ||
        branch.id === 5
    ) {
        return 'بنك المنطقة'
    }
    if (text.includes('السوق') || text.includes('souq') || branch.id === 4) {
        return 'بنك السوق'
    }
    return 'بنك السوق'
}

export function getDefaultCompanyBankFromCookie(
    branches?: Array<{ id: number; name?: string | null; code?: string | null }> | null
): string {
    if (typeof document === 'undefined') return 'بنك السوق'
    const parts = `; ${document.cookie}`.split('; active_branch_id=')
    const rawId = parts.length === 2 ? parts.pop()?.split(';').shift() : null
    const parsedId = rawId ? parseInt(rawId, 10) : NaN
    if (!isNaN(parsedId)) {
        const found = (branches || []).find(b => b.id === parsedId)
        return getDefaultCompanyBankForBranch(found || { id: parsedId })
    }
    if (branches && branches.length > 0) {
        return getDefaultCompanyBankForBranch(branches[0])
    }
    return 'بنك السوق'
}

export function matchCompanyBankKey(raw?: string | null): string | null {
    if (!raw) return null
    const s = raw.trim().toLowerCase()
    if (s === 'bank_souq' || s.includes('بنك السوق') || s.includes('حساب السوق')) return 'BANK_SOUQ'
    if (s === 'bank_ghabat' || s.includes('بنك الغابات') || s.includes('حساب الغابات')) return 'BANK_GHABAT'
    if (
        s === 'bank_mantiga' ||
        s.includes('بنك المنطقة') ||
        s.includes('بنك المنطقه') ||
        s.includes('بنك الإشلاق') ||
        s.includes('بنك الاشلاق')
    ) {
        return 'BANK_MANTIGA'
    }
    if (s === 'bank_manager' || s.includes('بنك المدير') || s.includes('حساب المدير')) return 'BANK_MANAGER'
    if (s === 'bank_reserve' || s.includes('بنك احتياطي') || s.includes('بنك إحتياطي') || s.includes('الاحتياطي')) {
        return 'BANK_RESERVE'
    }
    return null
}
