'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
    Menu,
    X,
    Search,
    Coins,
    Bell,
    Building2,
    Plus,
    LogOut,
    ChevronDown,
    Sparkles,
    Download
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import CommandPalette from './CommandPalette'
import MizanAssistantDrawer from './MizanAssistantDrawer'
import { useTenant } from './TenantProvider'
import { resolvePageTitle } from '@/lib/navigation'

export default function Navbar() {
    const pathname = usePathname()
    const { tenant, user: tenantUser, branches: tenantBranches, setMobileNavOpen } = useTenant()
    const [scrolled, setScrolled] = useState(false)

    const [notifications, setNotifications] = useState<any[]>([])
    const [radarAlerts, setRadarAlerts] = useState<any[]>([])
    const [radarCounts, setRadarCounts] = useState<{ total: number; critical: number; warning: number }>({
        total: 0,
        critical: 0,
        warning: 0
    })
    const [showNotifications, setShowNotifications] = useState(false)
    const [showAssistant, setShowAssistant] = useState(false)
    const [canInstallPwa, setCanInstallPwa] = useState(false)
    const notificationsPopupRef = useRef<HTMLDivElement>(null)

    const [currentUser, setCurrentUser] = useState<any>(null)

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

    const getCookie = (name: string) => {
        if (typeof document === 'undefined') return null
        const value = `; ${document.cookie}`
        const parts = value.split(`; ${name}=`)
        if (parts.length === 2) return parts.pop()?.split(';').shift()
        return null
    }

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (exchangePopupRef.current && !exchangePopupRef.current.contains(event.target as Node)) {
                setShowExchangeModal(false)
            }
            if (branchPopupRef.current && !branchPopupRef.current.contains(event.target as Node)) {
                setShowBranchModal(false)
            }
            if (notificationsPopupRef.current && !notificationsPopupRef.current.contains(event.target as Node)) {
                setShowNotifications(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    useEffect(() => {
        if (typeof window === 'undefined') return
        const syncPwaState = () => {
            setCanInstallPwa(Boolean((window as any).__mizanDeferredInstallPrompt) && !(window as any).__mizanPwaInstalled)
        }
        syncPwaState()
        window.addEventListener('mizan-pwa-ready', syncPwaState)
        window.addEventListener('mizan-pwa-installed', syncPwaState)
        return () => {
            window.removeEventListener('mizan-pwa-ready', syncPwaState)
            window.removeEventListener('mizan-pwa-installed', syncPwaState)
        }
    }, [])

    const handleInstallMizanApp = async () => {
        const promptEvent = (window as any).__mizanDeferredInstallPrompt
        if (!promptEvent) return
        promptEvent.prompt()
        const choice = await promptEvent.userChoice
        if (choice?.outcome === 'accepted') {
            ;(window as any).__mizanDeferredInstallPrompt = null
            setCanInstallPwa(false)
        }
    }

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
                e.preventDefault()
                setShowAssistant(prev => !prev)
            }
        }
        document.addEventListener('keydown', handleKey)
        return () => document.removeEventListener('keydown', handleKey)
    }, [])

    useEffect(() => {
        setShowExchangeModal(false)
        setShowBranchModal(false)
        setShowNotifications(false)
    }, [pathname])

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 8)
        window.addEventListener('scroll', handleScroll)

        fetch('/api/notifications', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (Array.isArray(data)) setNotifications(data)
            })
            .catch(console.error)

        fetch('/api/alerts/radar', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (data && Array.isArray(data.alerts)) {
                    setRadarAlerts(data.alerts)
                    setRadarCounts(data.counts || { total: data.alerts.length, critical: 0, warning: 0 })
                }
            })
            .catch(() => {})

        fetch('/api/auth/me', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (data && !data.error) {
                    setCurrentUser(data)
                    if (data.activeBranchId) setActiveBranchId(data.activeBranchId)
                    if (Array.isArray(data.branches) && data.branches.length > 0) {
                        setBranches(data.branches)
                    }
                }
            })
            .catch(console.error)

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

        fetch('/api/branches', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then(data => {
                if (Array.isArray(data)) setBranches(data)
            })
            .catch(console.error)

        const activeBranchCookie = getCookie('active_branch_id')
        if (activeBranchCookie) {
            setActiveBranchId(parseInt(activeBranchCookie, 10))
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
                alert('تمت إضافة الفرع الجديد بنجاح!')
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

    const effectiveUser = currentUser || tenantUser
    const effectiveBranches = branches.length > 0 ? branches : tenantBranches
    const isWarehouseRole = effectiveUser?.role === 'WAREHOUSE'
    const isAdminUser = effectiveUser?.role === 'ADMIN' || effectiveUser?.role === 'SUPER_ADMIN'
    const canChangeRate = isAdminUser || Boolean(effectiveUser?.permissions?.canChangeExchangeRate)
    const unreadCount = notifications.filter(n => !n.isRead).length
    const activeBranchObj = effectiveBranches.find(b => b.id === activeBranchId) || effectiveUser?.branch || effectiveBranches[0]
    const pageTitle = resolvePageTitle(pathname)

    const openSearch = () => {
        const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })
        document.dispatchEvent(event)
    }

    return (
        <>
            <CommandPalette />
            <MizanAssistantDrawer open={showAssistant} onClose={() => setShowAssistant(false)} />

            <header
                className={`sticky top-0 z-20 w-full transition-colors duration-150 print:hidden ${
                    scrolled
                        ? 'bg-white/95 backdrop-blur-md border-b border-gray-200/95 shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
                        : 'bg-white border-b border-gray-200/90'
                }`}
            >
                <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2.5">
                    {/* Right: Mobile Drawer Trigger + Page Title */}
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                        <button
                            type="button"
                            onClick={() => setMobileNavOpen(true)}
                            className="lg:hidden p-1.5 rounded-lg text-slate-600 bg-white border border-gray-200 hover:bg-gray-50 hover:text-slate-900 transition-colors shrink-0"
                            aria-label="فتح القائمة الرئيسية"
                        >
                            <Menu size={17} />
                        </button>

                        <div className="flex items-center gap-2 min-w-0">
                            <h2 className="text-[14px] sm:text-[15px] font-bold text-slate-900 truncate tracking-tight">
                                {pageTitle}
                            </h2>
                            {tenant?.name && (
                                <>
                                    <span className="hidden md:inline text-gray-300">/</span>
                                    <span className="hidden md:inline text-xs font-medium text-slate-500 truncate max-w-[190px]">
                                        {tenant.name}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Left: Utility Cluster */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {/* Mizan Smart CFO Assistant Trigger (Ctrl+J) */}
                        {!isWarehouseRole && (
                            <button
                                type="button"
                                onClick={() => setShowAssistant(true)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gradient-to-l from-indigo-600 to-blue-700 hover:from-indigo-700 hover:to-blue-800 text-white text-xs font-bold shadow-[0_1px_2px_rgba(79,70,229,0.28)] transition-all whitespace-nowrap"
                                title="المستشار التنفيذي الذكي (Ctrl+J)"
                            >
                                <Sparkles size={13} className="text-amber-300 shrink-0" />
                                <span className="hidden md:inline">المستشار</span>
                            </button>
                        )}

                        {/* Quick New Sale Shortcut */}
                        {!isWarehouseRole && pathname !== '/sales/new' && (
                            <Link
                                href="/sales/new"
                                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-[0_1px_2px_rgba(29,78,216,0.2)] transition-colors whitespace-nowrap"
                            >
                                <Plus size={14} strokeWidth={2.3} />
                                <span>فاتورة جديدة</span>
                            </Link>
                        )}

                        {/* Exchange Rate Ticker (USD & AED) — strict dir="ltr" to avoid BiDi flips */}
                        <div className="relative" ref={exchangePopupRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    if (canChangeRate) setShowExchangeModal(!showExchangeModal)
                                }}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white rounded-lg border border-gray-200 transition-colors whitespace-nowrap ${
                                    canChangeRate ? 'hover:bg-gray-50 hover:border-gray-300 cursor-pointer' : 'cursor-default'
                                }`}
                                title={canChangeRate ? 'تحديث أسعار الصرف اليومية' : 'أسعار الصرف المعتمدة'}
                            >
                                <Coins size={13} className="text-emerald-600 shrink-0" />
                                <span dir="ltr" className="inline-flex items-center gap-1 font-mono text-xs">
                                    <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">USD</span>
                                    <span className="font-semibold text-slate-900">
                                        {exchangeRate > 0 ? exchangeRate.toLocaleString('en-US') : '---'}
                                    </span>
                                </span>
                                {aedRate > 0 && (
                                    <span
                                        dir="ltr"
                                        className="hidden xl:inline-flex items-center gap-1 font-mono text-xs border-r border-gray-200 pr-2 mr-0.5"
                                    >
                                        <span className="text-[10px] font-semibold text-slate-400">AED</span>
                                        <span className="font-semibold text-slate-700">
                                            {aedRate.toLocaleString('en-US')}
                                        </span>
                                    </span>
                                )}
                            </button>

                            {showExchangeModal && (
                                <div className="absolute left-0 mt-2 w-72 bg-white border border-gray-200 rounded-xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] z-50 p-4 animate-fade-in-up">
                                    <div className="flex justify-between items-center mb-3 pb-2 border-b border-gray-100">
                                        <h4 className="font-semibold text-sm text-slate-900">تحديث أسعار الصرف</h4>
                                        <button
                                            type="button"
                                            onClick={() => setShowExchangeModal(false)}
                                            className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-gray-100 transition-colors"
                                        >
                                            <X size={14} />
                                        </button>
                                    </div>
                                    <div className="space-y-3">
                                        <div>
                                            <label className="text-xs font-medium text-slate-600 mb-1 block">
                                                سعر الدولار الأمريكي (USD)
                                            </label>
                                            <input
                                                type="number"
                                                value={newExchangeRate}
                                                onChange={e => setNewExchangeRate(e.target.value)}
                                                className="w-full font-semibold font-mono text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 bg-white transition-all"
                                                placeholder="مثال: 2650"
                                                autoFocus
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') handleSaveExchangeRate()
                                                }}
                                            />
                                        </div>
                                        <div>
                                            <label className="text-xs font-medium text-slate-600 mb-1 block">
                                                سعر الدرهم الإماراتي (AED)
                                            </label>
                                            <input
                                                type="number"
                                                value={newAedRate}
                                                onChange={e => setNewAedRate(e.target.value)}
                                                className="w-full font-semibold font-mono text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 bg-white transition-all"
                                                placeholder="مثال: 720"
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') handleSaveExchangeRate()
                                                }}
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleSaveExchangeRate}
                                            disabled={savingRate}
                                            className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs py-2.5 rounded-lg transition-colors disabled:opacity-50"
                                        >
                                            {savingRate ? 'جاري الحفظ...' : 'حفظ أسعار الصرف'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Branch Switcher Pill */}
                        {isAdminUser ? (
                            <div className="relative hidden sm:block" ref={branchPopupRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowBranchModal(!showBranchModal)}
                                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-gray-50 hover:border-gray-300 rounded-lg border border-gray-200 transition-colors whitespace-nowrap max-w-[170px]"
                                    title="تبديل الفرع النشط"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    <Building2 size={13} className="text-slate-400 shrink-0" />
                                    <span className="truncate">{activeBranchObj?.name || 'الفرع الرئيسي'}</span>
                                    <ChevronDown size={12} className="text-slate-400 shrink-0" />
                                </button>

                                {showBranchModal && (
                                    <div className="absolute left-0 mt-2 w-72 bg-white border border-gray-200 rounded-xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] z-50 p-4 animate-fade-in-up">
                                        <div className="flex justify-between items-center mb-3 pb-2 border-b border-gray-100">
                                            <h4 className="font-semibold text-sm text-slate-900">الفروع والمخازن</h4>
                                            <button
                                                type="button"
                                                onClick={() => setShowBranchModal(false)}
                                                className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-gray-100"
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>

                                        <div className="space-y-1 max-h-48 overflow-y-auto mb-3 custom-scrollbar">
                                            {effectiveBranches.map(b => (
                                                <button
                                                    type="button"
                                                    key={b.id}
                                                    onClick={() => handleBranchSwitch(b.id)}
                                                    className={`w-full text-right px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex justify-between items-center ${
                                                        b.id === activeBranchId
                                                            ? 'bg-blue-50 text-blue-700 border border-blue-200/80'
                                                            : 'hover:bg-gray-50 text-slate-700 border border-transparent'
                                                    }`}
                                                >
                                                    <span className="truncate">{b.name}</span>
                                                    {b.id === activeBranchId && (
                                                        <span className="w-2 h-2 bg-blue-600 rounded-full shrink-0" />
                                                    )}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="border-t border-gray-100 pt-3 space-y-2">
                                            <h5 className="text-[11px] font-semibold text-slate-500">إضافة فرع / مخزن جديد</h5>
                                            <input
                                                type="text"
                                                placeholder="اسم الفرع (مثال: مستودع بحري)"
                                                value={newBranchName}
                                                onChange={e => setNewBranchName(e.target.value)}
                                                className="w-full text-xs font-medium border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                            />
                                            <input
                                                type="text"
                                                placeholder="الرمز بالإنجليزية (مثال: BR2)"
                                                value={newBranchCode}
                                                onChange={e => setNewBranchCode(e.target.value)}
                                                className="w-full text-xs font-medium border border-gray-200 rounded-lg px-3 py-2 bg-white outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleCreateBranch}
                                                disabled={creatingBranch || !newBranchName || !newBranchCode}
                                                className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs py-2 rounded-lg transition-colors disabled:opacity-50"
                                            >
                                                {creatingBranch ? 'جاري الإضافة...' : 'إضافة الفرع'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div
                                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-gray-50 rounded-lg border border-gray-200 whitespace-nowrap max-w-[155px]"
                                title="الفرع المخصص"
                            >
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">{activeBranchObj?.name || 'الفرع المخصص'}</span>
                            </div>
                        )}

                        {/* Search Button */}
                        <button
                            type="button"
                            onClick={openSearch}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-gray-50/80 hover:bg-gray-100 border border-gray-200 rounded-lg transition-colors"
                            title="بحث سريع (Ctrl+K)"
                        >
                            <Search size={14} className="text-slate-400" />
                            <span className="hidden md:inline">بحث سريع...</span>
                            <kbd
                                dir="ltr"
                                className="hidden xl:inline text-[10px] font-mono text-slate-400 bg-white px-1.5 py-0.5 rounded border border-gray-200"
                            >
                                Ctrl+K
                            </kbd>
                        </button>

                        {/* Notifications Dropdown */}
                        <div className="relative" ref={notificationsPopupRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setShowNotifications(!showNotifications)
                                    if (!showNotifications) markAsRead()
                                }}
                                className="relative p-1.5 text-slate-500 hover:text-slate-900 bg-white hover:bg-gray-50 rounded-lg transition-colors border border-gray-200"
                                title="الإشعارات ورادار التنبيهات الذكية"
                            >
                                <Bell size={15} />
                                {(unreadCount > 0 || radarCounts.total > 0) && (
                                    <span
                                        className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold text-white flex items-center justify-center ring-2 ring-white ${
                                            radarCounts.critical > 0 || unreadCount > 0 ? 'bg-rose-600' : 'bg-amber-500'
                                        }`}
                                    >
                                        {radarCounts.total + unreadCount}
                                    </span>
                                )}
                            </button>

                            {showNotifications && (
                                <div className="absolute left-0 mt-2 w-[340px] bg-white border border-gray-200 rounded-xl shadow-[0_12px_32px_-8px_rgba(15,23,42,0.14)] overflow-hidden z-50 animate-fade-in-up">
                                    <div className="px-4 py-2.5 border-b border-gray-100 bg-gray-50/70 flex justify-between items-center">
                                        <span className="font-semibold text-slate-900 text-xs">رادار التنبيهات والإشعارات</span>
                                        <Link
                                            href="/integrations"
                                            onClick={() => setShowNotifications(false)}
                                            className="text-[11px] font-bold text-blue-700 hover:underline"
                                        >
                                            عرض الرادار الكامل
                                        </Link>
                                    </div>
                                    <div className="max-h-80 overflow-y-auto custom-scrollbar divide-y divide-gray-100">
                                        {radarAlerts.length > 0 && (
                                            <div className="p-2 bg-slate-50/70 space-y-1.5">
                                                <div className="px-1.5 text-[10px] font-bold text-slate-500">
                                                    تنبيهات تشغيلية فورية ({radarAlerts.length})
                                                </div>
                                                {radarAlerts.slice(0, 5).map(al => (
                                                    <Link
                                                        key={al.id}
                                                        href={al.href}
                                                        onClick={() => setShowNotifications(false)}
                                                        className={`block p-2 rounded-lg border text-right transition-colors ${
                                                            al.severity === 'CRITICAL'
                                                                ? 'bg-rose-50/80 border-rose-200 hover:bg-rose-100/70'
                                                                : al.severity === 'WARNING'
                                                                ? 'bg-amber-50/80 border-amber-200 hover:bg-amber-100/70'
                                                                : 'bg-white border-gray-200 hover:bg-blue-50/50'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-1.5">
                                                            <span className="text-[11px] font-bold text-slate-900 truncate">{al.title}</span>
                                                            <span dir="ltr" className="text-[9px] font-mono font-bold px-1 rounded bg-white/80 text-slate-600 border border-gray-200 shrink-0">
                                                                {al.module}
                                                            </span>
                                                        </div>
                                                        <div className="text-[10px] text-slate-600 mt-0.5 truncate">{al.detail}</div>
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                        {notifications.length === 0 && radarAlerts.length === 0 ? (
                                            <div className="p-6 text-center text-slate-400 font-medium text-xs flex flex-col items-center gap-2">
                                                <Bell size={18} className="opacity-35" />
                                                <span>لا توجد إشعارات حالياً</span>
                                            </div>
                                        ) : (
                                            notifications.slice(0, 6).map(notification => (
                                                <div
                                                    key={notification.id}
                                                    className={`p-3 hover:bg-gray-50 transition-colors ${
                                                        !notification.isRead ? 'bg-blue-50/40' : ''
                                                    }`}
                                                >
                                                    <h4 className="text-xs font-semibold text-slate-900">{notification.title}</h4>
                                                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                                                        {notification.message}
                                                    </p>
                                                    <span className="text-[10px] text-slate-400 mt-1 block font-medium">
                                                        {new Date(notification.createdAt).toLocaleDateString('ar-SD')}
                                                    </span>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Non-blocking Install Mizan App Button (replaces floating overlay) */}
                        {canInstallPwa && (
                            <button
                                type="button"
                                onClick={handleInstallMizanApp}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                                title="تثبيت تطبيق ميزان لفتح النظام والعمل بدون إنترنت"
                            >
                                <Download size={13} className="shrink-0" />
                                <span className="hidden xl:inline">تثبيت تطبيق ميزان</span>
                            </button>
                        )}

                        {/* Quick Logout Button (Desktop header) */}
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="تسجيل خروج"
                        >
                            <LogOut size={15} />
                        </button>
                    </div>
                </div>
            </header>
        </>
    )
}
