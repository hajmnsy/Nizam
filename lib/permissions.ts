/**
 * Mizan Enterprise — Granular RBAC & Role-Preset Permissions Engine
 * Backward-compatible with all 8 legacy permission flags and extended to 14 SAP-grade capabilities
 * plus 6 one-click enterprise role presets.
 */

export interface UserPermissions {
    // Sales & Credit
    canViewCostsAndProfit: boolean
    canEditSales: boolean
    canDeleteSales: boolean
    canGiveDiscount: boolean
    canApproveCreditOverride: boolean
    // Inventory & Industrial Operations (MM / PP / QM / PM)
    canManageInventory: boolean
    canApproveStocktake: boolean
    canManageManufacturingAndQmPm: boolean
    // Finance, Accounting & HCM
    canChangeExchangeRate: boolean
    canPostAccountingAndAssets: boolean
    canCloseFiscalPeriod: boolean
    canManagePayrollAndHr: boolean
    // Governance & Open Integrations
    canViewAuditAndExecutive: boolean
    canManageIntegrations: boolean
}

export type PermissionKey = keyof UserPermissions

export type PermissionDomain = 'SALES' | 'OPS' | 'FINANCE' | 'GOV'

export const PERMISSION_DOMAIN_LABELS: Record<PermissionDomain, string> = {
    SALES: 'المبيعات والائتمان (SD)',
    OPS: 'المخزون والتصنيع والجودة والصيانة (MM/PP/QM/PM)',
    FINANCE: 'المالية والمحاسبة والموارد البشرية (FI/CO/HCM)',
    GOV: 'الحوكمة والتدقيق والتكاملات (GRC/API)'
}

export const PERMISSION_LABELS: Array<{
    key: PermissionKey
    domain: PermissionDomain
    label: string
    description: string
}> = [
    {
        key: 'canViewCostsAndProfit',
        domain: 'SALES',
        label: 'عرض التكاليف والأرباح',
        description: 'إظهار أسعار الشراء، التكلفة الواصلة، وتقارير الأرباح المحققة'
    },
    {
        key: 'canEditSales',
        domain: 'SALES',
        label: 'تعديل الفواتير الصادرة',
        description: 'السماح بتعديل بيانات أو أصناف الفواتير بعد إصدارها'
    },
    {
        key: 'canDeleteSales',
        domain: 'SALES',
        label: 'حذف / إلغاء الفواتير',
        description: 'حذف الفواتير وعكس حركتها المالية والمخزنية والمحاسبية'
    },
    {
        key: 'canGiveDiscount',
        domain: 'SALES',
        label: 'منح خصومات المبيعات',
        description: 'إدخال خصم يدوي عند إصدار فواتير البيع في نقطة البيع'
    },
    {
        key: 'canApproveCreditOverride',
        domain: 'SALES',
        label: 'اعتماد تجاوز الائتمان (FD32)',
        description: 'الموافقة على طلبات تجاوز سقف الائتمان والبيع بهامش منخفض'
    },
    {
        key: 'canManageInventory',
        domain: 'OPS',
        label: 'إدارة المخزون والأصناف',
        description: 'إضافة وتعديل الأصناف، الحد الأدنى، وتسويات أرصدة المخازن'
    },
    {
        key: 'canApproveStocktake',
        domain: 'OPS',
        label: 'اعتماد الجرد المخزني',
        description: 'الموافقة النهائية على فروقات الجرد الفعلي وترحيلها للمخزون'
    },
    {
        key: 'canManageManufacturingAndQmPm',
        domain: 'OPS',
        label: 'التصنيع والجودة والصيانة',
        description: 'إدارة أوامر الإنتاج (PP)، فحوصات الجودة (QM)، وصيانة الأصول (PM)'
    },
    {
        key: 'canChangeExchangeRate',
        domain: 'FINANCE',
        label: 'تحديث أسعار الصرف',
        description: 'تعديل سعر صرف الدولار والدرهم الإماراتي اليومي'
    },
    {
        key: 'canPostAccountingAndAssets',
        domain: 'FINANCE',
        label: 'القيود والأصول والإهلاك (FI)',
        description: 'إدخال القيود اليدوية، تشغيل إهلاك الأصول (AFAB)، وإدارة الموازنات'
    },
    {
        key: 'canCloseFiscalPeriod',
        domain: 'FINANCE',
        label: 'قفل الفترات المحاسبية (OB52)',
        description: 'إقفال أو إعادة فتح الفترات المحاسبية الشهرية ومنع التعديل'
    },
    {
        key: 'canManagePayrollAndHr',
        domain: 'FINANCE',
        label: 'الموارد البشرية والرواتب (HCM)',
        description: 'إدارة ملفات الموظفين، الحضور، الإجازات، السلف، وصرف المرتبات'
    },
    {
        key: 'canViewAuditAndExecutive',
        domain: 'GOV',
        label: 'سجل التدقيق واللوحة الموحدة',
        description: 'الاطلاع على سجل الرقابة السيادي، لوحة BI/MRP، والنسخ الاحتياطي'
    },
    {
        key: 'canManageIntegrations',
        domain: 'GOV',
        label: 'الرادار ومفاتيح REST API',
        description: 'إنشاء وإلغاء مفاتيح API للربط الخارجي (Power BI) و Webhooks'
    }
]

