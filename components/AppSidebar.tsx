'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
    ChevronRight,
    ChevronLeft,
    LogOut,
    X,
    Building2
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

    const rawColor = tenant.primaryColor || '#1d4ed8'
    const brandColor = rawColor.toLowerCase() === '#0f172a' ? '#1d4ed8' : rawColor
    const brandInitial = (tenant.name || 'ن').trim()[0] || 'ن'
    const userDisplayName = user.fullName || user.username
    const roleLabel = ROLE_LABELS[String(user.role || '').toUpperCase()] || user.role

    const SidebarContent = (isMobileDrawer: boolean) => {
        const isCompact = !isMobileDrawer && collapsed

        return (
            <div className="flex flex-col h-full bg-white text-slate-700 select-none">
                {/* Top Brand Header — matches Navbar h-14 */}
                <div
                    className={`h-14 px-3.5 border-b border-gray-200/90 flex items-center ${
                        isCompact ? 'justify-center' : 'justify-between'
                    } gap-2 shrink-0`}
                >
                    <Link
                        href="/"
                        onClick={isMobileDrawer ? onCloseMobile : undefined}
                        className="flex items-center gap-2.5 min-w-0 group"
                    >
                        {tenant.logoUrl ? (
                            <img
                                src={tenant.logoUrl}
                                alt={tenant.name}
                                className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shrink-0 border border-gray-200"
                            />
                        ) : (
                            <div
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.12)]"
                                style={{ backgroundColor: brandColor }}
                            >
                                {brandInitial}
                            </div>
                        )}

                        {!isCompact && (
                            <div className="min-w-0">
                                <div className="text-[13px] font-bold text-slate-900 truncate leading-tight">
                                    {tenant.name}
                                </div>
                                <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                                    <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ backgroundColor: brandColor }}
                                    />
                                    <span className="truncate">{tenant.planNameAr}</span>
                                </div>
                            </div>
                        )}
                    </Link>

                    {isMobileDrawer ? (
                        <button
                            type="button"
                            onClick={onCloseMobile}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors"
                            aria-label="إغلاق القائمة"
                        >
                            <X size={17} />
                        </button>
                    ) : !isCompact ? (
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 transition-colors shrink-0"
                            title="طي القائمة الجانبية"
                        >
                            <ChevronRight size={15} />
                        </button>
                    ) : null}
                </div>

                {isCompact && !isMobileDrawer && (
                    <div className="px-2 pt-2 flex justify-center">
                        <button
                            type="button"
                            onClick={onToggleCollapse}
                            className="w-full py-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-gray-100 flex items-center justify-center transition-colors"
                            title="توسيع القائمة الجانبية"
                        >
                            <ChevronLeft size={15} />
                        </button>
                    </div>
                )}

                {/* Mobile Branch Switcher inside Drawer */}
                {isMobileDrawer &&
                    (user.isAdmin || user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') &&
                    branches.length > 1 && (
                        <div className="px-3 py-2.5 border-b border-gray-200/80 bg-gray-50/70 space-y-1.5 shrink-0">
                            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                                <Building2 size={12} className="text-slate-400" />
                                <span>الفرع النشط</span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                                {branches.map(b => {
                                    const isActiveBranch = b.id === (user.activeBranchId || user.branchId)
                                    return (
                                        <button
                                            key={b.id}
                                            type="button"
                                            onClick={() => handleMobileBranchSwitch(b.id)}
                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold truncate border transition-colors ${
                                                isActiveBranch
                                                    ? 'bg-blue-700 text-white border-blue-700'
                                                    : 'bg-white text-slate-700 border-gray-200 hover:bg-gray-100'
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
                <nav className="flex-1 overflow-y-auto custom-scrollbar px-2.5 py-3 space-y-4">
                    {groups.map(group => (
                        <div key={group.id} className="space-y-0.5">
                            {!isCompact && (
                                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400">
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
                                            isCompact ? 'justify-center px-2 py-2' : 'px-2.5 py-[7px] gap-2.5'
                                        } rounded-lg text-[13px] transition-colors duration-150 relative group ${
                                            active
                                                ? 'bg-blue-50/90 text-blue-700 font-semibold'
                                                : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-gray-100/80'
                                        }`}
                                    >
                                        {active && (
                                            <span
                                                className="absolute right-0 top-1.5 bottom-1.5 w-[2.5px] rounded-l-full"
                                                style={{ backgroundColor: brandColor }}
                                            />
                                        )}
                                        <Icon
                                            size={16}
                                            strokeWidth={active ? 2.1 : 1.75}
                                            className={`shrink-0 ${
                                                active
                                                    ? 'text-blue-700'
                                                    : 'text-slate-400 group-hover:text-slate-700'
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
                <div className="p-2.5 border-t border-gray-200/80 bg-gray-50/60 shrink-0">
                    <div
                        className={`flex items-center ${
                            isCompact ? 'justify-center p-1' : 'justify-between px-2 py-1.5'
                        } rounded-lg`}
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">
                                {userDisplayName.trim()[0] || 'م'}
                            </div>
                            {!isCompact && (
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 truncate">
                                        {userDisplayName}
                                    </div>
                                    <div className="text-[11px] font-medium text-slate-500 truncate">
                                        {roleLabel}
                                    </div>
                                </div>
                            )}
                        </div>
                        {!isCompact && (
                            <button
                                type="button"
                                onClick={handleLogout}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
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
                className={`hidden lg:block fixed top-0 right-0 bottom-0 z-30 border-l border-gray-200/90 transition-all duration-200 print:hidden ${
                    collapsed ? 'w-[68px]' : 'w-[252px]'
                }`}
            >
                {SidebarContent(false)}
            </aside>

            {/* Mobile Slide-Over Drawer */}
            {mobileOpen && (
                <div className="lg:hidden fixed inset-0 z-40 flex print:hidden">
                    <div
                        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[2px] transition-opacity"
                        onClick={onCloseMobile}
                    />
                    <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-2xl border-l border-gray-200">
                        {SidebarContent(true)}
                    </aside>
                </div>
            )}
        </>
    )
}
