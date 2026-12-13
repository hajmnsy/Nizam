'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LogOut, Menu, X, Rocket, Search, DollarSign, Bell, ChevronDown, RotateCcw, Activity, Users, Settings, UserCheck, ShieldCheck, Wallet, Package, Truck, ClipboardCheck, ArrowLeftRight, BarChart3, ShieldAlert, Calculator, Clock, CreditCard, ClipboardList, Crown, Shield } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import CommandPalette from './CommandPalette'
import { useTenant } from './TenantProvider'

export default function Navbar() {
    const pathname = usePathname()
    const router = useRouter()
    const { tenant } = useTenant()
    const [isOpen, setIsOpen] = useState(false)
    const [scrolled, setScrolled] = useState(false)

    const [notifications, setNotifications] = useState<any[]>([])
    const [showNotifications, setShowNotifications] = useState(false)
    const notificationsPopupRef = useRef<HTMLDivElement>(null)

    const [currentUser, setCurrentUser] = useState<any>(null)
    const [settings, setSettings] = useState<any>(null)

    // Exchange Rate State (USD + AED)
    const [exchangeRate, setExchangeRate] = useState<number>(0)
    const [aedRate, setAedRate] = useState<number>(0)
    const [showExchangeModal, setShowExchangeModal] = useState(false)
    const [newExchangeRate, setNewExchangeRate] = useState<string>('')
    const [newAedRate, setNewAedRate] = useState<string>('')
    const [savingRate, setSavingRate] = useState(false)
    const exchangePopupRef = useRef<HTMLDivElement>(null)

    // Branch Switcher State
    const [branches, setBranches] = useState<any[]>([])
    const [activeBranchId, setActiveBranchId] = useState<number>(1)
    const [showBranchModal, setShowBranchModal] = useState(false)
    const [newBranchName, setNewBranchName] = useState('')
    const [newBranchCode, setNewBranchCode] = useState('')
    const [creatingBranch, setCreatingBranch] = useState(false)
    const branchPopupRef = useRef<HTMLDivElement>(null)

    // More Menu Dropdown State
    const [showMoreMenu, setShowMoreMenu] = useState(false)
    const moreMenuRef = useRef<HTMLDivElement>(null)

    const getCookie = (name: string) => {
        if (typeof document === 'undefined') return null;
        const value = `; ${document.cookie}`;
        const parts = value.split(`; ${name}=`);
        if (parts.length === 2) return parts.pop()?.split(';').shift();
        return null;
    }

    // Handle clicks outside for Exchange, Branch, More, and Notifications Popups
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (exchangePopupRef.current && !exchangePopupRef.current.contains(event.target as Node)) {
                setShowExchangeModal(false)
            }
            if (branchPopupRef.current && !branchPopupRef.current.contains(event.target as Node)) {
                setShowBranchModal(false)
            }
            if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
                setShowMoreMenu(false)
            }
            if (notificationsPopupRef.current && !notificationsPopupRef.current.contains(event.target as Node)) {
                setShowNotifications(false)
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // Close all popups on route change
    useEffect(() => {
        setShowMoreMenu(false)
        setShowExchangeModal(false)
        setShowBranchModal(false)
        setShowNotifications(false)
        setIsOpen(false)
    }, [pathname])

    // Handle scroll effect
    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 10)
        }
        window.addEventListener('scroll', handleScroll)

        // Fetch Notifications
        fetch('/api/notifications', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (Array.isArray(data)) setNotifications(data)
            })
            .catch(console.error)

        // Fetch User Info
        fetch('/api/auth/me', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (data && !data.error) setCurrentUser(data)
            })
            .catch(console.error)

        // Fetch Settings
        fetch('/api/settings', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (data && !data.error) setSettings(data)
            })
            .catch(console.error)

        // Fetch Exchange Rates (USD & AED)
        fetch('/api/exchange-rate', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (data && !data.error) {
                    if (data.rate) {
                        setExchangeRate(data.rate)
                        setNewExchangeRate(data.rate.toString())
                    }
                    if (data.aedRate) {
                        setAedRate(data.aedRate)
                        setNewAedRate(data.aedRate.toString())
                    }
                }
            })
            .catch(console.error)

        // Fetch Branches
        fetch('/api/branches', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (Array.isArray(data)) setBranches(data)
            })
            .catch(console.error)

        // Set active branch from cookie
        const activeBranchCookie = getCookie('active_branch_id')
        if (activeBranchCookie) {
            setActiveBranchId(parseInt(activeBranchCookie))
        } else {
            setActiveBranchId(1)
        }

        return () => window.removeEventListener('scroll', handleScroll)
    }, [])

    const handleLogout = async () => {
        try {
            await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' })
            if (typeof window !== 'undefined' && 'caches' in window) {
                const keys = await window.caches.keys()
                await Promise.all(keys.map(k => window.caches.delete(k)))
            }
        } catch {}
        window.location.href = '/login'
    }

    const markAsRead = async () => {
        const unreadIds = notifications.filter(n => !n.isRead).map(n => n.id)
        if (unreadIds.length === 0) return

        try {
            await fetch('/api/notifications', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: unreadIds })
            })
            setNotifications(prev => prev.map(n => ({ ...n, isRead: true })))
        } catch (error) {
            console.error(error)
        }
    }

    const handleSaveExchangeRate = async () => {
        const usdNum = parseFloat(newExchangeRate)
        const aedNum = parseFloat(newAedRate)
        if ((!usdNum || usdNum <= 0) && (!aedNum || aedNum <= 0)) return
        setSavingRate(true)
        try {
            let ok = true
            if (usdNum > 0 && usdNum !== exchangeRate) {
                const res = await fetch('/api/exchange-rate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ rate: usdNum, currency: 'USD' })
                })
                const data = await res.json()
                if (res.ok) setExchangeRate(data.rate)
                else ok = false
            }
            if (aedNum > 0 && aedNum !== aedRate) {
                const res = await fetch('/api/exchange-rate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ rate: aedNum, currency: 'AED' })
                })
                const data = await res.json()
                if (res.ok) setAedRate(data.aedRate ?? aedNum)
                else ok = false
            }
            if (ok) {
                setShowExchangeModal(false)
            } else {
                alert('فشل حفظ سعر الصرف')
            }
        } catch (error) {
            console.error(error)
        } finally {
            setSavingRate(false)
        }
    }

    const handleBranchSwitch = async (id: number) => {
        try {
            const res = await fetch('/api/branches/switch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ branchId: id })
            })
            if (res.ok) {
                window.location.reload()
            } else {
                alert('فشل تغيير الفرع')
            }
        } catch (error) {
            console.error(error)
        }
    }

    const handleCreateBranch = async () => {
        if (!newBranchName || !newBranchCode) return
        setCreatingBranch(true)
        try {
            const res = await fetch('/api/branches', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newBranchName,
                    code: newBranchCode
                })
            })
            const data = await res.json()
            if (res.ok) {
                setBranches(prev => [...prev, data])
                setNewBranchName('')
                setNewBranchCode('')
                alert('تمت إضافة الفرع الجديد بنجاح مع إعدادات افتراضية!')
                setShowBranchModal(false)
            } else {
                alert(data.error || 'فشل إضافة الفرع')
            }
        } catch (error) {
            console.error(error)
        } finally {
            setCreatingBranch(false)
        }
    }

    const unreadCount = notifications.filter(n => !n.isRead).length

    const isActive = (path: string) => {
        if (path === '/') return pathname === '/'
        return pathname.startsWith(path)
    }

    const isWarehouseRole = currentUser?.role === 'WAREHOUSE'
    const isAdminUser = currentUser?.role === 'ADMIN' || currentUser?.role === 'SUPER_ADMIN'
    const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN'
    const canChangeRate = isAdminUser || Boolean(currentUser?.permissions?.canChangeExchangeRate)
    const canViewExecutiveAudit = isAdminUser || Boolean(currentUser?.permissions?.canViewAuditAndExecutive)
    const mods = tenant?.enabledModules
    const hasMod = (k: keyof NonNullable<typeof mods>) => (mods ? mods[k] !== false : true)

    const primaryNavLinks = isWarehouseRole
        ? [
              ...(hasMod('logistics') ? [{ name: 'العربات', path: '/logistics' }] : []),
              ...(hasMod('goodsReceipts') ? [{ name: 'فواتير الاستلام', path: '/goods-receipts' }] : []),
              { name: 'المخزن والتسليم', path: '/warehouse' },
              ...(hasMod('transfers') ? [{ name: 'التحويل بين المخازن', path: '/transfers' }] : []),
              { name: 'أرصدة المخزون', path: '/inventory' }
          ]
        : [
              { name: 'الرئيسية', path: '/' },
              { name: 'الموردين', path: '/suppliers' },
              { name: 'المشتريات', path: '/purchases' },
              ...(hasMod('logistics') ? [{ name: 'العربات', path: '/logistics' }] : []),
              ...(hasMod('goodsReceipts') ? [{ name: 'فواتير الاستلام', path: '/goods-receipts' }] : []),
              { name: 'المخزن', path: '/warehouse' },
              { name: 'المبيعات', path: '/sales' },
              { name: 'العملاء', path: '/customers' },
              { name: 'المنصرفات', path: '/expenses' }
          ]

    const secondaryNavLinks = isWarehouseRole
        ? [
              ...(hasMod('stocktake') ? [{ name: 'الجرد والنواقص الذكية', path: '/stocktake', icon: ClipboardList, description: 'جلسات الجرد الفعلي واقتراح التحويل' }] : []),
              { name: 'حركة الأصناف', path: '/reports/items', icon: Activity, description: 'كشف حركة وكميات الأصناف' },
              { name: 'سجل المبيعات والفواتير', path: '/sales', icon: Activity, description: 'الاطلاع على أذونات وفواتير البيع' }
          ]
        : [
              { name: 'أرصدة المخزون', path: '/inventory', icon: Package, description: 'إدارة الأصناف والكميات والأسعار' },
              ...(hasMod('transfers') ? [{ name: 'التحويل بين المخازن', path: '/transfers', icon: ArrowLeftRight, description: 'نقل البضاعة داخلياً بين مخازن الفروع' }] : []),
              ...(hasMod('stocktake') ? [{ name: 'الجرد والنواقص الذكية', path: '/stocktake', icon: ClipboardList, description: 'جلسات الجرد الدوري والحد الأدنى للمخزون' }] : []),
              { name: 'حركة الأصناف', path: '/reports/items', icon: Activity, description: 'كشف حركة وكميات الأصناف' },
              { name: 'راجع البضاعة', path: '/sales/returns', icon: RotateCcw, description: 'إرجاع واستبدال الفواتير' },
              { name: 'أعمار الديون والتحصيل', path: '/aging', icon: Clock, description: 'متابعة الآجل المتأخر والسقف الائتماني' },
              ...(hasMod('bankReceipts') ? [{ name: 'الإشعارات البنكية', path: '/bank-receipts', icon: ShieldCheck, description: 'سجل وفحص إشعارات التحويل البنكي' }] : []),
              ...(hasMod('cheques') ? [{ name: 'الشيكات وتواريخ الاستحقاق', path: '/cheques', icon: CreditCard, description: 'الشيكات الواردة والصادرة تحت التحصيل' }] : []),
              { name: 'الخزنة', path: '/treasury', icon: Wallet, description: 'حركة الخزنة والبنوك اليومية' },
              { name: 'تقفيل الوردية اليومي', path: '/shifts', icon: Calculator, description: 'مطابقة الكاش الفعلي بالدرج وتسليم العهدة' },
              ...(hasMod('payroll') ? [{ name: 'الموظفين والرواتب', path: '/employees', icon: Users, description: 'إدارة الرواتب بالدولار والنثريات والحوافز' }] : []),
              { name: 'التقارير والأرباح', path: '/reports', icon: BarChart3, description: 'التقارير التحليلية والربح المحقق وغير المحقق' },
              ...(canViewExecutiveAudit
                  ? [
                        { name: 'لوحة الفروع الموحدة', path: '/executive', icon: BarChart3, description: 'مقارنة جميع الفروع + النسخ الاحتياطي' },
                        { name: 'سجل الرقابة والتدقيق', path: '/audit', icon: ShieldAlert, description: 'مراقبة الحركات الحساسة وتكرار الإشعارات' }
                    ]
                  : [])
          ]

    if (isAdminUser) {
        secondaryNavLinks.push({ name: 'التخصيص وإعدادات المنشأة', path: '/settings', icon: Settings, description: 'تغيير الاسم والشعار والألوان والوحدات والفروع' })
        secondaryNavLinks.push({ name: 'المستخدمين والصلاحيات', path: '/users', icon: UserCheck, description: 'إدارة حسابات وصلاحيات موظفي المنشأة' })
        secondaryNavLinks.push({ name: 'الباقة والاشتراك', path: '/billing', icon: Crown, description: 'حالة الاشتراك، ترقية الباقة، وتجديد السداد' })
    }
    if (isSuperAdmin) {
        secondaryNavLinks.push({ name: 'لوحة السوبر أدمن (المنصة)', path: '/super-admin', icon: Shield, description: 'إدارة جميع الشركات المشتركة واعتماد المدفوعات' })
    }

    const allNavLinks = [...primaryNavLinks, ...secondaryNavLinks]
    const isSecondaryActive = secondaryNavLinks.some(link => isActive(link.path))

    const openSearch = () => {
        const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
        document.dispatchEvent(event)
    }

    return (
        <>
            <CommandPalette />

            <nav className={`sticky top-0 z-40 w-full transition-all duration-300 ${
                scrolled ? 'bg-white/95 backdrop-blur-xl border-b border-slate-200/80 shadow-[0_4px_20px_rgb(0,0,0,0.03)] py-1.5' : 'bg-white/80 backdrop-blur-md border-b border-slate-200/50 py-2'
            } print:hidden`}>
                <div className="container mx-auto px-2 sm:px-4 max-w-[1440px]">
                    <div className="flex justify-between items-center h-12 transition-all">
                        
                        {/* Right: Logo & Primary Nav */}
                        <div className="flex items-center gap-2 2xl:gap-4 shrink-0">
                            {/* Dynamic White-Label Logo & Tenant Name */}
                            <Link href="/" className="flex items-center gap-2 group shrink-0">
                                {tenant?.logoUrl ? (
                                    <img
                                        src={tenant.logoUrl}
                                        alt={tenant.name}
                                        className="h-9 w-9 object-contain rounded-lg border border-slate-200 bg-white p-0.5 drop-shadow-xs group-hover:scale-105 transition-transform"
                                    />
                                ) : (
                                    <div
                                        className="h-9 w-9 rounded-xl flex items-center justify-center text-white font-black text-base shadow-sm group-hover:scale-105 transition-transform"
                                        style={{ backgroundColor: tenant?.primaryColor || '#0f172a' }}
                                    >
                                        {(tenant?.name || settings?.companyName || 'ن').trim()[0]}
                                    </div>
                                )}
                                <span className="font-black text-sm text-slate-800 tracking-tight hidden 2xl:block max-w-[160px] truncate group-hover:text-indigo-600 transition-colors">
                                    {tenant?.name || settings?.companyName || 'نظام كلاود'}
                                </span>
                            </Link>

                            {/* Desktop Navigation */}
                            <div className="hidden xl:flex items-center gap-0.5 bg-slate-100/80 p-1 rounded-full border border-slate-200/60 backdrop-blur-sm shadow-inner">
                                {primaryNavLinks.map((link) => (
                                    <Link
                                        key={link.path}
                                        href={link.path}
                                        className={`px-2 2xl:px-2.5 py-1 rounded-full text-xs font-bold transition-all duration-200 whitespace-nowrap ${
                                            isActive(link.path)
                                                ? 'bg-white text-indigo-600 shadow-[0_2px_8px_rgba(0,0,0,0.06)]'
                                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                                        }`}
                                    >
                                        {link.name}
                                    </Link>
                                ))}

                                {/* "المزيد" Dropdown */}
                                <div className="relative" ref={moreMenuRef}>
                                    <button
                                        type="button"
                                        onClick={() => setShowMoreMenu(!showMoreMenu)}
                                        className={`flex items-center gap-1 px-2.5 2xl:px-3 py-1 rounded-full text-xs 2xl:text-sm font-bold transition-all duration-200 whitespace-nowrap ${
                                            isSecondaryActive || showMoreMenu
                                                ? 'bg-white text-indigo-600 shadow-[0_2px_8px_rgba(0,0,0,0.06)] font-black'
                                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                                        }`}
                                    >
                                        <span>المزيد</span>
                                        <ChevronDown size={13} className={`transition-transform duration-200 ${showMoreMenu ? 'rotate-180' : ''}`} />
                                    </button>

                                    {showMoreMenu && (
                                        <div className="absolute right-0 mt-2 w-72 max-h-[75vh] overflow-y-auto bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-2xl animate-fade-in-up z-50 p-2 space-y-1">
                                            {secondaryNavLinks.map((link) => {
                                                const Icon = link.icon
                                                const active = isActive(link.path)
                                                return (
                                                    <Link
                                                        key={link.path}
                                                        href={link.path}
                                                        onClick={() => setShowMoreMenu(false)}
                                                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all ${
                                                            active
                                                                ? 'bg-indigo-50 text-indigo-700 font-black shadow-xs'
                                                                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-bold'
                                                        }`}
                                                    >
                                                        <div className={`p-1.5 rounded-lg shrink-0 ${active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                                                            <Icon size={15} />
                                                        </div>
                                                        <div className="text-right flex-1">
                                                            <div className="text-xs font-bold leading-tight">{link.name}</div>
                                                            {link.description && <div className="text-[10px] text-slate-400 font-normal leading-tight mt-0.5">{link.description}</div>}
                                                        </div>
                                                    </Link>
                                                )
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Left: Actions */}
                        <div className="hidden md:flex items-center gap-1.5 2xl:gap-2.5 shrink-0">
                            
                            {/* Exchange Rate Widget (USD & AED) */}
                            <div className="relative" ref={exchangePopupRef}>
                                <button
                                    onClick={() => {
                                        if (canChangeRate) setShowExchangeModal(!showExchangeModal)
                                    }}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl transition-all border border-emerald-200/60 shadow-xs whitespace-nowrap ${
                                        canChangeRate ? 'hover:bg-emerald-100 cursor-pointer' : 'cursor-default opacity-90'
                                    }`}
                                    title={canChangeRate ? 'تحديث أسعار الصرف (دولار ودرهم إماراتي)' : 'أسعار الصرف اليومية المعتمدة'}
                                >
                                    <DollarSign size={14} strokeWidth={2.5} />
                                    <span className="font-mono">{exchangeRate > 0 ? exchangeRate.toLocaleString() : '---'}</span>
                                    {aedRate > 0 && (
                                        <>
                                            <span className="text-emerald-300">|</span>
                                            <span className="text-teal-800 font-mono text-[11px]">{aedRate.toLocaleString()} د.إ</span>
                                        </>
                                    )}
                                </button>

                                {showExchangeModal && (
                                    <div className="absolute left-0 mt-3 w-72 bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-2xl shadow-xl overflow-hidden animate-fade-in-up z-50 origin-top-left p-5">
                                        <div className="flex justify-between items-center mb-4">
                                            <h4 className="font-bold text-slate-800">تحديث أسعار الصرف اليومية</h4>
                                            <button onClick={() => setShowExchangeModal(false)} className="text-slate-400 hover:text-slate-900 p-1 bg-slate-100 rounded-full transition-colors">
                                                <X size={14} strokeWidth={3} />
                                            </button>
                                        </div>
                                        <div className="space-y-3.5">
                                            <div>
                                                <label className="text-xs font-bold text-blue-700 mb-1.5 block">💵 سعر الدولار الأمريكي (USD)</label>
                                                <input
                                                    type="number"
                                                    value={newExchangeRate}
                                                    onChange={(e) => setNewExchangeRate(e.target.value)}
                                                    className="w-full font-bold font-mono text-base border-2 border-slate-100 rounded-xl px-3.5 py-2 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all bg-slate-50 focus:bg-white"
                                                    placeholder="مثال: 2650"
                                                    autoFocus
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') handleSaveExchangeRate()
                                                    }}
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-bold text-teal-700 mb-1.5 block">🇦🇪 سعر الدرهم الإماراتي (AED)</label>
                                                <input
                                                    type="number"
                                                    value={newAedRate}
                                                    onChange={(e) => setNewAedRate(e.target.value)}
                                                    className="w-full font-bold font-mono text-base border-2 border-slate-100 rounded-xl px-3.5 py-2 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 transition-all bg-slate-50 focus:bg-white"
                                                    placeholder="مثال: 720"
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') handleSaveExchangeRate()
                                                    }}
                                                />
                                            </div>
                                            <button
                                                onClick={handleSaveExchangeRate}
                                                disabled={savingRate}
                                                className="w-full bg-slate-900 hover:bg-indigo-600 text-white font-bold text-sm py-2.5 rounded-xl transition-all disabled:opacity-50 shadow-md hover:shadow-indigo-500/20"
                                            >
                                                {savingRate ? 'جاري الحفظ...' : 'حفظ أسعار الصرف'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Branch Switcher Widget */}
                            {isAdminUser ? (
                                <div className="relative" ref={branchPopupRef}>
                                    <button
                                        onClick={() => setShowBranchModal(!showBranchModal)}
                                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-all border border-indigo-200/60 shadow-xs animate-fade-in whitespace-nowrap max-w-[160px]"
                                        title="تبديل الفرع (مدير النظام)"
                                    >
                                        <Rocket size={14} strokeWidth={2.5} className="text-indigo-500 shrink-0" />
                                        <span className="truncate">{branches.find(b => b.id === activeBranchId)?.name || 'جاري التحميل...'}</span>
                                    </button>

                                    {showBranchModal && (
                                        <div className="absolute left-0 mt-3 w-72 bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-2xl shadow-xl overflow-hidden animate-fade-in-up z-50 origin-top-left p-5">
                                            <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-100">
                                                <h4 className="font-black text-slate-850">فروع المحل</h4>
                                                <button onClick={() => setShowBranchModal(false)} className="text-slate-400 hover:text-slate-900 p-1 bg-slate-100 rounded-full transition-colors">
                                                    <X size={14} strokeWidth={3} />
                                                </button>
                                            </div>
                                            
                                            <div className="space-y-1 max-h-48 overflow-y-auto mb-4">
                                                {branches.map((b) => (
                                                    <button
                                                        key={b.id}
                                                        onClick={() => handleBranchSwitch(b.id)}
                                                        className={`w-full text-right px-3 py-2 rounded-xl text-sm font-bold transition-all flex justify-between items-center ${
                                                            b.id === activeBranchId
                                                                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                                                                : 'hover:bg-slate-50 text-slate-700'
                                                        }`}
                                                    >
                                                        <span>{b.name}</span>
                                                        {b.id === activeBranchId && (
                                                            <span className="w-2 h-2 bg-white rounded-full"></span>
                                                        )}
                                                    </button>
                                                ))}
                                            </div>

                                            {isAdminUser && (
                                                <div className="border-t border-slate-100 pt-3 space-y-3">
                                                    <h5 className="text-xs font-black text-slate-500">إضافة محل / فرع جديد</h5>
                                                    <div className="space-y-2">
                                                        <input
                                                            type="text"
                                                            placeholder="اسم المحل (مثال: فرع 2)"
                                                            value={newBranchName}
                                                            onChange={(e) => setNewBranchName(e.target.value)}
                                                            className="w-full text-xs font-bold border border-slate-100 rounded-xl px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500 focus:bg-white"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="رمز الفرع بالإنجليزية (مثال: branch2)"
                                                            value={newBranchCode}
                                                            onChange={(e) => setNewBranchCode(e.target.value)}
                                                            className="w-full text-xs font-bold border border-slate-100 rounded-xl px-3 py-2 bg-slate-50 outline-none focus:border-indigo-500 focus:bg-white"
                                                        />
                                                        <button
                                                            onClick={handleCreateBranch}
                                                            disabled={creatingBranch || !newBranchName || !newBranchCode}
                                                            className="w-full bg-slate-900 hover:bg-indigo-600 text-white font-bold text-xs py-2.5 rounded-xl transition-all disabled:opacity-50"
                                                        >
                                                            {creatingBranch ? 'جاري الإضافة...' : 'إضافة الفرع'}
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100/90 rounded-xl border border-slate-200/80 shadow-xs whitespace-nowrap max-w-[160px]" title="فرعك المخصص">
                                    <Rocket size={14} strokeWidth={2.5} className="text-indigo-500 shrink-0" />
                                    <span className="truncate">{currentUser?.branch?.name || branches.find(b => b.id === activeBranchId)?.name || 'الفرع المخصص'}</span>
                                </div>
                            )}

                            <div className="w-px h-5 bg-slate-200 mx-0.5"></div>

                            {/* Search Button */}
                            <button
                                onClick={openSearch}
                                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-slate-500 bg-slate-100/80 hover:bg-slate-200/80 border border-transparent hover:border-slate-300 rounded-xl transition-all"
                                title="بحث سريع (Ctrl+K)"
                            >
                                <Search size={14} strokeWidth={2.5} />
                                <span className="hidden 2xl:inline">بحث...</span>
                            </button>

                            {/* Notifications Dropdown */}
                            <div className="relative" ref={notificationsPopupRef}>
                                <button
                                    onClick={() => {
                                        setShowNotifications(!showNotifications)
                                        if (!showNotifications) markAsRead()
                                    }}
                                    className="relative p-2 text-slate-500 hover:text-indigo-600 bg-slate-100/80 hover:bg-indigo-50 rounded-xl transition-all border border-transparent hover:border-indigo-100"
                                    title="الإشعارات"
                                >
                                    <Bell size={16} strokeWidth={2.5} />
                                    {unreadCount > 0 && (
                                        <span className="absolute top-1 right-1 w-2 h-2 bg-rose-500 rounded-full border-2 border-white shadow-sm"></span>
                                    )}
                                </button>

                                {showNotifications && (
                                    <div className="absolute left-0 mt-3 w-[300px] bg-white/95 backdrop-blur-xl border border-slate-200/80 rounded-2xl shadow-xl overflow-hidden animate-fade-in-up z-50 origin-top-left flex flex-col">
                                        <div className="p-3 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                                            <span className="font-black text-slate-800 text-xs">الإشعارات</span>
                                            {unreadCount > 0 && <span className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">{unreadCount} جديد</span>}
                                        </div>
                                        <div className="max-h-72 overflow-y-auto custom-scrollbar">
                                            {notifications.length === 0 ? (
                                                <div className="p-6 text-center text-slate-400 font-bold text-xs flex flex-col items-center gap-2">
                                                    <Bell size={20} className="opacity-20" />
                                                    لا توجد إشعارات حالياً
                                                </div>
                                            ) : (
                                                notifications.map(notification => (
                                                    <div key={notification.id} className={`p-3 border-b border-slate-50 hover:bg-slate-50 transition-colors ${!notification.isRead ? 'bg-indigo-50/30' : ''}`}>
                                                        <h4 className={`text-xs ${!notification.isRead ? 'font-black text-slate-900' : 'font-bold text-slate-700'}`}>{notification.title}</h4>
                                                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed font-medium">{notification.message}</p>
                                                        <span className="text-[9px] text-slate-400 mt-1.5 block font-bold">{new Date(notification.createdAt).toLocaleDateString('ar-SD')}</span>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Logout */}
                            <button
                                onClick={handleLogout}
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                                title="تسجيل خروج"
                            >
                                <LogOut size={16} strokeWidth={2.5} />
                            </button>
                        </div>

                        {/* Mobile Menu Button */}
                        <div className="xl:hidden flex items-center gap-2">
                            <button
                                onClick={openSearch}
                                className="p-2 text-slate-600 bg-slate-100 rounded-xl"
                                title="بحث سريع"
                            >
                                <Search size={16} strokeWidth={2.5} />
                            </button>
                            <button
                                onClick={() => setIsOpen(!isOpen)}
                                className="p-2 text-slate-900 bg-white shadow-sm border border-slate-200 rounded-xl transition-all"
                                title="القائمة"
                            >
                                {isOpen ? <X size={18} /> : <Menu size={18} />}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Mobile Navigation Menu */}
                {isOpen && (
                    <div className="xl:hidden absolute top-full left-0 w-full bg-white/95 backdrop-blur-2xl border-b border-slate-200 shadow-2xl animate-slide-down">
                        <div className="flex flex-col p-4 space-y-1">
                            {/* Branch Switcher on Mobile */}
                            {isAdminUser && branches.length > 1 && (
                                <div className="mb-3 p-3 bg-slate-50 rounded-xl border border-slate-200/60">
                                    <span className="text-xs font-black text-slate-500 mb-2 block">تبديل الفرع / المحل النشط:</span>
                                    <div className="grid grid-cols-2 gap-2">
                                        {branches.map(b => (
                                            <button
                                                key={b.id}
                                                onClick={() => {
                                                    handleBranchSwitch(b.id)
                                                    setIsOpen(false)
                                                }}
                                                className={`px-3 py-2 rounded-xl text-xs font-bold text-center border transition-all ${
                                                    b.id === activeBranchId
                                                        ? 'bg-indigo-600 text-white border-indigo-700'
                                                        : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200'
                                                }`}
                                            >
                                                {b.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {allNavLinks.map((link) => (
                                <Link
                                    key={link.path}
                                    href={link.path}
                                    onClick={() => setIsOpen(false)}
                                    className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                                        isActive(link.path)
                                            ? 'bg-indigo-50 text-indigo-700 font-black'
                                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                    }`}
                                >
                                    {link.name}
                                </Link>
                            ))}
                            <div className="border-t border-slate-100 my-2"></div>
                            <div className="px-4 py-2.5 flex items-center justify-between bg-emerald-50 rounded-xl mb-2">
                                <span className="text-xs font-bold text-emerald-800">سعر الصرف (ج.س)</span>
                                <span className="text-xs font-black text-emerald-900">{exchangeRate.toLocaleString()}</span>
                            </div>
                            <button
                                onClick={handleLogout}
                                className="flex w-full items-center gap-2 px-4 py-2.5 text-rose-600 hover:bg-rose-50 rounded-xl transition-colors text-xs font-bold"
                            >
                                <LogOut size={16} />
                                <span>تسجيل خروج</span>
                            </button>
                        </div>
                    </div>
                )}
            </nav>
        </>
    )
}