export interface EnterpriseRolePreset {
    id: string
    name: string
    shortTag: string
    baseRole: 'CASHIER' | 'WAREHOUSE'
    description: string
    badgeColor: string
    permissions: UserPermissions
}

const ALL_FALSE: UserPermissions = {
    canViewCostsAndProfit: false,
    canEditSales: false,
    canDeleteSales: false,
    canGiveDiscount: false,
    canApproveCreditOverride: false,
    canManageInventory: false,
    canApproveStocktake: false,
    canManageManufacturingAndQmPm: false,
    canChangeExchangeRate: false,
    canPostAccountingAndAssets: false,
    canCloseFiscalPeriod: false,
    canManagePayrollAndHr: false,
    canViewAuditAndExecutive: false,
    canManageIntegrations: false
}

export const ENTERPRISE_ROLE_PRESETS: EnterpriseRolePreset[] = [
    {
        id: 'CFO_ACCOUNTANT',
        name: 'المدير المالي (CFO / FI-CO)',
        shortTag: 'مالية ومحاسبة',
        baseRole: 'CASHIER',
        description: 'القيود، الإهلاك، الموازنات، قفل OB52، أسعار الصرف، الائتمان، والتدقيق',
        badgeColor: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        permissions: {
            ...ALL_FALSE,
            canViewCostsAndProfit: true,
            canApproveCreditOverride: true,
            canChangeExchangeRate: true,
            canPostAccountingAndAssets: true,
            canCloseFiscalPeriod: true,
            canManagePayrollAndHr: true,
            canViewAuditAndExecutive: true
        }
    },
    {
        id: 'PLANT_MANAGER',
        name: 'مدير المصنع والتشغيل (PP/QM/PM)',
        shortTag: 'تصنيع وتشغيل',
        baseRole: 'CASHIER',
        description: 'إدارة المخزون، الجرد، أوامر الإنتاج، شهادات الجودة، وصيانة الأصول',
        badgeColor: 'bg-teal-50 text-teal-800 border-teal-200',
        permissions: {
            ...ALL_FALSE,
            canViewCostsAndProfit: true,
            canManageInventory: true,
            canApproveStocktake: true,
            canManageManufacturingAndQmPm: true
        }
    },
    {
        id: 'SALES_MANAGER',
        name: 'مدير المبيعات والـ CRM (SD)',
        shortTag: 'مبيعات وCRM',
        baseRole: 'CASHIER',
        description: 'تعديل الفواتير، الخصومات، اعتماد الائتمان، وعرض الأرباح والتكاليف',
        badgeColor: 'bg-blue-50 text-blue-800 border-blue-200',
        permissions: {
            ...ALL_FALSE,
            canViewCostsAndProfit: true,
            canEditSales: true,
            canGiveDiscount: true,
            canApproveCreditOverride: true
        }
    },
    {
        id: 'HR_MANAGER',
        name: 'مدير الموارد البشرية (HCM)',
        shortTag: 'موارد بشرية',
        baseRole: 'CASHIER',
        description: 'إدارة الموظفين، الحضور، الإجازات، القروض، العهد، والرواتب الشهرية',
        badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
        permissions: {
            ...ALL_FALSE,
            canManagePayrollAndHr: true,
            canViewAuditAndExecutive: true
        }
    },
    {
        id: 'WAREHOUSE_KEEPER',
        name: 'أمين المخزن والتسليم (MM/WM)',
        shortTag: 'مخازن وتسليم',
        baseRole: 'WAREHOUSE',
        description: 'استلام وصرف البضاعة، الجرد والتحويلات دون الاطلاع على التكاليف المالية',
        badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
        permissions: {
            ...ALL_FALSE,
            canManageInventory: true
        }
    },
    {
        id: 'INTERNAL_AUDITOR',
        name: 'مراجع داخلي (رقابة فقط)',
        shortTag: 'تدقيق ورقابة',
        baseRole: 'CASHIER',
        description: 'اطلاع كامل على سجل التدقيق واللوحة الموحدة والتكاليف بدون صلاحيات تعديل أو حذف',
        badgeColor: 'bg-rose-50 text-rose-800 border-rose-200',
        permissions: {
            ...ALL_FALSE,
            canViewCostsAndProfit: true,
            canViewAuditAndExecutive: true
        }
    }
]

