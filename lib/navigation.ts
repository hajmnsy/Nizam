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
    UserCog,
    Settings,
    UserCheck,
    Crown,
    ShieldAlert,
    Shield,
    BookOpen,
    Cog,
    Landmark,
    Target,
    Handshake,
    Scale,
    Plug,
    Wrench,
    Briefcase,
    ReceiptText,
    FolderLock,
    Landmark as BankIcon,
    Sparkles,
    PieChart,
    Tag,
    Upload,
    Coins,
    Award,
    type LucideIcon
} from 'lucide-react'
import type { TenantModules } from '@/lib/tenant'

export interface NavItem {
    name: string
    path: string
    icon: LucideIcon
    moduleKey?: keyof TenantModules
    adminOnly?: boolean
    superAdminOnly?: boolean
    requiresExecutiveAudit?: boolean
    hideForWarehouse?: boolean
}

export interface NavGroup {
    id: string
    label: string
    items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
    {
        id: 'overview',
        label: 'القيادة والرقابة',
        items: [
            { name: 'لوحة التحكم', path: '/', icon: LayoutDashboard, hideForWarehouse: true },
            { name: 'لوحة الفروع الموحدة (BI/MRP)', path: '/executive', icon: BarChart3, requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'التنبؤ والسيولة (IBP)', path: '/forecasting', icon: Sparkles, requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'تحليل الربحية (CO-PA)', path: '/profitability', icon: PieChart, requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'مركز الاعتمادات والائتمان', path: '/approvals', icon: ShieldCheck, moduleKey: 'approvals', hideForWarehouse: true }
        ]
    },
    {
        id: 'supply',
        label: 'الإمداد والمشتريات',
        items: [
            { name: 'الموردين والمصانع', path: '/suppliers', icon: Factory, hideForWarehouse: true },
            { name: 'مقارنة عروض الموردين (RFQ)', path: '/rfq', icon: Scale, hideForWarehouse: true },
            { name: 'فواتير المشتريات', path: '/purchases', icon: ShoppingBag, hideForWarehouse: true },
            { name: 'العربات واللوجستيات', path: '/logistics', icon: Truck, moduleKey: 'logistics' },
            { name: 'فواتير الاستلام', path: '/goods-receipts', icon: ClipboardCheck, moduleKey: 'goodsReceipts' },
            { name: 'التصنيع وأوامر الإنتاج (PP)', path: '/manufacturing', icon: Cog, moduleKey: 'manufacturing' },
            { name: 'الجودة والصيانة (QM/PM)', path: '/operations', icon: Wrench, moduleKey: 'manufacturing' }
        ]
    },
    {
        id: 'inventory',
        label: 'المخزون والمستودعات',
        items: [
            { name: 'المخزن والتسليم', path: '/warehouse', icon: Warehouse },
            { name: 'أرصدة المخزون', path: '/inventory', icon: Package },
            { name: 'التحويل بين المخازن', path: '/transfers', icon: ArrowLeftRight, moduleKey: 'transfers' },
            { name: 'الجرد والنواقص الذكية', path: '/stocktake', icon: ClipboardList, moduleKey: 'stocktake' },
            { name: 'حركة الأصناف', path: '/reports/items', icon: Activity }
        ]
    },
    {
        id: 'sales',
        label: 'المبيعات والعملاء',
        items: [
            { name: 'فاتورة بيع جديدة', path: '/sales/new', icon: ShoppingCart, hideForWarehouse: true },
            { name: 'سجل المبيعات', path: '/sales', icon: Receipt },
            { name: 'راجع البضاعة', path: '/sales/returns', icon: RotateCcw, hideForWarehouse: true },
            { name: 'العملاء والحسابات', path: '/customers', icon: Users, hideForWarehouse: true },
            { name: 'قوائم الأسعار (SD Pricing)', path: '/price-lists', icon: Tag, hideForWarehouse: true },
            { name: 'المستهدفات والعمولات (SD)', path: '/commissions', icon: Award, hideForWarehouse: true },
            { name: 'الفرص البيعية (CRM)', path: '/crm', icon: Handshake, hideForWarehouse: true },
            { name: 'العقود والمشاريع (PS)', path: '/projects', icon: Briefcase, hideForWarehouse: true },
            { name: 'التحصيل وأعمار الديون (FSCM)', path: '/aging', icon: Clock, hideForWarehouse: true }
        ]
    },
    {
        id: 'finance',
        label: 'المالية والخزينة',
        items: [
            { name: 'الخزنة والبنوك', path: '/treasury', icon: Wallet, hideForWarehouse: true },
            { name: 'التسوية البنكية (FI-BL)', path: '/reconciliation', icon: BankIcon, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'المنصرفات', path: '/expenses', icon: TrendingDown, hideForWarehouse: true },
            { name: 'الإشعارات البنكية', path: '/bank-receipts', icon: ShieldCheck, moduleKey: 'bankReceipts', hideForWarehouse: true },
            { name: 'الشيكات', path: '/cheques', icon: CreditCard, moduleKey: 'cheques', hideForWarehouse: true },
            { name: 'تقفيل الوردية اليومي', path: '/shifts', icon: Calculator, hideForWarehouse: true },
            { name: 'الموارد البشرية والرواتب', path: '/employees', icon: UserCog, moduleKey: 'payroll', hideForWarehouse: true },
            { name: 'المحاسبة والقوائم المالية', path: '/accounting', icon: BookOpen, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'إعادة تقييم العملات (IAS 21)', path: '/fx-valuation', icon: Coins, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'الأصول الثابتة والإهلاك (FI-AA)', path: '/assets', icon: Landmark, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'الموازنات والانحرافات (CO-OM)', path: '/budgets', icon: Target, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'الضرائب والقيمة المضافة والزكاة', path: '/tax', icon: ReceiptText, moduleKey: 'accounting', requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'التقارير والأرباح', path: '/reports', icon: BarChart3, hideForWarehouse: true }
        ]
    },
    {
        id: 'system',
        label: 'الإدارة والتخصيص',
        items: [
            { name: 'سجل الرقابة والتدقيق', path: '/audit', icon: ShieldAlert, requiresExecutiveAudit: true, hideForWarehouse: true },
            { name: 'أرشيف المستندات (DMS)', path: '/documents', icon: FolderLock, hideForWarehouse: true },
            { name: 'استيراد البيانات (Excel)', path: '/import', icon: Upload, adminOnly: true },
            { name: 'الجاهزية والنسخ الاحتياطي', path: '/system-health', icon: ShieldCheck, adminOnly: true },
            { name: 'الرادار والتكاملات (API)', path: '/integrations', icon: Plug, adminOnly: true },
            { name: 'التخصيص والهوية', path: '/settings', icon: Settings, adminOnly: true },
            { name: 'المستخدمين والصلاحيات', path: '/users', icon: UserCheck, adminOnly: true },
            { name: 'الباقة والاشتراك', path: '/billing', icon: Crown, adminOnly: true },
            { name: 'مركز تحكم المنصة', path: '/super-admin', icon: Shield, superAdminOnly: true }
        ]
    }
]

