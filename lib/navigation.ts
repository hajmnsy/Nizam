import {
    LayoutDashboard,
    BarChart3,
    Factory,
    ShoppingBag,
    Truck,
    ClipboardCheck,
    Warehouse,
    Package,
    ArrowLeftRight,
    ClipboardList,
    Activity,
    ShoppingCart,
    Receipt,
    RotateCcw,
    Users,
    Clock,
    Wallet,
    TrendingDown,
    ShieldCheck,
    CreditCard,
    Calculator,
    PieChart,
    UserCheck,
    ShieldAlert,
    Settings,
    Recycle,
    FileSpreadsheet,
    BookOpen,
    type LucideIcon
} from 'lucide-react'

export interface NavItemConfig {
    name: string
    path: string
    icon: LucideIcon
    adminOnly?: boolean
    requiresExecutiveAudit?: boolean
    warehouseVisible?: boolean
}

export interface NavGroupConfig {
    id: string
    label: string
    items: NavItemConfig[]
}

// Workflow-ordered navigation: Dashboard -> Suppliers -> Purchases -> Logistics -> Goods Receipts -> Warehouse -> Sales -> Customers -> Expenses -> Finance -> Admin
export const NAV_GROUPS: NavGroupConfig[] = [
    {
        id: 'overview',
        label: 'القيادة والرقابة',
        items: [
            { name: 'الرئيسية', path: '/', icon: LayoutDashboard },
            { name: 'لوحة الفروع الموحدة', path: '/executive', icon: BarChart3, requiresExecutiveAudit: true },
            { name: 'مركز الاعتمادات والائتمان', path: '/approvals', icon: ShieldCheck }
        ]
    },
    {
        id: 'supply',
        label: 'سلسلة الإمداد والوارد',
        items: [
            { name: 'الموردين', path: '/suppliers', icon: Factory },
            { name: 'المشتريات', path: '/purchases', icon: ShoppingBag },
            { name: 'العربات', path: '/logistics', icon: Truck, warehouseVisible: true },
            { name: 'فواتير الاستلام', path: '/goods-receipts', icon: ClipboardCheck, warehouseVisible: true }
        ]
    },
    {
        id: 'inventory',
        label: 'المخزن والمستودعات',
        items: [
            { name: 'المخزن والتسليم', path: '/warehouse', icon: Warehouse, warehouseVisible: true },
            { name: 'أرصدة المخزون', path: '/inventory', icon: Package, warehouseVisible: true },
            { name: 'التحويل بين المخازن', path: '/transfers', icon: ArrowLeftRight, warehouseVisible: true },
            { name: 'الجرد والنواقص', path: '/stocktake', icon: ClipboardList, warehouseVisible: true },
            { name: 'مخزن الإسكراب والتالف', path: '/scrap', icon: Recycle, warehouseVisible: true },
            { name: 'حركة الأصناف', path: '/reports/items', icon: Activity, warehouseVisible: true }
        ]
    },
    {
        id: 'sales',
        label: 'المبيعات والعملاء',
        items: [
            { name: 'فاتورة بيع جديدة', path: '/sales/new', icon: ShoppingCart },
            { name: 'سجل المبيعات', path: '/sales', icon: Receipt, warehouseVisible: true },
            { name: 'العملاء', path: '/customers', icon: Users },
            { name: 'كشوفات الحساب A4', path: '/statements', icon: FileSpreadsheet },
            { name: 'راجع البضاعة', path: '/sales/returns', icon: RotateCcw },
            { name: 'أعمار الديون', path: '/aging', icon: Clock }
        ]
    },
    {
        id: 'finance',
        label: 'المالية والمنصرفات',
        items: [
            { name: 'المنصرفات', path: '/expenses', icon: TrendingDown },
            { name: 'الخزنة والبنوك', path: '/treasury', icon: Wallet },
            { name: 'الإشعارات البنكية', path: '/bank-receipts', icon: ShieldCheck },
            { name: 'الشيكات', path: '/cheques', icon: CreditCard },
            { name: 'تقفيل الوردية', path: '/shifts', icon: Calculator },
            { name: 'الموارد البشرية والرواتب', path: '/employees', icon: UserCheck },
            { name: 'المحاسبة والقوائم المالية', path: '/accounting', icon: BookOpen, requiresExecutiveAudit: true },
            { name: 'التقارير والأرباح', path: '/reports', icon: PieChart }
        ]
    },
    {
        id: 'admin',
        label: 'الإدارة والإعدادات',
        items: [
            { name: 'سجل الرقابة والتدقيق', path: '/audit', icon: ShieldAlert, requiresExecutiveAudit: true },
            { name: 'المستخدمين والصلاحيات', path: '/users', icon: UserCheck, adminOnly: true },
            { name: 'الإعدادات', path: '/settings', icon: Settings, adminOnly: true }
        ]
    }
]

