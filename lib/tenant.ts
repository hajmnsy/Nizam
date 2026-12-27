export type PlanKey = 'TRIAL' | 'BASIC' | 'BUSINESS' | 'ENTERPRISE'
export type IndustryKey = 'STEEL_FACTORY' | 'BUILDING_MATERIALS' | 'WHOLESALE' | 'CROPS_CEMENT' | 'GENERAL'

export interface TenantModules {
    logistics: boolean
    goodsReceipts: boolean
    transfers: boolean
    payroll: boolean
    cheques: boolean
    stocktake: boolean
    multiCurrency: boolean
    scrap: boolean
    weighbridge: boolean
    bankReceipts: boolean
    accounting: boolean
    approvals: boolean
    manufacturing: boolean
}

export const DEFAULT_ALL_MODULES: TenantModules = {
    logistics: true,
    goodsReceipts: true,
    transfers: true,
    payroll: true,
    cheques: true,
    stocktake: true,
    multiCurrency: true,
    scrap: true,
    weighbridge: true,
    bankReceipts: true,
    accounting: true,
    approvals: true,
    manufacturing: true
}

export const MODULE_CATALOG: Array<{
    key: keyof TenantModules
    label: string
    description: string
    minPlan: PlanKey
}> = [
    {
        key: 'bankReceipts',
        label: 'رقابة الإشعارات البنكية ومنع التكرار',
        description: 'فحص تلقائي لأرقام إشعارات بنكك والتحويلات لمنع استخدام الإشعار مرتين',
        minPlan: 'BASIC'
    },
    {
        key: 'multiCurrency',
        label: 'تعدد العملات والربح غير المحقق',
        description: 'التسعير والبيع الآجل بالدولار والدرهم وحساب فروقات أسعار الصرف',
        minPlan: 'BUSINESS'
    },
    {
        key: 'transfers',
        label: 'التحويل الداخلي بين المخازن',
        description: 'نقل البضاعة بين الفروع مع أجرة السائق الخارجي والترحيل التلقائي للمنصرفات',
        minPlan: 'BUSINESS'
    },
    {
        key: 'payroll',
        label: 'الموظفين والمرتبات بالدولار والنثريات',
        description: 'مرتبات بالدولار بسعر أول الشهر + سلفيات + أوفرتايم وحوافز منفصلة',
        minPlan: 'BUSINESS'
    },
    {
        key: 'cheques',
        label: 'إدارة الشيكات الواردة والصادرة',
        description: 'متابعة استحقاق الشيكات والتنبيه قبل موعد التحصيل أو السداد',
        minPlan: 'BUSINESS'
    },
    {
        key: 'stocktake',
        label: 'الجرد الفعلي والتسوية المخزنية',
        description: 'جلسات جرد فعلي ومقارنة بالرصيد الدفتري واقتراحات التحويل الذكي',
        minPlan: 'BUSINESS'
    },
    {
        key: 'logistics',
        label: 'العربات والدعم اللوجستي',
        description: 'تتبع تحرك العربات والوصول والتفريغ والنولون والوقود والميزان وإذن الدخول',
        minPlan: 'ENTERPRISE'
    },
    {
        key: 'goodsReceipts',
        label: 'فواتير الوارد المستلم ومقارنة المشتريات',
        description: 'اعتماد الكميات الفعلية المستلمة في المخزن وحساب الفروقات والتكلفة الحقيقية',
        minPlan: 'ENTERPRISE'
    },
    {
        key: 'scrap',
        label: 'تتبع الإسكراب والتالف في الاستلام',
        description: 'فصل كميات الإسكراب والتالف عن المخزون القابل للبيع في فواتير الوارد',
        minPlan: 'ENTERPRISE'
    },
    {
        key: 'weighbridge',
        label: 'ربط الميزان واحتساب الأطنان',
        description: 'احتساب أوزان الشحنات بالأطنان ومقارنة وزن العربة بالمستلم الفعلي',
        minPlan: 'ENTERPRISE'
    },
    {
        key: 'approvals',
        label: 'مركز الاعتمادات وسقوف الائتمان (FD32)',
        description: 'رقابة سقف ائتمان العملاء ومسار اعتماد المدير الفوري لتجاوز السقف أو الخصومات',
        minPlan: 'BUSINESS'
    },
    {
        key: 'accounting',
        label: 'المحاسبة العامة والقوائم المالية (SAP FI/CO)',
        description: 'شجرة حسابات، دفتر يومية بالقيد المزدوج، قفل فترات محاسبية، ميزان مراجعة وميزانية عمومية',
        minPlan: 'ENTERPRISE'
    },
    {
        key: 'manufacturing',
        label: 'التصنيع وأوامر الإنتاج وقوائم المواد (SAP PP / BOM)',
        description: 'قوائم مواد (BOM)، أوامر إنتاج، صرف خامات آلي، احتساب الهالك والتكلفة الفعلية والترحيل المحاسبي',
        minPlan: 'ENTERPRISE'
    }
]

