'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
    ChevronRight,
    ChevronLeft,
    LogOut,
    X,
    Crown
} from 'lucide-react'
import { getVisibleNavGroups } from '@/lib/navigation'
import type { TenantPublic } from '@/lib/tenant'
import type { AuthUserClient } from '@/components/TenantProvider'

interface AppSidebarProps {
    user: AuthUserClient
    tenant: TenantPublic
    branches: Array<{ id: number; name: string; code: string }>
    collapsed: boolean
    onToggleCollapse: () => void
    mobileOpen: boolean
    onCloseMobile: () => void
}

const ROLE_LABELS: Record<string, string> = {
    SUPER_ADMIN: 'المشرف العام',
    ADMIN: 'مدير المنشأة',
    CASHIER: 'كاشير ومبيعات',
    WAREHOUSE: 'أمين مخزن'
}

export default function AppSidebar({
    user,
    tenant,
    branches,
    collapsed,
    onToggleCollapse,
    mobileOpen,
    onCloseMobile
}: AppSidebarProps) {
    const pathname = usePathname()

    const groups = getVisibleNavGroups({
        role: user.role,
        permissions: user.permissions,
        enabledModules: tenant.enabledModules
    })

    const isItemActive = (path: string) => {
        if (path === '/') return pathname === '/'
        if (path === '/sales') return pathname === '/sales' || /^\/sales\/\d+/.test(pathname)
        if (path === '/sales/new') return pathname === '/sales/new'
        if (path === '/sales/returns') return pathname.startsWith('/sales/returns')
        return pathname === path || pathname.startsWith(`${path}/`)
    }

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

    const handleMobileBranchSwitch = async (branchId: number) => {
        try {
            const res = await fetch('/api/branches/switch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ branchId })
            })
            if (res.ok) window.location.reload()
        } catch {}
    }

    const brandColor = tenant.primaryColor || '#0f172a'
    const brandInitial = (tenant.name || 'ن').trim()[0] || 'ن'
    const userDisplayName = user.fullName || user.username
    const roleLabel = ROLE_LABELS[String(user.role || '').toUpperCase()] || user.role

    const SidebarContent = (isMobileDrawer: boolean) => {
        const isCompact = !isMobileDrawer && collapsed

        return (
            <div className="flex flex-col h-full bg-slate-950 text-slate-200 select-none">
                {/* Top Brand Header */}
                <div className={`h-16 px-3.5 border-b border-slate-800/80 flex items-center ${isCompact ? 'justify-center' : 'justify-between'} gap-2 shrink-0`}>
                    <Link
                        href="/"
                        onClick={isMobileDrawer ? onCloseMobile : undefined}
                        className="flex items-center gap-2.5 min-w-0 group"
                    >
                        {tenant.logoUrl ? (
                            <img
                                src={tenant.logoUrl}
                                alt={tenant.name}
                                className="w-9 h-9 rounded-xl object-contain bg-white p-0.5 shrink-0 border border-slate-700"
                            />
                        ) : (
                            <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-extrabold text-sm shrink-0 shadow-sm ring-1 ring-white/15"
                                style={{ backgroundColor: brandColor }}
                            >
                                {brandInitial}
                            </div>
                        )}

                        {!isCompact && (
                            <div className="min-w-0">
                                <div className="text-sm font-bold text-white truncate leading-tight">
                                    {tenant.name}
                                </div>
                                <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                                    <Crown size={10} className="text-amber-400 shrink-0" />
                                    <span className="truncate">{tenant.planNameAr}</span>
                                </div>
                            </div>
                        )}
                    </Link>

                    {isMobileDrawer ? (
                        <button
                            type="button"
                            onClick={onCloseMobile}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            aria-label="إغلاق القائمة"
                        >
                            <X size={18} />
                        </button>
                    ) : !isCompact ? (
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors shrink-0"
                            title="طي القائمة الجانبية"
                        >
                            <ChevronRight size={16} />
                        </button>
                    ) : null}
                </div>

                {isCompact && !isMobileDrawer && (
                    <div className="px-2 pt-2.5 flex justify-center">
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="w-full py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 flex items-center justify-center transition-colors"
                            title="توسيع القائمة الجانبية"
                        >
                            <ChevronLeft size={16} />
                        </button>
                    </div>
                )}

                {/* Mobile Branch Switcher inside Drawer */}
                {isMobileDrawer && (user.isAdmin || user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') && branches.length > 1 && (
                    <div className="px-3 py-2.5 border-b border-slate-800/80 space-y-1.5 shrink-0">
                        <div className="text-[10px] font-bold text-slate-400">تبديل الفرع النشط</div>
                        <div className="grid grid-cols-2 gap-1.5">
                            {branches.map(b => {
                                const isActiveBranch = b.id === (user.activeBranchId || user.branchId)
                                return (
                                    <button
                                        key={b.id}
                                        type="button"
                                        onClick={() => handleMobileBranchSwitch(b.id)}
                                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold truncate border transition-colors ${
                                            isActiveBranch
                                                ? 'bg-white text-slate-900 border-white'
                                                : 'bg-slate-900 text-slate-300 border-slate-800 hover:bg-slate-800'
                                        }`}
                                    >
                                        {b.name}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* Navigation Groups */}
                <nav className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-3 space-y-5">
                    {groups.map(group => (
                        <div key={group.id} className="space-y-1">
                            {!isCompact && (
                                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    {group.label}
                                </div>
                            )}
                            {group.items.map(item => {
                                const Icon = item.icon
                                const active = isItemActive(item.path)
                                return (
                                    <Link
                                        key={item.path}
                                        href={item.path}
                                        onClick={isMobileDrawer ? onCloseMobile : undefined}
                                        title={isCompact ? item.name : undefined}
                                        className={`flex items-center ${
                                            isCompact ? 'justify-center px-2 py-2.5' : 'px-3 py-2 gap-2.5'
                                        } rounded-xl text-xs font-semibold transition-all duration-150 relative group ${
                                            active
                                                ? 'bg-white/10 text-white shadow-xs'
                                                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900'
                                        }`}
                                    >
                                        {active && (
                                            <span
                                                className="absolute right-0 top-1.5 bottom-1.5 w-[3px] rounded-l-full"
                                                style={{ backgroundColor: brandColor === '#0f172a' ? '#38bdf8' : brandColor }}
                                            />
                                        )}
                                        <Icon
                                            size={17}
                                            strokeWidth={active ? 2.2 : 1.8}
                                            className={`shrink-0 ${
                                                active ? 'text-sky-400' : 'text-slate-400 group-hover:text-slate-200'
                                            }`}
                                        />
                                        {!isCompact && <span className="truncate">{item.name}</span>}
                                    </Link>
                                )
                            })}
                        </div>
                    ))}
                </nav>

                {/* Bottom User Profile & Logout */}
                <div className="p-2.5 border-t border-slate-800/80 shrink-0">
                    <div
                        className={`flex items-center ${
                            isCompact ? 'justify-center p-1.5' : 'justify-between p-2'
                        } rounded-xl bg-slate-900/90 border border-slate-800/80`}
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 text-sky-400 flex items-center justify-center font-bold text-xs shrink-0">
                                {userDisplayName.trim()[0] || 'م'}
                            </div>
                            {!isCompact && (
                                <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">{userDisplayName}</div>
                                    <div className="text-[10px] font-medium text-slate-400 truncate">{roleLabel}</div>
                                </div>
                            )}
                        </div>
                        {!isCompact && (
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                                title="تسجيل خروج"
                            >
                                <LogOut size={15} />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        )
    }

    return (
        <>
            {/* Desktop Fixed Right Sidebar (RTL) */}
            <aside
                className={`hidden lg:block fixed top-0 right-0 bottom-0 z-30 border-l border-slate-800 transition-all duration-200 print:hidden ${
                    collapsed ? 'w-[76px]' : 'w-[264px]'
                }`}
            >
                {SidebarContent(false)}
            </aside>

            {/* Mobile Slide-Over Drawer */}
            {mobileOpen && (
                <div className="lg:hidden fixed inset-0 z-40 flex print:hidden">
                    <div
                        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
                        onClick={onCloseMobile}
                    />
                    <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl border-l border-slate-800">
                        {SidebarContent(true)}
                    </aside>
                </div>
            )}
        </>
    )
}
