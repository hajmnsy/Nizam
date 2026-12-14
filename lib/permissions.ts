/**
 * Granular Role-Based & Per-User Permissions Engine (Nizam v2)
 * Every user starts with sensible defaults based on their role (ADMIN / CASHIER / WAREHOUSE),
 * and an ADMIN can fine-tune individual capabilities per user in `/users`.
 */

export interface UserPermissions {
    canViewCostsAndProfit: boolean
    canEditSales: boolean
    canDeleteSales: boolean
    canGiveDiscount: boolean
    canChangeExchangeRate: boolean
    canManageInventory: boolean
    canApproveStocktake: boolean
    canViewAuditAndExecutive: boolean
    canSellBelowCost: boolean
}

export type PermissionKey = keyof UserPermissions

export const PERMISSION_LABELS: Array<{
    key: PermissionKey
    label: string
    description: string
}> = [
    {
        key: 'canViewCostsAndProfit',
        label: 'عرض أسعار الشراء والأرباح',
        description: 'إظهار التكاليف، أسعار المصنع، وتقارير الأرباح المحققة وغير المحققة'
    },
    {
        key: 'canEditSales',
        label: 'تعديل الفواتير الصادرة',
        description: 'السماح بتعديل بيانات أو أصناف الفواتير بعد إصدارها'
    },
    {
        key: 'canDeleteSales',
        label: 'حذف / إلغاء الفواتير',
        description: 'السماح بحذف الفواتير وعكس حركتها المالية والمخزنية'
    },
    {
        key: 'canGiveDiscount',
        label: 'منح خصومات على المبيعات',
        description: 'السماح بإدخال خصم يدوي عند إصدار فاتورة بيع جديدة'
    },
    {
        key: 'canChangeExchangeRate',
        label: 'تحديث أسعار الصرف',
        description: 'السماح بتعديل سعر صرف الدولار والدرهم اليومي في النظام'
    },
    {
        key: 'canManageInventory',
        label: 'إدارة وتعديل المخزون والأصناف',
        description: 'إضافة أصناف، تعديل الحد الأدنى، والتعديل المباشر لأرصدة المخزن'
    },
    {
        key: 'canApproveStocktake',
        label: 'اعتماد جلسات الجرد المخزني',
        description: 'الموافقة النهائية على فروقات الجرد الفعلي وتعديل الأرصدة تلقائياً'
    },
    {
        key: 'canViewAuditAndExecutive',
        label: 'سجل الرقابة واللوحة الموحدة',
        description: 'الدخول لصفحة سجل التدقيق ولوحة مقارنة الفروع والنسخ الاحتياطي'
    },
    {
        key: 'canSellBelowCost',
        label: 'البيع بأقل من التكلفة الحقيقية',
        description: 'السماح بإصدار فاتورة بسعر أقل من متوسط التكلفة المرجّح بعد الترحيل (مع تحذير)'
    }
]

export function getDefaultPermissionsForRole(role?: string | null): UserPermissions {
    const r = String(role || 'CASHIER').toUpperCase()
    if (r === 'ADMIN') {
        return {
            canViewCostsAndProfit: true,
            canEditSales: true,
            canDeleteSales: true,
            canGiveDiscount: true,
            canChangeExchangeRate: true,
            canManageInventory: true,
            canApproveStocktake: true,
            canViewAuditAndExecutive: true,
            canSellBelowCost: true
        }
    }
    if (r === 'WAREHOUSE') {
        return {
            canViewCostsAndProfit: false,
            canEditSales: false,
            canDeleteSales: false,
            canGiveDiscount: false,
            canChangeExchangeRate: false,
            canManageInventory: true,
            canApproveStocktake: false,
            canViewAuditAndExecutive: false,
            canSellBelowCost: false
        }
    }
    // CASHIER default
    return {
        canViewCostsAndProfit: false,
        canEditSales: false,
        canDeleteSales: false,
        canGiveDiscount: true,
        canChangeExchangeRate: false,
        canManageInventory: false,
        canApproveStocktake: false,
        canViewAuditAndExecutive: false,
        canSellBelowCost: false
    }
}

export function resolveUserPermissions(
    role?: string | null,
    rawPermissions?: string | Partial<UserPermissions> | null
): UserPermissions {
    const defaults = getDefaultPermissionsForRole(role)
    if (String(role || '').toUpperCase() === 'ADMIN') {
        // Admins always retain full access so nobody gets locked out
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
    if (String(user.role || '').toUpperCase() === 'ADMIN') return true
    const resolved = resolveUserPermissions(user.role, user.permissions)
    return Boolean(resolved[key])
}