export interface SaasPlanConfig {
    key: PlanKey
    nameAr: string
    subtitleAr: string
    monthlyUSD: number
    annualUSD: number
    maxBranches: number
    maxUsers: number
    highlight?: boolean
    badge?: string
    featuresAr: string[]
    entitledModules: TenantModules
}

export const SAAS_PLANS: Record<PlanKey, SaasPlanConfig> = {
    TRIAL: {
        key: 'TRIAL',
        nameAr: 'التجربة المجانية (14 يوماً)',
        subtitleAr: 'تجربة شاملة لكل المزايا بدون بطاقة ائتمان',
        monthlyUSD: 0,
        annualUSD: 0,
        maxBranches: 3,
        maxUsers: 10,
        badge: 'تجريبي 14 يوماً',
        featuresAr: [
            'حتى 3 فروع ومخازن و10 مستخدمين',
            'جميع وحدات النظام مفتوحة (FI/CO، HCM، FD32، اللوجستيات، BI/MRP)',
            'تجهيز آلي لشجرة الحسابات (28 حساباً) والفترة المحاسبية خلال ثوانٍ',
            'تخصيص الاسم والشعار والألوان والعملة بدون بطاقة ائتمان'
        ],
        entitledModules: { ...DEFAULT_ALL_MODULES }
    },
    BASIC: {
        key: 'BASIC',
        nameAr: 'الباقة الأساسية',
        subtitleAr: 'مثالية للمحلات التجارية والمخازن ذات الفرع الواحد',
        monthlyUSD: 29,
        annualUSD: 290,
        maxBranches: 1,
        maxUsers: 5,
        featuresAr: [
            'فرع واحد ومخزن رئيسي (حتى 5 مستخدمين)',
            'نقطة بيع سريعة وفواتير A4 بباركود وشعارك الخاص',
            'إدارة المخزون، العملاء، الموردين، والمنصرفات',
            'رقابة إشعارات بنكك ومنع تكرار الإشعار',
            'إغلاق الوردية اليومية وسجل الرقابة والنسخ الاحتياطي'
        ],
        entitledModules: {
            logistics: false,
            goodsReceipts: false,
            transfers: false,
            payroll: false,
            cheques: false,
            stocktake: false,
            multiCurrency: false,
            scrap: false,
            weighbridge: false,
            bankReceipts: true,
            accounting: false,
            approvals: false,
            manufacturing: false
        }
    },
    BUSINESS: {
        key: 'BUSINESS',
        nameAr: 'باقة الأعمال',
        subtitleAr: 'الأكثر مبيعاً لشركات الجملة والتوزيع متعددة الفروع',
        monthlyUSD: 75,
        annualUSD: 750,
        maxBranches: 5,
        maxUsers: 25,
        highlight: true,
        badge: 'الأكثر اختياراً',
        featuresAr: [
            'حتى 5 فروع ومخازن و25 مستخدماً بصلاحيات دقيقة',
            'تعدد العملات (جنيه/دولار/درهم/ريال) والربح المحقق وغير المحقق',
            'البيع الآجل المتحرك بسعر يوم السداد وتوريد العميل للمورد',
            'التحويل بين المخازن مع ترحيل أجرة السائق الخارجي للمنصرفات',
            'الموارد البشرية والرواتب بالدولار (HCM) + الحضور والإجازات والسلف والعهد',
            'مركز الاعتمادات وسقوف ائتمان العملاء (FD32) + الشيكات والجرد الفعلي',
            'لوحة القيادة التنفيذية ومؤشرات المخزون (BI/MRP) لجميع الفروع لحظياً'
        ],
        entitledModules: {
            logistics: false,
            goodsReceipts: false,
            transfers: true,
            payroll: true,
            cheques: true,
            stocktake: true,
            multiCurrency: true,
            scrap: false,
            weighbridge: false,
            bankReceipts: true,
            accounting: false,
            approvals: true,
            manufacturing: false
        }
    },
    ENTERPRISE: {
        key: 'ENTERPRISE',
        nameAr: 'باقة المصانع والشركات الكبرى',
        subtitleAr: 'دورة التشغيل الصناعية واللوجستية الكاملة بلا قيود',
        monthlyUSD: 149,
        annualUSD: 1490,
        maxBranches: 25,
        maxUsers: 100,
        badge: 'الشاملة للمصانع',
        featuresAr: [
            'حتى 25 فرعاً ومخزناً و100 مستخدم',
            'جميع مزايا باقة الأعمال بالكامل',
            'وحدة العربات واللوجستيات: النولون، الوقود، الميزان، إذن الدخول، النثرية',
            'فواتير الوارد المستلم ومقارنتها بالمشتريات مع تتبع الإسكراب والتالف',
            'حساب التكلفة الحقيقية للطن بعد الترحيل ومقارنة فروقات الميزان',
            'المحاسبة العامة والقوائم المالية (FI/CO) + التصنيع وقوائم المواد (PP/BOM) + الموارد البشرية (HCM) + الاعتمادات (FD32) و BI/MRP',
            'فوترة إلكترونية (ZATCA QR) ومشاركة واتساب فورية وتخصيص الهوية البصرية الكاملة'
        ],
        entitledModules: { ...DEFAULT_ALL_MODULES }
    }
}

