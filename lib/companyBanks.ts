export interface CompanyBankOption {
    key: string
    name: string
    glCode: string
}

export const COMPANY_BANKS: CompanyBankOption[] = [
    { key: 'BANK_MAIN', name: 'الحساب البنكي الرئيسي (بنكك / الخرطوم)', glCode: '1121' },
    { key: 'BANK_2', name: 'الحساب البنكي الثانوي (فيصل / فوري)', glCode: '1122' },
    { key: 'BANK_3', name: 'الحساب البنكي للفرع / أوكاش', glCode: '1123' },
    { key: 'BANK_MANAGER', name: 'الحساب البنكي للإدارة', glCode: '1124' },
    { key: 'BANK_OTHER', name: 'حساب بنكي آخر', glCode: '1129' }
]