export function getDefaultPermissionsForRole(role?: string | null): UserPermissions {
    const r = String(role || 'CASHIER').toUpperCase()
    if (r === 'ADMIN' || r === 'SUPER_ADMIN') {
        return {
            canViewCostsAndProfit: true,
            canEditSales: true,
            canDeleteSales: true,
            canGiveDiscount: true,
            canApproveCreditOverride: true,
            canManageInventory: true,
            canApproveStocktake: true,
            canManageManufacturingAndQmPm: true,
            canChangeExchangeRate: true,
            canPostAccountingAndAssets: true,
            canCloseFiscalPeriod: true,
            canManagePayrollAndHr: true,
            canViewAuditAndExecutive: true,
            canManageIntegrations: true
        }
    }
    if (r === 'WAREHOUSE') {
        return {
            ...ALL_FALSE,
            canManageInventory: true
        }
    }
    return {
        ...ALL_FALSE,
        canGiveDiscount: true
    }
}

export function resolveUserPermissions(
    role?: string | null,
    rawPermissions?: string | Partial<UserPermissions> | null
): UserPermissions {
    const defaults = getDefaultPermissionsForRole(role)
    const r = String(role || '').toUpperCase()
    if (r === 'ADMIN' || r === 'SUPER_ADMIN') {
        return defaults
    }
    if (!rawPermissions) return defaults

    let parsed: Partial<UserPermissions> = {}
    if (typeof rawPermissions === 'string') {
        try {
            const obj = JSON.parse(rawPermissions)
            if (obj && typeof obj === 'object') parsed = obj
        } catch {
            return defaults
        }
    } else if (typeof rawPermissions === 'object') {
        parsed = rawPermissions
    }

    const result: UserPermissions = { ...defaults }
    for (const { key } of PERMISSION_LABELS) {
        if (typeof parsed[key] === 'boolean') {
            result[key] = parsed[key] as boolean
        }
    }
    return result
}

export function hasPermission(
    user: { role?: string | null; permissions?: UserPermissions | string | null } | null | undefined,
    key: PermissionKey
): boolean {
    if (!user) return false
    const r = String(user.role || '').toUpperCase()
    if (r === 'ADMIN' || r === 'SUPER_ADMIN') return true
    const resolved = resolveUserPermissions(user.role, user.permissions)
    return Boolean(resolved[key])
}

export function detectMatchingPreset(role: string, permissions?: UserPermissions | null): EnterpriseRolePreset | null {
    if (!permissions || role === 'ADMIN' || role === 'SUPER_ADMIN') return null
    for (const preset of ENTERPRISE_ROLE_PRESETS) {
        if (preset.baseRole !== role) continue
        const allMatch = PERMISSION_LABELS.every(
            p => Boolean(permissions[p.key]) === Boolean(preset.permissions[p.key])
        )
        if (allMatch) return preset
    }
    return null
}