export const INDUSTRY_PRESETS: Record<
    IndustryKey,
    {
        key: IndustryKey
        labelAr: string
        emoji: string
        descriptionAr: string
        defaultCategories: string[]
        defaultModules: TenantModules
    }
> = {
    STEEL_FACTORY: {
        key: 'STEEL_FACTORY',
        labelAr: 'مصانع وتجارة الحديد ومواد البناء',
        emoji: '🏗️',
        descriptionAr: 'سيخ، زوايا، مواسير، صاج — شاملة اللوجستيات والميزان والإسكراب وتعدد العملات',
        defaultCategories: ['سيخ وحديد تسليح', 'زوايا ومواسير', 'صاج وألواح'],
        defaultModules: { ...DEFAULT_ALL_MODULES }
    },
    BUILDING_MATERIALS: {
        key: 'BUILDING_MATERIALS',
        labelAr: 'أسمنت، سيراميك ومواد تشييد',
        emoji: '🧱',
        descriptionAr: 'توزيع مواد البناء، العربات، الفروع المتعددة، والبيع الآجل للمقاولين',
        defaultCategories: ['أسمنت ومواد رابطة', 'طوب وبلاط وسيراميك', 'أدوات صحية وكهرباء'],
        defaultModules: { ...DEFAULT_ALL_MODULES, scrap: false }
    },
    CROPS_CEMENT: {
        key: 'CROPS_CEMENT',
        labelAr: 'تجارة المحاصيل والغلال والمدخلات',
        emoji: '🌾',
        descriptionAr: 'موازين، شحنات، مستودعات، تحويلات، وتعامل متعدد العملات مع الموردين',
        defaultCategories: ['حبوب وغلال', 'محاصيل تصدير', 'مدخلات وتعبئة'],
        defaultModules: { ...DEFAULT_ALL_MODULES, scrap: true }
    },
    WHOLESALE: {
        key: 'WHOLESALE',
        labelAr: 'تجارة الجملة والمواد الغذائية والتوزيع',
        emoji: '📦',
        descriptionAr: 'فروع متعددة، تحويل مخزني، رقابة بنكك، عملاء آجل، وشيكات ومرتبات',
        defaultCategories: ['مواد غذائية أساسية', 'مشروبات ومعلبات', 'منظفات ومستلزمات'],
        defaultModules: {
            ...DEFAULT_ALL_MODULES,
            logistics: false,
            scrap: false,
            weighbridge: false,
            manufacturing: false
        }
    },
    GENERAL: {
        key: 'GENERAL',
        labelAr: 'نشاط تجاري / معرض عام',
        emoji: '🏪',
        descriptionAr: 'واجهة مبسطة للمبيعات والمخزن والعملاء والموردين والمنصرفات والتقارير',
        defaultCategories: ['أصناف رئيسية', 'ملحقات وإكسسوارات'],
        defaultModules: {
            logistics: false,
            goodsReceipts: false,
            transfers: true,
            payroll: true,
            cheques: true,
            stocktake: true,
            multiCurrency: true,
            scrap: false,
            weighbridge: false,
            bankReceipts: true,
            accounting: true,
            approvals: true,
            manufacturing: false
        }
    }
}

