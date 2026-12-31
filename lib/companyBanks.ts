export interface CompanyBankOption {
    key: string
    name: string
    glCode: string
    isCustom?: boolean
}

/**
 * Default company & branch bank accounts — mapped directly to GL accounts 1121–1129.
 * Tenants can also add any custom company bank via /api/banks (stored as GlAccount 112x).
 */
export const COMPANY_BANKS: CompanyBankOption[] = [
    { key: 'BANK_SOUQ', name: 'بنك السوق', glCode: '1121' },
    { key: 'BANK_GHABAT', name: 'بنك الغابات', glCode: '1122' },
    { key: 'BANK_MANTIGA', name: 'بنك المنطقة', glCode: '1123' },
    { key: 'BANK_MANAGER', name: 'بنك المدير', glCode: '1124' },
    { key: 'BANK_RESERVE', name: 'البنك الاحتياطي', glCode: '1129' }
]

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

export function getDefaultCompanyBankForBranch(branchName?: string | null): string {
    const s = String(branchName || '').trim().toLowerCase()
    if (s.includes('الغابات') || s.includes('ghabat')) return 'بنك الغابات'
    if (s.includes('المنطقة') || s.includes('المنطقه') || s.includes('الإشلاق') || s.includes('الاشلاق')) return 'بنك المنطقة'
    if (s.includes('السوق') || s.includes('souq')) return 'بنك السوق'
    return 'بنك السوق'
}