export function getVisibleNavGroups(params: {
    role?: string | null
    permissions?: Record<string, any> | null
}): NavGroupConfig[] {
    const role = (params.role || '').toUpperCase()
    const isAdmin = role === 'ADMIN'
    const isWarehouse = role === 'WAREHOUSE'
    const canViewExecutiveAudit = isAdmin || Boolean(params.permissions?.canViewAuditAndExecutive)

    const result: NavGroupConfig[] = []
    for (const group of NAV_GROUPS) {
        const items = group.items.filter(item => {
            if (isWarehouse && !item.warehouseVisible) return false
            if (item.adminOnly && !isAdmin) return false
            if (item.requiresExecutiveAudit && !canViewExecutiveAudit) return false
            return true
        })
        if (items.length > 0) {
            result.push({ ...group, items })
        }
    }
    return result
}

export function resolvePageTitle(pathname: string): string {
    if (pathname === '/') return 'لوحة التحكم'
    if (pathname.startsWith('/sales/new')) return 'إصدار فاتورة جديدة'
    if (pathname.startsWith('/sales/returns')) return 'راجع البضاعة'
    if (pathname.startsWith('/sales/daily')) return 'تقرير المبيعات اليومية'
    if (pathname.startsWith('/sales')) return 'سجل المبيعات'
    if (pathname.startsWith('/purchases/new')) return 'فاتورة مشتريات جديدة'
    if (pathname.startsWith('/purchases')) return 'فواتير المشتريات'
    if (pathname.startsWith('/suppliers')) return 'الموردين والمصانع'
    if (pathname.startsWith('/logistics')) return 'العربات واللوجستيات'
    if (pathname.startsWith('/goods-receipts')) return 'فواتير الاستلام والوارد'
    if (pathname.startsWith('/warehouse')) return 'المخزن والتسليم'
    if (pathname.startsWith('/inventory')) return 'أرصدة المخزون'
    if (pathname.startsWith('/transfers')) return 'التحويل بين المخازن'
    if (pathname.startsWith('/stocktake')) return 'الجرد والنواقص'
    if (pathname.startsWith('/scrap')) return 'مخزن الإسكراب والتالف'
    if (pathname.startsWith('/statements')) return 'كشوفات الحساب التفصيلية'
    if (pathname.startsWith('/customers')) return 'العملاء والحسابات'
    if (pathname.startsWith('/aging')) return 'أعمار الديون والتحصيل'
    if (pathname.startsWith('/treasury')) return 'الخزنة والبنوك'
    if (pathname.startsWith('/expenses')) return 'المنصرفات والتشغيل'
    if (pathname.startsWith('/bank-receipts')) return 'الإشعارات البنكية'
    if (pathname.startsWith('/cheques')) return 'الشيكات والاستحقاق'
    if (pathname.startsWith('/shifts')) return 'تقفيل الوردية اليومي'
    if (pathname.startsWith('/employees')) return 'الموارد البشرية والرواتب'
    if (pathname.startsWith('/reports/items')) return 'حركة الأصناف'
    if (pathname.startsWith('/reports/movement')) return 'حركة المخزون'
    if (pathname.startsWith('/reports')) return 'التقارير والأرباح'
    if (pathname.startsWith('/accounting')) return 'المحاسبة العامة والقوائم المالية'
    if (pathname.startsWith('/approvals')) return 'مركز الاعتمادات وسقوف الائتمان'
    if (pathname.startsWith('/executive')) return 'لوحة الفروع الموحدة'
    if (pathname.startsWith('/audit')) return 'سجل الرقابة والتدقيق'
    if (pathname.startsWith('/users')) return 'المستخدمين والصلاحيات'
    if (pathname.startsWith('/settings')) return 'إعدادات النظام'
    if (pathname.startsWith('/pricing')) return 'حاسبة التسعير'
    return 'نظام الإدارة التنفيذي'
}