export const CURRENCY_PRESETS = [
    { code: 'SDG', symbol: 'ج.س', nameAr: 'جنيه سوداني (SDG)' },
    { code: 'SAR', symbol: 'ر.س', nameAr: 'ريال سعودي (SAR)' },
    { code: 'AED', symbol: 'د.إ', nameAr: 'درهم إماراتي (AED)' },
    { code: 'EGP', symbol: 'ج.م', nameAr: 'جنيه مصري (EGP)' },
    { code: 'USD', symbol: '$', nameAr: 'دولار أمريكي (USD)' },
    { code: 'QAR', symbol: 'ر.ق', nameAr: 'ريال قطري (QAR)' }
]

export const BRAND_THEMES = [
    { hex: '#0f172a', nameAr: 'كحلي تنفيذي (الكلاسيكي)' },
    { hex: '#1e3a8a', nameAr: 'أزرق ملكي للأعمال' },
    { hex: '#065f46', nameAr: 'أخضر زمردي تجاري' },
    { hex: '#92400e', nameAr: 'عنبر صناعي فاخر' },
    { hex: '#4c1d95', nameAr: 'بنفسجي تقني حديث' },
    { hex: '#881337', nameAr: 'عنابي رسمي' }
]

export function normalizePlanKey(plan?: string | null): PlanKey {
    const p = String(plan || 'TRIAL').toUpperCase()
    if (p === 'BASIC' || p === 'BUSINESS' || p === 'ENTERPRISE' || p === 'TRIAL') return p
    return 'TRIAL'
}

export function parseTenantModules(raw?: string | Partial<TenantModules> | null, plan?: string | null): TenantModules {
    const planCfg = SAAS_PLANS[normalizePlanKey(plan)]
    let parsed: Partial<TenantModules> = {}
    if (typeof raw === 'string' && raw.trim()) {
        try {
            const obj = JSON.parse(raw)
            if (obj && typeof obj === 'object') parsed = obj
        } catch {
            parsed = {}
        }
    } else if (raw && typeof raw === 'object') {
        parsed = raw
    }

    const result: TenantModules = { ...planCfg.entitledModules }
    for (const key of Object.keys(DEFAULT_ALL_MODULES) as Array<keyof TenantModules>) {
        // A tenant can toggle OFF any module, or toggle ON only modules allowed by their plan
        const entitled = planCfg.entitledModules[key]
        if (!entitled) {
            result[key] = false
        } else if (typeof parsed[key] === 'boolean') {
            result[key] = parsed[key] as boolean
        } else {
            result[key] = true
        }
    }
    return result
}

export function parseEnabledCurrencies(raw?: string | string[] | null, baseCurrency = 'SDG'): string[] {
    let arr: string[] = []
    if (Array.isArray(raw)) {
        arr = raw
    } else if (typeof raw === 'string' && raw.trim()) {
        try {
            const p = JSON.parse(raw)
            if (Array.isArray(p)) arr = p.map(String)
        } catch {
            arr = []
        }
    }
    const set = new Set<string>([baseCurrency, ...arr.filter(Boolean)])
    return Array.from(set)
}

export interface SubscriptionEvaluation {
    effectiveStatus: 'ACTIVE' | 'TRIAL' | 'READ_ONLY' | 'SUSPENDED'
    isWritable: boolean
    daysLeft: number
    expiryDate: string | null
    bannerMessage: string | null
}