export function getVisibleNavGroups(params: {
    role?: string | null
    permissions?: any
    enabledModules?: TenantModules | null
}): NavGroup[] {
    const role = String(params.role || '').toUpperCase()
    const isSuperAdmin = role === 'SUPER_ADMIN'
    const isAdmin = role === 'ADMIN' || isSuperAdmin
    const isWarehouse = role === 'WAREHOUSE'
    const canExecutiveAudit = isAdmin || Boolean(params.permissions?.canViewAuditAndExecutive)
    const mods = params.enabledModules

    return NAV_GROUPS.map(group => ({
        ...group,
        items: group.items.filter(item => {
            if (item.superAdminOnly && !isSuperAdmin) return false
            if (item.adminOnly && !isAdmin) return false
            if (item.requiresExecutiveAudit && !canExecutiveAudit) return false
            if (item.hideForWarehouse && isWarehouse) return false
            if (item.moduleKey && mods && mods[item.moduleKey] === false) return false
            return true
        })
    })).filter(group => group.items.length > 0)
}

const EXTRA_PAGE_TITLES: Record<string, string> = {
    '/inventory/add': 'إضافة صنف جديد للمخزن',
    '/purchases/new': 'تسجيل فاتورة مشتريات جديدة',
    '/sales/daily': 'ملخص المبيعات اليومية',
    '/sales/returns/new': 'تسجيل مرتجع مبيعات',
    '/reports/movement': 'تقرير الحركة اليومية والخزنة',
    '/expenses/report': 'تقرير المنصرفات التفصيلي',
    '/executive/boardroom': 'ملف مجلس الإدارة التنفيذي (A4)',
    '/executive/consolidation': 'التوحيد المالي للشركات والفروع (Group Reporting)',
    '/pricing': 'الباقات والاشتراك'
}

export function resolvePageTitle(pathname: string): string {
    if (EXTRA_PAGE_TITLES[pathname]) return EXTRA_PAGE_TITLES[pathname]
    if (/^\/sales\/\d+\/edit/.test(pathname)) return 'تعديل فاتورة مبيعات'
    if (/^\/sales\/\d+/.test(pathname)) return 'تفاصيل وطباعة الفاتورة'
    if (/^\/inventory\/edit\/\d+/.test(pathname)) return 'تعديل بيانات الصنف'
    if (/^\/warehouse\/\d+/.test(pathname)) return 'معاينة وتأكيد استلام فاتورة'

    for (const group of NAV_GROUPS) {
        for (const item of group.items) {
            if (item.path === '/' && pathname === '/') return item.name
            if (item.path !== '/' && pathname === item.path) return item.name
        }
    }
    for (const group of NAV_GROUPS) {
        for (const item of group.items) {
            if (item.path !== '/' && pathname.startsWith(item.path)) return item.name
        }
    }
    return 'لوحة التحكم'
}
