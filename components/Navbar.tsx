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
    ChevronDown
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import CommandPalette from './CommandPalette'
import { useTenant } from './TenantProvider'
import { resolvePageTitle } from '@/lib/navigation'

export default function Navbar() {
    const pathname = usePathname()
    const { tenant, user: tenantUser, branches: tenantBranches, setMobileNavOpen } = useTenant()
    const [scrolled, setScrolled] = useState(false)

    const [notifications, setNotifications] = useState<any[]>([])
    const [showNotifications, setShowNotifications] = useState(false)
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

            <header
                className={`sticky top-0 z-20 w-full transition-all duration-200 print:hidden ${
                    scrolled
                        ? 'bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-[0_1px_8px_rgba(15,23,42,0.04)]'
                        : 'bg-white/85 backdrop-blur-sm border-b border-slate-200/70'
                }`}
            >
                <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
                    {/* Right: Mobile Sidebar Trigger + Current Page Title & Tenant Context */}
                    <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                        <button
                            type="button"
                            onClick={() => setMobileNavOpen(true)}
                            className="lg:hidden p-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200/70 transition-colors shrink-0"
                            aria-label="فتح القائمة الرئيسية"
                        >
                            <Menu size={18} />
                        </button>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                                <h2 className="text-xs sm:text-base font-extrabold text-slate-900 truncate">
                                    {pageTitle}
                                </h2>
                                {tenant?.name && (
                                    <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold truncate max-w-[180px] shrink-0">
                                        {tenant.name}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Left: Utility Cluster (Quick Sale, Branch, FX, Search, Notifications) */}
                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {/* Quick New Sale Shortcut */}
                        {!isWarehouseRole && pathname !== '/sales/new' && (
                            <Link
                                href="/sales/new"
                                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors whitespace-nowrap"
                            >
                                <Plus size={14} strokeWidth={2.5} />
                                <span>فاتورة جديدة</span>
                            </Link>
                        )}

                        {/* Exchange Rate Ticker (USD & AED) */}
                        <div className="relative" ref={exchangePopupRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    if (canChangeRate) setShowExchangeModal(!showExchangeModal)
                                }}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100/90 rounded-xl border border-slate-200/80 transition-colors whitespace-nowrap ${
                                    canChangeRate ? 'hover:bg-slate-200/70 cursor-pointer' : 'cursor-default'
                                }`}
                                title={canChangeRate ? 'تحديث أسعار الصرف اليومية' : 'أسعار الصرف المعتمدة'}
                            >
                                <Coins size={14} className="text-emerald-600 shrink-0" />
                                <span className="font-mono font-bold text-slate-900">
                                    {exchangeRate > 0 ? exchangeRate.toLocaleString() : '---'}
                                </span>
                                <span className="text-[10px] text-slate-500 hidden sm:inline">USD</span>
                                {aedRate > 0 && (
                                    <span className="hidden xl:inline-flex items-center gap-1 text-slate-500 border-r border-slate-300 pr-1.5 mr-0.5 font-mono text-[11px]">
                                        <strong className="text-slate-800">{aedRate.toLocaleString()}</strong>
                                        <span className="text-[10px]">AED</span>
                                    </span>
                                )}
                            </button>

                            {showExchangeModal && (
                                <div className="absolute left-0 mt-2.5 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-4 animate-fade-in-up">
                                    <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-100">
                                        <h4 className="font-bold text-sm text-slate-900">تحديث أسعار الصرف</h4>
                                        <button
                                            type="button"
                                            onClick={() => setShowExchangeModal(false)}
                                            className="text-slate-400 hover:text-slate-800 p-1 rounded-lg hover:bg-slate-100 transition-colors"
                                        >
                                            <X size={14} />
                                        </button>
                                    </div>
                                    <div className="space-y-3">
                                        <div>
                                            <label className="text-xs font-semibold text-slate-600 mb-1 block">
                                                سعر الدولار الأمريكي (USD)
                                            </label>
                                            <input
                                                type="number"
                                                value={newExchangeRate}
                                                onChange={e => setNewExchangeRate(e.target.value)}
                                                className="w-full font-bold font-mono text-sm border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-900 bg-slate-50 focus:bg-white transition-colors"
                                                placeholder="مثال: 2650"
                                                autoFocus
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') handleSaveExchangeRate()
                                                }}
                                            />
                                        </div>
                                        <div>
                                            <label className="text-xs font-semibold text-slate-600 mb-1 block">
                                                سعر الدرهم الإماراتي (AED)
                                            </label>
                                            <input
                                                type="number"
                                                value={newAedRate}
                                                onChange={e => setNewAedRate(e.target.value)}
                                                className="w-full font-bold font-mono text-sm border border-slate-200 rounded-xl px-3 py-2 outline-none focus:border-slate-900 bg-slate-50 focus:bg-white transition-colors"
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
                                            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2.5 rounded-xl transition-colors disabled:opacity-50"
                                        >
                                            {savingRate ? 'جاري الحفظ...' : 'حفظ أسعار الصرف'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Branch Switcher Pill (Desktop & Tablet; Mobile uses drawer switcher) */}
                        {isAdminUser ? (
                            <div className="relative hidden sm:block" ref={branchPopupRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowBranchModal(!showBranchModal)}
                                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 rounded-xl border border-slate-200 transition-colors whitespace-nowrap max-w-[165px]"
                                    title="تبديل الفرع النشط"
                                >
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                    <Building2 size={13} className="text-slate-500 shrink-0 hidden sm:block" />
                                    <span className="truncate">{activeBranchObj?.name || 'الفرع الرئيسي'}</span>
                                    <ChevronDown size={12} className="text-slate-400 shrink-0" />
                                </button>

                                {showBranchModal && (
                                    <div className="absolute left-0 mt-2.5 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-4 animate-fade-in-up">
                                        <div className="flex justify-between items-center mb-3 pb-2 border-b border-slate-100">
                                            <h4 className="font-bold text-sm text-slate-900">الفروع والمخازن</h4>
                                            <button
                                                type="button"
                                                onClick={() => setShowBranchModal(false)}
                                                className="text-slate-400 hover:text-slate-800 p-1 rounded-lg hover:bg-slate-100"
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
                                                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-bold transition-colors flex justify-between items-center ${
                                                        b.id === activeBranchId
                                                            ? 'bg-slate-900 text-white'
                                                            : 'hover:bg-slate-100 text-slate-700'
                                                    }`}
                                                >
                                                    <span className="truncate">{b.name}</span>
                                                    {b.id === activeBranchId && (
                                                        <span className="w-2 h-2 bg-emerald-400 rounded-full shrink-0" />
                                                    )}
                                                </button>
                                            ))}
                                        </div>

                                        <div className="border-t border-slate-100 pt-3 space-y-2">
                                            <h5 className="text-[11px] font-bold text-slate-500">إضافة فرع / مخزن جديد</h5>
                                            <input
                                                type="text"
                                                placeholder="اسم الفرع (مثال: فرع 2)"
                                                value={newBranchName}
                                                onChange={e => setNewBranchName(e.target.value)}
                                                className="w-full text-xs font-medium border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 outline-none focus:border-slate-900 focus:bg-white"
                                            />
                                            <input
                                                type="text"
                                                placeholder="الرمز بالإنجليزية (مثال: BR2)"
                                                value={newBranchCode}
                                                onChange={e => setNewBranchCode(e.target.value)}
                                                className="w-full text-xs font-medium border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 outline-none focus:border-slate-900 focus:bg-white"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleCreateBranch}
                                                disabled={creatingBranch || !newBranchName || !newBranchCode}
                                                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs py-2 rounded-xl transition-colors disabled:opacity-50"
                                            >
                                                {creatingBranch ? 'جاري الإضافة...' : 'إضافة الفرع'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div
                                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl border border-slate-200 whitespace-nowrap max-w-[150px]"
                                title="الفرع المخصص"
                            >
                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">{activeBranchObj?.name || 'الفرع المخصص'}</span>
                            </div>
                        )}

                        {/* Search Button */}
                        <button
                            type="button"
                            onClick={openSearch}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200/70 border border-slate-200/70 rounded-xl transition-colors"
                            title="بحث سريع (Ctrl+K)"
                        >
                            <Search size={14} />
                            <span className="hidden md:inline">بحث سريع</span>
                            <kbd className="hidden xl:inline text-[10px] font-mono text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">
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
                                className="relative p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 rounded-xl transition-colors border border-slate-200/70"
                                title="الإشعارات"
                            >
                                <Bell size={15} />
                                {unreadCount > 0 && (
                                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white" />
                                )}
                            </button>

                            {showNotifications && (
                                <div className="absolute left-0 mt-2.5 w-[310px] bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden z-50 animate-fade-in-up">
                                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                                        <span className="font-bold text-slate-900 text-xs">الإشعارات والتنبيهات</span>
                                        {unreadCount > 0 && (
                                            <span className="text-[10px] font-bold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                                                {unreadCount} جديد
                                            </span>
                                        )}
                                    </div>
                                    <div className="max-h-72 overflow-y-auto custom-scrollbar divide-y divide-slate-100">
                                        {notifications.length === 0 ? (
                                            <div className="p-6 text-center text-slate-400 font-medium text-xs flex flex-col items-center gap-2">
                                                <Bell size={20} className="opacity-30" />
                                                <span>لا توجد إشعارات حالياً</span>
                                            </div>
                                        ) : (
                                            notifications.map(notification => (
                                                <div
                                                    key={notification.id}
                                                    className={`p-3.5 hover:bg-slate-50 transition-colors ${
                                                        !notification.isRead ? 'bg-indigo-50/40' : ''
                                                    }`}
                                                >
                                                    <h4 className="text-xs font-bold text-slate-900">{notification.title}</h4>
                                                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                                                        {notification.message}
                                                    </p>
                                                    <span className="text-[10px] text-slate-400 mt-1.5 block font-medium">
                                                        {new Date(notification.createdAt).toLocaleDateString('ar-SD')}
                                                    </span>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Quick Logout Button (Desktop header; Mobile drawer also shows full Logout) */}
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="hidden lg:inline-flex p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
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