export function evaluateTenantSubscription(tenant: {
    subscriptionStatus?: string | null
    plan?: string | null
    trialEndsAt?: Date | string | null
    subscriptionEndsAt?: Date | string | null
    isActive?: boolean
}): SubscriptionEvaluation {
    const now = Date.now()
    if (tenant.isActive === false || tenant.subscriptionStatus === 'SUSPENDED') {
        return {
            effectiveStatus: 'SUSPENDED',
            isWritable: false,
            daysLeft: 0,
            expiryDate: null,
            bannerMessage: 'تم تعليق هذا الحساب مؤقتاً. يرجى التواصل مع إدارة المنصة أو تجديد الاشتراك من صفحة الباقة.'
        }
    }

    if (tenant.subscriptionStatus === 'READ_ONLY') {
        return {
            effectiveStatus: 'READ_ONLY',
            isWritable: false,
            daysLeft: 0,
            expiryDate: tenant.subscriptionEndsAt ? new Date(tenant.subscriptionEndsAt).toISOString() : null,
            bannerMessage: 'الحساب حالياً في وضع القراءة والطباعة فقط — جميع بياناتك محفوظة بأمان، جدّد باقتك لاستئناف التسجيل والبيع.'
        }
    }

    const isTrial = tenant.subscriptionStatus === 'TRIAL' || tenant.plan === 'TRIAL'
    const targetDateRaw = isTrial ? tenant.trialEndsAt : tenant.subscriptionEndsAt
    if (!targetDateRaw) {
        return {
            effectiveStatus: isTrial ? 'TRIAL' : 'ACTIVE',
            isWritable: true,
            daysLeft: 365,
            expiryDate: null,
            bannerMessage: null
        }
    }

    const targetMs = new Date(targetDateRaw).getTime()
    const diffDays = Math.ceil((targetMs - now) / (1000 * 60 * 60 * 24))

    if (diffDays <= 0) {
        return {
            effectiveStatus: 'READ_ONLY',
            isWritable: false,
            daysLeft: 0,
            expiryDate: new Date(targetMs).toISOString(),
            bannerMessage: isTrial
                ? 'انتهت الفترة التجريبية (14 يوماً) — بياناتك محفوظة بالكامل في وضع القراءة والطباعة فقط. اختر باقتك الآن للمتابعة.'
                : 'انتهت صلاحية الاشتراك — بياناتك محفوظة بالكامل في وضع القراءة والطباعة فقط. يرجى تجديد الاشتراك للمتابعة.'
        }
    }

    const bannerMessage =
        diffDays <= 5
            ? isTrial
                ? `متبقي ${diffDays} ${diffDays === 1 ? 'يوم' : 'أيام'} في تجربتك المجانية — يمكنك اختيار باقتك من صفحة الباقة والاشتراك.`
                : `تنبيه: يتبقى ${diffDays} ${diffDays === 1 ? 'يوم' : 'أيام'} على موعد تجديد اشتراكك.`
            : null

    return {
        effectiveStatus: isTrial ? 'TRIAL' : 'ACTIVE',
        isWritable: true,
        daysLeft: diffDays,
        expiryDate: new Date(targetMs).toISOString(),
        bannerMessage
    }
}

export interface TenantPublic {
    id: number
    slug: string
    name: string
    tagline: string | null
    logoUrl: string | null
    primaryColor: string
    phone: string | null
    address: string | null
    taxNumber: string | null
    invoiceFooter: string | null
    industryType: IndustryKey
    baseCurrency: string
    baseCurrencySymbol: string
    enabledCurrencies: string[]
    enabledModules: TenantModules
    plan: PlanKey
    planNameAr: string
    subscriptionStatus: string
    effectiveStatus: 'ACTIVE' | 'TRIAL' | 'READ_ONLY' | 'SUSPENDED'
    isWritable: boolean
    daysLeft: number
    expiryDate: string | null
    bannerMessage: string | null
    maxBranches: number
    maxUsers: number
}

export function serializeTenantPublic(tenant: any): TenantPublic {
    const plan = normalizePlanKey(tenant?.plan)
    const evalSub = evaluateTenantSubscription(tenant || {})
    const baseCurrency = tenant?.baseCurrency || 'SDG'
    return {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name || 'نظام إدارة الأعمال',
        tagline: tenant.tagline ?? null,
        logoUrl: tenant.logoUrl ?? null,
        primaryColor: tenant.primaryColor || '#0f172a',
        phone: tenant.phone ?? null,
        address: tenant.address ?? null,
        taxNumber: tenant.taxNumber ?? null,
        invoiceFooter: tenant.invoiceFooter ?? null,
        industryType: (tenant.industryType as IndustryKey) || 'STEEL_FACTORY',
        baseCurrency,
        baseCurrencySymbol: tenant.baseCurrencySymbol || 'ج.س',
        enabledCurrencies: parseEnabledCurrencies(tenant.enabledCurrencies, baseCurrency),
        enabledModules: parseTenantModules(tenant.enabledModules, plan),
        plan,
        planNameAr: SAAS_PLANS[plan].nameAr,
        subscriptionStatus: tenant.subscriptionStatus || 'TRIAL',
        ...evalSub,
        maxBranches: tenant.maxBranches || SAAS_PLANS[plan].maxBranches,
        maxUsers: tenant.maxUsers || SAAS_PLANS[plan].maxUsers
    }
}

export function sanitizeSlug(input: string): string {
    const ascii = input
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 30)
    const suffix = Math.random().toString(36).slice(2, 6)
    return ascii.length >= 3 ? `${ascii}-${suffix}` : `co-${Date.now().toString(36).slice(-4)}-${suffix}`
}
